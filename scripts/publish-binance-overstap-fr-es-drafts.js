/**
 * One-off: parse Binance overstap briefing (FR/ES) and create knowledge_base_record
 * drafts in DatoCMS (locale fr or es only — not published).
 *
 * Usage:
 *   node --env-file=.env scripts/publish-binance-overstap-fr-es-drafts.js
 */

import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient } from '@datocms/cma-client-node';
import {
  markdownToKnowledgeBaseDast,
  KNOWLEDGE_BASE_RECORD_TYPE_ID,
} from '../src/knowledgeBase.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PDF_PATH =
  process.env.BRIEFING_PDF ||
  '/Users/roydejong/Downloads/Briefing, FR en ES (1).pdf';
const OUT_DIR = resolve(ROOT, 'input/knowledge-base/binance-overstap-fr-es');

const SLUGS = {
  'fr-1': 'binance-vers-coinmerce',
  'fr-2': 'binance-fermeture-comptes-france',
  'fr-3': 'binance-retirer-fonds',
  'fr-4': 'binance-frais-29-novembre',
  'fr-5': 'alternative-binance-mica',
  'es-1': 'binance-a-coinmerce',
  'es-2': 'binance-cierre-cuentas-espana',
  'es-3': 'binance-retirar-fondos',
  'es-4': 'binance-comisiones-29-noviembre',
  'es-5': 'alternativa-binance-mica',
};

const HEADINGS_FR = [
  'Avant de commencer',
  'De Binance vers Coinmerce en 6 étapes',
  'Sur Coinmerce',
  'Sur Binance',
  'Bon à savoir',
  'Questions fréquentes',
  'En bref',
  'Les dates à retenir',
  'Pourquoi Binance ferme ses comptes en France',
  'Ce que cela change pour vous',
  'Que faire maintenant',
  'Comment reconnaître un prestataire agréé',
  'Retirer ses cryptos',
  'Retirer ses euros',
  'Les erreurs à éviter',
  'Vos petits soldes',
  'Où envoyer vos cryptos',
  'Comment les frais se calculent',
  'Combien de prélèvements ?',
  'Comment éviter ces frais',
  'Plateforme agréée ou wallet personnel ?',
  '6 critères pour choisir une plateforme',
  'Où trouver le registre',
  'Et Coinmerce ?',
  'Besoin d\'aide ?',
];

const HEADINGS_ES = [
  'Antes de empezar',
  'De Binance a Coinmerce en 6 pasos',
  'En Coinmerce',
  'En Binance',
  'Conviene saber',
  'Preguntas frecuentes',
  'En resumen',
  'Fechas clave',
  'Por qué Binance cierra las cuentas en España',
  'Qué cambia para ti',
  'Qué hacer ahora',
  'Cómo reconocer un proveedor autorizado',
  'Retirar tus criptomonedas',
  'Retirar tus euros',
  'Errores que conviene evitar',
  'Saldos pequeños',
  'A dónde enviar tus criptomonedas',
  'Cómo se calcula la comisión',
  '¿Cuántos cobros habrá?',
  'Cómo evitar estas comisiones',
  '¿Plataforma autorizada o cartera personal?',
  '6 criterios para elegir una plataforma',
  'Dónde consultar el registro',
  '¿Y Coinmerce?',
  '¿Necesitas ayuda?',
];

function parseArticlesFromText(raw) {
  raw = raw
    .replace(/Brieﬁng, FR en ES\nPage \d+ of \d+\n?/g, '\n')
    .replace(/Briefing, FR en ES\nPage \d+ of \d+\n?/g, '\n');

  const parts = raw.split(/^(FR|ES)\s+(\d+)\.\s+(.+)$/m);
  const articles = [];
  for (let i = 1; i + 3 <= parts.length; i += 4) {
    const lang = parts[i].toLowerCase();
    const num = Number(parts[i + 1]);
    const heading = parts[i + 2].replace(/\s+/g, ' ').trim();
    let body = parts[i + 3].trim();

    let seoTitle = '';
    let metaDescription = '';
    let m = body.match(
      /Titre SEO:\s*([\s\S]+?)(?=\nMeta description:)/
    );
    if (!m) m = body.match(/Título SEO:\s*([\s\S]+?)(?=\nMeta descripción:)/);
    if (m) seoTitle = m[1].replace(/\s+/g, ' ').trim();

    m = body.match(/Meta description:\s*([\s\S]+?)(?=\nMis à jour)/);
    if (!m) m = body.match(/Meta descripción:\s*([\s\S]+?)(?=\nActualizado)/);
    if (m) metaDescription = m[1].replace(/\s+/g, ' ').trim();

    const after = body.split(/(?:Mis à jour le|Actualizado el)[^\n]*\n+/);
    let content = (after[1] || body).trim();

    // Cut briefing appendix / next-article bleed after compliance line.
    const cut = content.search(
      /(?:\[Mention (?:à valider|a validar)[^\]]*\]|Publicatiechecklist|Article en FAQPage schema)/i
    );
    if (cut >= 0) {
      if (/Publicatiechecklist|Article en FAQPage schema/i.test(content.slice(cut, cut + 40))) {
        content = content.slice(0, cut).trim();
      } else {
        const endBracket = content.indexOf(']', cut);
        content = content.slice(0, endBracket >= 0 ? endBracket + 1 : cut).trim();
      }
    }

    // Soft cut: stop at Dutch briefing leftovers
    content = content
      .split(/\n(?=Meten\n|UTM of landingspagina|Promptlijst|Publicatiechecklist)/)[0]
      .trim();

    articles.push({
      key: `${lang}-${num}`,
      lang,
      num,
      heading,
      seoTitle,
      metaDescription,
      rawBody: content,
    });
  }
  return articles;
}

