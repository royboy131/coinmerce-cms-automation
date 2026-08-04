/**
 * Figma integration: export nodes as PNGs and list frames from a file for inspiration.
 * Set FIGMA_ACCESS_TOKEN, FIGMA_FILE_KEY; optionally FIGMA_NODE_ID (single) or use all frames.
 * @module figma
 */

const FIGMA_IMAGES_BASE = 'https://api.figma.com/v1/images';
const FIGMA_FILES_BASE = 'https://api.figma.com/v1/files';

/**
 * Exports a Figma node as PNG and returns the image URL.
 * Node ID must use colon format (e.g. "123:456"), not the URL hyphen form.
 * @param {string} fileKey - Figma file key (from design URL).
 * @param {string} nodeId - Node ID with colon (e.g. "789:012").
 * @param {string} accessToken - Figma personal access token.
 * @param {{ scale?: number }} [options] - Optional scale (default 2 for retina).
 * @returns {Promise<string | null>} Image URL or null on failure.
 */
export async function getFigmaImageUrl(fileKey, nodeId, accessToken, options = {}) {
  if (!fileKey || !nodeId || !accessToken) return null;

  const scale = options.scale ?? 2;
  const apiNodeId = nodeId.replace(/-/g, ':');
  const params = new URLSearchParams({
    ids: apiNodeId,
    format: 'png',
    scale: String(scale),
  });
  const url = `${FIGMA_IMAGES_BASE}/${fileKey}?${params}`;

  try {
    const res = await fetch(url, {
      headers: { 'X-Figma-Token': accessToken },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.err) return null;
    const urlOrNull = data.images?.[apiNodeId] ?? null;
    return typeof urlOrNull === 'string' ? urlOrNull : null;
  } catch {
    return null;
  }
}

/**
 * Fetches Figma file structure (document tree). Use depth=2 to get pages and top-level frames.
 * @param {string} fileKey - Figma file key.
 * @param {string} accessToken - Figma personal access token.
 * @param {{ depth?: number }} [options] - depth (default 2).
 * @returns {Promise<{ document: object } | null>} File object with document, or null.
 */
export async function getFigmaFile(fileKey, accessToken, options = {}) {
  if (!fileKey || !accessToken) return null;
  const depth = options.depth ?? 2;
  const url = `${FIGMA_FILES_BASE}/${fileKey}?depth=${depth}`;
  try {
    const res = await fetch(url, { headers: { 'X-Figma-Token': accessToken } });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.err || !data.document) return null;
    return { document: data.document };
  } catch {
    return null;
  }
}

/**
 * Collects all FRAME node IDs from the document tree. Optionally only from a page whose name contains pageNameFilter.
 * @param {object} document - Figma document node (DOCUMENT with children = canvases).
 * @param {string} [pageNameFilter] - If set, only include frames from a canvas (page) whose name includes this string.
 * @returns {string[]} Node IDs (colon format).
 */
export function listFrameNodeIds(document, pageNameFilter = '') {
  const ids = [];
  const canvases = document?.children ?? [];
  for (const canvas of canvases) {
    if (pageNameFilter && canvas.name && !canvas.name.includes(pageNameFilter)) continue;
    const topLevel = canvas.children ?? [];
    for (const node of topLevel) {
      if (node.type === 'FRAME' && node.id) ids.push(node.id.replace(/-/g, ':'));
    }
  }
  return ids;
}

/**
 * Exports multiple Figma nodes as PNG and returns their image URLs (max 50 per call in practice).
 * @param {string} fileKey - Figma file key.
 * @param {string[]} nodeIds - Node IDs (colon or hyphen format).
 * @param {string} accessToken - Figma personal access token.
 * @param {{ scale?: number }} [options] - Optional scale (default 2).
 * @returns {Promise<string[]>} Array of image URLs in the same order as nodeIds (skips missing).
 */
export async function getFigmaImageUrls(fileKey, nodeIds, accessToken, options = {}) {
  if (!fileKey || !nodeIds?.length || !accessToken) return [];
  const scale = options.scale ?? 2;
  const apiIds = nodeIds.map((id) => id.replace(/-/g, ':')).filter(Boolean);
  if (apiIds.length === 0) return [];
  const params = new URLSearchParams({
    ids: apiIds.join(','),
    format: 'png',
    scale: String(scale),
  });
  const url = `${FIGMA_IMAGES_BASE}/${fileKey}?${params}`;
  try {
    const res = await fetch(url, { headers: { 'X-Figma-Token': accessToken } });
    if (!res.ok) return [];
    const data = await res.json();
    if (data.err || !data.images) return [];
    return apiIds.map((id) => data.images[id]).filter((u) => typeof u === 'string');
  } catch {
    return [];
  }
}
