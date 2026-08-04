/**
 * Messari News API client.
 * Fetches the news feed with date range filtering.
 * @module messari
 */

const MESSARI_BASE = 'https://api.messari.io';
const NEWS_FEED_PATH = '/news/v1/news/feed';

/**
 * Formats a Date as RFC3339 string (e.g. 2025-03-12T00:00:00Z).
 * @param {Date} d
 * @returns {string}
 */
function toRFC3339(d) {
  return d.toISOString();
}

/**
 * Fetches the Messari news feed for a given time window.
 * @param {object} options
 * @param {string} options.apiKey - Messari API key (X-Messari-API-Key header).
 * @param {Date} [options.publishedAfter] - Start of time range (default: 24 hours ago).
 * @param {Date} [options.publishedBefore] - End of time range (default: now).
 * @param {number} [options.limit=50] - Max items per page.
 * @param {number} [options.maxPages=3] - Max pages to fetch (to cap total items).
 * @returns {Promise<import('./types.js').MessariArticle[]>}
 * @throws {Error} When API key is missing or request fails.
 */
export async function fetchNewsFeed({ apiKey, publishedAfter, publishedBefore, limit = 50, maxPages = 3 }) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new Error('MESSARI_API_KEY is required');
  }

  const after = publishedAfter ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
  const before = publishedBefore ?? new Date();

  const url = new URL(MESSARI_BASE + NEWS_FEED_PATH);
  url.searchParams.set('publishedAfter', toRFC3339(after));
  url.searchParams.set('publishedBefore', toRFC3339(before));
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('sort', '2'); // 2 = descending by publish time

  const all = [];
  let page = 0;

  while (page < maxPages) {
    url.searchParams.set('page', String(page));
    const res = await fetch(url.toString(), {
      headers: { 'X-Messari-API-Key': apiKey },
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Messari API error ${res.status}: ${body}`);
    }

    const json = await res.json();
    const data = json.data;
    if (!Array.isArray(data)) {
      break;
    }
    all.push(...data);
    if (data.length < limit) {
      break;
    }
    page += 1;
  }

  return all;
}

export { toRFC3339 };
