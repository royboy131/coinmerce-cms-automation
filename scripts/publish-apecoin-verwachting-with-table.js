/**
 * Publish ApeCoin verwachting from Word with auto table detection:
 * - Overview matrix Jaar × Bearish/Neutraal/Bullish → comparison_table
 * - Per-year Ondergrens/Middenwaarde/Bovengrens under tussenkoppen → comparison_table
 * Narrative stays plain DAST.
 *
 * Usage:
 *   node --env-file=.env scripts/publish-apecoin-verwachting-with-table.js
 *   PUBLISH=true node --env-file=.env scripts/publish-apecoin-verwachting-with-table.js
 *   UPDATE_ID=EPIe1K6lSMy2ySfguOwIUg node --env-file=.env scripts/publish-apecoin-verwachting-with-table.js
 */
import { execFileSync } from 'child_process';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient, buildBlockRecord, generateId } from '@datocms/cma-client-node';
import {
  markdownToKnowledgeBaseDast,
  ensureKnowledgeBaseDisclaimer,
  translateKnowledgeBaseLocales,
  KNOWLEDGE_BASE_RECORD_TYPE_ID,
} from '../src/knowledgeBase.js';
import { enforceEnglishGlossary } from '../src/rewrite.js';
import { addInternalLinks } from '../src/internalLinks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DOCX =
  process.env.APECOIN_DOCX ||
  '/Users/roydejong/Downloads/apecoin-verwachting.docx';
const OUT_DIR = resolve(ROOT, 'output');
const REPORT = resolve(ROOT, 'output/publish-apecoin-verwachting.json');
const EXISTING_ID = process.env.UPDATE_ID || 'EPIe1K6lSMy2ySfguOwIUg';

const TYPE = {
  comparison_table: 'DggnRHUsSt633IkjNPAYVw',
  table: 'KJJp_GpaQ4KJq9xLL9bQRA',
  table_header: 'H2iwJONUQsuyYi_f1ZZ5Ag',
  table_row: 'SwO6uXv8TJOMRwGKcMsRmA',
  rich_text: 'Rere_uuVSfaNLcpiK7M1dQ',
};

function loadEnv() {
  const path = resolve(ROOT, '.env');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && process.env[k] == null) process.env[k] = v;
  }
}

