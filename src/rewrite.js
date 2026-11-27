/**
 * Content rewrite in Coinmerce brand voice.
 * Uses OpenAI when OPENAI_API_KEY is set; otherwise fallback (title + description + link).
 * Publishes content in nl, en, and de when configured via CONTENT_LOCALES.
 *
 * Multilingual rewrite is done per locale (EN first, then NL/DE translation) so large
 * JSON payloads no longer truncate mid-string and collapse to English-only fallback.
 * @module rewrite
 */

import { loadConfig } from './config.js';
import { truncateTitle } from './dast.js';

const COINMERCE_VOICE = `Brand voice for Coinmerce, a crypto platform:
- Sage: clear, educational; help people understand crypto so they can make better decisions.
- Outlaw: accessible, not for insiders only; crypto for everyone, no hype.
- Best Friend: supportive, honest, light humor when fitting; empowering, not creating dependency.
- Tone: calm, measured, and approachable; short sentences, no jargon without explanation.
- Do not promise returns or encourage speculation. Be honest and fair—no clickbait.

Tone & intensity (CRITICAL):
- Keep the framing calm and factual. Avoid sensational, thriller-style, or alarmist language.
- Do not use dramatic words such as epidemic, crisis, devastating, shocking, panic, bloodbath, chaos, nightmare, meltdown, kill switch (unless quoting a product name briefly and neutrally).
- Prefer neutral wording: "reported", "according to", "investors are watching", "the update means…".
- Titles must be informative and calm — never clickbait or emotionally loaded.
- Capitalization (CRITICAL): use sentence case for the title and all ## headings. Capitalize only the first word (and the first word after a colon), plus proper nouns and tickers (Bitcoin, Ethereum, SEC, ETF, BTC). Never Title Case / never capitalize every word. Wrong: "Democrats Gain Control Of Congress". Right: "Democrats gain control of Congress".
- Stay focused on crypto: markets, assets, regulation, exchanges, blockchain, and what it means for crypto investors. Soft-pedal or skip non-crypto side drama.
- Framing: when the source allows, emphasize constructive angles (clarity, adoption, product progress, what investors can learn). Stay factual — never invent positive outcomes — but avoid doom-heavy wording when a neutral or constructive framing fits.

News desk rules (CRITICAL):
- You are Coinmerce's editorial team reporting on external news. Never write as if Coinmerce hosts webinars, events, podcasts, or live sessions.
- Do not use "we", "our webinar", "join us", "in this week's webinar", or similar unless Coinmerce is explicitly the organizer (it never is for sourced articles).
- If the source mentions a webinar, video, or third-party event, report it in third person (e.g. "Analysts discussed…", "In a recent webinar, experts noted…").
- Focus on the market news and facts relevant to crypto investors—not on promoting attendance to external events.

Factual accuracy (CRITICAL — never invent data):
- ONLY use facts, figures, prices, percentages, dates, and named entities that appear in the provided source title/description (or explicit source body).
- NEVER invent or "fill in" market prices (e.g. Bitcoin at $26,000), volumes, market caps, or timelines that are not in the source.
- If the source is thin, write a shorter article based only on what is given. Prefer qualitative wording ("Bitcoin remained volatile") over fabricated numbers.
- Outdated training knowledge is not a source — do not reuse memorized historical prices.`;

/**
 * Crypto/finance terms that stay in English across every locale (nl, de).
 * These are established loanwords in Dutch and German crypto writing; translating
 * them ("berenmarkt", "Bärenmarkt", "bullenmarkt", "Bullenmarkt") reads as
 * unnatural. Extend this list as new terms surface.
 * @type {string[]}
 */
export const KEEP_ENGLISH_TERMS = ['bear market', 'bull market', 'bullish', 'bearish'];

/**
 * Instruction block telling the translator to leave the glossary terms in
 * English. Injected into every translation prompt (news + knowledge base).
 * @type {string}
 */
