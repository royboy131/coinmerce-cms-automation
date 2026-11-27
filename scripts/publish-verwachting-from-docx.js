#!/usr/bin/env node
/**
 * Converts coin-forecast Word docs in input/knowledge-base/verwachting/ to
 * knowledge-base markdown, then creates DatoCMS drafts (nl / en / de).
 *
 * Usage: node --env-file=.env scripts/publish-verwachting-from-docx.js
 */
import { execFileSync } from 'child_process';
import {
  readdirSync,
  writeFileSync,
  mkdirSync,
  readFileSync,
  existsSync,
} from 'fs';
import { resolve, dirname, basename, join } from 'path';
import { fileURLToPath } from 'url';
import { buildClient } from '@datocms/cma-client-node';
import {
  loadKnowledgeBaseMarkdown,
  translateKnowledgeBaseLocales,
  publishKnowledgeBaseRecord,
  knowledgeBaseSlugFromTitle,
} from '../src/knowledgeBase.js';
import { addInternalLinks } from '../src/internalLinks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const INPUT_DIR = resolve(ROOT, 'input/knowledge-base/verwachting');
const OUT_MD_DIR = resolve(INPUT_DIR, 'generated');

function loadEnv() {
  const path = resolve(ROOT, '.env');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf-8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && process.env[k] == null) process.env[k] = v;
  }
}
loadEnv();

/**
 * Extracts plain text from a .docx via macOS textutil.
 *
 * @param {string} filePath
 * @returns {string}
 */
