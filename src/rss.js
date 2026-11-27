/**
 * Lightweight RSS news client (no API key). Used when NewsAPI.ai / Messari fail.
 * @module rss
 */

const DEFAULT_FEEDS = [
  'https://cointelegraph.com/rss',
  'https://decrypt.co/feed',
];

/**
 * Decodes common HTML entities in RSS text.
 *
 * @param {string} value
 * @returns {string}
 */
function decodeEntities(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts the first matching child tag value from an RSS item block.
 *
 * @param {string} block
 * @param {string} tag
 * @returns {string}
 */
function tagValue(block, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeEntities(m[1]) : '';
}

/**
 * Parses RSS 2.0 XML into article objects compatible with select/rewrite/publish.
 *
 * @param {string} xml
 * @param {string} feedUrl
 * @returns {import('./types.js').MessariArticle[]}
 */
export function parseRssXml(xml, feedUrl = '') {
  const items = String(xml || '').match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const sourceHost = (() => {
    try {
      return new URL(feedUrl).hostname.replace(/^www\./, '');
    } catch {
      return 'rss';
    }
  })();

  return items
    .map((block) => {
      const title = tagValue(block, 'title');
      const url =
        tagValue(block, 'link') ||
        decodeEntities((block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i) || [])[1] || '');
      const description = tagValue(block, 'description');
      const pub = tagValue(block, 'pubDate') || tagValue(block, 'dc:date');
      const publishTime = pub ? new Date(pub).toISOString() : new Date().toISOString();
      const imageMatch =
        block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
        block.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ||
        block.match(/<img[^>]+src=["']([^"']+)["']/i);
      return {
        title,
        description: description.slice(0, 500) || null,
        url,
        source: {
          id: sourceHost,
          sourceName: sourceHost,
          sourceType: 'News',
        },
        assets: [],
        publishTime,
        publishTimeMillis: Date.parse(publishTime) || Date.now(),
        category: null,
        subcategory: null,
        image: imageMatch?.[1] || null,
      };
    })
    .filter((a) => a.title && a.url);
}

/**
 * Fetches articles from one or more public RSS feeds.
 *
 * @param {object} [options]
 * @param {string[]} [options.feedUrls]
 * @param {number} [options.limit=50]
 * @returns {Promise<import('./types.js').MessariArticle[]>}
 */
export async function fetchNewsFeed({ feedUrls = DEFAULT_FEEDS, limit = 50 } = {}) {
  const collected = [];
  for (const feedUrl of feedUrls) {
    try {
      const res = await fetch(feedUrl, {
        headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*' },
      });
      if (!res.ok) {
        console.warn(`RSS fetch failed ${res.status} for ${feedUrl}`);
        continue;
      }
      const xml = await res.text();
      collected.push(...parseRssXml(xml, feedUrl));
    } catch (err) {
      console.warn(`RSS fetch error for ${feedUrl}: ${err.message}`);
    }
  }

  collected.sort((a, b) => (b.publishTimeMillis || 0) - (a.publishTimeMillis || 0));
  const seen = new Set();
  const unique = [];
  for (const article of collected) {
    const key = article.url || article.title;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(article);
    if (unique.length >= limit) break;
  }
  return unique;
}
