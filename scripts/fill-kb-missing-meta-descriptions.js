/**
 * Fill missing KB meta_title / meta_description for the 234-URL gap list.
 *
 * Uses Excel page titles where available, generates SEO descriptions from the
 * article excerpt via OpenAI, and fills nl/en/de (merge; never wipe other locales).
 *
 * Dry-run by default. APPLY=true to write + publish already-live records.
 *
 * Usage:
 *   node --env-file=.env scripts/fill-kb-missing-meta-descriptions.js
 *   APPLY=true node --env-file=.env scripts/fill-kb-missing-meta-descriptions.js
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient } from '@datocms/cma-client-node';
import { enforceEnglishGlossary } from '../src/rewrite.js';
import { KNOWLEDGE_BASE_RECORD_TYPE_ID } from '../src/knowledgeBase.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const AUDIT_PATH = resolve(ROOT, 'output/kb-234-dato-audit.json');
const REPORT_PATH = resolve(ROOT, 'output/kb-234-meta-fill-report.json');
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const TARGET_LOCALES = ['nl', 'en', 'de'];

function clamp(text, maxLen) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > maxLen * 0.5 ? cut.slice(0, space) : cut).trim()}…`;
}

function empty(v) {
  return v == null || String(v).trim() === '';
}

function extractDastText(node, acc = []) {
  if (!node) return acc;
  if (Array.isArray(node)) {
    for (const n of node) extractDastText(n, acc);
    return acc;
  }
  if (typeof node === 'object') {
    if (node.type === 'span' && node.value) acc.push(node.value);
    if (node.document) extractDastText(node.document, acc);
    if (node.children) extractDastText(node.children, acc);
  }
  return acc;
}

function excerptFor(rec, preferredLocales) {
  for (const loc of preferredLocales) {
    const dast = rec.content?.[loc];
    if (!dast) continue;
    let text = extractDastText(dast).join(' ').replace(/\s+/g, ' ').trim();
    // Prefer body after a leading disclaimer block.
    const parts = text.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÄÖÜ])/);
    const filtered = parts.filter((p) => !/^disclaimer\b/i.test(p.trim())).join(' ').trim();
    if (filtered) text = filtered;
    if (text) return { locale: loc, text: text.slice(0, 700) };
  }
  return { locale: 'nl', text: '' };
}

async function generateMetaBundle({ titles, excerpt, sourceLocale, apiKey }) {
  const langLabel = { nl: 'Dutch', en: 'English', de: 'German' };
  const res = await fetch(OPENAI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.KB_TRANSLATE_MODEL || 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      temperature: 0.35,
      max_tokens: 1200,
      messages: [
        {
          role: 'system',
          content: `You write SEO meta for Coinmerce knowledge-base articles.
Return JSON exactly as:
{
  "nl": { "title": "...", "description": "..." },
  "en": { "title": "...", "description": "..." },
  "de": { "title": "...", "description": "..." }
}
Rules:
- Titles max ~55-60 chars, preferably end with "| Coinmerce" if it fits.
- Descriptions max ~150-155 chars, natural, specific to the topic, no clickbait, no "AFM vergund".
- Keep crypto terms "bear market" and "bull market" in English.
- Prefer/adapt the provided titles when present; do not invent a totally different topic.
- Descriptions should stand alone and mention what the reader learns.`,
        },
        {
          role: 'user',
          content: JSON.stringify(
            {
              sourceLocale,
              providedTitles: titles,
              articleExcerpt: excerpt,
            },
            null,
            2
          ),
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
  const out = {};
  for (const loc of TARGET_LOCALES) {
    const entry = parsed[loc] || {};
    const fallbackTitle = titles[loc] || titles.nl || titles.en || titles.de || 'Coinmerce';
    out[loc] = {
      title: enforceEnglishGlossary(clamp(entry.title || fallbackTitle, 60)),
      description: enforceEnglishGlossary(
        clamp(entry.description || `${fallbackTitle.replace(/\s*\|\s*Coinmerce\s*$/i, '')}. Lees meer in de Coinmerce kennisbank.`, 160)
      ),
    };
  }
  return out;
}

async function main() {
  const apply = process.env.APPLY === 'true';
  const publish = process.env.PUBLISH !== 'false';
  const limit = Number(process.env.LIMIT || 0) || 0;
  const apiToken = process.env.DATOCMS_API_TOKEN;
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!apiToken) throw new Error('Missing DATOCMS_API_TOKEN');
  if (apply && !openaiKey) throw new Error('APPLY needs OPENAI_API_KEY');

  const audit = JSON.parse(readFileSync(AUDIT_PATH, 'utf8'));
  const needs = audit.needsDesc || [];

  // Group Excel locale rows by record id
  const byId = new Map();
  for (const row of needs) {
    const g = byId.get(row.id) || {
      id: row.id,
      status: row.status,
      titles: {},
      urls: {},
      slugs: {},
      label: row.label,
    };
    g.titles[row.locale] = row.pageTitle || row.existingTitle || '';
    g.urls[row.locale] = row.url;
    g.slugs[row.locale] = row.slug;
    if (row.label) g.label = row.label;
    byId.set(row.id, g);
  }

  let groups = [...byId.values()];
  if (limit > 0) groups = groups.slice(0, limit);
  console.log(`Records needing meta: ${byId.size} (processing ${groups.length})${apply ? '' : ' [dry-run]'}`);

  const client = buildClient({ apiToken });
  const report = { updated: [], skipped: [], failed: [] };

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const label = g.slugs.nl || g.slugs.en || g.id;
    process.stdout.write(`[${i + 1}/${groups.length}] ${label} … `);

    try {
      const rec = await client.items.find(g.id, { nested: true });
      const existingT = rec.meta_title || {};
      const existingD = rec.meta_description || {};

      // Skip if all target locales already have title+desc
      const already = TARGET_LOCALES.every((loc) => !empty(existingT[loc]) && !empty(existingD[loc]));
      if (already) {
        console.log('already filled, skip');
        report.skipped.push({ id: g.id, label, reason: 'already-filled' });
        continue;
      }

      const titles = {
        nl: g.titles.nl || existingT.nl || '',
        en: g.titles.en || existingT.en || '',
        de: g.titles.de || existingT.de || '',
      };
      // Prefer label as title seed if excel title missing
      if (empty(titles.nl) && rec.label?.nl) titles.nl = `${rec.label.nl} | Coinmerce`;
      if (empty(titles.en) && rec.label?.en) titles.en = `${rec.label.en} | Coinmerce`;
      if (empty(titles.de) && rec.label?.de) titles.de = `${rec.label.de} | Coinmerce`;

      const sourceLocale = !empty(titles.nl) ? 'nl' : !empty(titles.en) ? 'en' : 'de';
      const { text: excerpt } = excerptFor(rec, [sourceLocale, 'nl', 'en', 'de']);

      let generated;
      if (apply) {
        generated = await generateMetaBundle({
          titles,
          excerpt,
          sourceLocale,
          apiKey: openaiKey,
        });
      } else {
        generated = {
          nl: {
            title: clamp(titles.nl || titles.en || 'Coinmerce', 60),
            description: clamp(`(dry-run) ${excerpt.slice(0, 140)}`, 160),
          },
          en: {
            title: clamp(titles.en || titles.nl || 'Coinmerce', 60),
            description: clamp(`(dry-run) ${excerpt.slice(0, 140)}`, 160),
          },
          de: {
            title: clamp(titles.de || titles.en || titles.nl || 'Coinmerce', 60),
            description: clamp(`(dry-run) ${excerpt.slice(0, 140)}`, 160),
          },
        };
      }

      // Preserve non-empty existing values; only fill blanks (and always fill if empty)
      const metaTitle = { ...existingT };
      const metaDescription = { ...existingD };
      for (const loc of TARGET_LOCALES) {
        if (empty(metaTitle[loc])) metaTitle[loc] = generated[loc].title;
        if (empty(metaDescription[loc])) metaDescription[loc] = generated[loc].description;
      }

      if (!apply) {
        console.log('plan', {
          nl: { t: metaTitle.nl, d: metaDescription.nl?.slice(0, 80) },
          en: { t: metaTitle.en, d: metaDescription.en?.slice(0, 80) },
          de: { t: metaTitle.de, d: metaDescription.de?.slice(0, 80) },
        });
        report.updated.push({ id: g.id, label, dryRun: true, metaTitle, metaDescription });
        continue;
      }

      await client.items.update(g.id, {
        meta_title: metaTitle,
        meta_description: metaDescription,
      });
      let published = false;
      if (publish && (rec.meta?.status === 'published' || rec.meta?.status === 'updated')) {
        await client.items.publish(g.id);
        published = true;
      }
      console.log(published ? 'updated+published' : 'updated');
      report.updated.push({
        id: g.id,
        label,
        published,
        metaTitle: {
          nl: metaTitle.nl,
          en: metaTitle.en,
          de: metaTitle.de,
        },
        metaDescription: {
          nl: metaDescription.nl,
          en: metaDescription.en,
          de: metaDescription.de,
        },
      });
    } catch (err) {
      console.log('FAIL', err.message);
      report.failed.push({ id: g.id, label, error: err.message });
    }
  }

  writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log('\n── Done ──');
  console.log(`updated/planned: ${report.updated.length}`);
  console.log(`skipped:         ${report.skipped.length}`);
  console.log(`failed:          ${report.failed.length}`);
  console.log(`report:          ${REPORT_PATH}`);
  if (!apply) console.log('Dry-run only. Re-run with APPLY=true to write.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