function docxToText(filePath) {
  return execFileSync('textutil', ['-convert', 'txt', '-stdout', filePath], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
}

function richText(markdown) {
  return buildBlockRecord({
    id: generateId(),
    item_type: { type: 'item_type', id: TYPE.rich_text },
    rich_text: markdown,
  });
}

function tableHeader(label) {
  return buildBlockRecord({
    id: generateId(),
    item_type: { type: 'item_type', id: TYPE.table_header },
    label,
    icon: null,
  });
}

function tableRow(name, cells) {
  return buildBlockRecord({
    id: generateId(),
    item_type: { type: 'item_type', id: TYPE.table_row },
    name: richText(name),
    cells: cells.map((c) => richText(c)),
  });
}

function buildComparisonTableBlock({ title, description, caption, headers, rows }) {
  const table = buildBlockRecord({
    id: generateId(),
    item_type: { type: 'item_type', id: TYPE.table },
    title,
    description,
    caption,
    headers: headers.map(tableHeader),
    rows: rows.map(([name, ...cells]) => tableRow(name, cells)),
  });
  return buildBlockRecord({
    id: generateId(),
    item_type: { type: 'item_type', id: TYPE.comparison_table },
    comparison_table: table,
  });
}

const RANGE_RE =
  /^Ondergrens\s+(€[\d.,]+)\s*[·•]\s*Middenwaarde\s+(€[\d.,]+)\s*[·•]\s*Bovengrens\s+(€[\d.,]+)$/i;
const SCENARIO_RE = /^(Neutraal|Bullish|Bearish)\s+scenario\s+(20\d{2})$/i;

function parseRangeLine(line) {
  const m = line.match(RANGE_RE);
  if (!m) return null;
  return [m[1], m[2], m[3]];
}

/**
 * Parse ApeCoin Word export into meta + markdown parts + tables.
 * - Overview: Jaar × Bearish/Neutraal/Bullish
 * - Per year tussenkop: Scenario × Ondergrens/Middenwaarde/Bovengrens
 */
export function parseApecoinDoc(raw) {
  let text = String(raw || '')
    .replace(/\u2028|\u2029/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();

  const metaTitle =
    text.match(/SEO-titel\s*\n?\s*(.+)/i)?.[1]?.trim() ||
    'ApeCoin verwachting 2026–2030 | Coinmerce';
  const metaDescription =
    text.match(/Metabeschrijving\s*\n?\s*(.+)/i)?.[1]?.trim() || '';
  const suggestedUrl = text.match(/Voorgestelde URL\s*\n?\s*(.+)/i)?.[1]?.trim() || '';
  const slug =
    suggestedUrl.replace(/^\/nl\/kennisbank\//, '').replace(/\/$/, '') ||
    'apecoin-verwachting';

  text = text
    .replace(/SEO-titel\s*\n?\s*.+/i, '')
    .replace(/Metabeschrijving\s*\n?\s*.+/i, '')
    .replace(/Voorgestelde URL\s*\n?\s*.+/i, '')
    .trim();

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const h1 = lines[0] || 'ApeCoin (APE) verwachting 2026–2030';
  const before = [];
  /** @type {Array<{type:'md', lines:string[]}|{type:'year_table', year:string, rows:string[][]}>} */
  const afterSegments = [];
  let mdBuf = [];
  let i = 1;
  let mode = 'before'; // before | table | after
  const overviewRows = [];
  /** Collect scenario rows while scanning a year block */
  let pendingYearScenarios = null; // { year, rows: [[name, lo, mid, hi], ...] }

  function flushMd() {
    const joined = mdBuf.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (joined) afterSegments.push({ type: 'md', markdown: joined });
    mdBuf = [];
  }

  function flushYearTable() {
    if (pendingYearScenarios?.rows?.length) {
      flushMd();
      afterSegments.push({
        type: 'year_table',
        year: pendingYearScenarios.year,
        rows: pendingYearScenarios.rows,
      });
    }
    pendingYearScenarios = null;
  }

  function pushHeadingOrText(line, asHeading) {
    if (mode === 'before') {
      if (asHeading) before.push('', `## ${line}`, '');
      else before.push(line);
      return;
    }
    // after: if we hit a new year heading, flush previous year table first
    if (asHeading && /^ApeCoin verwachting 20\d{2}$/i.test(line)) {
      flushYearTable();
    }
    if (asHeading) mdBuf.push('', `## ${line}`, '');
    else mdBuf.push(line);
  }

  while (i < lines.length) {
    const line = lines[i];

    if (
      mode === 'before' &&
      line === 'Jaar' &&
      lines[i + 1] === 'Bearish' &&
      lines[i + 2] === 'Neutraal' &&
      lines[i + 3] === 'Bullish'
    ) {
      mode = 'table';
      i += 4;
      continue;
    }

    if (mode === 'table') {
      if (/^20(2[6-9]|30)$/.test(line)) {
        const year = line;
        const bear = lines[i + 1];
        const neu = lines[i + 2];
        const bull = lines[i + 3];
        if (bear && neu && bull && /€/.test(bear)) {
          overviewRows.push([year, bear, neu, bull]);
          i += 4;
          continue;
        }
      }
      mode = 'after';
      // fall through
    }

    if (mode === 'before' || mode === 'after') {
      if (/geen financieel advies/i.test(line) && /cryptocurrenc/i.test(line)) {
        i += 1;
        continue;
      }

      // Year scenario → table rows (skip H3 + range line from markdown)
      const scen = line.match(SCENARIO_RE);
      if (scen && mode === 'after') {
        const kind = scen[1];
        const year = scen[2];
        const range = parseRangeLine(lines[i + 1] || '');
        if (range) {
          if (!pendingYearScenarios || pendingYearScenarios.year !== year) {
            // starting new year scenario group — keep narrative already in mdBuf
            if (pendingYearScenarios) flushYearTable();
            pendingYearScenarios = { year, rows: [] };
          }
          // Prefer Neutraal, Bullish, Bearish order as in source
          pendingYearScenarios.rows.push([kind, ...range]);
          i += 2;
          continue;
        }
      }

      if (/^ApeCoin verwachting 20\d{2}$/i.test(line)) {
        pushHeadingOrText(line, true);
        i += 1;
        continue;
      }
      if (
        /^ApeCoin verwachting op korte termijn$/i.test(line) ||
        /^Toekomstige ontwikkelingen$/i.test(line) ||
        /^ApeCoin koersscenario/i.test(line) ||
        /^Hoe zijn de bedragen berekend/i.test(line) ||
        /^ApeCoin kopen bij Coinmerce$/i.test(line) ||
        /^Veelgestelde vragen/i.test(line) ||
        /^Bronnen$/i.test(line)
      ) {
        if (mode === 'after') {
          flushYearTable();
          // Non-year major heading
          mdBuf.push('', `## ${line}`, '');
        } else {
          before.push('', `## ${line}`, '');
        }
        i += 1;
        continue;
      }

      if (
        /\?\s*$/.test(line) &&
        line.length < 140 &&
        (mdBuf.some((x) => /^## Veelgestelde vragen/i.test(x)) ||
          afterSegments.some(
            (s) => s.type === 'md' && /## Veelgestelde vragen/i.test(s.markdown)
          ))
      ) {
        mdBuf.push('', `### ${line}`, '');
        i += 1;
        continue;
      }
      if (/^•\s*/.test(line) || /^\t•/.test(line)) {
        const bullet = `- ${line.replace(/^\t?•\s*/, '').trim()}`;
        if (mode === 'before') before.push(bullet);
        else mdBuf.push(bullet);
        i += 1;
        continue;
      }

      if (mode === 'before') before.push(line);
      else mdBuf.push(line);
      i += 1;
      continue;
    }

    i += 1;
  }

  flushYearTable();
  flushMd();

  const yearTables = afterSegments.filter((s) => s.type === 'year_table');
  const classification = {
    plainTextSections: [
      'intro',
      'korte termijn',
      'toekomst',
      'jaar-narratief',
      'berekening',
      'FAQ',
      'kopen',
      'bronnen',
    ],
    overviewTable: overviewRows.length
      ? {
          type: 'comparison_table',
          reason: 'Expliciete matrix Jaar × Bearish/Neutraal/Bullish met €-ranges',
          rows: overviewRows.length,
        }
      : null,
    yearTables: yearTables.map((t) => ({
      type: 'comparison_table',
      year: t.year,
      reason: `Tussenkop ${t.year}: Scenario × Ondergrens/Middenwaarde/Bovengrens`,
      rows: t.rows.length,
    })),
    prosCons: null,
  };

  // Flat after markdown (without year scenario lines) for preview/translate source
  const afterMarkdown = afterSegments
    .filter((s) => s.type === 'md')
    .map((s) => s.markdown)
    .join('\n\n');

  return {
    metaTitle,
    metaDescription,
    slug,
    title: h1,
    beforeMarkdown: before.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    afterMarkdown,
    afterSegments,
    overviewRows,
    classification,
  };
}

function mergeSegmentsToDast(beforeMd, overviewBlock, afterSegments, yearBlockBuilder) {
  const before = markdownToKnowledgeBaseDast(beforeMd || '');
  const children = [...before.document.children];
  if (overviewBlock) {
    children.push({ type: 'block', item: overviewBlock });
  }
  for (const seg of afterSegments) {
    if (seg.type === 'md') {
      const d = markdownToKnowledgeBaseDast(seg.markdown || ' ');
      children.push(...d.document.children);
    } else if (seg.type === 'year_table') {
      const block = yearBlockBuilder(seg);
      children.push({ type: 'block', item: block });
    }
  }
  return {
    schema: 'dast',
    document: { type: 'root', children },
  };
}

// Frontend renders row.name as column 0 under headers[0], then cells under headers[1..].
// So the first header MUST label the name column (Scenario / Jaar).
const TABLE_COPY = {
  nl: {
    overview: {
      title: 'ApeCoin koersscenario’s 2026–2030',
      description:
        'Mogelijke koersontwikkeling per jaar in euro’s per APE (stand 31 december).',
      caption: 'Bearish, neutraal en bullish scenario’s op basis van het rekenmodel.',
      headers: ['Jaar', 'Bearish', 'Neutraal', 'Bullish'],
    },
    year: (year) => ({
      title: `ApeCoin scenario’s ${year}`,
      description: `Ondergrens, middenwaarde en bovengrens per scenario voor ${year} (euro per APE).`,
      caption: `Neutraal, bullish en bearish scenario ${year}.`,
      headers: ['Scenario', 'Ondergrens', 'Middenwaarde', 'Bovengrens'],
      rowLabels: { Neutraal: 'Neutraal', Bullish: 'Bullish', Bearish: 'Bearish' },
    }),
  },
  en: {
    overview: {
      title: 'ApeCoin price scenarios 2026–2030',
      description:
        'Possible price development per year in euros per APE (as of 31 December).',
      caption: 'Bearish, neutral and bullish scenarios based on the model.',
      headers: ['Year', 'Bearish', 'Neutral', 'Bullish'],
    },
    year: (year) => ({
      title: `ApeCoin scenarios ${year}`,
      description: `Lower bound, mid value and upper bound per scenario for ${year} (euro per APE).`,
      caption: `Neutral, bullish and bearish scenario ${year}.`,
      headers: ['Scenario', 'Lower bound', 'Mid value', 'Upper bound'],
      rowLabels: { Neutraal: 'Neutral', Bullish: 'Bullish', Bearish: 'Bearish' },
    }),
  },
  de: {
    overview: {
      title: 'ApeCoin-Kursszenarien 2026–2030',
      description:
        'Mögliche Kursentwicklung pro Jahr in Euro je APE (Stand 31. Dezember).',
      caption: 'Bearish-, neutrale und bullish-Szenarien auf Basis des Rechenmodells.',
      headers: ['Jahr', 'Bearish', 'Neutral', 'Bullish'],
    },
    year: (year) => ({
      title: `ApeCoin-Szenarien ${year}`,
      description: `Untergrenze, Mittelwert und Obergrenze je Szenario für ${year} (Euro je APE).`,
      caption: `Neutrales, bullishes und bearishes Szenario ${year}.`,
      headers: ['Szenario', 'Untergrenze', 'Mittelwert', 'Obergrenze'],
      rowLabels: { Neutraal: 'Neutral', Bullish: 'Bullish', Bearish: 'Bearish' },
    }),
  },
};

function localizeYearRows(rows, loc) {
  const labels = TABLE_COPY[loc].year('').rowLabels;
  return rows.map(([name, ...cells]) => [labels[name] || name, ...cells]);
}

/** Match H2 year sections across NL/EN/DE (forecast/expectation/verwachting/…). */
const YEAR_H2_RE =
  /^##\s+[^\n]*\b(20(?:2[6-9]|30))\b[^\n]*$/gim;

function stripScenarioLines(chunk) {
  return chunk
    .split('\n')
    .filter((l) => {
      const t = l.trim();
      if (/^###?\s*(Neutral|Neutraal|Bullish|Bearish)\s+(scenario|Szenario)/i.test(t))
        return false;
      if (/^(Lower bound|Ondergrens|Untergrenze)\s+€/i.test(t)) return false;
      if (
        /Ondergrens|Middenwaarde|Bovengrens|Lower bound|Mid value|Upper bound|Untergrenze|Mittelwert|Obergrenze/.test(
          t
        ) &&
        /€/.test(t) &&
        t.length < 120
      )
        return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function localizeAfterSegments(segments, translatedBody) {
  // Rebuild after-overview segments from the translated body.
  // NEVER fall back to NL markdown — that leaked Dutch into EN.
  if (!translatedBody) {
    return segments.filter((s) => s.type === 'year_table');
  }
  const text = translatedBody.replace(/^#\s+.*$/m, '').trim();
  const yearHeads = [...text.matchAll(YEAR_H2_RE)];

  if (!yearHeads.length) {
    console.warn(
      'No year H2 headings in translation; inserting translated body as one block + year tables'
    );
    return [
      { type: 'md', markdown: text },
      ...segments.filter((s) => s.type === 'year_table'),
    ];
  }

  const result = [];
  const firstYearStart = yearHeads[0].index;
  if (firstYearStart > 0) {
    const preamble = stripScenarioLines(text.slice(0, firstYearStart));
    if (preamble) result.push({ type: 'md', markdown: preamble });
  }

  for (let yi = 0; yi < yearHeads.length; yi++) {
    const year = yearHeads[yi][1];
    const start = yearHeads[yi].index;
    let sectionEnd;
    if (yi + 1 < yearHeads.length) {
      sectionEnd = yearHeads[yi + 1].index;
    } else {
      const rest = text.slice(start);
      // Next H2 that is not the same year heading line
      const nextH2 = rest.search(/\n##\s+/);
      sectionEnd = nextH2 >= 0 ? start + nextH2 : text.length;
    }

    const chunk = stripScenarioLines(text.slice(start, sectionEnd));
    if (chunk) result.push({ type: 'md', markdown: chunk });
    const nlYear = segments.find((s) => s.type === 'year_table' && s.year === year);
    if (nlYear) {
      result.push({ type: 'year_table', year, rows: nlYear.rows });
    }
  }

  // Trailing after last year (buy CTA / FAQ / sources)
  const lastStart = yearHeads[yearHeads.length - 1].index;
  const restFromLast = text.slice(lastStart);
  const nextH2 = restFromLast.search(/\n##\s+/);
  if (nextH2 >= 0) {
    const trailing = stripScenarioLines(restFromLast.slice(nextH2));
    if (trailing) result.push({ type: 'md', markdown: trailing });
  }

  return result;
}

function splitTranslatedBefore(bodyMarkdown, title) {
  const text = bodyMarkdown.replace(/^#\s+.*$/m, '').trim();

  // After-overview content starts at "Wat opvalt" / EN/DE equivalents (before year H2s).
  const afterMarkers = [
    /(?:^|\n)((?:Wat opvalt|What stands out|What is striking|Was auffällt)[\s\S]*)/i,
  ];
  for (const re of afterMarkers) {
    const m = text.match(re);
    if (m) {
      const idx = text.indexOf(m[1]);
      return {
        before: `# ${title}\n\n${text.slice(0, idx).trim()}`,
        afterBody: m[1].trim(),
      };
    }
  }

  // Fallback: first year H2 (2026–2030), language-agnostic
  const yearM = text.match(/(##\s+[^\n]*\b2026\b[\s\S]*)/i);
  if (yearM) {
    const idx = text.indexOf(yearM[1]);
    return {
      before: `# ${title}\n\n${text.slice(0, idx).trim()}`,
      afterBody: yearM[1].trim(),
    };
  }

  console.warn('Could not split translated body; afterBody empty');
  return { before: `# ${title}\n\n${text}`, afterBody: '' };
}

async function main() {
  loadEnv();
  if (!process.env.DATOCMS_API_TOKEN) throw new Error('Missing DATOCMS_API_TOKEN');
  if (!process.env.OPENAI_API_KEY) throw new Error('Missing OPENAI_API_KEY');
  const publish = process.env.PUBLISH === 'true';

  const raw = docxToText(DOCX);
  const parsed = parseApecoinDoc(raw);
  console.log('Classification:', JSON.stringify(parsed.classification, null, 2));
  console.log(`Title: ${parsed.title}`);
  console.log(`Slug: ${parsed.slug}`);
  console.log(`Overview rows: ${parsed.overviewRows.length}`);
  console.log(
    `Year tables: ${parsed.afterSegments.filter((s) => s.type === 'year_table').map((s) => s.year).join(', ')}`
  );

  mkdirSync(OUT_DIR, { recursive: true });
  const previewParts = [
    '---',
    `meta_title: "${parsed.metaTitle.replace(/"/g, '\\"')}"`,
    `meta_description: "${parsed.metaDescription.replace(/"/g, '\\"')}"`,
    'category: "Koersverwachting"',
    `slug: "${parsed.slug}"`,
    'coinsymbol: "APE"',
    '---',
    '',
    `# ${parsed.title}`,
    '',
    parsed.beforeMarkdown,
    '',
    '<!-- overview comparison_table -->',
    '',
  ];
  for (const seg of parsed.afterSegments) {
    if (seg.type === 'md') previewParts.push(seg.markdown, '');
    else previewParts.push(`<!-- year comparison_table ${seg.year} -->`, '');
  }
  writeFileSync(resolve(OUT_DIR, `${parsed.slug}.md`), previewParts.join('\n'));

  const beforeForDast = parsed.beforeMarkdown.startsWith('#')
    ? parsed.beforeMarkdown
    : `# ${parsed.title}\n\n${parsed.beforeMarkdown}`;

  // Translate narrative (without embedding table markers)
  const sourceForTranslate = {
    title: parsed.title,
    bodyMarkdown: `${beforeForDast}\n\n${parsed.afterMarkdown}`,
    category: 'Koersverwachting',
    metaTitle: parsed.metaTitle,
    metaDescription: parsed.metaDescription,
    slug: parsed.slug,
  };
  console.log('Translating nl→en/de…');
  const locales = await translateKnowledgeBaseLocales(
    sourceForTranslate,
    process.env.OPENAI_API_KEY
  );

  const contentPayload = {};
  const label = {};
  const slug = {};
  const category = {};
  const metaTitle = {};
  const metaDescription = {};

  for (const loc of ['nl', 'en', 'de']) {
    const locData = locales[loc];
    const overviewMeta = TABLE_COPY[loc].overview;
    const overviewBlock = buildComparisonTableBlock({
      ...overviewMeta,
      rows: parsed.overviewRows,
    });

    let beforeMd;
    let segments;
    if (loc === 'nl') {
      beforeMd = ensureKnowledgeBaseDisclaimer(beforeForDast, 'nl');
      segments = parsed.afterSegments;
    } else {
      const split = splitTranslatedBefore(locData.bodyMarkdown, locData.title);
      beforeMd = ensureKnowledgeBaseDisclaimer(split.before, loc);
      segments = localizeAfterSegments(
        parsed.afterSegments,
        split.afterBody,
        locData.title
      );
    }

    contentPayload[loc] = mergeSegmentsToDast(
      beforeMd,
      overviewBlock,
      segments,
      (seg) => {
        const meta = TABLE_COPY[loc].year(seg.year);
        return buildComparisonTableBlock({
          title: meta.title,
          description: meta.description,
          caption: meta.caption,
          headers: meta.headers,
          rows: localizeYearRows(seg.rows, loc),
        });
      }
    );

    label[loc] = locData.title;
    slug[loc] =
      loc === 'nl'
        ? parsed.slug
        : loc === 'en'
          ? 'apecoin-price-prediction'
          : 'apecoin-prognose';
    category[loc] = 'Koersverwachting';
    metaTitle[loc] = enforceEnglishGlossary(locData.metaTitle || locData.title);
    metaDescription[loc] = enforceEnglishGlossary(locData.metaDescription || '');
  }

  const client = buildClient({ apiToken: process.env.DATOCMS_API_TOKEN });
  const payload = {
    label,
    slug,
    category,
    content: contentPayload,
    meta_title: metaTitle,
    meta_description: metaDescription,
    coinsymbol: 'APE',
    canonical_enabled: false,
  };

  let item;
  if (EXISTING_ID) {
    console.log('Updating draft', EXISTING_ID, '…');
    item = await client.items.update(EXISTING_ID, payload);
  } else {
    console.log('Creating draft…');
    item = await client.items.create({
      item_type: { type: 'item_type', id: KNOWLEDGE_BASE_RECORD_TYPE_ID },
      ...payload,
    });
  }

  console.log('Saved', item.id, item.meta?.status);

  if (publish) {
    await client.items.publish(item.id);
    console.log('Published');
    try {
      addInternalLinks([item.id], 'knowledge_base_record', { publish: true });
    } catch (e) {
      console.log('links warning', e.message.slice(0, 200));
    }
  }

  const yearCount = parsed.afterSegments.filter((s) => s.type === 'year_table').length;
  const report = {
    id: item.id,
    status: item.meta?.status,
    classification: parsed.classification,
    tables: {
      overview: parsed.overviewRows.length,
      perYear: yearCount,
      total: 1 + yearCount,
    },
    slug,
    urls: {
      nl: `https://coinmerce.io/nl/kennisbank/${slug.nl}/`,
      en: `https://coinmerce.io/en/knowledge-base/${slug.en}/`,
      de: `https://coinmerce.io/de/wissensdatenbank/${slug.de}/`,
    },
  };
  writeFileSync(REPORT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    if (err.errors) console.error(JSON.stringify(err.errors, null, 2));
    process.exit(1);
  });
}