export const DO_NOT_TRANSLATE_GLOSSARY = `GLOSSARY — keep these crypto/finance terms in English exactly, do NOT translate them: ${KEEP_ENGLISH_TERMS.join(
  ', '
)}. Examples: "bear market" stays "bear market" (never "berenmarkt" / "Bärenmarkt"); "bull market" stays "bull market" (never "bullenmarkt" / "Bullenmarkt"). If the source already uses a translated form, replace it with the English term.`;

/**
 * Deterministic safety net for the glossary: even if the model ignores the
 * prompt instruction, replace common translated forms of the glossary terms
 * back to their English equivalent. The compound must end in "markt" so we only
 * touch finance compounds ("berenmarkt", "Bärenmarkt"), never the plain animal.
 * @type {{ pattern: RegExp, en: string }[]}
 */
const GLOSSARY_REPLACEMENTS = [
  { pattern: /\bb[eä]ren-?markt\b/gi, en: 'bear market' },
  { pattern: /\bbullen-?markt\b/gi, en: 'bull market' },
];

/**
 * Replaces translated forms of glossary terms with their English equivalent,
 * preserving leading capitalization (e.g. sentence start "Berenmarkt" →
 * "Bear market").
 * @param {string} text - Any localized title or body text.
 * @returns {string} Text with glossary terms normalized to English.
 */
export function enforceEnglishGlossary(text) {
  if (!text) return text;
  let out = String(text);
  for (const { pattern, en } of GLOSSARY_REPLACEMENTS) {
    out = out.replace(pattern, (match, offset, full) => {
      // Capitalize only at a real sentence start. German nouns are always
      // capitalized ("Bärenmarkt") even mid-sentence, so matching on the term's
      // own casing would wrongly yield "Bear market" there; instead we look at
      // the preceding character.
      const before = full.slice(0, offset).replace(/[ \t]+$/, '');
      const atSentenceStart = before === '' || /[.!?:]$/.test(before) || /\n$/.test(before);
      return atSentenceStart ? en.charAt(0).toUpperCase() + en.slice(1) : en;
    });
  }
  return out;
}

const BODY_STRUCTURE_BASE = `For the body (1000–2000 characters), use this structure (markdown-style):
- Opening paragraph (no heading)
- 2–3 section headings using ## only. Do not use ### or #.
- ## headings in sentence case (first word only), e.g. "## What happened" not "## What Happened" / "## Election Outcomes".
- Use **bold** sparingly for key terms or figures
- Optional bullet list: lines starting with "- " with no blank lines between items
- End with a clear CTA to read the full article at the source
Do not repeat the title in the body. Do not add "Read more" / "Lees meer" as a separate line.`;

/** English-only body structure — avoids Dutch/German heading examples leaking into EN. */
const BODY_STRUCTURE_EN = `${BODY_STRUCTURE_BASE}
- ALL ## headings MUST be English (e.g. ## What happened, ## What does this mean for investors).
- Never use Dutch or German headings such as "Wat gebeurde er" or "Was ist passiert".
- Title in sentence case: "Democrats gain control of Congress: implications for crypto".`;

/**
 * Preferred casing for common proper nouns / tickers after sentence-case normalization.
 * Longer phrases first so multi-word forms win over single tokens.
 * @type {string[]}
 */
const SENTENCE_CASE_PROPER_NOUNS = [
  'White House',
  'Associated Press',
  'CLARITY Act',
  'Clarity Act',
  'Layer 2',
  'Bitcoin',
  'Ethereum',
  'Solana',
  'Cardano',
  'Avalanche',
  'Polygon',
  'Litecoin',
  'Dogecoin',
  'Ripple',
  'Tether',
  'Binance',
  'Coinbase',
  'Coinmerce',
  'Cointelegraph',
  'Decrypt',
  'Polymarket',
  'Democrats',
  'Republicans',
  'Congress',
  'Senate',
  'Trump',
  'DeFi',
  'Web3',
  '1inch',
  'SEC',
  'CFTC',
  'ETF',
  'BTC',
  'ETH',
  'SOL',
  'XRP',
  'ADA',
  'AVAX',
  'USDT',
  'USDC',
  'NFT',
  'DAO',
  'FBI',
  'AI',
  'US',
  'EU',
  'UK',
];