function toMarkdown(article) {
  const headings = article.lang === 'fr' ? HEADINGS_FR : HEADINGS_ES;
  let text = article.rawBody.replace(/\r/g, '');

  // Promote known section titles to ## headings
  for (const h of headings.sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(^|\\n)${escapeRegExp(h)}\\s*(?=\\n|$)`, 'g');
    text = text.replace(re, `$1## ${h}\n`);
  }

  // Numbered steps → markdown lists (keep numbers as bullets for DAST)
  text = text.replace(/(^|\n)(\d+)\.\s+/g, '$1$2. ');

  // Collapse hard-wrapped PDF lines within paragraphs (keep blank lines / headings / lists)
  const lines = text.split('\n');
  const out = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push(buf.trim());
    buf = '';
  };
  for (const line of lines) {
    const t = line.trimEnd();
    if (!t.trim()) {
      flush();
      out.push('');
      continue;
    }
    if (
      t.startsWith('## ') ||
      /^\d+\.\s/.test(t.trim()) ||
      /^[-*]\s/.test(t.trim()) ||
      /^\|/.test(t.trim())
    ) {
      flush();
      out.push(t.trim());
      continue;
    }
    buf = buf ? `${buf} ${t.trim()}` : t.trim();
  }
  flush();

  // FAQ Q/A: lines with "?" mid-paragraph already joined; leave as-is
  let md = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  // Ensure H1
  const title = article.seoTitle || article.heading;
  if (!md.startsWith('# ')) {
    // If first line equals a short title, upgrade; else prepend
    const first = md.split('\n')[0];
    if (first && !first.startsWith('##') && first.length < 120) {
      md = `# ${first}\n\n${md.slice(first.length).trim()}`;
    } else {
      md = `# ${title}\n\n${md}`;
    }
  }

  return md;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function extractWithPython(pdfPath) {
  const { execFileSync } = await import('child_process');
  const script = `
from pypdf import PdfReader
import sys
r = PdfReader(sys.argv[1])
print('\\n'.join((p.extract_text() or '') for p in r.pages))
`;
  return execFileSync('python3', ['-c', script, pdfPath], {
    encoding: 'utf-8',
    maxBuffer: 10 * 1024 * 1024,
  });
}

async function main() {
  if (!existsSync(PDF_PATH)) {
    console.error('PDF not found:', PDF_PATH);
    process.exit(1);
  }
  const token = process.env.DATOCMS_API_TOKEN;
  if (!token) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }

  console.log('Reading PDF…');
  const raw = await extractWithPython(PDF_PATH);
  const articles = parseArticlesFromText(raw);
  if (articles.length !== 10) {
    console.error(`Expected 10 articles, got ${articles.length}`);
    process.exit(1);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const client = buildClient({ apiToken: token });
  const report = [];

  for (const article of articles) {
    const slug = SLUGS[article.key];
    if (!slug) throw new Error(`No slug for ${article.key}`);
    const locale = article.lang; // fr | es
    const title = article.seoTitle || article.heading;
    const metaTitle = title.length > 60 ? `${title.slice(0, 57).trim()}…` : title;
    const metaDescription = article.metaDescription || '';
    const bodyMarkdown = toMarkdown(article);

    const mdPath = resolve(OUT_DIR, `${article.key}-${slug}.md`);
    const frontmatter = [
      '---',
      `category: "Crypto"`,
      `slug: "${slug}"`,
      `locale: "${locale}"`,
      `meta_title: ${JSON.stringify(metaTitle)}`,
      `meta_description: ${JSON.stringify(metaDescription)}`,
      'status: draft',
      'source: "Briefing, FR en ES (1).pdf"',
      '---',
      '',
      bodyMarkdown,
      '',
    ].join('\n');
    writeFileSync(mdPath, frontmatter, 'utf-8');

    const createPayload = {
      item_type: { type: 'item_type', id: KNOWLEDGE_BASE_RECORD_TYPE_ID },
      label: { [locale]: title },
      slug: { [locale]: slug },
      category: { [locale]: 'Crypto' },
      content: { [locale]: markdownToKnowledgeBaseDast(bodyMarkdown) },
      meta_title: { [locale]: metaTitle },
      meta_description: { [locale]: metaDescription },
      canonical_enabled: false,
    };

    console.log(`Creating draft [${locale}] ${slug}…`);
    const item = await client.items.create(createPayload);
    // Do NOT publish — leave as draft
    console.log(`  → ${item.id} (${item.meta?.status || 'draft'})`);
    report.push({
      id: item.id,
      locale,
      slug,
      title,
      status: item.meta?.status || 'draft',
      markdown: mdPath,
    });
  }

  const reportPath = resolve(ROOT, 'output/publish-kb-binance-overstap-fr-es.json');
  mkdirSync(resolve(ROOT, 'output'), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log('\nDone. Drafts:', report.length);
  console.log('Report:', reportPath);
  console.log('Markdown:', OUT_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
