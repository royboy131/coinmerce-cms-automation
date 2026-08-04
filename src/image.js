/**
 * Image resolution: optional Figma export, then OG image from article URL, then category placeholder.
 * Returns a URL that can be uploaded to DatoCMS via createFromUrl.
 * @module image
 */

import { loadConfig } from './config.js';
import { getFigmaImageUrl } from './figma.js';

const OG_IMAGE_REGEX = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i;
const OG_IMAGE_CONTENT_FIRST_REGEX = /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i;
const FETCH_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 256 * 1024;

/** Placeholder image URLs per category (stable, use for fallback). */
const PLACEHOLDER_BY_CATEGORY = {
  Regulations: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=1200&q=80',
  Ethereum: 'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=1200&q=80',
  Bitcoin: 'https://images.unsplash.com/photo-1518546305927-5a555bb7020d?w=1200&q=80',
  Altcoins: 'https://images.unsplash.com/photo-1642102630996-0e2b1f2d3c4d?w=1200&q=80',
  Cryptocurrencies: 'https://images.unsplash.com/photo-1621761191319-c6fb62004040?w=1200&q=80',
  'Blockchain Technology': 'https://images.unsplash.com/photo-1639762681057-408e52192e55?w=1200&q=80',
  'Market Analysis': 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=1200&q=80',
};

const DEFAULT_PLACEHOLDER = PLACEHOLDER_BY_CATEGORY.Cryptocurrencies;

/**
 * Fetches the HTML of a URL and extracts og:image content.
 * @param {string} articleUrl
 * @returns {Promise<string | null>} OG image URL or null.
 */
export async function fetchOgImageUrl(articleUrl) {
  if (!articleUrl || !articleUrl.startsWith('http')) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(articleUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'CoinmerceNewsBot/1.0' },
      redirect: 'follow',
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html')) return null;

    let html = '';
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    while (html.length < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }

    const match = html.match(OG_IMAGE_REGEX) || html.match(OG_IMAGE_CONTENT_FIRST_REGEX);
    if (match && match[1]) {
      const url = match[1].trim();
      if (url.startsWith('http')) return url;
      if (url.startsWith('//')) return `https:${url}`;
      try {
        const base = new URL(articleUrl);
        return new URL(url, base).href;
      } catch {
        return null;
      }
    }
    return null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

/**
 * Returns the image to use for an article.
 * - If OPENAI_API_KEY and options.article: expert visual prompt generator + image model (professional editorial fintech style, no text in image).
 * - If Figma file + OpenAI and no FIGMA_NODE_ID: uses ALL frames as inspiration, Vision describes style, DALL·E generates image.
 * - If Figma + FIGMA_NODE_ID: uses that template as image (no overlay).
 * - Otherwise: OG image or category placeholder.
 * @param {string} articleUrl - Source article URL (for OG image when not using AI/Figma).
 * @param {string} category - Category name (for placeholder and AI prompt).
 * @param {{ title?: string, slug?: string, article?: { title: string, description?: string } }} [options] - For AI: article (title, description, category) and slug.
 * @returns {Promise<{ url?: string, localPath?: string, alt: string }>} Either url or localPath, and alt.
 */
export async function getArticleImageUrl(articleUrl, category, options = {}) {
  const config = loadConfig();
  const { figmaAccessToken, figmaFileKey, figmaNodeId, figmaPageName, openaiApiKey } = config;
  const alt = `News - ${category}`;

  if (openaiApiKey && options.article) {
    const { generateArticleImageFromArticle } = await import('./aiImage.js');
    const articleContext = {
      title: options.article.title ?? options.title,
      description: options.article.description,
      category,
    };
    try {
      const { localPath, brief } = await generateArticleImageFromArticle(
        articleContext,
        openaiApiKey,
        options.slug || 'article'
      );
      if (brief?.seo_keywords?.length || brief?.medium) {
        const label =
          brief.medium === 'photography'
            ? brief.subject || 'photography'
            : `${brief.medium} — ${brief.icon_key || 'default'} / ${brief.background || 'light'}`;
        console.log(`  Image brief: ${label}`);
        if (brief.seo_keywords?.length) {
          console.log(`  SEO keywords: ${brief.seo_keywords.join(', ')}`);
        }
      }
      return { localPath, alt };
    } catch (err) {
      console.warn(`  AI image generation failed (${err.message}); using OG/placeholder.`);
    }
  }

  if (figmaAccessToken && figmaFileKey && openaiApiKey && !figmaNodeId && options.title) {
    const { getFigmaFile, listFrameNodeIds, getFigmaImageUrls } = await import('./figma.js');
    const { getCachedStyleDescription, generateArticleImageWithDallE } = await import('./aiImage.js');
    const fileData = await getFigmaFile(figmaFileKey, figmaAccessToken);
    if (fileData?.document) {
      const nodeIds = listFrameNodeIds(fileData.document, figmaPageName);
      if (nodeIds.length > 0) {
        const imageUrls = await getFigmaImageUrls(figmaFileKey, nodeIds, figmaAccessToken);
        if (imageUrls.length > 0) {
          const styleDescription = await getCachedStyleDescription(
            figmaFileKey,
            imageUrls,
            openaiApiKey
          );
          const { localPath } = await generateArticleImageWithDallE(
            styleDescription,
            openaiApiKey,
            options.slug || 'article'
          );
          return { localPath, alt };
        }
      }
    }
  }

  if (figmaAccessToken && figmaFileKey && figmaNodeId) {
    const figmaUrl = await getFigmaImageUrl(figmaFileKey, figmaNodeId, figmaAccessToken);
    if (figmaUrl && options.title) {
      const { generateArticleImageFromFigma } = await import('./imageGenerator.js');
      const { localPath } = await generateArticleImageFromFigma(
        figmaUrl,
        options.title,
        category,
        options.slug || 'article'
      );
      return { localPath, alt };
    }
    if (figmaUrl) {
      return { url: figmaUrl, alt };
    }
  }

  const og = await fetchOgImageUrl(articleUrl);
  const url = og || PLACEHOLDER_BY_CATEGORY[category] || DEFAULT_PLACEHOLDER;
  return { url, alt: og ? 'Article image' : alt };
}

/**
 * Generates alt text for the image from title/description (for DatoCMS required alt).
 * @param {string} [title]
 * @param {string} [description]
 * @param {number} [maxLen=125]
 * @returns {string}
 */
export function imageAltFromTitle(title, description, maxLen = 125) {
  const t = (title || '').trim();
  const d = (description || '').trim();
  const text = t ? `${t}. ${d}` : d;
  if (!text) return 'News image';
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen - 1).trim();
  const last = cut.slice(-1);
  if (last === '.' || last === '!' || last === '?') return cut;
  const lastSpace = cut.lastIndexOf(' ');
  return lastSpace > 0 ? cut.slice(0, lastSpace) + '…' : cut + '…';
}

export { PLACEHOLDER_BY_CATEGORY, DEFAULT_PLACEHOLDER };