/**
 * Escapes a string for safe use inside a RegExp.
 * @param {string} value
 * @returns {string}
 */
function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Heuristic: most significant words start with an uppercase letter (Title Case).
 * @param {string} text
 * @returns {boolean}
 */
export function looksLikeTitleCase(text) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter((w) => /[\p{L}]{2,}/u.test(w));
  if (words.length < 2) return false;
  const capped = words.filter((w) => /^\p{Lu}/u.test(w));
  return capped.length / words.length >= 0.55;
}

/**
 * Converts Title Case titles/headings to sentence case.
 * Capitalizes the first letter (and after : / . / ! / ?) and restores known proper nouns.
 * For German (`de`), only rewrites when the text clearly looks like Title Case,
 * so legitimate German noun capitalization is preserved.
 * @param {string} text - Title or ## heading text (no leading ##).
 * @param {string} [locale='en'] - Locale of the text.
 * @returns {string}
 */
export function enforceSentenceCase(text, locale = 'en') {
  if (!text) return text;
  const trimmed = String(text).trim();
  if (!trimmed) return trimmed;
  if (locale === 'de' && !looksLikeTitleCase(trimmed)) {
    return trimmed;
  }

  let out = trimmed.toLowerCase();
  out = out.replace(/(^|[.!?…]\s*|:\s*|—\s*|–\s*)(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());

  const proper = [...SENTENCE_CASE_PROPER_NOUNS].sort((a, b) => b.length - a.length);
  for (const term of proper) {
    const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, 'gi');
    out = out.replace(re, term);
  }
  return out;
}

/**
 * Applies sentence case to every ## heading line in a markdown body.
 * @param {string} body
 * @param {string} [locale='en']
 * @returns {string}
 */
