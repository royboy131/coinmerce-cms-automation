#!/usr/bin/env node
/**
 * Applies custom SEO meta title/description from the "meta title en beschrijving"
 * sheet to knowledge_base_record pages, filling ALL THREE locales (nl/en/de).
 *
 * For each sheet row we locate the KB record by its localized slug. The provided
 * meta is used for that row's language; any missing language among nl/en/de is
 * translated from the best available source (Dutch preferred). Existing values
 * for other locales on the record are preserved (merge, never wipe).
 *
 * Dry-run by default (no writes, no translation cost). Set APPLY=true to write.
 *
 * Env:
 *   META_ROWS   Path to the parsed rows JSON (default: linker scripts/meta_rows.json)
 *   APPLY       "true" to write + publish; otherwise dry-run
 *   PUBLISH     "false" to skip publishing (default publishes already-live records)
 *
 * Usage: node --env-file=.env scripts/apply-meta.js
 */

import { readFileSync } from 'fs';
import { buildClient } from '@datocms/cma-client-node';
import { enforceEnglishGlossary } from '../src/rewrite.js';
import { KNOWLEDGE_BASE_RECORD_TYPE_ID } from '../src/knowledgeBase.js';

const TARGET_LOCALES = ['nl', 'en', 'de'];
const KB_SECTIONS = new Set(['kennisbank', 'wissensdatenbank', 'knowledge-base']);
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

const DEFAULT_META_ROWS =
  '/Users/roydejong/Documents/Coinmerce/Github/DatoCMS internal linking tool/scripts/meta_rows.json';

/**
 * Reads the section (first path part after the locale) from a page URL.
 * @param {string} url
 * @returns {string}
 */
function sectionOf(url) {
  const match = /https?:\/\/[^/]+\/[a-z]{2}\/([^/]+)\//.exec(url || '');
  return match ? match[1] : '';
}

/**
 * Word-safe clamp with ellipsis (SEO title/description length guard).
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
function clamp(text, maxLen) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > maxLen * 0.5 ? cut.slice(0, space) : cut).trim()}…`;
}

/**
 * Translates meta title/description into the requested locales via OpenAI.
 * @param {{ title: string, description: string }} source - Source meta.
 * @param {string} sourceLocale - Locale of the source meta.
 * @param {string[]} targetLocales - Locales to translate into.
 * @param {string} apiKey - OpenAI API key.
 * @returns {Promise<Record<string, { title: string, description: string }>>}
 */
