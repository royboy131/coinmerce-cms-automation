/**
 * Cleanup Binance overstap KB drafts:
 * - Convert broken pipe-tables into readable bullet lists
 * - Strip editorial placeholders ([License…], [Mention… Compliance], etc.)
 * Leaves records as drafts (does not publish).
 *
 * Usage: node --env-file=.env scripts/cleanup-binance-overstap-drafts.js
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient } from '@datocms/cma-client-node';
import {
  convertMarkdownTablesToLists,
  markdownToKnowledgeBaseDast,
} from '../src/knowledgeBase.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const REPORT_PATH = resolve(ROOT, 'output/publish-kb-binance-overstap-fr-es.json');
const CACHE_DIR = resolve(ROOT, 'output/binance-overstap-translations');

const PLACEHOLDER_RE =
  /\s*\[(?:Mention[^\]]*Compliance[^\]]*|Mention de risque[^\]]*|Mention à valider[^\]]*|Mention a validar[^\]]*|Texto pendiente[^\]]*|Advertencia[^\]]*Compliance[^\]]*|License number[^\]]*|Numéro d'agrément[^\]]*|Número de autorización[^\]]*|Zulassungsnummer[^\]]*|Vergunningnummer[^\]]*|Chiffres clés à valider[^\]]*|Key figures to validate[^\]]*|Cijfers te valideren[^\]]*|Kennzahlen[^\]]*)\]/gi;

/**
 * Convert DAST document to rough markdown (headings, paragraphs, lists).
 * @param {object} dast
 * @returns {string}
 */
function dastToMarkdown(dast) {
  const doc = dast?.document || dast;
  if (!doc) return '';
  const lines = [];

  const inline = (nodes) => {
    if (!nodes) return '';
    return nodes
      .map((n) => {
        if (n.type === 'span') {
          let t = n.value || '';
          if (n.marks?.includes('strong') || n.marks?.includes('bold')) t = `**${t}**`;
          return t;
        }
        if (n.type === 'link') return inline(n.children);
        if (n.children) return inline(n.children);
        return '';
      })
      .join('');
  };

  const walk = (node, listPrefix = null) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, listPrefix));
      return;
    }
    switch (node.type) {
      case 'root':
        walk(node.children);
        break;
      case 'heading': {
        const level = Math.min(Math.max(node.level || 2, 1), 3);
        lines.push(`${'#'.repeat(level)} ${inline(node.children).trim()}`);
        lines.push('');
        break;
      }
      case 'paragraph': {
        const t = inline(node.children).trim();
        if (t) lines.push(t, '');
        break;
      }
      case 'list': {
        const ordered = node.style === 'numbered' || node.style === 'decimal';
        (node.children || []).forEach((item, idx) => {
          const prefix = ordered ? `${idx + 1}. ` : '- ';
          const itemText = (item.children || [])
            .map((child) => {
              if (child.type === 'paragraph') return inline(child.children);
              return inline(child.children || [child]);
            })
            .join(' ')
            .trim();
          lines.push(`${prefix}${itemText}`);
        });
        lines.push('');
        break;
      }
      case 'thematicBreak':
        lines.push('---', '');
        break;
      default:
        if (node.children) walk(node.children);
    }
  };

  walk(doc);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Date cell at the start of a table row (EN/NL/DE/FR/ES). */
