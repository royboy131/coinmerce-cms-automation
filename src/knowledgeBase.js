/**
 * Knowledge base publishing to DatoCMS (knowledge_base_record model).
 * @module knowledgeBase
 */

import { readFileSync } from 'fs';
import { buildTextBlockDast, slugFromTitle } from './dast.js';
import { DISCLAIMERS_BY_LOCALE } from './config.js';
import { DO_NOT_TRANSLATE_GLOSSARY, enforceEnglishGlossary } from './rewrite.js';

const KNOWLEDGE_BASE_RECORD_TYPE_ID = 'KFpXyLNqTf66t-qWTWL3hQ';

/**
 * Parses optional YAML-like frontmatter at the top of a markdown file.
 * Supports simple `key: "value"` or `key: value` lines between --- fences.
 * @param {string} raw
 * @returns {{ frontmatter: Record<string, string>, body: string }}
 */
export function parseKnowledgeBaseFrontmatter(raw) {
  const text = (raw || '').replace(/^\uFEFF/, '');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: text };
  }
  const frontmatter = {};
  for (const line of match[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf(':');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) frontmatter[key] = value;
  }
  return { frontmatter, body: match[2] };
}

/**
 * Converts a simple markdown pipe-table into bullet lines so DAST keeps the data.
 * @param {string} markdown
 * @returns {string}
 */
export function convertMarkdownTablesToLists(markdown) {
  const lines = (markdown || '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const next = lines[i + 1] || '';
    const isHeader =
      /^\|.+\|$/.test(line.trim()) && /^\|[\s:|-]+\|$/.test(next.trim());
    if (!isHeader) {
      if (line.trim().startsWith('|')) {
        i += 1;
        continue;
      }
      out.push(line);
      i += 1;
      continue;
    }

    const headers = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim());
    i += 2;
    while (i < lines.length && /^\|.+\|$/.test(lines[i].trim())) {
      const cells = lines[i]
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim());
      const label = cells[0] || 'Scenario';
      out.push(`**${label}**`);
      for (let c = 1; c < headers.length; c += 1) {
        const header = headers[c] || `Kolom ${c + 1}`;
        const value = cells[c] || '';
        if (value) out.push(`- ${header}: ${value}`);
      }
      out.push('');
      i += 1;
    }
  }
  return out.join('\n');
}

/**
 * Ensures the Coinmerce disclaimer is present at the end of the body.
 * @param {string} markdown
 * @param {string} [locale='nl']
 * @returns {string}
 */
export function ensureKnowledgeBaseDisclaimer(markdown, locale = 'nl') {
  const disclaimer = (DISCLAIMERS_BY_LOCALE[locale] || DISCLAIMERS_BY_LOCALE.nl || '').trim();
  if (!disclaimer) return markdown;
  const text = (markdown || '').trim();
  if (
    text.includes(disclaimer) ||
    /geen financieel advies|not financial advice|keine Finanzberatung/i.test(text.slice(-400))
  ) {
    return text;
  }
  return `${text}\n\n---\n\n${disclaimer}`;
}

/**
 * Preprocesses knowledge-base markdown for DAST conversion.
 * Strips title/frontmatter markers, converts tables to lists, normalizes lists.
 * @param {string} markdown
 * @returns {string}
 */
