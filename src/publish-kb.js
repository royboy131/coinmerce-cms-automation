#!/usr/bin/env node
/**
 * Publishes a knowledge base markdown file to DatoCMS (knowledge_base_record).
 * Usage: node src/publish-kb.js [path-to-markdown]
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient } from '@datocms/cma-client-node';
import { loadConfig } from './config.js';
import {
  loadKnowledgeBaseMarkdown,
  translateKnowledgeBaseLocales,
  publishKnowledgeBaseRecord,
} from './knowledgeBase.js';
import { addInternalLinks } from './internalLinks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_FILE = resolve(__dirname, '..', 'docs', 'knowledge-base', 'binance-naar-coinmerce.md');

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

async function main() {
  loadEnv();
  const config = loadConfig();
  const filePath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : DEFAULT_FILE;

  if (!config.datocmsApiToken) {
    console.error('Missing DATOCMS_API_TOKEN.');
    process.exit(1);
  }

  const { title, bodyMarkdown, category, metaTitle, metaDescription } =
    loadKnowledgeBaseMarkdown(filePath);

  console.log(`Publishing knowledge base article: ${title}`);
  console.log(`Source: ${filePath}`);
  console.log(`Category: ${category}`);
  if (metaTitle) console.log(`Meta title: ${metaTitle}`);
  if (metaDescription) console.log(`Meta description: ${metaDescription}`);

  let locales;
  if (config.openaiApiKey) {
    console.log('Translating to en and de (this can take a few minutes for long articles)...');
    locales = await translateKnowledgeBaseLocales(
      { title, bodyMarkdown, category, metaTitle, metaDescription },
      config.openaiApiKey
    );
  } else {
    console.warn('No OPENAI_API_KEY — publishing Dutch only.');
    locales = { nl: { title, bodyMarkdown, category, metaTitle, metaDescription } };
  }

  const client = buildClient({ apiToken: config.datocmsApiToken });
  const result = await publishKnowledgeBaseRecord(
    client,
    { locales, canonicalEnabled: false },
    { createAsDraft: config.createAsDraft }
  );

  console.log(`Published knowledge base record: ${result.id}`);
  for (const loc of Object.keys(locales)) {
    console.log(`  [${loc}] ${locales[loc].title}`);
  }

  // Add internal links to the freshly published KB record (idempotent, guarded).
  // Drafts are left as drafts by the linker's publish-guard, so this respects
  // the createAsDraft setting used above.
  addInternalLinks([result.id], 'knowledge_base_record', { publish: !config.createAsDraft });

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
