#!/usr/bin/env node
/**
 * Converts Avalanche vs * Word docs in input/knowledge-base/ to KB markdown,
 * then publishes each as a DatoCMS draft (nl/en/de).
 *
 * Usage: node --env-file=.env scripts/publish-kb-from-docx.js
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
const INPUT_DIR = resolve(ROOT, 'input/knowledge-base');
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
 * Normalizes Word text separators and whitespace.
 * @param {string} raw
 * @returns {string}
 */
function normalizeRaw(raw) {
  return String(raw || '')
    .replace(/\u2028|\u2029/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\t+/g, '')
    .trim();
}

/**
 * Parses coin pair from a filename like "Avalanche (AVAX) vs Bitcoin (BTC).docx".
 * @param {string} filename
 * @returns {{ leftName: string, leftTicker: string, rightName: string, rightTicker: string, title: string, slug: string } | null}
 */
function parseFilename(filename) {
  const base = basename(filename, '.docx');
  const m = base.match(
    /^(.+?)\s*\(([A-Z0-9]+)\)\s*vs\s*(.+?)\s*\(([A-Z0-9]+)\)$/i
  );
  if (!m) return null;
  const leftName = m[1].trim();
  const leftTicker = m[2].toUpperCase();
  const rightName = m[3].trim();
  const rightTicker = m[4].toUpperCase();
  const title = `${leftName} (${leftTicker}) vs ${rightName} (${rightTicker})`;
  return {
    leftName,
    leftTicker,
    rightName,
    rightTicker,
    title,
    slug: knowledgeBaseSlugFromTitle(`${leftName} vs ${rightName}`),
  };
}

/**
 * Converts extracted Word text into KB markdown with frontmatter.
 * @param {string} rawText
 * @param {{ title: string, slug: string, leftTicker: string, rightTicker: string }} meta
 * @returns {string}
 */