export function preprocessKnowledgeBaseMarkdown(markdown) {
  let text = (markdown || '').trim();
  const parsed = parseKnowledgeBaseFrontmatter(text);
  text = parsed.body.trim();
  text = text.replace(/^#\s+.+\n+/, '');
  text = text.replace(/^---\s*$/gm, '\n');
  text = text.replace(/^>\s?/gm, '');
  text = convertMarkdownTablesToLists(text);
  text = text.replace(/^\d+\.\s+/gm, '- ');
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
  return text.trim();
}

/**
 * Converts markdown body text to a DatoCMS structured_text DAST value.
 * @param {string} markdown
 * @returns {{ schema: 'dast', document: object }}
 */
export function markdownToKnowledgeBaseDast(markdown) {
  const body = preprocessKnowledgeBaseMarkdown(markdown);
  return buildTextBlockDast(body);
}

/**
 * Word-safe truncation with an ellipsis (used for the SEO meta title fallback).
 * @param {string} text - Source text.
 * @param {number} maxLen - Maximum length including the ellipsis.
 * @returns {string} The clamped text.
 */
function clampWords(text, maxLen) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.5 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Derives an SEO meta description from the body when the author did not supply
 * one: takes the first real paragraph, strips markdown, and clamps to ~155 chars.
 * @param {string} bodyMarkdown - Raw article markdown (frontmatter allowed).
 * @param {number} [maxLen=155] - Maximum length of the description.
 * @returns {string} A plain-text meta description (may be empty).
 */
export function buildKnowledgeBaseMetaDescription(bodyMarkdown, maxLen = 155) {
  const { body } = parseKnowledgeBaseFrontmatter(bodyMarkdown || '');
  const firstParagraph =
    body
      .replace(/^#.*$/gm, '') // headings
      .replace(/^>\s?/gm, '') // blockquotes
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links → text
      .replace(/[*_`]/g, '') // bold/italic/code markers
      .replace(/^\s*[-*]\s+/gm, '') // bullet markers
      .replace(/\r/g, '')
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .find(Boolean) || '';
  return clampWords(firstParagraph, maxLen);
}

/**
 * Splits a markdown body into translation-sized chunks without breaking apart
 * paragraphs, bullet lists, or headings. Blocks (separated by blank lines) are
 * grouped up to a character budget so each OpenAI call stays well under the
 * model's output-token limit, which prevents truncated/invalid responses on
 * very long articles.
 * @param {string} markdown - Body markdown to split.
 * @param {number} [maxChars=6000] - Soft maximum characters per chunk.
 * @returns {string[]} Ordered chunks that rejoin (with blank lines) to the original.
 */
export function splitMarkdownIntoChunks(markdown, maxChars = 6000) {
  const blocks = (markdown || '').split(/\n{2,}/);
  const chunks = [];
  let current = '';
  for (const block of blocks) {
    if (!current) {
      current = block;
      continue;
    }
    if (current.length + 2 + block.length > maxChars) {
      chunks.push(current);
      current = block;
    } else {
      current += `\n\n${block}`;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

/**
 * Translates a single markdown fragment to the target language as plain text.
 * Using plain text (instead of a JSON envelope) avoids JSON truncation on long
 * inputs and keeps markdown escaping simple.
 * @param {string} chunk - Markdown fragment to translate.
 * @param {string} langName - Human-readable language name (e.g. "German").
 * @param {'en'|'de'} targetLocale - Target locale code.
 * @param {string} apiKey - OpenAI API key.
 * @returns {Promise<string>} The translated markdown fragment.
 */
async function translateMarkdownChunk(chunk, langName, targetLocale, apiKey) {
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
          content: `You translate a fragment of a Coinmerce knowledge base article from Dutch to ${langName} (${targetLocale}). Translate the meaning naturally. Preserve the markdown EXACTLY: ## / ### headings, **bold** labels, "- " bullet lists (one item per line), blank lines between blocks, and --- separators. Keep euro amounts (e.g. €0,19) and token tickers (XLM, BTC, USDC) unchanged. Do not add, remove, summarize, or explain anything. Output ONLY the translated markdown fragment with no extra commentary and no surrounding code fences. ${DO_NOT_TRANSLATE_GLOSSARY}`,
        },
        { role: 'user', content: chunk },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI translation failed ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'length') {
    throw new Error('OpenAI translation truncated (finish_reason=length); chunk too large');
  }
  return (choice?.message?.content || '').trim();
}

/**
 * Translates the article's title and SEO meta fields in one small call.
 * @param {{ title: string, category: string, metaTitle?: string, metaDescription?: string }} source
 * @param {string} langName - Human-readable language name.
 * @param {'en'|'de'} targetLocale - Target locale code.
 * @param {string} apiKey - OpenAI API key.
 * @returns {Promise<{ title: string, metaTitle: string, metaDescription: string }>}
 */
async function translateKnowledgeBaseMeta(source, langName, targetLocale, apiKey) {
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
      max_tokens: 800,
      messages: [
        {
          role: 'system',
          content: `Translate these Coinmerce knowledge base fields from Dutch to ${langName} (${targetLocale}). Translate the title. Translate the SEO metaTitle (keep it under 60 characters) and metaDescription (keep it under 155 characters), natural and search-friendly. Keep token tickers (XLM, BTC) unchanged. ${DO_NOT_TRANSLATE_GLOSSARY} Return JSON: { "title": "...", "metaTitle": "...", "metaDescription": "..." }`,
        },
        {
          role: 'user',
          content: `Title (nl): ${source.title}\nCategory: ${source.category}\nmetaTitle (nl): ${
            source.metaTitle || ''
          }\nmetaDescription (nl): ${source.metaDescription || ''}`,
        },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI meta translation failed ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
  return {
    title: (parsed.title || '').trim(),
    metaTitle: (parsed.metaTitle || '').trim(),
    metaDescription: (parsed.metaDescription || '').trim(),
  };
}

/**
 * Translates one locale via OpenAI. The body is translated in chunks so very
 * long KB articles cannot exceed the model's output-token limit (which used to
 * yield truncated, invalid JSON). Title and SEO meta are translated separately.
 * @param {{ title: string, bodyMarkdown: string, category: string, metaTitle?: string, metaDescription?: string }} source
 * @param {'en'|'de'} targetLocale
 * @param {string} apiKey
 * @returns {Promise<{ title: string, bodyMarkdown: string, category: string, metaTitle: string, metaDescription: string }>}
 */
async function translateKnowledgeBaseToLocale(source, targetLocale, apiKey) {
  const langName = targetLocale === 'de' ? 'German' : 'English';

  const meta = await translateKnowledgeBaseMeta(source, langName, targetLocale, apiKey);

  const chunks = splitMarkdownIntoChunks(source.bodyMarkdown || '');
  const translatedChunks = [];
  for (const chunk of chunks) {
    // Sequential to keep a stable, ordered result and avoid rate spikes.
    // eslint-disable-next-line no-await-in-loop
    translatedChunks.push(await translateMarkdownChunk(chunk, langName, targetLocale, apiKey));
  }
  const translatedBody = translatedChunks.join('\n\n');

  const bodyMarkdown = ensureKnowledgeBaseDisclaimer(
    enforceEnglishGlossary(translatedBody || source.bodyMarkdown),
    targetLocale
  );
  const title = enforceEnglishGlossary(meta.title || source.title);
  return {
    title,
    bodyMarkdown,
    category: source.category,
    metaTitle: enforceEnglishGlossary(meta.metaTitle || clampWords(title, 60)),
    metaDescription: enforceEnglishGlossary(
      meta.metaDescription || buildKnowledgeBaseMetaDescription(bodyMarkdown)
    ),
  };
}

/**
 * Translates knowledge-base fields to en and de using OpenAI. The Dutch source's
 * meta title/description (authored, or derived from title/body) are resolved
 * first and then translated per locale.
 * @param {{ title: string, bodyMarkdown: string, category: string, metaTitle?: string, metaDescription?: string }} source
 * @param {string} apiKey
 * @returns {Promise<Record<string, { title: string, bodyMarkdown: string, category: string, metaTitle: string, metaDescription: string }>>}
 */
export async function translateKnowledgeBaseLocales(source, apiKey) {
  const nlBody = ensureKnowledgeBaseDisclaimer(source.bodyMarkdown, 'nl');
  const nlMetaTitle = (source.metaTitle || '').trim() || clampWords(source.title || '', 60);
  const nlMetaDescription =
    (source.metaDescription || '').trim() || buildKnowledgeBaseMetaDescription(source.bodyMarkdown || '');
  const nl = {
    ...source,
    bodyMarkdown: nlBody,
    metaTitle: nlMetaTitle,
    metaDescription: nlMetaDescription,
  };
  const [en, de] = await Promise.all([
    translateKnowledgeBaseToLocale(nl, 'en', apiKey),
    translateKnowledgeBaseToLocale(nl, 'de', apiKey),
  ]);
  return { nl, en, de };
}

/**
 * Publishes a knowledge base record to DatoCMS.
 *
 * `meta_title` and `meta_description` are localized fields, so a value is written
 * per locale from each locale's `metaTitle`/`metaDescription`. When those are
 * missing they fall back to that locale's title and a description derived from
 * its body.
 *
 * @param {object} client - DatoCMS CMA client.
 * @param {{ locales: Record<string, { title: string, bodyMarkdown: string, category: string, metaTitle?: string, metaDescription?: string }>, canonicalEnabled?: boolean }} payload
 * @param {{ createAsDraft?: boolean }} [options]
 * @returns {Promise<{ id: string }>}
 */
export async function publishKnowledgeBaseRecord(client, payload, options = {}) {
  const { createAsDraft = true } = options;
  const locales = Object.keys(payload.locales);
  const label = {};
  const slug = {};
  const category = {};
  const content = {};
  const metaTitle = {};
  const metaDescription = {};

  for (const loc of locales) {
    const data = payload.locales[loc];
    label[loc] = data.title;
    slug[loc] = slugFromTitle(data.title);
    category[loc] = data.category;
    content[loc] = markdownToKnowledgeBaseDast(
      ensureKnowledgeBaseDisclaimer(data.bodyMarkdown, loc)
    );

    // Per-locale SEO meta: use the (translated) meta when present, otherwise
    // derive from this locale's own title/body so every locale is filled in.
    const mt = enforceEnglishGlossary(
      (data.metaTitle || '').trim() || clampWords(data.title || '', 60)
    );
    const md = enforceEnglishGlossary(
      (data.metaDescription || '').trim() || buildKnowledgeBaseMetaDescription(data.bodyMarkdown || '')
    );
    if (mt) metaTitle[loc] = mt;
    if (md) metaDescription[loc] = md;
  }

  const createPayload = {
    item_type: { type: 'item_type', id: KNOWLEDGE_BASE_RECORD_TYPE_ID },
    label,
    slug,
    category,
    content,
    canonical_enabled: payload.canonicalEnabled ?? false,
  };
  if (Object.keys(metaTitle).length > 0) createPayload.meta_title = metaTitle;
  if (Object.keys(metaDescription).length > 0) createPayload.meta_description = metaDescription;

  const item = await client.items.create(createPayload);

  if (!createAsDraft && item.meta?.status !== 'published') {
    await client.items.publish(item.id);
  }

  return { id: item.id };
}

/**
 * Loads a markdown knowledge-base file and extracts title, body, and optional meta.
 * @param {string} filePath
 * @returns {{ title: string, bodyMarkdown: string, category: string, metaTitle?: string, metaDescription?: string }}
 */
export function loadKnowledgeBaseMarkdown(filePath) {
  const raw = readFileSync(filePath, 'utf-8');
  const { frontmatter, body } = parseKnowledgeBaseFrontmatter(raw);
  const titleMatch = body.match(/^#\s+(.+)$/m);
  const title = (titleMatch?.[1] || frontmatter.meta_title || 'Knowledge base article').trim();
  return {
    title,
    bodyMarkdown: body,
    category: frontmatter.category || 'Crypto',
    metaTitle: frontmatter.meta_title,
    metaDescription: frontmatter.meta_description,
  };
}

export { KNOWLEDGE_BASE_RECORD_TYPE_ID };
