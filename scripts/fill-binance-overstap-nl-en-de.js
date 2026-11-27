/**
 * Fill nl/en/de locales on the Binance overstap FR/ES KB drafts.
 * Keeps existing fr/es content; does NOT publish.
 *
 * Usage:
 *   node --env-file=.env scripts/fill-binance-overstap-nl-en-de.js
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient } from '@datocms/cma-client-node';
import {
  parseKnowledgeBaseFrontmatter,
  splitMarkdownIntoChunks,
  markdownToKnowledgeBaseDast,
  ensureKnowledgeBaseDisclaimer,
} from '../src/knowledgeBase.js';
import { DO_NOT_TRANSLATE_GLOSSARY, enforceEnglishGlossary } from '../src/rewrite.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const REPORT_PATH = resolve(ROOT, 'output/publish-kb-binance-overstap-fr-es.json');
const CACHE_DIR = resolve(ROOT, 'output/binance-overstap-translations');

const LANG_NAMES = {
  nl: 'Dutch',
  en: 'English',
  de: 'German',
};

const SOURCE_LANG = {
  fr: 'French',
  es: 'Spanish',
};

async function openaiJson(apiKey, system, user, maxTokens = 1200) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.KB_TRANSLATE_MODEL || 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return JSON.parse(data.choices?.[0]?.message?.content || '{}');
}

async function translateChunk(apiKey, chunk, sourceLang, targetLocale) {
  const langName = LANG_NAMES[targetLocale];
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.KB_TRANSLATE_MODEL || 'gpt-4o-mini',
      temperature: 0.3,
      max_tokens: 8000,
      messages: [
        {
          role: 'system',
          content: `You translate a fragment of a Coinmerce knowledge base article from ${sourceLang} to ${langName} (${targetLocale}). Translate naturally for Coinmerce readers. Preserve markdown EXACTLY: # / ## / ### headings, **bold**, numbered lists, "- " bullets, blank lines, --- separators. Keep amounts (0,025%, 10 USDC, €) and tickers (BTC, USDC) unchanged. Keep country-specific facts (France/Spain/MiCA dates) accurate — do not change dates or numbers. Keep compliance placeholders like [Mention…] / [Numéro…] / [Mention a validar…] intact (you may translate the surrounding words but keep the bracket tags). Output ONLY the translated markdown, no commentary, no code fences. ${DO_NOT_TRANSLATE_GLOSSARY}`,
        },
        { role: 'user', content: chunk },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI chunk ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'length') {
    throw new Error('Translation truncated (finish_reason=length)');
  }
  return (choice?.message?.content || '').trim();
}

async function translateArticle(apiKey, source, sourceLocale, targetLocale) {
  const sourceLang = SOURCE_LANG[sourceLocale];
  const langName = LANG_NAMES[targetLocale];
  const meta = await openaiJson(
    apiKey,
    `You are a professional translator. Translate from ${sourceLang} into ${langName} (${targetLocale}) ONLY. The output MUST be fully in ${langName}, never leave the title in ${sourceLang}. Keep metaTitle under 60 characters and metaDescription under 155 characters, natural and search-friendly. Keep country names and facts accurate. ${DO_NOT_TRANSLATE_GLOSSARY} Return JSON: { "title": "...", "metaTitle": "...", "metaDescription": "..." }`,
    `Source language: ${sourceLang}\nTarget language: ${langName}\n\nTitle: ${source.title}\nmetaTitle: ${source.metaTitle || ''}\nmetaDescription: ${source.metaDescription || ''}`
  );

  let title = enforceEnglishGlossary((meta.title || '').trim());
  if (!title || title === source.title) {
    const retry = await openaiJson(
      apiKey,
      `Translate this title from ${sourceLang} to ${langName}. Reply JSON only: { "title": "..." }`,
      source.title
    );
    title = enforceEnglishGlossary((retry.title || source.title).trim());
  }

  const chunks = splitMarkdownIntoChunks(source.bodyMarkdown || '');
  const translatedChunks = [];
  for (const chunk of chunks) {
    // Sequential for stable order / rate limits
    // eslint-disable-next-line no-await-in-loop
    translatedChunks.push(await translateChunk(apiKey, chunk, sourceLang, targetLocale));
  }
  let bodyMarkdown = enforceEnglishGlossary(translatedChunks.join('\n\n'));
  bodyMarkdown = ensureKnowledgeBaseDisclaimer(bodyMarkdown, targetLocale);

  return {
    title,
    metaTitle: enforceEnglishGlossary((meta.metaTitle || title).trim()).slice(0, 60),
    metaDescription: enforceEnglishGlossary(
      (meta.metaDescription || source.metaDescription || '').trim()
    ).slice(0, 160),
    bodyMarkdown,
    category: 'Crypto',
    slug: source.slug,
  };
}

function loadSourceMarkdown(filePath) {
  const raw = readFileSync(filePath, 'utf-8');
  const { frontmatter, body } = parseKnowledgeBaseFrontmatter(raw);
  const titleMatch = body.match(/^#\s+(.+)$/m);
  return {
    title: (titleMatch?.[1] || frontmatter.meta_title || '').trim(),
    bodyMarkdown: body.trim(),
    metaTitle: frontmatter.meta_title || '',
    metaDescription: frontmatter.meta_description || '',
    slug: frontmatter.slug || '',
    locale: frontmatter.locale || '',
  };
}

async function main() {
  const apiKey = process.env.OPENAI_API_KEY;
  const token = process.env.DATOCMS_API_TOKEN;
  if (!apiKey) {
    console.error('Missing OPENAI_API_KEY');
    process.exit(1);
  }
  if (!token) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }
  if (!existsSync(REPORT_PATH)) {
    console.error('Missing report:', REPORT_PATH);
    process.exit(1);
  }

  const report = JSON.parse(readFileSync(REPORT_PATH, 'utf-8'));
  const client = buildClient({ apiToken: token });
  const results = [];
  mkdirSync(CACHE_DIR, { recursive: true });

  for (const row of report) {
    console.log(`\n=== ${row.locale} / ${row.slug} (${row.id}) ===`);
    const source = loadSourceMarkdown(row.markdown);
    const translations = {};
    for (const target of ['nl', 'en', 'de']) {
      const cachePath = resolve(CACHE_DIR, `${row.id}-${target}.json`);
      if (existsSync(cachePath)) {
        console.log(`  Using cache → ${target}`);
        translations[target] = JSON.parse(readFileSync(cachePath, 'utf-8'));
      } else {
        console.log(`  Translating → ${target}…`);
        // eslint-disable-next-line no-await-in-loop
        translations[target] = await translateArticle(apiKey, source, row.locale, target);
        writeFileSync(cachePath, JSON.stringify(translations[target], null, 2), 'utf-8');
      }
      console.log(`    ${translations[target].title.slice(0, 70)}`);
    }

    // eslint-disable-next-line no-await-in-loop
    const item = await client.items.find(row.id);

    // When adding locales, DatoCMS requires EVERY localized field to receive
    // the new locale keys in the same update (null is OK for empty ones).
    const localizedFields = [
      'label',
      'slug',
      'category',
      'content',
      'meta_title',
      'meta_description',
      'canonical_url',
    ];
    const update = {};
    for (const field of localizedFields) {
      update[field] = {
        ...(item[field] && typeof item[field] === 'object' ? item[field] : {}),
      };
    }

    for (const [loc, data] of Object.entries(translations)) {
      update.label[loc] = data.title;
      update.slug[loc] = data.slug;
      update.category[loc] = data.category;
      update.content[loc] = markdownToKnowledgeBaseDast(data.bodyMarkdown);
      update.meta_title[loc] = data.metaTitle;
      update.meta_description[loc] = data.metaDescription;
      if (!(loc in update.canonical_url) || update.canonical_url[loc] === undefined) {
        update.canonical_url[loc] = null;
      }
    }

    // eslint-disable-next-line no-await-in-loop
    const updated = await client.items.update(row.id, update);
    console.log(`  Updated draft ${updated.id} status=${updated.meta?.status}`);
    results.push({
      id: row.id,
      slug: row.slug,
      sourceLocale: row.locale,
      filled: ['nl', 'en', 'de'],
      status: updated.meta?.status,
      titles: {
        nl: translations.nl.title,
        en: translations.en.title,
        de: translations.de.title,
      },
    });
  }

  const outPath = resolve(ROOT, 'output/fill-kb-binance-overstap-nl-en-de.json');
  writeFileSync(outPath, JSON.stringify(results, null, 2), 'utf-8');
  console.log('\nDone. Still drafts (not published).');
  console.log('Report:', outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
