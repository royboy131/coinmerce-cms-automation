#!/usr/bin/env node
/**
 * Bridge to the standalone "DatoCMS internal linking tool" project.
 *
 * Instead of duplicating the link logic (longest-match keywords, false-positive
 * stoplist, publish-guard, network retries) here, we invoke that tested tool as
 * a child process, scoped to only the record(s) we just published.
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Runs the internal linker for freshly published record(s) only.
 *
 * The linker is invoked via its own `npm run apply`, restricted to `recordIds`
 * (`RECORD_IDS`). Its publish-guard publishes links on records that are already
 * live and leaves drafts/unpublished records as drafts, and the operation is
 * idempotent, so re-running never produces duplicate links.
 *
 * Errors are logged and swallowed (never thrown): the article is already
 * published, so a linking hiccup must not fail the publishing run.
 *
 * @param {string[]} recordIds - DatoCMS record IDs that were just published.
 * @param {'news'|'knowledge_base_record'} model - Source model API key to scan.
 * @param {object} [options] - Optional overrides.
 * @param {string} [options.locales='nl,en,de'] - Comma-separated locales to link within.
 * @param {string} [options.contentField='content'] - Structured Text field to scan.
 * @param {boolean} [options.publish=true] - Publish links live (guarded); false = draft only.
 * @returns {boolean} True when the linker ran successfully; false on skip/error.
 */
export function addInternalLinks(recordIds, model, options = {}) {
  const ids = (recordIds || []).filter(Boolean);
  if (ids.length === 0) return false;

  const {
    locales = process.env.LINKER_LOCALES || 'nl,en,de',
    contentField = 'content',
    publish = true,
  } = options;

  // The linker lives in a sibling repo by default; override with LINKER_DIR.
  const linkerDir =
    process.env.LINKER_DIR ||
    resolve(__dirname, '..', '..', 'DatoCMS internal linking tool');

  if (!existsSync(resolve(linkerDir, 'package.json'))) {
    console.error(
      `  Internal linking skipped: linker project not found at "${linkerDir}". ` +
        'Set LINKER_DIR to the "DatoCMS internal linking tool" path.'
    );
    return false;
  }

  console.log(`  Adding internal links to ${ids.length} ${model} record(s): ${ids.join(', ')}`);
  try {
    execFileSync('npm', ['run', 'apply'], {
      cwd: linkerDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        RECORD_IDS: ids.join(','),
        SCAN_MODELS: model,
        CONTENT_FIELDS: contentField,
        LOCALES: locales,
        APPLY: 'true',
        PUBLISH: publish ? 'true' : 'false',
      },
    });
    return true;
  } catch (err) {
    console.error(`  Internal linking failed (article stays published): ${err.message}`);
    return false;
  }
}