const DATE_CELL_RE =
  /((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4}|\d{1,2}\s+(?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+\d{4}|\d{1,2}\.\s*(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+\d{4}|\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+\d{4}|1er\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+\d{4}|\d{1,2}\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+\d{4})/gi;

/**
 * Parse a broken date pipe-table into markdown bullets.
 * @param {string} block
 * @returns {string|null}
 */
function dateTableToBullets(block) {
  const datePipeRe = new RegExp(`${DATE_CELL_RE.source}\\s*\\|`, 'gi');
  const starts = [...block.matchAll(datePipeRe)];
  if (starts.length < 2) return null;
  const bullets = [];
  for (let i = 0; i < starts.length; i += 1) {
    const date = starts[i][1].replace(/\s+/g, ' ').trim();
    const valueStart = starts[i].index + starts[i][0].length;
    const valueEnd = i + 1 < starts.length ? starts[i + 1].index : block.length;
    let desc = block
      .slice(valueStart, valueEnd)
      .replace(/\s*---\s*\|\s*---\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Stop description before trailing prose that follows the table
    desc = desc.replace(
      /\s+(?:After |Na |Después |Nach |Cette information|This information|Deze informatie|Esta información|Diese Informationen).*$/i,
      ''
    );
    if (date && desc) bullets.push(`- **${date}:** ${desc}`);
  }
  return bullets.length ? `${bullets.join('\n')}\n` : null;
}

/**
 * Space-separated FR/ES date timelines from the PDF (no pipes).
 * @param {string} block
 * @returns {string|null}
 */
function spacedDateTimelineToBullets(block) {
  const dateRe = new RegExp(DATE_CELL_RE.source, 'gi');
  const starts = [...block.matchAll(dateRe)];
  if (starts.length < 2) return null;
  // Only treat as a timeline if it looks like a table header was present
  if (!/(?:Date|Datum|Fecha|Ce qui se passe|Qué ocurre|What Happens|Wat er gebeurt|Was passiert)/i.test(block)) {
    return null;
  }
  const bullets = [];
  for (let i = 0; i < starts.length; i += 1) {
    const date = starts[i][1].replace(/\s+/g, ' ').trim();
    const valueStart = starts[i].index + starts[i][0].length;
    const valueEnd = i + 1 < starts.length ? starts[i + 1].index : block.length;
    let desc = block
      .slice(valueStart, valueEnd)
      .replace(/\s+/g, ' ')
      .trim();
    desc = desc.replace(
      /\s+(?:Après |After |Na |Después |Nach |Cette information|This information|Deze informatie|Esta información|Diese Informationen).*$/i,
      ''
    );
    if (date && desc) bullets.push(`- **${date}:** ${desc}`);
  }
  return bullets.length ? `${bullets.join('\n')}\n` : null;
}

/**
 * Turn broken "Date | What happens --- | --- date | desc" blocks into bullets.
 * @param {string} markdown
 * @returns {string}
 */
function fixBrokenPipeTables(markdown) {
  let text = convertMarkdownTablesToLists(markdown);

  // Flattened date tables (common after PDF → translate)
  text = text.replace(
    /(?:^|\n)(?:Date|Datum|Fecha)\s*\|\s*(?:What Happens|Wat er gebeurt|Wat gebeurt er|Qué ocurre|Was passiert)[\s\S]*?(?=\n(?:After |Na |Después |Nach |## )|$)/gi,
    (full) => {
      const bullets = dateTableToBullets(full);
      return bullets ? `\n${bullets}\n` : full;
    }
  );

  // Also catch blocks that lost the header but still have date|desc rows
  text = text.replace(
    /(?:^|\n)((?:(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4}\s*\|[^\n]*)(?:\n(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s*\d{4}\s*\|[^\n]*))+)/g,
    (full, body) => {
      const bullets = dateTableToBullets(body);
      return bullets ? `\n${bullets}\n` : full;
    }
  );

  // FR/ES PDF timelines without pipes
  text = text.replace(
    /(?:Date\s+Ce qui se passe|Fecha\s+Qué ocurre)[\s\S]*?(?=\n(?:Après |After |Na |Después |Nach |## )|(?:Après le|After |Na |Después del|Nach dem)\s+\d|$)/gi,
    (full) => {
      const bullets = spacedDateTimelineToBullets(full);
      return bullets ? `\n${bullets}\n` : full;
    }
  );
  // Inline variant on same paragraph
  text = text.replace(
    /Date\s+Ce qui se passe\s+1er[\s\S]*?31\s+décembre\s+\d{4}\s+[^#]+?(?=\s+Après|\s+Cette information|##|$)/gi,
    (full) => {
      const bullets = spacedDateTimelineToBullets(full);
      return bullets ? `\n${bullets}\n` : full;
    }
  );
  text = text.replace(
    /Fecha\s+Qué ocurre\s+1\s+de\s+julio[\s\S]*?31\s+de\s+diciembre\s+de\s+\d{4}\s+[^#]+?(?=\s+Después|\s+Esta información|##|$)/gi,
    (full) => {
      const bullets = spacedDateTimelineToBullets(full);
      return bullets ? `\n${bullets}\n` : full;
    }
  );

  text = convertMarkdownTablesToLists(text);
  return text;
}/**
 * Strip editorial placeholders and tidy whitespace.
 * @param {string} markdown
 * @returns {string}
 */
function stripPlaceholders(markdown) {
  let text = markdown.replace(PLACEHOLDER_RE, '');
  // Also catch shorter/variant brackets left over
  text = text.replace(/\s*\[(?:[^\]]*(?:Compliance|ESMA|agrément|autorización|Zulassung|vergunning|à ajouter|to be added|toe te voegen|hinzuzufügen|à valider|to validate|te valideren|zu prüfen)[^\]]*)\]/gi, '');
  text = text.replace(/[ \t]+\n/g, '\n');
  text = text.replace(/ +([.,;:])/g, '$1');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

function cleanMarkdown(markdown) {
  return stripPlaceholders(fixBrokenPipeTables(markdown || ''));
}

async function main() {
  const token = process.env.DATOCMS_API_TOKEN;
  if (!token) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }
  const report = JSON.parse(readFileSync(REPORT_PATH, 'utf-8'));
  const client = buildClient({ apiToken: token });
  const summary = [];

  for (const row of report) {
    console.log(`\n=== ${row.slug} (${row.id}) ===`);
    // eslint-disable-next-line no-await-in-loop
    const item = await client.items.find(row.id);
    const content = { ...(item.content || {}) };
    let changed = false;

    for (const loc of Object.keys(content)) {
      const before = dastToMarkdown(content[loc]);
      let md = before;

      // Prefer cached translation markdown when available (cleaner source)
      const cachePath = resolve(CACHE_DIR, `${row.id}-${loc}.json`);
      if (existsSync(cachePath)) {
        const cached = JSON.parse(readFileSync(cachePath, 'utf-8'));
        if (cached.bodyMarkdown) md = cached.bodyMarkdown;
      } else if (loc === row.locale && row.markdown && existsSync(row.markdown)) {
        const raw = readFileSync(row.markdown, 'utf-8');
        md = raw.replace(/^---[\s\S]*?---\s*/, '');
      }

      const cleaned = cleanMarkdown(md);
      const beforeCleaned = cleanMarkdown(before);
      if (cleaned !== beforeCleaned) {
        content[loc] = markdownToKnowledgeBaseDast(cleaned);
        changed = true;
        const hadPlaceholder =
          /\[(?:Mention|License|Numéro|Texto|Advertencia|Chiffres)[^\]]*\]/i.test(md);
        const hadTable = /\|/.test(md) || /Date\s*\|/i.test(md);
        console.log(
          `  [${loc}] cleaned (placeholders=${hadPlaceholder}, tables=${hadTable}, ${beforeCleaned.length}→${cleaned.length})`
        );

        // Refresh cache if present
        if (existsSync(cachePath)) {
          const cached = JSON.parse(readFileSync(cachePath, 'utf-8'));
          cached.bodyMarkdown = cleaned;
          writeFileSync(cachePath, JSON.stringify(cached, null, 2), 'utf-8');
        }
      } else {
        // Still rewrite if DAST was built from uncleaned markdown source
        content[loc] = markdownToKnowledgeBaseDast(cleaned);
        changed = true;
        console.log(`  [${loc}] rewritten (${cleaned.length} chars)`);
      }
    }

    if (changed) {
      // eslint-disable-next-line no-await-in-loop
      await client.items.update(row.id, { content });
      console.log('  → updated (draft)');
      summary.push({ id: row.id, slug: row.slug, updated: true });
    } else {
      summary.push({ id: row.id, slug: row.slug, updated: false });
    }
  }

  const out = resolve(ROOT, 'output/cleanup-binance-overstap-drafts.json');
  writeFileSync(out, JSON.stringify(summary, null, 2), 'utf-8');
  console.log('\nDone.', out);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
