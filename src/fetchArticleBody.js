/**
 * Fetches and extracts plain-text article body from a source URL.
 * Used so the rewrite step has real facts instead of a thin RSS snippet.
 * @module fetchArticleBody
 */

const DEFAULT_MAX_CHARS = 5000;
const DEFAULT_TIMEOUT_MS = 12000;
const MIN_USEFUL_CHARS = 280;

/**
 * Decodes a small set of common HTML entities.
 *
 * @param {string} value
 * @returns {string}
 */
function decodeEntities(value) {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/**
 * Strips tags and collapses whitespace from an HTML fragment.
 *
 * @param {string} html
 * @returns {string}
 */
export function htmlToPlainText(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/(p|div|h[1-6]|li|br|tr|section|article)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([.,;:!?])/g, '$1')
    .trim();
}

/**
 * Returns the first capturing group match for a regex, or empty string.
 *
 * @param {string} html
 * @param {RegExp} re
 * @returns {string}
 */
function firstMatch(html, re) {
  const m = String(html || '').match(re);
  return m?.[1] || '';
}

/**
 * Extracts JSON-LD articleBody when present.
 *
 * @param {string} html
 * @returns {string}
 */
function extractJsonLdArticleBody(html) {
  const blocks = String(html || '').match(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  if (!blocks) return '';
  for (const block of blocks) {
    const raw = firstMatch(block, />([\s\S]*)</);
    try {
      const data = JSON.parse(raw);
      const nodes = Array.isArray(data) ? data : [data];
      for (const node of nodes) {
        const graph = Array.isArray(node?.['@graph']) ? node['@graph'] : [node];
        for (const item of graph) {
          const type = item?.['@type'];
          const isArticle =
            type === 'Article' ||
            type === 'NewsArticle' ||
            (Array.isArray(type) && type.some((t) => /Article/i.test(t)));
          if (isArticle && typeof item.articleBody === 'string' && item.articleBody.trim()) {
            return item.articleBody.trim();
          }
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return '';
}

/**
 * Pulls contiguous paragraph text from an HTML region.
 *
 * @param {string} regionHtml
 * @returns {string}
 */
function paragraphsFromRegion(regionHtml) {
  const paragraphs = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(regionHtml))) {
    const text = htmlToPlainText(m[1]);
    if (text.length >= 40) paragraphs.push(text);
  }
  return paragraphs.join('\n\n').trim();
}

/**
 * Extracts the most useful plain-text body from raw article HTML.
 *
 * @param {string} html
 * @param {{ maxChars?: number }} [options]
 * @returns {string}
 */
export function extractArticleBodyFromHtml(html, options = {}) {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const source = String(html || '');

  const candidates = [];

  const jsonLd = extractJsonLdArticleBody(source);
  if (jsonLd) candidates.push(htmlToPlainText(jsonLd));

  const articleInner = firstMatch(source, /<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (articleInner) {
    candidates.push(paragraphsFromRegion(articleInner) || htmlToPlainText(articleInner));
  }

  const mainInner = firstMatch(source, /<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainInner) {
    candidates.push(paragraphsFromRegion(mainInner) || htmlToPlainText(mainInner));
  }

  // Generic paragraph harvest from the full page (noisier).
  candidates.push(paragraphsFromRegion(source));

  const og = decodeEntities(
    firstMatch(source, /property=["']og:description["'][^>]*content=["']([^"']+)["']/i) ||
      firstMatch(source, /content=["']([^"']+)["'][^>]*property=["']og:description["']/i)
  );
  if (og) candidates.push(og);

  let best = '';
  for (const c of candidates) {
    const cleaned = String(c || '').trim();
    if (cleaned.length > best.length) best = cleaned;
  }

  if (best.length > maxChars) {
    const cut = best.slice(0, maxChars);
    const lastBreak = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '));
    best = (lastBreak > maxChars * 0.6 ? cut.slice(0, lastBreak + 1) : cut).trim();
  }
  return best;
}

/**
 * Fetches a URL and extracts plain article text.
 *
 * @param {string} url
 * @param {{ maxChars?: number, timeoutMs?: number }} [options]
 * @returns {Promise<string>} Plain text body (may be empty on failure).
 */
export async function fetchArticleBody(url, options = {}) {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    return '';
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CoinmerceNewsBot/1.0 (+https://coinmerce.io)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    if (!res.ok) return '';
    const contentType = res.headers.get('content-type') || '';
    if (contentType && !/html|text|xml/i.test(contentType)) return '';
    const html = await res.text();
    return extractArticleBodyFromHtml(html, { maxChars: options.maxChars });
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Enriches an article with a fetched source body when the description is thin
 * or missing. Sets `description` to the fuller text for rewrite/select usage.
 *
 * @param {import('./types.js').MessariArticle} article
 * @param {{ maxChars?: number, force?: boolean, minUsefulChars?: number }} [options]
 * @returns {Promise<import('./types.js').MessariArticle>}
 */
export async function enrichArticleWithBody(article, options = {}) {
  const minUseful = options.minUsefulChars ?? MIN_USEFUL_CHARS;
  const current = (article?.description || '').trim();
  if (!options.force && current.length >= minUseful) {
    return article;
  }

  const body = await fetchArticleBody(article?.url, {
    maxChars: options.maxChars ?? DEFAULT_MAX_CHARS,
  });
  if (!body || body.length < Math.min(minUseful, 120)) {
    return article;
  }

  // Prefer fetched body; keep original snippet only if fetch somehow shorter.
  const description = body.length >= current.length ? body : current;
  return {
    ...article,
    description,
    sourceBody: body,
  };
}

export { DEFAULT_MAX_CHARS, MIN_USEFUL_CHARS };
