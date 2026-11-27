#!/usr/bin/env node
/**
 * Main run script: fetch Messari feed → select 2 articles → rewrite, image, publish to DatoCMS.
 * Usage: node src/run.js [--dry-run] [--mock] [--show-articles] [--category Ethereum] [--limit 1]
 * --mock: use mock articles instead of NewsAPI.ai (no NEWSAPI_AI_API_KEY needed).
 * --dry-run --show-articles: print rewritten article(s) to terminal without publish or images.
 * Requires: NEWSAPI_AI_API_KEY (unless --mock), DATOCMS_API_TOKEN (unless --dry-run).
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { fetchNewsFeed } from './newsapi.js';
import { fetchNewsFeed as fetchMessariNewsFeed } from './messari.js';
import { fetchNewsFeed as fetchRssNewsFeed } from './rss.js';
import { MOCK_ARTICLES } from './mockArticles.js';
import { selectArticles } from './select.js';
import { enrichArticleWithBody } from './fetchArticleBody.js';
import { rewriteContent } from './rewrite.js';
import { getArticleImageUrl } from './image.js';
import { createClientAndCategories, publishArticle, buildArticlePayload } from './datocms.js';
import { loadConfig } from './config.js';
import { slugFromTitle } from './dast.js';
import { addInternalLinks } from './internalLinks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Prints generated article fields to the terminal for inspection.
 * @param {{ category: string, sourceUrl: string, imageSummary: string, locales: Record<string, { title: string, bodyText: string, previewText: string }> }} fields
 */
function printArticleToTerminal(fields) {
  const sep = '═'.repeat(72);
  console.log(`\n${sep}`);
  console.log('ARTICLE OUTPUT');
  console.log(sep);
  console.log(`Category:   ${fields.category}`);
  console.log(`Source URL: ${fields.sourceUrl}`);
  console.log(`Image:      ${fields.imageSummary}`);
  for (const [loc, data] of Object.entries(fields.locales || {})) {
    console.log(`\n--- [${loc.toUpperCase()}] ${data.title} ---`);
    console.log(`Preview (${data.previewText.length} chars):\n${data.previewText}`);
    console.log(`Body (${data.bodyText.length} chars):\n${data.bodyText}`);
  }
  console.log(`${sep}\n`);
}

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

function parseArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return null;
}

async function run() {
  loadEnv();
  const config = loadConfig();
  const dryRun = process.argv.includes('--dry-run');
  const useMock = process.argv.includes('--mock');
  // NewsAPI.ai → Messari → public RSS. No hard fail on missing paid keys.
  if (!useMock && !config.newsapiAiApiKey && !config.messariApiKey) {
    console.warn('No NEWSAPI_AI_API_KEY / MESSARI_API_KEY — will use public RSS feeds.');
  }
  if (!config.datocmsApiToken && !dryRun) {
    console.error('Missing DATOCMS_API_TOKEN. Set it in .env or environment.');
    process.exit(1);
  }

  let articles;
  if (useMock) {
    console.log('Using mock articles (--mock).');
    articles = [...MOCK_ARTICLES];
  } else {
    try {
      console.log('Fetching NewsAPI.ai news (last 24h)...');
      articles = await fetchNewsFeed({
        apiKey: config.newsapiAiApiKey,
        limit: 50,
      });
    } catch (newsApiErr) {
      console.warn(
        `NewsAPI.ai failed (${newsApiErr.message.slice(0, 120)}). Trying Messari...`
      );
      try {
        if (!config.messariApiKey) throw new Error('No MESSARI_API_KEY');
        articles = await fetchMessariNewsFeed({
          apiKey: config.messariApiKey,
          limit: 50,
        });
      } catch (messariErr) {
        console.warn(
          `Messari failed (${messariErr.message.slice(0, 120)}). Falling back to RSS...`
        );
        articles = await fetchRssNewsFeed({ limit: 50 });
      }
    }
  }
  console.log(`Fetched ${articles.length} articles.`);

  const categoryFilter = parseArgValue('--category');
  const limit = Number.parseInt(parseArgValue('--limit') || '2', 10);
  const selected = selectArticles(articles, limit, categoryFilter ? { category: categoryFilter } : {});
  if (selected.length === 0) {
    console.log(
      categoryFilter
        ? `No articles selected for category "${categoryFilter}". Done.`
        : 'No articles selected. Done.'
    );
    return;
  }
  console.log(`Selected ${selected.length} article(s):`);
  for (const { article, category } of selected) {
    console.log(`  - ${article.title} [${category}]`);
  }

  // Always enrich selected articles with full page body (RSS snippets are too thin).
  console.log('Fetching full source body for selected article(s)...');
  const enrichedSelected = [];
  for (const item of selected) {
    const enriched = await enrichArticleWithBody(item.article, { force: true });
    const bodyLen = (enriched.sourceBody || enriched.description || '').length;
    console.log(`  - body ${bodyLen} chars: ${item.article.title}`);
    enrichedSelected.push({ article: enriched, category: item.category });
  }

  if (dryRun) {
    console.log('Dry run: skipping DatoCMS publish and image generation.');
    const showArticles = process.argv.includes('--show-articles');
    if (showArticles) {
      for (const { article, category } of enrichedSelected) {
        console.log(`\n--- Rewrite preview (no publish): ${article.title}`);
        const { locales } = await rewriteContent(article, config.openaiApiKey);
        printArticleToTerminal({
          category,
          sourceUrl: article.url || '',
          imageSummary: '(skipped in dry run)',
          locales,
        });
      }
    }
    return;
  }

  const { client, categoryIdByName, config: fullConfig } = await createClientAndCategories(config.datocmsApiToken);

  const publishedIds = [];
  for (const { article, category } of enrichedSelected) {
    console.log(`Processing: ${article.title}`);
    const { locales } = await rewriteContent(article, config.openaiApiKey);
    const enTitle = locales.en?.title || locales.nl?.title || article.title || '';
    const slug = slugFromTitle(enTitle);
    const imageResult = await getArticleImageUrl(article.url, category, {
      title: enTitle,
      slug,
      article: { title: article.title, description: article.description, category },
    });

    const imageSummary = imageResult.localPath
      ? `local file: ${imageResult.localPath}`
      : imageResult.url
        ? `URL: ${imageResult.url}`
        : 'n/a';

    printArticleToTerminal({
      category,
      sourceUrl: article.url || '',
      imageSummary,
      locales,
    });

    const payload = buildArticlePayload(article, category, { locales }, imageResult);

    try {
      const result = await publishArticle(client, payload, categoryIdByName, fullConfig);
      console.log(`  Published News item: ${result.id}`);
      publishedIds.push(result.id);
    } catch (err) {
      console.error(`  Failed to publish: ${err.message}`);
    }
  }

  // Add internal links to the freshly published articles (idempotent, guarded).
  if (publishedIds.length > 0) {
    addInternalLinks(publishedIds, 'news');
  }

  console.log('Done.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