export function enforceSentenceCaseHeadings(body, locale = 'en') {
  if (!body) return body;
  return String(body).replace(/^##\s+(.+)$/gm, (_, heading) => `## ${enforceSentenceCase(heading, locale)}`);
}

/**
 * Canonical section headings by meaning key and locale.
 * Used to remap cross-locale heading leaks after LLM rewrite/translate.
 * @type {Record<string, { en: string, nl: string, de: string }>}
 */
const SECTION_HEADINGS = {
  what_happened: {
    en: 'What happened',
    nl: 'Wat gebeurde er',
    de: 'Was ist passiert',
  },
  for_investors: {
    en: 'What does this mean for investors',
    nl: 'Wat betekent dit voor investeerders',
    de: 'Was bedeutet das für Investoren',
  },
};

/**
 * Extra heading aliases the model sometimes invents (normalized → meaning key).
 * @type {Record<string, string>}
 */
const SECTION_HEADING_ALIASES = {
  'what happened?': 'what_happened',
  'wat is er gebeurd': 'what_happened',
  'wat is er gebeurd?': 'what_happened',
  'what does this mean': 'for_investors',
  'what this means for investors': 'for_investors',
  'wat betekent dit': 'for_investors',
  'wat betekent dit voor beleggers': 'for_investors',
  'was bedeutet das': 'for_investors',
  'was bedeutet das für anleger': 'for_investors',
};

/**
 * Normalizes a heading for lookup (trim, collapse space, strip trailing ?, lower-case).
 * @param {string} text
 * @returns {string}
 */
function normalizeHeadingKey(text) {
  return String(text || '')
    .trim()
    .replace(/\?+$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** @type {Map<string, string> | null} */
let headingLookupCache = null;

/**
 * Builds a map from normalized heading text → SECTION_HEADINGS key.
 * @returns {Map<string, string>}
 */
function getHeadingLookup() {
  if (headingLookupCache) return headingLookupCache;
  const lookup = new Map();
  for (const [key, byLocale] of Object.entries(SECTION_HEADINGS)) {
    for (const phrase of Object.values(byLocale)) {
      lookup.set(normalizeHeadingKey(phrase), key);
      lookup.set(normalizeHeadingKey(`${phrase}?`), key);
    }
  }
  for (const [alias, key] of Object.entries(SECTION_HEADING_ALIASES)) {
    lookup.set(normalizeHeadingKey(alias), key);
  }
  headingLookupCache = lookup;
  return lookup;
}

/**
 * Remaps known ## section headings to the correct language for the locale.
 * Fixes the common leak where English bodies keep Dutch "Wat gebeurde er".
 * Unknown headings are left unchanged.
 * @param {string} body - Markdown body text.
 * @param {string} locale - Target locale (`en`, `nl`, `de`, …).
 * @returns {string} Body with locale-correct known headings.
 */
export function enforceLocaleHeadings(body, locale) {
  if (!body) return body;
  const target =
    locale === 'nl' || locale === 'de' ? locale : 'en';
  const lookup = getHeadingLookup();
  return String(body).replace(/^##\s+(.+)$/gm, (full, headingText) => {
    const key = lookup.get(normalizeHeadingKey(headingText));
    if (!key) return full;
    const canonical = SECTION_HEADINGS[key]?.[target];
    if (!canonical) return full;
    return `## ${canonical}`;
  });
}

/**
 * Builds preview text (~160 chars) from body.
 * @param {string} bodyText
 * @returns {string}
 */
function buildPreviewText(bodyText) {
  const previewText = (bodyText || '').slice(0, 160).trim();
  const last = previewText.slice(-1);
  const addEllipsis =
    (bodyText || '').length > 160 && last !== '.' && last !== '!' && last !== '?';
  return addEllipsis ? `${previewText}…` : previewText;
}

/**
 * Appends locale disclaimer to body text.
 * @param {string} bodyText
 * @param {string} locale
 * @param {Record<string, string>} disclaimersByLocale
 * @returns {string}
 */
function appendDisclaimer(bodyText, locale, disclaimersByLocale) {
  const disclaimer = (disclaimersByLocale[locale] || '').trim();
  if (!disclaimer) return bodyText;
  let out = (bodyText || '').trimEnd();
  if (!out.endsWith('.')) out += '.';
  return `${out}\n\n${disclaimer}`;
}

/**
 * Normalizes one locale entry from the LLM.
 * @param {{ title?: string, body?: string }} raw
 * @param {string} locale
 * @param {{ titleMaxLength: number, disclaimersByLocale: Record<string, string> }} config
 * @returns {{ title: string, bodyText: string, previewText: string }}
 */
function normalizeLocaleContent(raw, locale, config) {
  let title =
    enforceSentenceCase(enforceEnglishGlossary((raw?.title || '').trim()) || 'News', locale) ||
    'News';
  if (title.length > config.titleMaxLength) {
    title = truncateTitle(title, config.titleMaxLength);
  }
  const body = enforceSentenceCaseHeadings(
    enforceLocaleHeadings(enforceEnglishGlossary((raw?.body || '').trim()), locale),
    locale
  );
  const bodyText = appendDisclaimer(body, locale, config.disclaimersByLocale);
  return {
    title,
    bodyText,
    previewText: buildPreviewText(bodyText),
  };
}

/**
 * Parses rewrite JSON from an OpenAI response (single locale or multi).
 * @param {string} content
 * @returns {Record<string, unknown>}
 */
function parseRewriteJson(content) {
  const trimmed = (content || '').trim();
  const attempts = [
    trimmed,
    trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, ''),
  ];
  const objectMatch = trimmed.match(/\{[\s\S]*\}/);
  if (objectMatch) attempts.push(objectMatch[0]);

  let lastError;
  for (const candidate of attempts) {
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    `OpenAI returned invalid JSON for rewrite${lastError ? `: ${lastError.message}` : ''}`
  );
}

/**
 * Returns true when all configured locales have non-empty title and body.
 * @param {Record<string, { title?: string, body?: string }>} parsed
 * @param {string[]} locales
 * @returns {boolean}
 */
function hasCompleteLocales(parsed, locales) {
  return locales.every((locale) => {
    const entry = parsed[locale];
    return Boolean(entry?.title?.trim() && entry?.body?.trim());
  });
}

/**
 * Calls OpenAI chat completions with JSON object response.
 * @param {string} apiKey
 * @param {{ role: string, content: string }[]} messages
 * @param {{ maxTokens?: number, temperature?: number }} [options]
 * @returns {Promise<object>}
 */
async function openAiJson(apiKey, messages, options = {}) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.REWRITE_MODEL || 'gpt-4o-mini',
      messages,
      max_tokens: options.maxTokens ?? 2500,
      temperature: options.temperature ?? 0.5,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI API error ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('OpenAI returned no content');
  }
  return parseRewriteJson(content);
}

