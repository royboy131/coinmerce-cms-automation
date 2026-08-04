/**
 * Uses Figma template image as the article image. No overlay copy—only visual elements.
 * @module imageGenerator
 */

import { writeFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * Downloads an image from a URL into a Buffer.
 * @param {string} imageUrl
 * @returns {Promise<Buffer>}
 */
async function downloadImage(imageUrl) {
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`Failed to download image: ${res.status}`);
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

/**
 * Uses a Figma template image as the article image. No overlay copy—only the template (visual elements only).
 * @param {string} figmaTemplateImageUrl - URL of the Figma export (template image).
 * @param {string} [title] - Unused; kept for API compatibility.
 * @param {string} [category] - Unused; kept for API compatibility.
 * @param {string} [slug] - Used for the temp filename.
 * @returns {Promise<{ localPath: string }>} Path to the saved PNG file.
 */
export async function generateArticleImageFromFigma(figmaTemplateImageUrl, title, category, slug = 'article') {
  const templateBuffer = await downloadImage(figmaTemplateImageUrl);
  const dir = mkdtempSync(join(tmpdir(), 'news-gen-'));
  const filename = `news-${(slug || 'article').replace(/[^a-z0-9-]/gi, '-').slice(0, 40)}.png`;
  const localPath = join(dir, filename);
  writeFileSync(localPath, templateBuffer);
  return { localPath };
}