async function translateMeta(source, sourceLocale, targetLocales, apiKey) {
  const langLabel = { nl: 'Dutch', en: 'English', de: 'German' };
  const wanted = targetLocales.map((l) => `"${l}"`).join(', ');
  const res = await fetch(OPENAI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.KB_TRANSLATE_MODEL || 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 1000,
      messages: [
        {
          role: 'system',
          content: `You translate SEO meta for Coinmerce crypto knowledge-base pages from ${
            langLabel[sourceLocale] || sourceLocale
          } into the requested locales (${wanted}). Keep the meta title under 60 characters and the meta description under 155 characters, natural and search-friendly. Keep the "| Coinmerce" suffix on titles if present. Keep crypto/finance terms "bear market" and "bull market" in English. Return JSON shaped exactly as: { "<locale>": { "title": "...", "description": "..." }, ... } for each requested locale.`,
        },
        {
          role: 'user',
          content: `Source title: ${source.title}\nSource description: ${source.description}`,
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI translate failed ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
  const out = {};
  for (const loc of targetLocales) {
    const entry = parsed[loc] || {};
    out[loc] = {
      title: enforceEnglishGlossary(clamp(entry.title || source.title, 60)),
      description: enforceEnglishGlossary(clamp(entry.description || source.description, 160)),
    };
  }
  return out;
}

async function main() {
  const apply = process.env.APPLY === 'true';
  const publish = process.env.PUBLISH !== 'false';
  const metaRowsPath = process.env.META_ROWS || DEFAULT_META_ROWS;
  const apiToken = process.env.DATOCMS_API_TOKEN;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (!apiToken) throw new Error('Missing DATOCMS_API_TOKEN');
  if (apply && !openaiKey) throw new Error('APPLY needs OPENAI_API_KEY for translation');

  const allRows = JSON.parse(readFileSync(metaRowsPath, 'utf-8'));
  const rows = allRows.filter(
    (r) => TARGET_LOCALES.includes(r.locale) && KB_SECTIONS.has(sectionOf(r.url))
  );
  console.log(`Sheet: ${allRows.length} rows → ${rows.length} KB rows in nl/en/de.`);

  const client = buildClient({ apiToken });

  // Index every KB record by its localized slug.
  const recordById = new Map();
  const slugIndex = { nl: new Map(), en: new Map(), de: new Map() };
  for await (const rec of client.items.listPagedIterator({
    filter: { type: KNOWLEDGE_BASE_RECORD_TYPE_ID },
    version: 'current',
  })) {
    recordById.set(rec.id, rec);
    for (const loc of TARGET_LOCALES) {
      const slug = rec.slug?.[loc];
      if (slug) slugIndex[loc].set(String(slug).toLowerCase(), rec.id);
    }
  }
  console.log(`DatoCMS: ${recordById.size} knowledge_base_record loaded.\n`);

  // Group provided metas by record.
  const groups = new Map(); // id -> { [locale]: { title, description } }
  const unmatched = [];
  for (const row of rows) {
    const id = slugIndex[row.locale].get(row.slug.toLowerCase());
    if (!id) {
      unmatched.push(`${row.locale} /${row.slug}`);
      continue;
    }
    const group = groups.get(id) || {};
    group[row.locale] = { title: row.metaTitle, description: row.metaDescription };
    groups.set(id, group);
  }

  // Build a per-record plan: per locale decide sheet / keep-existing / translate.
  const plans = [];
  for (const [id, provided] of groups.entries()) {
    const record = recordById.get(id);
    const existingT = record.meta_title || {};
    const existingD = record.meta_description || {};
    const plan = { id, record, provided, locales: {}, translate: [] };
    for (const loc of TARGET_LOCALES) {
      if (provided[loc]) {
        plan.locales[loc] = {
          source: 'sheet',
          title: provided[loc].title,
          description: provided[loc].description,
        };
      } else if ((existingT[loc] || '').trim() && (existingD[loc] || '').trim()) {
        plan.locales[loc] = { source: 'existing', title: existingT[loc], description: existingD[loc] };
      } else {
        plan.translate.push(loc);
      }
    }
    plans.push(plan);
  }

  const fromSheet = plans.reduce(
    (n, p) => n + Object.values(p.locales).filter((l) => l.source === 'sheet').length,
    0
  );
  const kept = plans.reduce(
    (n, p) => n + Object.values(p.locales).filter((l) => l.source === 'existing').length,
    0
  );
  const totalTranslate = plans.reduce((n, p) => n + p.translate.length, 0);
  const recNeedTx = plans.filter((p) => p.translate.length > 0).length;

  console.log('── Matching summary ─────────────────────────');
  console.log(`  Records matched:            ${groups.size}`);
  console.log(`  Rows unmatched (no record): ${unmatched.length}`);
  console.log(`  Locale values from sheet:   ${fromSheet}`);
  console.log(`  Locale values kept (existing, non-empty): ${kept}`);
  console.log(`  Locale values to translate: ${totalTranslate} (across ${recNeedTx} records)`);
  if (unmatched.length > 0) {
    console.log('\n  Unmatched rows (slug not found as knowledge_base_record):');
    for (const u of unmatched.slice(0, 60)) console.log(`    • ${u}`);
    if (unmatched.length > 60) console.log(`    … and ${unmatched.length - 60} more`);
  }

  if (!apply) {
    console.log('\nDry-run: no changes written. Set APPLY=true to apply + translate + publish.');
    return;
  }

  console.log('\n── Applying ─────────────────────────────────');
  let updated = 0;
  let published = 0;
  let leftDraft = 0;
  let failed = 0;

  for (const plan of plans) {
    const { id, record } = plan;

    if (plan.translate.length > 0) {
      // Source = the best already-filled locale (Dutch preferred).
      const sourceLoc =
        ['nl', 'en', 'de'].find((l) => plan.locales[l]) || TARGET_LOCALES[0];
      const src = plan.locales[sourceLoc];
      try {
        const translations = await translateMeta(
          { title: src.title, description: src.description },
          sourceLoc,
          plan.translate,
          openaiKey
        );
        for (const loc of plan.translate) {
          plan.locales[loc] = { source: 'translate', ...translations[loc] };
        }
      } catch (err) {
        console.error(`  ❌ ${record.slug?.nl || id}: translation failed (${err.message}); skipping.`);
        failed++;
        continue;
      }
    }

    // Merge into existing localized fields, preserving other locales (e.g. es).
    const metaTitle = { ...(record.meta_title || {}) };
    const metaDescription = { ...(record.meta_description || {}) };
    for (const loc of TARGET_LOCALES) {
      metaTitle[loc] = enforceEnglishGlossary(clamp(plan.locales[loc].title, 60));
      metaDescription[loc] = enforceEnglishGlossary(clamp(plan.locales[loc].description, 160));
    }

    try {
      const preStatus = record.meta?.status;
      await client.items.update(id, { meta_title: metaTitle, meta_description: metaDescription });
      updated++;
      const nlSlug = record.slug?.nl || id;
      if (publish && preStatus === 'published') {
        await client.items.publish(id);
        published++;
        console.log(`  ✅ ${nlSlug} — updated + published`);
      } else if (publish) {
        leftDraft++;
        console.log(`  📝 ${nlSlug} — updated (left as ${preStatus}; not published)`);
      } else {
        console.log(`  ✅ ${nlSlug} — updated (draft)`);
      }
    } catch (err) {
      console.error(`  ❌ ${id}: update failed (${err.message})`);
      failed++;
    }
  }

  console.log('\n── Done ─────────────────────────────────────');
  console.log(`  Records updated:   ${updated}`);
  console.log(`  Published live:    ${published}`);
  console.log(`  Left as draft:     ${leftDraft}`);
  console.log(`  Failed:            ${failed}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