/**
 * Writes the English article first (single-locale JSON — avoids huge multilang payloads).
 * @param {import('./types.js').MessariArticle} article
 * @param {string} apiKey
 * @returns {Promise<{ title: string, body: string }>}
 */
async function rewriteEnglishArticle(article, apiKey) {
  const sourceBody = (article.sourceBody || article.description || '').trim();
  const sourceExcerpt =
    sourceBody.length > 4500 ? `${sourceBody.slice(0, 4500).trim()}…` : sourceBody || 'No source body.';

  const userMessage = `Original title: ${article.title}
Source: ${article.source?.sourceName || 'Unknown'}
URL: ${article.url}
Assets: ${(article.assets || []).map((a) => a.symbol || a.name).join(', ') || 'N/A'}

SOURCE ARTICLE TEXT (only factual source — do not invent prices or facts beyond this):
${sourceExcerpt}

Write the English (en) Coinmerce news article based ONLY on the source text above.
Return JSON only: { "title": "...", "body": "..." }
Title max 75 characters. ${BODY_STRUCTURE_EN}`;

  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const parsed = await openAiJson(
        apiKey,
        [
          { role: 'system', content: `${COINMERCE_VOICE}\n\nOutput valid JSON only.` },
          { role: 'user', content: userMessage },
        ],
        { temperature: attempt === 1 ? 0.6 : 0.4, maxTokens: 2500 }
      );
      if (parsed.title?.trim() && parsed.body?.trim()) {
        return { title: String(parsed.title).trim(), body: String(parsed.body).trim() };
      }
      lastError = new Error('Incomplete English rewrite');
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('English rewrite failed');
}

/**
 * Translates an English Coinmerce article to one target locale.
 * @param {{ title: string, body: string }} english
 * @param {'nl'|'de'} targetLocale
 * @param {string} apiKey
 * @returns {Promise<{ title: string, body: string }>}
 */
