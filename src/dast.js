/**
 * Builds DAST (DatoCMS Abstract Syntax Tree) documents for text blocks and News content.
 * Supports lightweight markdown: ## / ### headings, **bold**, and - bullet lists.
 * @module dast
 */

/**
 * Parses inline **bold** markers into DAST span nodes.
 * @param {string} text
 * @returns {object[]}
 */
function parseInlineSpans(text) {
  const value = text || '';
  if (!value.includes('**')) {
    return [{ type: 'span', value }];
  }
  const children = [];
  const re = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match;
  while ((match = re.exec(value)) !== null) {
    if (match.index > lastIndex) {
      children.push({ type: 'span', value: value.slice(lastIndex, match.index) });
    }
    children.push({ type: 'span', marks: ['strong'], value: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < value.length) {
    children.push({ type: 'span', value: value.slice(lastIndex) });
  }
  return children.length ? children : [{ type: 'span', value }];
}

/**
 * Builds a heading DAST node from a markdown heading line.
 * @param {string} line
 * @returns {object | null}
 */
function parseHeadingLine(line) {
  const trimmed = (line || '').trim();
  const h3 = trimmed.match(/^###\s+(.+)$/);
  if (h3) {
    return { type: 'heading', level: 3, children: parseInlineSpans(h3[1]) };
  }
  const h2 = trimmed.match(/^##\s+(.+)$/);
  if (h2) {
    return { type: 'heading', level: 2, children: parseInlineSpans(h2[1]) };
  }
  const h1 = trimmed.match(/^#\s+(.+)$/);
  if (h1) {
    return { type: 'heading', level: 2, children: parseInlineSpans(h1[1]) };
  }
  return null;
}

/**
 * Builds a bulleted list DAST node from consecutive bullet lines.
 * @param {string[]} lines
 * @returns {object}
 */
function parseBulletList(lines) {
  return {
    type: 'list',
    style: 'bulleted',
    children: lines.map((line) => ({
      type: 'listItem',
      children: [
        {
          type: 'paragraph',
          children: parseInlineSpans(line.replace(/^[-*•]\s+/, '')),
        },
      ],
    })),
  };
}

/**
 * Builds a paragraph DAST node from one or more text lines.
 * @param {string[]} lines
 * @returns {object}
 */
function parseParagraph(lines) {
  const text = lines.map((l) => l.trim()).filter(Boolean).join(' ');
  return {
    type: 'paragraph',
    children: parseInlineSpans(text),
  };
}

/**
 * Converts body text into block-level DAST nodes (line-aware markdown parsing).
 * @param {string} bodyText
 * @returns {object[]}
 */
function parseBodyToDastNodes(bodyText) {
  const lines = (bodyText || '').split('\n');
  const children = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    const heading = parseHeadingLine(line);
    if (heading) {
      children.push(heading);
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const bulletLines = [];
      while (i < lines.length) {
        const bulletLine = lines[i].trim();
        if (!bulletLine) {
          let nextIndex = i + 1;
          while (nextIndex < lines.length && !lines[nextIndex].trim()) {
            nextIndex += 1;
          }
          const nextLine = nextIndex < lines.length ? lines[nextIndex].trim() : '';
          if (nextLine && /^[-*•]\s+/.test(nextLine)) {
            i = nextIndex;
            continue;
          }
          break;
        }
        if (!/^[-*•]\s+/.test(bulletLine)) break;
        bulletLines.push(bulletLine);
        i += 1;
      }
      if (bulletLines.length > 0) {
        children.push(parseBulletList(bulletLines));
      }
      continue;
    }

    const paragraphLines = [];
    while (i < lines.length) {
      const paragraphLine = lines[i].trim();
      if (!paragraphLine) break;
      if (parseHeadingLine(paragraphLine)) break;
      if (/^[-*•]\s+/.test(paragraphLine)) break;
      paragraphLines.push(paragraphLine);
      i += 1;
    }
    if (paragraphLines.length > 0) {
      children.push(parseParagraph(paragraphLines));
    }
  }

  return children;
}

/**
 * Builds a DAST document for a text_block's content field (structured text).
 * Body text may use ## / ### headings, **bold**, and - bullet lists.
 * @param {string} bodyText - Plain or lightly marked-up body text.
 * @returns {{ schema: 'dast', document: { type: 'root', children: object[] } }}
 */
export function buildTextBlockDast(bodyText) {
  const children = parseBodyToDastNodes(bodyText);

  if (children.length === 0) {
    children.push({ type: 'paragraph', children: [{ type: 'span', value: '' }] });
  }

  return {
    schema: 'dast',
    document: {
      type: 'root',
      children,
    },
  };
}

/**
 * Builds the News item's content field value (rich text with block references).
 * @param {string[]} blockItemIds - Ordered list of block record IDs (e.g. [textBlockId, linkButtonId]).
 * @returns {{ schema: 'dast', document: { type: 'root', children: object[] } }}
 */
export function buildNewsContentDast(blockItemIds) {
  const children = (blockItemIds || []).map((id) => ({
    type: 'block',
    item: id,
  }));

  return {
    schema: 'dast',
    document: {
      type: 'root',
      children: children.length ? children : [{ type: 'paragraph', children: [{ type: 'span', value: '' }] }],
    },
  };
}

/**
 * Normalizes text for URL-safe slugs (ASCII, webpage_slug compatible).
 * @param {string} text
 * @returns {string}
 */
function normalizeSlugInput(text) {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/ø/gi, 'o')
    .replace(/đ/gi, 'd');
}

/**
 * Generates a URL-safe slug from a title.
 * @param {string} title
 * @returns {string}
 */
export function slugFromTitle(title) {
  return normalizeSlugInput(title)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

/**
 * Truncates a string for meta title (max 60 chars) or description (max 160).
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
export function truncateForMeta(text, maxLen) {
  const t = (text || '').trim();
  if (t.length <= maxLen) return t;
  const cut = t.slice(0, maxLen - 1).trim();
  const last = cut.slice(-1);
  if (last === '.' || last === '!' || last === '?') return cut;
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > maxLen * 0.6) return cut.slice(0, lastSpace) + '…';
  return cut + '…';
}

/**
 * Truncates a title to max length at a word boundary (for article titles, e.g. 75 chars).
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
export function truncateTitle(text, maxLen) {
  const t = (text || '').trim();
  if (t.length <= maxLen) return t;
  const cut = t.slice(0, maxLen).trim();
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > maxLen * 0.5) return cut.slice(0, lastSpace);
  return cut;
}