export function convertComparisonDocToMarkdown(rawText, meta) {
  let text = normalizeRaw(rawText);

  let metaTitle = '';
  let metaDescription = '';
  const titleTagMatch = text.match(
    /Title tag:\s*(.+?)(?=Meta description:|$)/is
  );
  if (titleTagMatch) {
    metaTitle = titleTagMatch[1].replace(/\s+/g, ' ').trim();
    text = text.replace(titleTagMatch[0], '');
  }
  const metaDescMatch = text.match(/Meta description:\s*(.+?)(?=\n[A-Z]|\nAvalanche|$)/is);
  // Simpler: Meta description until next blank-ish or title line
  const mdLine = normalizeRaw(rawText).match(
    /Meta description:\s*([^\n]+)/i
  );
  if (mdLine) metaDescription = mdLine[1].trim();

  // Drop title/meta preamble lines
  text = normalizeRaw(rawText)
    .replace(/^Title tag:.*$/im, '')
    .replace(/^Meta description:.*$/im, '')
    .trim();

  // Split into lines, drop empty-only runs later
  let lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // First non-empty line is H1 (may duplicate title)
  let h1 = lines[0] || meta.title;
  if (/^Avalanche/i.test(h1) && /vs/i.test(h1)) {
    lines = lines.slice(1);
  } else {
    h1 = meta.title;
  }

  const sectionMatchers = [
    {
      re: /^De belangrijkste verschillen tussen /i,
      level: 2,
    },
    {
      re: /^Belangrijkste verschillen in een overzicht:?$/i,
      level: 3,
      title: 'Belangrijkste verschillen in een overzicht',
    },
    { re: /^Wat is Avalanche\??$/i, level: 2 },
    { re: /^Voordelen Avalanche$/i, level: 3 },
    { re: /^Nadelen Avalanche$/i, level: 3 },
    { re: /^Wat is .+\??$/i, level: 2 },
    { re: /^Voordelen /i, level: 3 },
    { re: /^Nadelen /i, level: 3 },
    { re: /^Market cap van /i, level: 2 },
    { re: /^Wat hebben .+ met elkaar gemeen\??$/i, level: 2 },
    { re: /^.+ of .+ kopen\??$/i, level: 2 },
    { re: /^Welke past bij jouw strategie\??$/i, level: 3 },
    { re: /^Veelgestelde vragen$/i, level: 2 },
  ];

  const body = [];
  let inFaq = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Skip disclaimer (publisher adds it)
    if (/geen financieel advies|brengt risico/i.test(line) && line.length < 200) {
      continue;
    }

    if (/^Veelgestelde vragen$/i.test(line)) {
      inFaq = true;
      body.push('', '## Veelgestelde vragen', '');
      continue;
    }

    let matchedSection = null;
    for (const s of sectionMatchers) {
      if (s.re.test(line)) {
        matchedSection = s;
        break;
      }
    }

    if (matchedSection && !inFaq) {
      const title = matchedSection.title || line.replace(/:$/, '');
      body.push('', `${'#'.repeat(matchedSection.level)} ${title}`, '');
      continue;
    }

    // FAQ questions: short lines ending with ?
    if (inFaq && /\?\s*$/.test(line) && line.length < 120 && !/^•/.test(line)) {
      body.push('', `### ${line}`, '');
      continue;
    }

    // Bullets
    if (/^•\s*/.test(line) || /^[-–—]\s+/.test(line)) {
      let item = line.replace(/^•\s*/, '').replace(/^[-–—]\s+/, '').trim();
      // Difference overview often uses "Label: A, B" — keep as bullet
      // Strategy bullets often start with "Coin:"
      if (/^[^:]+:\s+/.test(item) && !item.includes('://')) {
        const colon = item.indexOf(':');
        const label = item.slice(0, colon).trim();
        const rest = item.slice(colon + 1).trim();
        body.push(`- **${label}:** ${rest}`);
      } else {
        body.push(`- ${item}`);
      }
      continue;
    }

    body.push(line);
  }

  if (!metaTitle) {
    metaTitle = `${meta.title}: wat is het verschil? | Coinmerce`;
  }
  if (!metaDescription) {
    metaDescription = `Leer hier wat ${meta.title.split(' vs ')[0]} en ${
      meta.title.split(' vs ')[1]
    } zijn en wat de belangrijkste verschillen en gelijkenissen zijn.`;
  }

  const frontmatter = [
    '---',
    `meta_title: "${metaTitle.replace(/"/g, '\\"')}"`,
    `meta_description: "${metaDescription.replace(/"/g, '\\"')}"`,
    'category: "Crypto"',
    `slug: "${meta.slug}"`,
    `coinsymbol: "${meta.leftTicker}"`,
    `relatedcoinsymbols: "${meta.rightTicker}"`,
    '---',
    '',
    `# ${h1}`,
    '',
  ].join('\n');

  return `${frontmatter}${body.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

async function main() {
  if (!process.env.DATOCMS_API_TOKEN) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }
  if (!process.env.OPENAI_API_KEY) {
    console.error('Missing OPENAI_API_KEY (needed for en/de translation)');
    process.exit(1);
  }

  mkdirSync(OUT_MD_DIR, { recursive: true });
  const files = readdirSync(INPUT_DIR)
    .filter((f) => f.endsWith('.docx'))
    .sort();

  /** @type {Set<string>} */
  const skipSlugs = new Set(['avalanche-vs-binance-coin']);
  // Skip anything already drafted in prior batch reports / generated markdown.
  for (const reportName of ['publish-kb-avalanche-vs.json', 'publish-kb-from-docx.json']) {
    const reportPath = resolve(ROOT, 'output', reportName);
    if (!existsSync(reportPath)) continue;
    try {
      const prev = JSON.parse(readFileSync(reportPath, 'utf8'));
      for (const row of [...(prev.ok || []), ...(prev.skipped || [])]) {
        if (row.slug) skipSlugs.add(row.slug);
      }
    } catch {
      /* ignore bad report */
    }
  }
  if (existsSync(OUT_MD_DIR)) {
    for (const f of readdirSync(OUT_MD_DIR).filter((x) => x.endsWith('.md'))) {
      skipSlugs.add(basename(f, '.md'));
    }
  }

  const report = { startedAt: new Date().toISOString(), ok: [], errors: [], skipped: [] };
  const client = buildClient({ apiToken: process.env.DATOCMS_API_TOKEN });

  for (const file of files) {
    const parsed = parseFilename(file);
    if (!parsed) {
      report.errors.push({ file, error: 'Could not parse filename' });
      console.log(`SKIP (parse): ${file}`);
      continue;
    }
    if (skipSlugs.has(parsed.slug)) {
      report.skipped.push({ file, slug: parsed.slug, reason: 'already drafted' });
      console.log(`SKIP (exists): ${file} → ${parsed.slug}`);
      continue;
    }

    console.log(`\n=== ${file} ===`);
    try {
      const raw = docxToText(join(INPUT_DIR, file));
      const md = convertComparisonDocToMarkdown(raw, parsed);
      const mdPath = join(OUT_MD_DIR, `${parsed.slug}.md`);
      writeFileSync(mdPath, md);
      console.log(`  wrote ${mdPath}`);

      const loaded = loadKnowledgeBaseMarkdown(mdPath);
      console.log(`  translating nl→en/de...`);
      const locales = await translateKnowledgeBaseLocales(loaded, process.env.OPENAI_API_KEY);
      // Ensure slug without tickers on every locale
      for (const loc of Object.keys(locales)) {
        locales[loc].slug = parsed.slug;
      }

      const result = await publishKnowledgeBaseRecord(
        client,
        { locales, canonicalEnabled: false },
        { createAsDraft: true }
      );
      console.log(`  draft id=${result.id} slug=${parsed.slug}`);

      try {
        addInternalLinks([result.id], 'knowledge_base_record', { publish: false });
      } catch (linkErr) {
        console.log(`  (internal links warning: ${linkErr.message.slice(0, 120)})`);
      }

      report.ok.push({
        file,
        id: result.id,
        slug: parsed.slug,
        title: loaded.title,
        url: `https://coinmerce.io/nl/kennisbank/${parsed.slug}/`,
      });
    } catch (err) {
      console.log(`  ERROR ${err.message.slice(0, 250)}`);
      report.errors.push({ file, error: err.message.slice(0, 500) });
    }
  }

  report.finishedAt = new Date().toISOString();
  mkdirSync(resolve(ROOT, 'output'), { recursive: true });
  const outPath = resolve(ROOT, 'output/publish-kb-from-docx.json');
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  // Also merge into a cumulative report for easier skip tracking next run.
  const cumPath = resolve(ROOT, 'output/publish-kb-avalanche-vs.json');
  let cumulative = { ok: [], skipped: [], errors: [] };
  if (existsSync(cumPath)) {
    try {
      cumulative = JSON.parse(readFileSync(cumPath, 'utf8'));
    } catch {
      /* ignore */
    }
  }
  cumulative.ok = [...(cumulative.ok || []), ...report.ok];
  cumulative.skipped = [...(cumulative.skipped || []), ...report.skipped];
  cumulative.errors = [...(cumulative.errors || []), ...report.errors];
  cumulative.finishedAt = report.finishedAt;
  writeFileSync(cumPath, JSON.stringify(cumulative, null, 2));
  console.log(`\nDone. ok=${report.ok.length} skipped=${report.skipped.length} errors=${report.errors.length}`);
  console.log(`Report: ${outPath}`);
  if (report.errors.length) {
    for (const e of report.errors) console.log(`  - ${e.file}: ${e.error}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
