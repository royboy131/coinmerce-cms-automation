/**
 * DatoCMS publisher: ensures categories, creates blocks and News items.
 * Resolves item type IDs from the project by api_key when not overridden by env.
 * @module datocms
 */

import { buildClient, buildBlockRecord } from '@datocms/cma-client-node';
import { loadConfig } from './config.js';
import { buildTextBlockDast, slugFromTitle, truncateForMeta, truncateTitle } from './dast.js';

/** Api keys for the models we need (must match your DatoCMS project). */
const ITEM_TYPE_API_KEYS = {
  news: 'news',
  newsCategory: 'news_category',
  textBlock: 'text_block',
  imageBlock: 'image_block',
  linkButton: 'link_button',
};

/**
 * Fetches all item types from DatoCMS and returns a map api_key → id.
 * @param {object} client - DatoCMS CMA client.
 * @returns {Promise<{ newsItemTypeId: string, newsCategoryItemTypeId: string, textBlockItemTypeId: string, imageBlockItemTypeId: string, linkButtonItemTypeId: string }>}
 */
export async function resolveItemTypeIds(client) {
  const itemTypes = await client.itemTypes.list();
  const byApiKey = new Map();
  for (const it of itemTypes) {
    if (it.api_key) byApiKey.set(it.api_key, it.id);
  }
  const newsItemTypeId = byApiKey.get(ITEM_TYPE_API_KEYS.news);
  const newsCategoryItemTypeId = byApiKey.get(ITEM_TYPE_API_KEYS.newsCategory);
  const textBlockItemTypeId = byApiKey.get(ITEM_TYPE_API_KEYS.textBlock);
  const imageBlockItemTypeId = byApiKey.get(ITEM_TYPE_API_KEYS.imageBlock);
  const linkButtonItemTypeId = byApiKey.get(ITEM_TYPE_API_KEYS.linkButton);
  if (!newsItemTypeId || !newsCategoryItemTypeId || !textBlockItemTypeId || !linkButtonItemTypeId) {
    const missing = [
      !newsItemTypeId && 'news',
      !newsCategoryItemTypeId && 'news_category',
      !textBlockItemTypeId && 'text_block',
      !linkButtonItemTypeId && 'link_button',
    ].filter(Boolean);
    throw new Error(
      `DatoCMS project is missing these item types (by api_key): ${missing.join(', ')}. Check your project schema.`
    );
  }
  return {
    newsItemTypeId,
    newsCategoryItemTypeId,
    textBlockItemTypeId,
    imageBlockItemTypeId: imageBlockItemTypeId || null,
    linkButtonItemTypeId,
  };
}

/**
 * Ensures all configured categories exist in DatoCMS; returns a map category name → item id.
 * @param {object} client - DatoCMS CMA client.
 * @param {{ newsCategoryItemTypeId: string, categories: string[], defaultLocale: string }} config
 * @returns {Promise<Map<string, string>>}
 */
export async function ensureCategories(client, config) {
  const { newsCategoryItemTypeId, categories, defaultLocale } = config;
  const existing = await client.items.list({
    filter: { type: newsCategoryItemTypeId },
    page: { limit: 100 },
  });
  const byName = new Map();
  for (const item of existing) {
    const name = item.name;
    if (name && typeof name === 'object' && name[defaultLocale]) {
      byName.set(name[defaultLocale], item.id);
    } else if (typeof name === 'string') {
      byName.set(name, item.id);
    }
  }

  for (const name of categories) {
    if (byName.has(name)) continue;
    const created = await client.items.create({
      item_type: { type: 'item_type', id: newsCategoryItemTypeId },
      name: { [defaultLocale]: name },
    });
    byName.set(name, created.id);
  }
  return byName;
}

/**
 * Builds a DatoCMS localized field value from per-locale data.
 * @param {Record<string, unknown>} perLocale
 * @param {string[]} locales
 * @returns {Record<string, unknown> | undefined}
 */
