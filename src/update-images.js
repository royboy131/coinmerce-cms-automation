#!/usr/bin/env node
/**
 * Regenerates and updates images on existing DatoCMS News items (text unchanged).
 * Usage: node src/update-images.js <item-id> [item-id...]
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { loadConfig } from './config.js';
import { getArticleImageUrl } from './image.js';
import {
  createClientAndCategories,
  updateNewsItemImages,
  resolveNewsItemCategoryName,
  buildImageContextFromNewsItem,
} from './datocms.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Last two published articles from the previous batch run. */
const DEFAULT_ITEM_IDS = [
  'YEMDzI-QSUao4R0ZPOHuqw',
  'Ey2ridYJR9-hzv3OTE6cZg',
];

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

async function updateImagesForItem(client, categoryIdByName, config, itemId) {
  const item = await client.items.find(itemId);
  if (!item) {
    throw new Error(`News item not found: ${itemId}`);
  }

  const category = resolveNewsItemCategoryName(item, categoryIdByName, config.defaultLocale);
  const imageContext = buildImageContextFromNewsItem(item, category, config.defaultLocale);

  console.log(`Updating image for: ${imageContext.title} [${category}] (${itemId})`);

  const imageResult = await getArticleImageUrl('', category, {
    title: imageContext.title,
    slug: imageContext.slug,
    article: {
      title: imageContext.title,
      description: imageContext.description,
      category,
    },
  });

  const imageSummary = imageResult.localPath
    ? `local file: ${imageResult.localPath}`
    : imageResult.url
      ? `URL: ${imageResult.url}`
      : 'n/a';
  console.log(`  New image: ${imageSummary}`);

  await updateNewsItemImages(client, itemId, imageResult, config);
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
    console.error('Missing OPENAI_API_KEY (required for AI image generation).');
    process.exit(1);
  }

  const itemIds = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  const targets = itemIds.length > 0 ? itemIds : DEFAULT_ITEM_IDS;

  const { client, categoryIdByName, config: fullConfig } = await createClientAndCategories(
    config.datocmsApiToken
  );

  for (const itemId of targets) {
    try {
      await updateImagesForItem(client, categoryIdByName, fullConfig, itemId);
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
