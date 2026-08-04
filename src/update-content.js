#!/usr/bin/env node
/**
 * Re-rewrites and updates text on existing DatoCMS News items (images unchanged).
 * Keeps existing slugs so live URLs do not break.
 * Usage: node src/update-content.js <item-id> [item-id...]
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { loadConfig } from './config.js';
import { rewriteContent } from './rewrite.js';
import {
  createClientAndCategories,
  updateNewsArticleContent,
  buildArticlePayload,
  resolveNewsItemCategoryName,
  localizedFieldValue,
} from './datocms.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  const path = resolve(__dirname, '..', '.env');
  if (!existsSync(path)) return;
  const content = readFileSync(path, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] == null) {
      process.env[key] = value;
    }
  }
}

/**
 * Builds a Messari-like article object from an existing DatoCMS news item.
 * @param {object} item
 * @param {string} category
 * @param {string} defaultLocale
 * @returns {import('./types.js').MessariArticle}
 */
function articleFromNewsItem(item, category, defaultLocale) {
  const title =
    localizedFieldValue(item.page_name, 'en') ||
    localizedFieldValue(item.page_name, defaultLocale) ||
    'News';
  const description =
    localizedFieldValue(item.preview_text, 'en') ||
    localizedFieldValue(item.preview_text, defaultLocale) ||
    '';

  // Prefer English body from existing content is hard (blocks); use preview + title for rewrite input.
  let sourceUrl = '';
  const contentEn = item.content?.en || item.content?.[defaultLocale];
  if (Array.isArray(contentEn)) {
    for (const block of contentEn) {
      if (block?.link && typeof block.link === 'string') {
        sourceUrl = block.link;
        break;
      }
    }
  }

  return {
    title,
    description,
    url: sourceUrl || `https://coinmerce.io`,
    source: { sourceName: 'Coinmerce rewrite' },
    assets: item.coin_symbol ? [{ symbol: item.coin_symbol }] : [],
  };
}

/**
 * Preserves existing per-locale slugs on the payload.
 * @param {object} payload
 * @param {object} existingItem
 * @param {string[]} contentLocales
 * @returns {object}
 */
function preserveSlugs(payload, existingItem, contentLocales) {
  const slugByLocale = { ...payload.slugByLocale };
  for (const loc of contentLocales) {
    const existing = localizedFieldValue(existingItem.slug, loc);
    if (existing) slugByLocale[loc] = existing;
  }
  return { ...payload, slugByLocale };
}

async function updateContentForItem(client, categoryIdByName, config, itemId) {
  const item = await client.items.find(itemId);
  if (!item) throw new Error(`News item not found: ${itemId}`);

  const category = resolveNewsItemCategoryName(item, categoryIdByName, config.defaultLocale);
  const article = articleFromNewsItem(item, category, config.defaultLocale);

  console.log(`Rewriting content for: ${article.title} [${category}] (${itemId})`);
  const rewriteResult = await rewriteContent(article, config.openaiApiKey);

  for (const loc of config.contentLocales) {
    const data = rewriteResult.locales[loc];
    console.log(`  [${loc}] ${data.title} (${data.bodyText.length} chars)`);
  }

  let payload = buildArticlePayload(article, category, rewriteResult, {
    alt: `News - ${category}`,
  });
  payload = preserveSlugs(payload, item, config.contentLocales);
  // Keep existing source URL if we found one
  if (article.url && article.url !== 'https://coinmerce.io') {
    payload.sourceUrl = article.url;
  } else if (payload.sourceUrl === 'https://coinmerce.io') {
    // Try to keep link from existing blocks via rebuild — updateNews uses payload.sourceUrl
    const existingLink =
      item.content?.en?.[1]?.link ||
      item.content?.nl?.[1]?.link ||
      item.content?.[config.defaultLocale]?.[1]?.link;
    if (existingLink) payload.sourceUrl = existingLink;
  }

  await updateNewsArticleContent(client, itemId, payload, config);
  console.log(`  Updated News item: ${itemId}`);
}

async function main() {
  loadEnv();
  const config = loadConfig();

  if (!config.datocmsApiToken) {
    console.error('Missing DATOCMS_API_TOKEN.');
    process.exit(1);
  }
  if (!config.openaiApiKey) {
    console.error('Missing OPENAI_API_KEY.');
    process.exit(1);
  }

  const itemIds = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  if (itemIds.length === 0) {
    console.error('Usage: node src/update-content.js <item-id> [item-id...]');
    process.exit(1);
  }

  const { client, categoryIdByName, config: fullConfig } = await createClientAndCategories(
    config.datocmsApiToken
  );

  for (const itemId of itemIds) {
    try {
      await updateContentForItem(client, categoryIdByName, fullConfig, itemId);
    } catch (err) {
      console.error(`  Failed for ${itemId}: ${err.message}`);
    }
  }

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
