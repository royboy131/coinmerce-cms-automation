/**
 * NewsAPI.ai (Event Registry) client.
 * Fetches crypto/news articles via the getArticles API.
 * @see https://newsapi.ai/ https://eventregistry.org/
 * @module newsapi
 */

const EVENT_REGISTRY_BASE = 'https://eventregistry.org';
const GET_ARTICLES_PATH = '/api/v1/article/getArticles';

/** Default crypto/finance keywords for Coinmerce-relevant news. */
const DEFAULT_KEYWORDS = [
  'Bitcoin',
  'Ethereum',
  'cryptocurrency',
  'crypto',
  'blockchain',
  'BTC',
  'ETH',
  'DeFi',
  'NFT',
  'regulation crypto',
  'SEC crypto',
];

/**
 * Normalizes Event Registry article to the same shape as MessariArticle so select/rewrite/publish work unchanged.
 * @param {object} raw - Raw article from Event Registry (title, body, url, source, dateTime, image, ...).
 * @returns {import('./types.js').MessariArticle}
 */
function normalizeArticle(raw) {
  const source = raw.source || {};
  const dateTime = raw.dateTime || raw.dateTimePub || raw.date;
  return {
    title: raw.title || '',
    description: (raw.body || '').slice(0, 500) || null,
    url: raw.url || '',
    source: {
      id: source.uri || source.id || '',
      sourceName: source.title || source.name || 'Unknown',
      sourceType: 'News',
    },
    assets: [], // Event Registry doesn't provide asset symbols; select infers category from text
    publishTime: dateTime || new Date().toISOString(),
    publishTimeMillis: dateTime ? new Date(dateTime).getTime() : Date.now(),
    category: null,
    subcategory: null,
    image: raw.image || null, // optional; we still try OG or placeholder
  };
}

/**
 * Fetches articles from NewsAPI.ai (Event Registry) for the given time window and keywords.
 * @param {object} options
 * @param {string} options.apiKey - NewsAPI.ai / Event Registry API key.
 * @param {Date} [options.publishedAfter] - Start of time range (default: 24 hours ago).
 * @param {Date} [options.publishedBefore] - End of time range (default: now).
 * @param {number} [options.limit=50] - Max articles to return.
 * @param {string[]} [options.keywords] - Search keywords (default: crypto-related).
 * @param {string} [options.lang=eng] - Language code.
 * @returns {Promise<import('./types.js').MessariArticle[]>}
 * @throws {Error} When API key is missing or request fails.
 */
export async function fetchNewsFeed({
  apiKey,
  publishedAfter,
  publishedBefore,
  limit = 50,
  keywords = DEFAULT_KEYWORDS,
  lang = 'eng',
}) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new Error('NEWSAPI_AI_API_KEY is required');
  }

  const after = publishedAfter ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
  const before = publishedBefore ?? new Date();

  const dateStart = after.toISOString().slice(0, 10);
  const dateEnd = before.toISOString().slice(0, 10);

  // Event Registry: POST with JSON body; single keyword or phrase (multi-keyword use first term for reliability)
  const keyword = typeof keywords[0] === 'string' ? keywords[0] : 'Bitcoin';
  const body = {
    apiKey,
    keyword,
    lang,
    dateStart,
    dateEnd,
    articlesSortBy: 'date',
    articlesCount: Math.min(limit, 100),
    includeArticleBody: true,
    includeArticleImage: true,
  };

  const res = await fetch(EVENT_REGISTRY_BASE + GET_ARTICLES_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`NewsAPI.ai / Event Registry API error ${res.status}: ${text}`);
  }

  const json = await res.json();
  const results = json.articles?.results;
  if (!Array.isArray(results)) {
    if (process.env.DEBUG_NEWSAPI) {
      console.error('[NewsAPI debug] Response keys:', Object.keys(json));
      if (json.articles) console.error('[NewsAPI debug] articles keys:', Object.keys(json.articles));
      if (json.error) console.error('[NewsAPI debug] error:', json.error);
    }
    return [];
  }

  return results.map(normalizeArticle);
}

export { normalizeArticle, DEFAULT_KEYWORDS };