async function translateArticleLocale(english, targetLocale, apiKey) {
  const langName = targetLocale === 'de' ? 'German' : 'Dutch';
  const headingHint =
    targetLocale === 'de'
      ? 'Use German ## headings in sentence case (e.g. ## Was ist passiert). Do not Title Case every word.'
      : 'Use Dutch ## headings in sentence case (e.g. ## Wat gebeurde er). Do not Title Case every word (wrong: "Verkiezingsresultaten En Impact"; right: "Verkiezingsresultaten").';

  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const parsed = await openAiJson(
        apiKey,
        [
          {
            role: 'system',
            content: `${COINMERCE_VOICE}

Translate the Coinmerce news article from English to ${langName} (${targetLocale}).
Keep markdown structure (## headings, **bold**, - bullets). ${headingHint}
Title and ## headings must use sentence case — never capitalize every word.
Natural native language — do not leave English sentences (except the glossary terms below).
${DO_NOT_TRANSLATE_GLOSSARY}
Return JSON only: { "title": "...", "body": "..." }`,
          },
          {
            role: 'user',
            content: `English title: ${english.title}\n\nEnglish body:\n${english.body}`,
          },
        ],
        { temperature: 0.3, maxTokens: 2500 }
      );
      if (parsed.title?.trim() && parsed.body?.trim()) {
        return { title: String(parsed.title).trim(), body: String(parsed.body).trim() };
      }
      lastError = new Error(`Incomplete ${targetLocale} translation`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error(`${targetLocale} translation failed`);
}

/**
 * Rewrites a news article into Coinmerce-voice content in nl, en, and de using OpenAI.
 * @param {import('./types.js').MessariArticle} article
 * @param {string} apiKey - OpenAI API key.
 * @returns {Promise<Record<string, { title: string, bodyText: string, previewText: string }>>}
 */
async function rewriteWithOpenAI(article, apiKey) {
  const config = loadConfig();
  const english = await rewriteEnglishArticle(article, apiKey);

  const localeRaw = { en: english };
  const targets = config.contentLocales.filter((loc) => loc !== 'en');

  const translated = await Promise.all(
    targets.map(async (loc) => {
      if (loc === 'nl' || loc === 'de') {
        return [loc, await translateArticleLocale(english, loc, apiKey)];
      }
      // Unknown locale: reuse English as last resort for that key only
      return [loc, english];
    })
  );
  for (const [loc, value] of translated) {
    localeRaw[loc] = value;
  }

  if (!hasCompleteLocales(localeRaw, config.contentLocales)) {
    throw new Error('OpenAI returned incomplete locale data');
  }

  const locales = {};
  for (const locale of config.contentLocales) {
    locales[locale] = normalizeLocaleContent(localeRaw[locale], locale, config);
  }
  return locales;
}

/**
 * Fallback rewrite: use title and description as-is for all configured locales.
 * @param {import('./types.js').MessariArticle} article
 * @returns {Record<string, { title: string, bodyText: string, previewText: string }>}
 */
function rewriteFallback(article) {
  const config = loadConfig();
  const rawTitle = (article.title || '').trim() || 'News';
  let title = rawTitle.slice(0, config.titleMaxLength);
  const lastSpace = title.lastIndexOf(' ');
  if (lastSpace > config.titleMaxLength * 0.5 && rawTitle.length > config.titleMaxLength) {
    title = title.slice(0, lastSpace);
  }
  const desc = (article.description || '').trim();
  const baseBody = desc || rawTitle;

  const locales = {};
  for (const locale of config.contentLocales) {
    const bodyText = appendDisclaimer(baseBody, locale, config.disclaimersByLocale);
    locales[locale] = {
      title,
      bodyText,
      previewText: buildPreviewText(bodyText),
    };
  }
  return locales;
}

/**
 * Rewrites article content in Coinmerce voice for all configured locales (nl, en, de).
 * @param {import('./types.js').MessariArticle} article
 * @param {string | undefined} openaiApiKey
 * @returns {Promise<{ locales: Record<string, { title: string, bodyText: string, previewText: string }> }>}
 */
export async function rewriteContent(article, openaiApiKey) {
  let locales;
  try {
    if (openaiApiKey) {
      locales = await rewriteWithOpenAI(article, openaiApiKey);
    } else {
      locales = rewriteFallback(article);
    }
  } catch (err) {
    console.warn(`Rewrite failed, using fallback: ${err.message}`);
    locales = rewriteFallback(article);
  }
  return { locales };
}

export {
  rewriteFallback,
  rewriteWithOpenAI,
  buildPreviewText,
  parseRewriteJson,
  hasCompleteLocales,
};