function docxToText(filePath) {
  return execFileSync('textutil', ['-convert', 'txt', '-stdout', filePath], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
}

/**
 * Converts a Coinmerce verwachting Word export into KB markdown.
 * Handles meta, H2/H3 sections, bullets, scenario tables, and FAQ.
 *
 * @param {string} raw
 * @returns {{ markdown: string, slug: string, ticker: string, title: string }}
 */
export function convertVerwachtingDoc(raw) {
  let text = String(raw || '')
    .replace(/\u2028|\u2029/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();

  // Support both "Meta title: value" and "Meta Title:\nvalue"
  let metaTitle = (text.match(/^Meta title:\s*(.+)$/im)?.[1] || '').trim();
  let metaDescription = (text.match(/^Meta description:\s*(.+)$/im)?.[1] || '').trim();
  if (!metaTitle) {
    metaTitle = (text.match(/^Meta title:\s*\n+\s*(.+)$/im)?.[1] || '').trim();
  }
  if (!metaDescription) {
    metaDescription = (text.match(/^Meta description:\s*\n+\s*(.+)$/im)?.[1] || '').trim();
  }
  text = text
    .replace(/^Meta title:\s*.*$/im, '')
    .replace(/^Meta description:\s*.*$/im, '')
    .trim();
  // Drop leftover standalone meta value lines if they were on the next line
  if (metaTitle) {
    text = text.replace(new RegExp(`^\\s*${escapeRegExp(metaTitle)}\\s*$`, 'm'), '');
  }
  if (metaDescription) {
    text = text.replace(new RegExp(`^\\s*${escapeRegExp(metaDescription)}\\s*$`, 'm'), '');
  }

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^H([123])\s*:\s*/i, (_, n) => `${'#'.repeat(Number(n))} `));

  // First markdown H1, or first plain line
  let h1 = 'Verwachting';
  let startIdx = 0;
  if (/^#\s+/.test(lines[0] || '')) {
    h1 = lines[0].replace(/^#\s+/, '').trim();
    startIdx = 1;
  } else {
    h1 = lines[0] || 'Verwachting';
    startIdx = 1;
  }

  const tickerMatch =
    h1.match(/\(([A-Z0-9.]+)\)/) ||
    text.match(/\bBitcoin\s*\(BTC\)/i) ||
    text.match(/\(([A-Z]{2,10})\)/);
  let ticker = '';
  if (tickerMatch) {
    ticker = (tickerMatch[1] || '').toUpperCase();
    if (/bitcoin/i.test(h1) && !ticker) ticker = 'BTC';
  }
  if (/bitcoin/i.test(h1) && !ticker) ticker = 'BTC';

  const namePart = h1
    .replace(/\s*\([^)]+\)\s*/, ' ')
    .replace(/\s+verwachting.*$/i, '')
    .trim();
  const slug = knowledgeBaseSlugFromTitle(`${namePart} verwachting`);

  const body = [];
  let i = startIdx;

  const flushScenario = (rows) => {
    for (const row of rows) {
      if (row.length >= 4) {
        body.push(`**${row[0]}**`);
        body.push(`- Minimale koers: ${row[1]}`);
        body.push(`- Gemiddelde koers: ${row[2]}`);
        body.push(`- Maximale koers: ${row[3]}`);
        body.push('');
      }
    }
  };

  /**
   * @param {string} line
   * @returns {{ level: number, title: string } | null}
   */
  const isHeading = (line) => {
    const md = line.match(/^(#{1,3})\s+(.+)$/);
    if (md) return { level: md[1].length, title: md[2].trim() };
    if (/^(Neutraal|Bullish|Bearish)\s+scenario\s+\d{4}$/i.test(line)) {
      return { level: 3, title: line };
    }
    if (/^.+\s+verwachting\s+20\d{2}$/i.test(line)) return { level: 2, title: line };
    if (/^.+\s+verwachting\s+op\s+korte\s+termijn$/i.test(line)) return { level: 2, title: line };
    if (/^.+\s+korte termijn verwachting$/i.test(line)) return { level: 2, title: line };
    if (/^Veelgestelde vragen/i.test(line)) return { level: 2, title: line };
    if (/^.+\s+kopen bij Coinmerce$/i.test(line)) return { level: 2, title: line };
    if (
      /^.+\s+(Chain|tokenomics|ecosysteem|fundamentals|technologie)/i.test(line) &&
      line.length < 80
    ) {
      return { level: 2, title: line };
    }
    return null;
  };

  const isFaqQuestion = (line) =>
    /\?\s*$/.test(line) && line.length < 140 && !/^•/.test(line) && !/^#{1,3}\s/.test(line);

  while (i < lines.length) {
    const line = lines[i];

    if (
      /geen financieel advies/i.test(line) &&
      /educatieve doeleinden|uitsluitend bedoeld/i.test(line)
    ) {
      i += 1;
      continue;
    }

    if (line === 'Scenario' && lines[i + 1] === 'Minimale koers') {
      i += 4;
      const values = [];
      while (i < lines.length && values.length < 4) {
        values.push(lines[i]);
        i += 1;
      }
      if (values.length === 4) flushScenario([values]);
      continue;
    }

    const heading = isHeading(line);
    if (heading) {
      body.push('', `${'#'.repeat(heading.level)} ${heading.title}`, '');
      i += 1;
      continue;
    }

    if (isFaqQuestion(line) && body.some((b) => /^## Veelgestelde vragen/i.test(b))) {
      body.push('', `### ${line}`, '');
      i += 1;
      continue;
    }

    if (/^•\s*/.test(line) || /^[-–—]\s+/.test(line)) {
      body.push(`- ${line.replace(/^•\s*/, '').replace(/^[-–—]\s+/, '').trim()}`);
      i += 1;
      continue;
    }

    body.push(line);
    i += 1;
  }

  const markdown = [
    '---',
    `meta_title: "${(metaTitle || `${h1} | Coinmerce`).replace(/"/g, '\\"')}"`,
    `meta_description: "${(metaDescription || '').replace(/"/g, '\\"')}"`,
    'category: "Koersverwachting"',
    `slug: "${slug}"`,
    ticker ? `coinsymbol: "${ticker}"` : null,
    '---',
    '',
    `# ${h1}`,
    '',
    body.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    '',
  ]
    .filter((x) => x !== null)
    .join('\n');

  return { markdown, slug, ticker, title: h1 };
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function main() {
  if (!process.env.DATOCMS_API_TOKEN) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }
  if (!process.env.OPENAI_API_KEY) {
    console.error('Missing OPENAI_API_KEY');
    process.exit(1);
  }

  mkdirSync(OUT_MD_DIR, { recursive: true });
  const files = readdirSync(INPUT_DIR)
    .filter((f) => f.endsWith('.docx'))
    .sort((a, b) => a.localeCompare(b, 'nl'));

  /** @type {Set<string>} */
  const skipSlugs = new Set();
  if (existsSync(OUT_MD_DIR)) {
    for (const f of readdirSync(OUT_MD_DIR).filter((x) => x.endsWith('.md'))) {
      skipSlugs.add(basename(f, '.md'));
    }
  }

  const report = { startedAt: new Date().toISOString(), ok: [], errors: [], skipped: [] };
  const client = buildClient({ apiToken: process.env.DATOCMS_API_TOKEN });

  for (const file of files) {
    process.stdout.write(`\n=== ${file} ===\n`);
    try {
      const raw = docxToText(join(INPUT_DIR, file));
      const converted = convertVerwachtingDoc(raw);

      if (skipSlugs.has(converted.slug)) {
        report.skipped.push({ file, slug: converted.slug, reason: 'already generated' });
        console.log(`SKIP (exists): ${converted.slug}`);
        continue;
      }

      const mdPath = join(OUT_MD_DIR, `${converted.slug}.md`);
      writeFileSync(mdPath, converted.markdown);
      console.log(`wrote ${mdPath}`);

      const loaded = loadKnowledgeBaseMarkdown(mdPath);
      console.log('translating nl→en/de...');
      const locales = await translateKnowledgeBaseLocales(
        loaded,
        process.env.OPENAI_API_KEY
      );
      for (const loc of Object.keys(locales)) {
        locales[loc].slug = converted.slug;
        locales[loc].category = 'Koersverwachting';
      }

      const result = await publishKnowledgeBaseRecord(
        client,
        { locales, canonicalEnabled: false },
        { createAsDraft: true }
      );
      console.log(`draft id=${result.id} slug=${converted.slug}`);

      try {
        addInternalLinks([result.id], 'knowledge_base_record', { publish: false });
      } catch (linkErr) {
        console.log(`internal links warning: ${linkErr.message.slice(0, 140)}`);
      }

      skipSlugs.add(converted.slug);
      report.ok.push({
        file,
        id: result.id,
        slug: converted.slug,
        title: converted.title,
        url: `https://coinmerce.io/nl/kennisbank/${converted.slug}/`,
      });
    } catch (err) {
      console.log(`ERROR ${err.message.slice(0, 250)}`);
      report.errors.push({ file, error: err.message.slice(0, 500) });
    }
  }

  report.finishedAt = new Date().toISOString();
  mkdirSync(resolve(ROOT, 'output'), { recursive: true });
  const outPath = resolve(ROOT, 'output/publish-kb-verwachting.json');
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(
    `\nDone. ok=${report.ok.length} skipped=${report.skipped.length} errors=${report.errors.length}`
  );
  console.log(`Report: ${outPath}`);
  if (report.errors.length) {
    for (const e of report.errors) console.log(`  - ${e.file}: ${e.error}`);
  }
}

const isDirectRun =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
