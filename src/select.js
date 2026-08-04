/**
 * Article selection for Coinmerce relevance.
 * Scores candidates and returns the top N, with deduplication.
 * @module select
 */

import { loadConfig } from './config.js';

/**
 * Infers the best-matching category name from title and description.
 * @param {string} title
 * @param {string} [description]
 * @param {import('./types.js').MessariAsset[]} [assets]
 * @returns {string} Category name from the configured list, or first category as fallback.
 */
function inferCategory(title, description, assets = []) {
  const text = `${(title || '').toLowerCase()} ${(description || '').toLowerCase()}`;
  const symbols = assets.map((a) => (a.symbol || '').toLowerCase()).filter(Boolean);

  if (/\b(regulation|regulatory|sec|law|compliance|legal)\b/i.test(text)) return 'Regulations';
  if (/\b(altcoins?|alt coins|solana|sol\b|xrp|cardano|ada|avax|polygon|matic)\b/i.test(text)) return 'Altcoins';
  if (/\bethereum\b|\beth\b/i.test(text) || symbols.includes('eth')) return 'Ethereum';
  if (/\bbitcoin\b|\bbtc\b/i.test(text) || symbols.includes('btc')) return 'Bitcoin';
  if (/\bcryptocurrenc(y|ies)|crypto\s+market\b/i.test(text)) return 'Cryptocurrencies';
  if (/\bblockchain\b|\bdefi\b|\bde fi\b|\bnft\b|\bsmart contract\b/i.test(text)) return 'Blockchain Technology';
  if (/\bmarket\b|\banalysis\b|\boutlook\b|\bprice\b|\btrading\b|\bvolatility\b/i.test(text)) return 'Market Analysis';

  return 'Cryptocurrencies';
}

/**
 * Computes a simple similarity between two strings (0–1). Used to avoid publishing near-duplicates.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function titleSimilarity(a, b) {
  if (!a || !b) return 0;
  const sa = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const sb = b.toLowerCase().replace(/\s+/g, ' ').trim();
  if (sa === sb) return 1;
  const wordsA = new Set(sa.split(' ').filter(Boolean));
  const wordsB = new Set(sb.split(' ').filter(Boolean));
  let intersection = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) intersection += 1;
  }
  const union = wordsA.size + wordsB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Scores a single article for Coinmerce relevance.
 * @param {import('./types.js').MessariArticle} article
 * @param {{ categories: string[], trustedSourceNames: Set<string>, priorityAssetSymbols: Set<string>, educationalKeywords: string[], speculationKeywords: string[] }} config
 * @param {number} index - Index in the list (used for recency: lower index = newer).
 * @param {number} total - Total number of articles (for normalizing recency).
 * @returns {{ score: number, category: string }}
 */
function scoreArticle(article, config, index, total) {
  const title = article.title || '';
  const desc = (article.description || '').toLowerCase();
  const text = `${title.toLowerCase()} ${desc}`;
  const sourceName = article.source?.sourceName || '';
  const assets = article.assets || [];
  const symbols = new Set(assets.map((a) => (a.symbol || '').toUpperCase()).filter(Boolean));

  let score = 0;
  const category = inferCategory(title, article.description, assets);

  // Category match: being in a clear category is good
  if (config.categories.includes(category)) {
    score += 20;
  }

  // Asset relevance: BTC/ETH and known altcoins
  for (const sym of symbols) {
    if (config.priorityAssetSymbols.has(sym)) {
      score += 15;
      break;
    }
  }

  // Source quality
  if (config.trustedSourceNames.has(sourceName)) {
    score += 10;
  }

  // Educational / analysis tone
  for (const kw of config.educationalKeywords) {
    if (text.includes(kw.toLowerCase())) {
      score += 5;
      break;
    }
  }

  // Slight penalty for speculation-heavy wording
  for (const kw of config.speculationKeywords) {
    if (text.includes(kw.toLowerCase())) {
      score -= 3;
      break;
    }
  }

  // Penalize webinar/video/event-style pieces (poor fit for Coinmerce news)
  if (/\b(webinar|live stream|livestream|watch now|\(video\))\b/i.test(text)) {
    score -= 30;
  }

  // Recency: newer articles get a small boost (higher score for lower index)
  if (total > 0) {
    score += Math.round(10 * (1 - index / total));
  }

  return { score, category };
}

/**
 * Selects the most relevant articles for Coinmerce users.
 * Scores all candidates, then picks the top `limit` while penalizing near-duplicate titles.
 * @param {import('./types.js').MessariArticle[]} candidates - Raw articles from Messari.
 * @param {number} [limit=2] - Number of articles to select.
 * @param {{ category?: string }} [options] - Optional filter, e.g. category: 'Ethereum'.
 * @returns {{ article: import('./types.js').MessariArticle, category: string }[]}
 */
export function selectArticles(candidates, limit = 2, options = {}) {
  const config = loadConfig();
  if (!candidates.length) return [];

  const withScores = candidates.map((article, index) => ({
    article,
    ...scoreArticle(article, config, index, candidates.length),
  }));

  withScores.sort((a, b) => b.score - a.score);

  const pool = options.category
    ? withScores.filter((item) => item.category === options.category)
    : withScores;

  const selected = [];
  const SIMILARITY_THRESHOLD = 0.4;

  for (const item of pool) {
    if (selected.length >= limit) break;
    const title = item.article.title || '';
    const tooSimilar = selected.some(
      (s) => titleSimilarity(title, s.article.title || '') >= SIMILARITY_THRESHOLD
    );
    if (!tooSimilar) {
      selected.push({ article: item.article, category: item.category });
    }
  }

  return selected;
}

export { inferCategory, titleSimilarity, scoreArticle };