function buildLocalizedPayload(perLocale, locales) {
  const out = {};
  for (const loc of locales) {
    if (perLocale[loc] !== undefined && perLocale[loc] !== null) {
      out[loc] = perLocale[loc];
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Publishes one selected article to DatoCMS as a News item.
 * @param {object} client - DatoCMS CMA client.
 * @param {object} payload - Prepared article payload (see run.js).
 * @param {Map<string, string>} categoryIdByName - Map from category name to DatoCMS item id.
 * @param {object} config - Loaded config (datocms, defaultLocale, createAsDraft).
 * @returns {Promise<{ id: string }>} Created News item id.
 */
export async function publishArticle(client, payload, categoryIdByName, config) {
  const {
    datocms: ids,
    contentLocales,
    linkLabelByLocale,
    imageAltByLocale,
    createAsDraft,
  } = config;

  const categoryId = categoryIdByName.get(payload.category);
  if (!categoryId) {
    throw new Error(`Unknown category: ${payload.category}`);
  }

  const filename = `news-${payload.slugByLocale?.en || payload.slug || 'article'}.${payload.imageLocalPath ? 'png' : 'jpg'}`;
  const upload = payload.imageLocalPath
    ? await client.uploads.createFromLocalFile({
        localPath: payload.imageLocalPath,
        filename,
      }).catch((err) => {
        throw new Error(`Upload image failed: ${err.message}`);
      })
    : await client.uploads.createFromUrl({
        url: payload.imageUrl,
        filename,
      }).catch((err) => {
        throw new Error(`Upload image failed: ${err.message}`);
      });

  if (!upload) {
    throw new Error('Failed to upload image to DatoCMS');
  }

  const imageMetaByLocale = {};
  for (const loc of contentLocales) {
    imageMetaByLocale[loc] = {
      upload_id: upload.id,
      alt: payload.imageAltByLocale?.[loc] || imageAltByLocale[loc] || 'News image',
    };
  }

  const contentByLocale = buildNewsContentByLocale(
    ids,
    payload.bodyTextByLocale,
    payload.sourceUrl,
    linkLabelByLocale,
    contentLocales
  );

  const metaFieldsByLocale = {};
  for (const loc of contentLocales) {
    metaFieldsByLocale[loc] = {
      title: truncateForMeta(payload.pageNameByLocale[loc], 60),
      description: truncateForMeta(payload.previewTextByLocale[loc], 160),
      image: upload.id,
    };
  }

  const newsPayload = {
    item_type: { type: 'item_type', id: ids.newsItemTypeId },
    author_name: 'Coinmerce',
    role: 'Redactie',
    category: [categoryId],
    coin_symbol: payload.coinSymbol || null,
    header_image: buildLocalizedPayload(imageMetaByLocale, contentLocales),
    preview_image: buildLocalizedPayload(imageMetaByLocale, contentLocales),
    page_name: buildLocalizedPayload(payload.pageNameByLocale, contentLocales),
    preview_title: buildLocalizedPayload(payload.previewTitleByLocale, contentLocales),
    preview_text: buildLocalizedPayload(payload.previewTextByLocale, contentLocales),
    slug: buildLocalizedPayload(payload.slugByLocale, contentLocales),
    content: buildLocalizedPayload(contentByLocale, contentLocales),
    meta_fields: buildLocalizedPayload(metaFieldsByLocale, contentLocales),
  };

  let newsItem;
  try {
    newsItem = await client.items.create(newsPayload);
  } catch (err) {
    throw new Error(`Create News item failed (item_type id: ${ids.newsItemTypeId}): ${err.message}`);
  }

  if (!createAsDraft && newsItem.meta?.status !== 'published') {
    await client.items.publish(newsItem.id);
  }

  return { id: newsItem.id };
}

/**
 * Builds localized content blocks (text + link button) for a news article.
 * @param {object} ids - DatoCMS item type ids.
 * @param {Record<string, string>} bodyTextByLocale
 * @param {string} sourceUrl
 * @param {Record<string, string>} linkLabelByLocale
 * @param {string[]} contentLocales
 * @returns {Record<string, object[]>}
 */
function buildNewsContentByLocale(ids, bodyTextByLocale, sourceUrl, linkLabelByLocale, contentLocales) {
  const contentByLocale = {};
  for (const loc of contentLocales) {
    const textBlockDast = buildTextBlockDast(bodyTextByLocale[loc]);
    const textBlockRecord = buildBlockRecord({
      item_type: { type: 'item_type', id: ids.textBlockItemTypeId },
      content: textBlockDast,
    });
    const linkButtonRecord = buildBlockRecord({
      item_type: { type: 'item_type', id: ids.linkButtonItemTypeId },
      label: linkLabelByLocale[loc] || linkLabelByLocale.en,
      link: sourceUrl,
    });
    contentByLocale[loc] = [textBlockRecord, linkButtonRecord];
  }
  return contentByLocale;
}

/**
 * Updates text content and metadata on an existing News item (images unchanged).
 * @param {object} client - DatoCMS CMA client.
 * @param {string} itemId - Existing News item id.
 * @param {object} payload - Same shape as buildArticlePayload output (without image fields).
 * @param {object} config - Loaded config with datocms ids and locales.
 * @returns {Promise<{ id: string }>}
 */
export async function updateNewsArticleContent(client, itemId, payload, config) {
  const { datocms: ids, contentLocales, linkLabelByLocale } = config;
  const existing = await client.items.find(itemId);

  const contentByLocale = buildNewsContentByLocale(
    ids,
    payload.bodyTextByLocale,
    payload.sourceUrl,
    linkLabelByLocale,
    contentLocales
  );

  const metaFieldsByLocale = {};
  for (const loc of contentLocales) {
    metaFieldsByLocale[loc] = {
      ...(existing.meta_fields?.[loc] || {}),
      title: truncateForMeta(payload.pageNameByLocale[loc], 60),
      description: truncateForMeta(payload.previewTextByLocale[loc], 160),
    };
  }

  const updated = await client.items.update(itemId, {
    page_name: buildLocalizedPayload(payload.pageNameByLocale, contentLocales),
    preview_title: buildLocalizedPayload(payload.previewTitleByLocale, contentLocales),
    preview_text: buildLocalizedPayload(payload.previewTextByLocale, contentLocales),
    slug: buildLocalizedPayload(payload.slugByLocale, contentLocales),
    content: buildLocalizedPayload(contentByLocale, contentLocales),
    meta_fields: buildLocalizedPayload(metaFieldsByLocale, contentLocales),
  });

  const wasLive =
    existing.meta?.status === 'published' || existing.meta?.status === 'updated';
  if (wasLive) {
    await client.items.publish(itemId);
  }

  return { id: updated.id };
}

/**
 * Uploads an image file or URL to DatoCMS and returns the upload record.
 * @param {object} client - DatoCMS CMA client.
 * @param {{ localPath?: string, url?: string, filename: string }} imageSource
 * @returns {Promise<{ id: string }>}
 */
async function uploadArticleImage(client, imageSource) {
  const upload = imageSource.localPath
    ? await client.uploads.createFromLocalFile({
        localPath: imageSource.localPath,
        filename: imageSource.filename,
      })
    : await client.uploads.createFromUrl({
        url: imageSource.url,
        filename: imageSource.filename,
      });
  if (!upload) {
    throw new Error('Failed to upload image to DatoCMS');
  }
  return upload;
}

/**
 * Reads a localized field value for one locale, with string fallback.
 * @param {Record<string, string> | string | undefined} field
 * @param {string} locale
 * @returns {string}
 */
export function localizedFieldValue(field, locale) {
  if (!field) return '';
  if (typeof field === 'string') return field;
  return field[locale] || field.en || Object.values(field)[0] || '';
}

/**
 * Updates only header_image, preview_image, and meta_fields.image on an existing News item.
 * @param {object} client - DatoCMS CMA client.
 * @param {string} itemId - Existing News item id.
 * @param {{ localPath?: string, url?: string, alt?: string }} imageResult - Generated image.
 * @param {object} config - Loaded config with contentLocales and imageAltByLocale.
 * @returns {Promise<{ id: string }>}
 */
export async function updateNewsItemImages(client, itemId, imageResult, config) {
  const { contentLocales, imageAltByLocale, defaultLocale } = config;
  const item = await client.items.find(itemId);
  if (!item) {
    throw new Error(`News item not found: ${itemId}`);
  }

  const slug =
    localizedFieldValue(item.slug, defaultLocale) ||
    slugFromTitle(localizedFieldValue(item.page_name, defaultLocale));
  const filename = `news-${slug || itemId}.${imageResult.localPath ? 'png' : 'jpg'}`;
  const upload = await uploadArticleImage(client, {
    localPath: imageResult.localPath,
    url: imageResult.url,
    filename,
  }).catch((err) => {
    throw new Error(`Upload image failed: ${err.message}`);
  });

  const imageMetaByLocale = {};
  for (const loc of contentLocales) {
    const existingAlt = item.header_image?.[loc]?.alt;
    imageMetaByLocale[loc] = {
      upload_id: upload.id,
      alt: existingAlt || imageResult.alt || imageAltByLocale[loc] || 'News image',
    };
  }

  const metaFieldsByLocale = {};
  for (const loc of contentLocales) {
    const existing = item.meta_fields?.[loc] || {};
    metaFieldsByLocale[loc] = {
      ...existing,
      image: upload.id,
    };
  }

  const updated = await client.items.update(itemId, {
    header_image: buildLocalizedPayload(imageMetaByLocale, contentLocales),
    preview_image: buildLocalizedPayload(imageMetaByLocale, contentLocales),
    meta_fields: buildLocalizedPayload(metaFieldsByLocale, contentLocales),
  });

  if (item.meta?.status === 'published') {
    await client.items.publish(itemId);
  }

  return { id: updated.id };
}

/**
 * Resolves the category display name for a News item.
 * @param {object} item - DatoCMS News item.
 * @param {Map<string, string>} categoryIdByName - Category name → id map.
 * @param {string} defaultLocale
 * @returns {string}
 */
export function resolveNewsItemCategoryName(item, categoryIdByName, defaultLocale) {
  const categoryIds = Array.isArray(item.category) ? item.category : [];
  const categoryId = categoryIds[0];
  if (!categoryId) return 'Cryptocurrencies';

  for (const [name, id] of categoryIdByName.entries()) {
    if (id === categoryId) return name;
  }
  return 'Cryptocurrencies';
}

/**
 * Builds article context from an existing News item for image regeneration.
 * @param {object} item - DatoCMS News item.
 * @param {string} category
 * @param {string} defaultLocale
 * @returns {{ title: string, description: string, category: string, slug: string }}
 */
export function buildImageContextFromNewsItem(item, category, defaultLocale) {
  const title = localizedFieldValue(item.page_name, defaultLocale) || 'News';
  const description = localizedFieldValue(item.preview_text, defaultLocale) || '';
  const slug = localizedFieldValue(item.slug, defaultLocale) || slugFromTitle(title);
  return { title, description, category, slug };
}

/** Map of common coin names (lowercase) to symbol for coin_symbol field (SNdXa25TQzq7kRROTQ1HZQ). */
const TITLE_TO_SYMBOL = new Map([
  ['bitcoin', 'BTC'],
  ['ethereum', 'ETH'],
  ['solana', 'SOL'],
  ['xrp', 'XRP'],
  ['cardano', 'ADA'],
  ['avalanche', 'AVAX'],
  ['avax', 'AVAX'],
  ['chainlink', 'LINK'],
  ['polkadot', 'DOT'],
  ['polygon', 'MATIC'],
  ['matic', 'MATIC'],
  ['uniswap', 'UNI'],
  ['dogecoin', 'DOGE'],
  ['doge', 'DOGE'],
  ['litecoin', 'LTC'],
  ['bnb', 'BNB'],
  ['binance', 'BNB'],
]);

/**
 * Infers coin symbol from title/category when assets are empty.
 * @param {string} title
 * @param {string} category
 * @returns {string | null}
 */
function inferCoinFromTitle(title, category) {
  const raw = (title || '') + ' ' + (category || '');
  const lower = raw.toLowerCase();
  for (const [name, symbol] of TITLE_TO_SYMBOL) {
    if (lower.includes(name)) return symbol;
  }
  return null;
}

/**
 * Builds the payload for one article (image URL, body text, meta) for publishing.
 * Uses rewrittenTitle when provided (max 75 chars); otherwise truncates article title.
 * Ensures coin_symbol (field SNdXa25TQzq7kRROTQ1HZQ) is set from assets or inferred from title/category.
 * @param {import('./types.js').MessariArticle} article
 * @param {string} category
 * @param {{ locales: Record<string, { title: string, bodyText: string, previewText: string }> }} rewriteResult
 * @param {{ url?: string, localPath?: string, alt: string }} imageResult
 * @returns {object} Payload for publishArticle
 */
export function buildArticlePayload(article, category, rewriteResult, imageResult) {
  const config = loadConfig();
  const maxTitleLen = config.titleMaxLength ?? 75;
  const pageNameByLocale = {};
  const previewTitleByLocale = {};
  const previewTextByLocale = {};
  const slugByLocale = {};
  const bodyTextByLocale = {};
  const imageAltByLocale = {};

  for (const loc of config.contentLocales) {
    const data = rewriteResult.locales[loc];
    const rawTitle = (data?.title ?? article.title ?? '').trim() || 'News';
    const pageName = truncateTitle(rawTitle, maxTitleLen);
    pageNameByLocale[loc] = pageName;
    previewTitleByLocale[loc] = pageName;
    previewTextByLocale[loc] = data?.previewText ?? '';
    slugByLocale[loc] = slugFromTitle(pageName);
    bodyTextByLocale[loc] = data?.bodyText ?? '';
    imageAltByLocale[loc] = config.imageAltByLocale[loc] || imageResult.alt;
  }

  const coinSymbol =
    article.assets?.[0]?.symbol ||
    article.assets?.[0]?.name ||
    inferCoinFromTitle(article.title || '', category);

  return {
    pageNameByLocale,
    previewTitleByLocale,
    previewTextByLocale,
    slugByLocale,
    bodyTextByLocale,
    imageAltByLocale,
    sourceUrl: article.url || '',
    category,
    coinSymbol: coinSymbol || null,
    ...(imageResult.localPath ? { imageLocalPath: imageResult.localPath } : { imageUrl: imageResult.url }),
  };
}

/**
 * Creates a DatoCMS client and ensures categories; returns client and category map.
 * Resolves item type IDs from the project by api_key so they work in any DatoCMS project.
 * @param {string} apiToken
 * @returns {Promise<{ client: object, categoryIdByName: Map<string, string>, config: object }>}
 */
export async function createClientAndCategories(apiToken) {
  const client = buildClient({ apiToken });
  const config = loadConfig();
  const resolvedIds = await resolveItemTypeIds(client);
  const fullConfig = { ...config, datocms: { ...config.datocms, ...resolvedIds } };
  const categoryIdByName = await ensureCategories(client, {
    newsCategoryItemTypeId: fullConfig.datocms.newsCategoryItemTypeId,
    categories: fullConfig.categories,
    defaultLocale: fullConfig.defaultLocale,
  });
  return { client, categoryIdByName, config: fullConfig };
}
