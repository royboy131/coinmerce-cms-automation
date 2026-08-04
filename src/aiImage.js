/**
 * Coinmerce automated article image generator (v3).
 *
 * Pipeline:
 * 1. GPT-4o reads article → brief (icon vs photography + icon_key + background)
 * 2a. Icon path: generate gradient background + download real Coinmerce 3D icon from Drive
 * 2b. Photography path: full editorial photo via GPT Image
 * 3. Composite icon onto background (or crop photo) → 1104×450
 *
 * Uses fetch + sharp (no openai/googleapis SDKs) to match project dependency policy.
 * Drive files must be shared as “anyone with the link can view”.
 * @module aiImage
 */

import { writeFileSync, readFileSync, mkdtempSync, existsSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { loadConfig } from './config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Final news header dimensions. */
export const IMAGE_OUTPUT_WIDTH = 1104;
export const IMAGE_OUTPUT_HEIGHT = 450;

/** Icon size on the 1104×450 canvas (SEO-visible, not full-bleed). */
const ICON_COMPOSITE_SIZE = 340;

/** gpt-image-1 landscape; cropped to 1104×450 after. */
const IMAGE_API_SIZE = '1536x1024';

const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const OPENAI_IMAGES_URL = 'https://api.openai.com/v1/images/generations';
const MAX_VISION_IMAGES = 10;

const OUTPUT_DIR = join(__dirname, '..', 'output');
const ICON_CACHE_DIR = join(__dirname, '..', 'icon-cache');

// ============================================================
// BRAND ICON LIBRARY (Google Drive file IDs — Coinmerce 3D Icons)
// ============================================================

/** @type {Record<string, { fileId: string, name: string }>} */
export const ICON_LIBRARY = {
  bitcoin: { fileId: '1-jYWW5skJ6mjmwYDDdWRp2Ehl9h7vH6B', name: 'BTC-Coin_3D-Icon' },
  btc: { fileId: '1-jYWW5skJ6mjmwYDDdWRp2Ehl9h7vH6B', name: 'BTC-Coin_3D-Icon' },
  'btc-blue': { fileId: '1hG0h-HtRenufGuUyHLIzCkDk0d84hiYM', name: 'BTC-Blue1_3D-Icon' },
  'btc-orange': { fileId: '1IwJVArbxji7AzaHDL5i5Zlr_JeRFMGqn', name: 'BTC-Orange1_3D-Icon' },
  ethereum: { fileId: '1CkmSbImurS_EgHusE2I4PHDPk1J6WAFI', name: 'ETH-Coin_3D-Icon' },
  eth: { fileId: '1CkmSbImurS_EgHusE2I4PHDPk1J6WAFI', name: 'ETH-Coin_3D-Icon' },
  cryptocurrency: { fileId: '1vCaRp8iza5wfgUIya_FOG0PeyuPXI3jC', name: 'Cryptocurrency_3D-Icon' },
  coins: { fileId: '1EVJDdPTdtjyHJL54OQ_M-X-YLjqmW1jb', name: 'Coins_3D-Icon' },
  'stacked-coins': { fileId: '1F_5tbisIKuY_FFrC5DHCXkg8U3KFLX6c', name: 'Stacked-Coins1_3D-Icon' },
  'coins-percent': { fileId: '1D8euOPQEC-hV3qSpFOuDof6kxBgzIZpo', name: 'Coins+Percentage_3D-Icon' },

  shield: { fileId: '1kQS-qW8vfL0PJa_2MORtaTL0km9lahII', name: 'Shield1_3D-Icon' },
  'shield-blue': { fileId: '1kQS-qW8vfL0PJa_2MORtaTL0km9lahII', name: 'Shield1_3D-Icon' },
  'shield-dark': { fileId: '1qxSSvZ22ghgiWzaSusfisAYk5F5Gtx9L', name: 'Shield2_3D-Icon' },
  lock: { fileId: '1PBOuu_7xf3_aDjRdQNXEWeK_-sJMF-Ly', name: 'Lock_3D-Icon' },
  'lock-open': { fileId: '1uRDPS4vQ3OpE192ELYpddYHMvuP4r5ZV', name: 'Lock-Open_3D-Icon' },
  'locks-purple': { fileId: '13uAHNqM18NTda6LAJ-JlsAY7vOQLsVQI', name: 'Locks-Purple_3D-Icon' },
  'locks-blue': { fileId: '1ZXFbmnLBgTQ7gfbFnHfai3lSemhVrN6t', name: 'Locks-Blue_3D-Icon' },
  vault: { fileId: '15tfDnCFPTZ1ru_O0NbUkfjHIzBM18_rJ', name: 'Vault2_3D-Icon' },
  password: { fileId: '14XSeu7u2LBzd7LLLPScmqi2B5qasdZAW', name: 'Password_3D-Icon' },
  biometrics: { fileId: '196LYR1bht3-sLkTF97T1qyfhJqHadeog', name: 'Biometrics_3D-Icon' },
  phishing: { fileId: '1VTxR7el_C5zwnhdg_IxxvxWBm47XlQVk', name: 'Phishing_3D-Icon' },

  eu: { fileId: '1E4c2pN_7XWu7e7L5TgroT7DSPDSYt81d', name: 'EU_3D-Icon' },
  micar: { fileId: '1wV-koZHQupgKLSlBSr77EWjsb_70JFPc', name: 'MiCar_3D-Icon' },
  regulation: { fileId: '1wV-koZHQupgKLSlBSr77EWjsb_70JFPc', name: 'MiCar_3D-Icon' },
  books: { fileId: '1e8N2kW7UAEM0eyGT_28YJ_GlR773rA3g', name: 'Books_3D-Icon' },

  wallet: { fileId: '13_l5RO652IyGx_jmDbOukqYLs7JpG5jB', name: 'Wallet_3D-Icon' },
  'euro-wallet': { fileId: '11yoS2Bo9qlyTXpPcZAkXJN3VxUK2omxV', name: 'Euro-Wallet_3D-Icon' },
  yield: { fileId: '1xi8BI4IJhZeiBPjwAfPFT4-a7s_CI6b1', name: 'Yield_3D-Icon' },
  trade: { fileId: '10YzG3NF65DrdddIFz7rS8uVR0QKdgiYp', name: 'Trade_3D-Icon' },
  'up-down': { fileId: '14pyHFhPXAUgk8GLn91_kdEZ9fVMkoQQb', name: 'UpDownArrows_3D-Icon' },
  treasure: { fileId: '1b1Q22qiacKPA1qpH8ewdK0dxEV0jCje1', name: 'Treasure-Chest_3D-Icon' },
  gift: { fileId: '1tlYREppDtTySt6dr4U_dt7IhzGQcaEHu', name: 'Gift+_3D-Icon' },

  lightning: { fileId: '1KC_z9tiTbHKauBvlownB3tHFJmRkT4P6', name: 'Lightning1_3D-Icon' },
  lightbulb: { fileId: '19qe4ZCFEGIiiyFODp_c2JfwTrcFFiBJZ', name: 'Lightbulb_3D-Icon' },
  timer: { fileId: '19T3giJWm6EeF-YaN7R36JxpgDVl-_3Xp', name: 'Timer_3D-Icon' },
  calendar: { fileId: '1BfpfYGJK9eE7fCoqBTLdiSL-k5N-IJVv', name: 'Calender-Star_3D-Icon' },
  cloud: { fileId: '1FXvtFYITz5xN4uwsGQ8E0ob3rI3njxaZ', name: 'Cloud-Download_3D-Icon' },
  magnifier: { fileId: '1eADrBssM-L5VvWZ3cVqImd0XSBWwVaxp', name: 'Magnifyer_3D-Icon' },
  support: { fileId: '1HUH52EdK-gMCqRiBQROFkfJlpz0MmsEi', name: 'Support_3D-Icon' },
  group: { fileId: '1kKbo3u4e1Y4ArjvGeL1PqVWzENgMErMz', name: 'Group_3D-Icon' },
  bell: { fileId: '14coPXd622Gs-cYjWf96K87Cxa2FNKy-T', name: 'Bell_3D-Icon' },

  default: { fileId: '1-jYWW5skJ6mjmwYDDdWRp2Ehl9h7vH6B', name: 'BTC-Coin_3D-Icon' },
};

/**
 * GPT topic key → ICON_LIBRARY key.
 * @type {Record<string, string>}
 */
export const TOPIC_TO_ICON = {
  bitcoin: 'bitcoin',
  ethereum: 'ethereum',
  cryptocurrency: 'cryptocurrency',
  'crypto-markets': 'stacked-coins',
  'market-movement': 'up-down',
  'market-volatility': 'up-down',
  investing: 'yield',
  defi: 'coins-percent',
  trading: 'trade',
  wallet: 'wallet',
  staking: 'yield',
  yield: 'yield',
  security: 'shield',
  hack: 'locks-purple',
  phishing: 'phishing',
  scam: 'phishing',
  fraud: 'phishing',
  regulation: 'regulation',
  'eu-regulation': 'eu',
  micar: 'micar',
  government: 'eu',
  legal: 'books',
  technology: 'lightning',
  blockchain: 'lightning',
  ai: 'lightbulb',
  custody: 'vault',
  institutional: 'vault',
  macroeconomics: 'coins',
  'interest-rates': 'timer',
  partnership: 'group',
  announcement: 'bell',
  treasury: 'treasure',
  'gift-promotion': 'gift',
};

/** Background-only prompts for GPT Image (no objects). */
export const BACKGROUNDS = {
  light: `A clean, minimal abstract background for a premium fintech news article. 
Soft off-white (#FFFBFB) center fading to pale lavender (#CDCEEE) at edges. 
Subtle radial light bloom in the center. No objects, no texture, no pattern. 
Pure gradient background only. Wide horizontal format 1536x1024.`,

  dark: `A clean, minimal abstract background for a premium fintech news article.
Deep navy (#1D1E1E) at edges fading smoothly to Coinmerce blue (#38468C) in the center. 
Subtle soft glow in the middle. No objects, no texture, no pattern.
Pure gradient background only. Wide horizontal format 1536x1024.`,

  gradient: `A clean, minimal abstract background for a premium fintech news article.
Linear gradient from deep dark blue (#1D1E1E) on the left to Coinmerce blue (#0082FF) in the center to soft lavender (#CDCEEE) on the right.
Smooth, premium, no texture, no pattern, no objects.
Pure gradient background only. Wide horizontal format 1536x1024.`,

  purple: `A clean, minimal abstract background for a premium fintech news article.
Soft lavender (#CDCEEE) fading to deeper purple-blue (#38468C) at edges.
Gentle light bloom in the center. No objects, no texture, no pattern.
Pure gradient background only. Wide horizontal format 1536x1024.`,
};

/** In-memory cache: style description per figma file key. */
let styleCache = { key: null, value: null };

/**
 * @typedef {object} ImageBriefV3
 * @property {'icon'|'photography'} medium
 * @property {string} [icon_key]
 * @property {'light'|'dark'|'gradient'|'purple'} [background]
 * @property {string[]} people
 * @property {string} [photography_scene]
 * @property {string[]} seo_keywords
 * @property {string} [subject] - Display helper for logs
 */

/**
 * Resolves brief.icon_key through TOPIC_TO_ICON → ICON_LIBRARY entry.
 * @param {string} [iconKey]
 * @returns {{ libraryKey: string, fileId: string, name: string }}
 */
export function resolveIconMeta(iconKey) {
  const topic = String(iconKey || '')
    .toLowerCase()
    .trim();
  const libraryKey =
    TOPIC_TO_ICON[topic] ||
    (ICON_LIBRARY[topic] ? topic : null) ||
    'default';
  const meta = ICON_LIBRARY[libraryKey] || ICON_LIBRARY.default;
  return { libraryKey, fileId: meta.fileId, name: meta.name };
}

/**
 * Parses model output into an ImageBriefV3.
 * @param {string} raw
 * @returns {ImageBriefV3}
 */
export function parseImageBrief(raw) {
  const text = (raw || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = (fenced ? fenced[1] : text).trim();
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(`Image brief was not valid JSON: ${text.slice(0, 200)}`);
  }

  const medium = parsed.medium === 'photography' ? 'photography' : 'icon';
  const bgRaw = String(parsed.background || 'light').toLowerCase();
  const background = ['light', 'dark', 'gradient', 'purple'].includes(bgRaw)
    ? bgRaw
    : 'light';

  return {
    medium,
    icon_key: String(parsed.icon_key || 'bitcoin').trim().toLowerCase(),
    background,
    people: Array.isArray(parsed.people) ? parsed.people.map(String).filter(Boolean) : [],
    photography_scene: String(parsed.photography_scene || '').trim(),
    seo_keywords: Array.isArray(parsed.seo_keywords)
      ? parsed.seo_keywords.map(String).filter(Boolean).slice(0, 6)
      : [],
    subject:
      medium === 'photography'
        ? String(parsed.photography_scene || parsed.people?.[0] || 'Editorial photography').trim()
        : `icon:${String(parsed.icon_key || 'bitcoin').trim()}`,
  };
}

/**
 * Builds the GPT Image prompt for photography mode.
 * @param {ImageBriefV3} brief
 * @returns {string}
 */
export function buildPhotographyPrompt(brief) {
  const peopleStr =
    Array.isArray(brief?.people) && brief.people.length > 0
      ? `Realistic editorial portrait of ${brief.people.join(' and ')}. Photorealistic likeness, professional attire, serious expression.`
      : '';

  return `Editorial press photograph in the style of Bloomberg or Financial Times.
${peopleStr}
${brief?.photography_scene || ''}
Slightly cool, desaturated color grade. Dark navy vignette at edges.
Subject sharp, background softly blurred. Professional, documentary, serious.
Wide horizontal composition for a news header. No text, no graphics.`.trim();
}

/**
 * Step 1: article → structured visual brief (v3).
 * @param {{ title: string, description?: string, category?: string }} article
 * @param {string} apiKey
 * @returns {Promise<ImageBriefV3>}
 */
export async function generateImageBriefFromArticle(article, apiKey) {
  if (!apiKey) throw new Error('OpenAI API key required for image brief');
  const title = (article?.title || '').trim() || 'Crypto news';
  const description = (article?.description || '').trim() || '';
  const category = (article?.category || '').trim() || '';
  const articleText = [
    `Title: ${title}`,
    description ? `Description: ${description}` : '',
    category ? `Category: ${category}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const iconKeys = Object.keys(TOPIC_TO_ICON).join(', ');
  const system = `You are the visual art director for Coinmerce, a Dutch cryptocurrency platform.

Read the article and output a JSON object with exactly these fields:

{
  "medium": "icon" or "photography",
  "icon_key": one of the icon keys listed below (only for medium=icon),
  "background": "light", "dark", "gradient", or "purple",
  "people": ["full names of real public figures if they are the PRIMARY subject"],
  "photography_scene": "only for medium=photography: describe the editorial portrait or scene in 2 sentences",
  "seo_keywords": ["4 to 6 descriptive keywords for Google image search"]
}

MEDIUM RULES:
- Use "photography" ONLY when the article is primarily about a named real person, political figure, or specific company event.
- Use "icon" for everything else: crypto prices, market news, blockchain, DeFi, regulation (without a named person), macroeconomics, technology, security, investing.

BACKGROUND RULES:
- "light": positive news, new listings, partnerships, upward market moves, product launches
- "dark": serious news, security issues, regulation, macro concerns, market downturns
- "gradient": big market moments, Bitcoin milestones, major news
- "purple": EU regulation, compliance, MiCAR, legal topics

ICON KEYS — choose the single best match:
${iconKeys}

Output ONLY valid JSON.`;

  const briefModel = process.env.IMAGE_BRIEF_MODEL || 'gpt-4o';
  const res = await fetch(OPENAI_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: briefModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: `ARTICLE:\n\n${articleText}` },
      ],
      max_tokens: 600,
      temperature: 0.4,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) {
    throw new Error(`Image brief API error ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('Image brief API returned no content');
  return parseImageBrief(content);
}

/**
 * Downloads a PNG icon from Google Drive (public link), with disk cache.
 * @param {string} fileId
 * @param {string} iconName
 * @returns {Promise<Buffer>}
 */
export async function downloadIconFromDrive(fileId, iconName) {
  if (!existsSync(ICON_CACHE_DIR)) mkdirSync(ICON_CACHE_DIR, { recursive: true });
  const cachePath = join(ICON_CACHE_DIR, `${iconName}.png`);

  if (existsSync(cachePath)) {
    console.log(`   (using cached icon: ${iconName})`);
    return readFileSync(cachePath);
  }

  /**
   * @param {string} url
   * @returns {Promise<Buffer>}
   */
  async function fetchDriveFile(url) {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 CoinmerceNewsBot/1.0' },
    });
    if (!response.ok) throw new Error(`Drive download failed: ${response.status}`);

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      const html = await response.text();
      const confirmMatch = html.match(/confirm=([0-9A-Za-z_-]+)/);
      if (!confirmMatch) {
        throw new Error(
          `Could not download Drive icon ${iconName}. Ensure the file is shared “anyone with the link”.`
        );
      }
      console.log('   (handling Drive virus-scan redirect...)');
      return fetchDriveFile(
        `https://drive.google.com/uc?export=download&id=${fileId}&confirm=${confirmMatch[1]}`
      );
    }

    return Buffer.from(await response.arrayBuffer());
  }

  console.log(`   Downloading icon: ${iconName}...`);
  const buffer = await fetchDriveFile(
    `https://drive.google.com/uc?export=download&id=${fileId}`
  );

  // PNG magic bytes, or allow WebP/JPEG that sharp can convert
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const isWebp = buffer.toString('ascii', 0, 4) === 'RIFF';
  if (!isPng && !isJpeg && !isWebp) {
    throw new Error(
      `Downloaded file for ${iconName} is not an image. Check Drive sharing permissions.`
    );
  }

  const pngBuffer = isPng ? buffer : await sharp(buffer).png().toBuffer();
  writeFileSync(cachePath, pngBuffer);
  console.log(`   Cached icon ${iconName} (${Math.round(pngBuffer.length / 1024)}KB)`);
  return pngBuffer;
}

/**
 * Calls OpenAI Images API and returns raw image buffer.
 * @param {string} prompt
 * @param {string} apiKey
 * @param {{ quality?: string, size?: string }} [options]
 * @returns {Promise<Buffer>}
 */
async function generateImageBuffer(prompt, apiKey, options = {}) {
  const config = loadConfig();
  const model = config.imageModel || 'gpt-image-1';
  const body = {
    model,
    prompt: (prompt || '').trim().slice(0, 4000),
    n: 1,
    size: options.size || config.imageSize || IMAGE_API_SIZE,
  };
  if (model.startsWith('dall-e-3')) {
    body.quality = 'standard';
  } else if (model.startsWith('gpt-image')) {
    body.quality = options.quality || config.imageQuality || 'high';
  }

  const res = await fetch(OPENAI_IMAGES_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Image API error ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const item = data.data?.[0];
  if (item?.b64_json) return Buffer.from(item.b64_json, 'base64');
  if (item?.url) {
    const imageRes = await fetch(item.url);
    if (!imageRes.ok) throw new Error('Failed to download generated image');
    return Buffer.from(await imageRes.arrayBuffer());
  }
  throw new Error('Image API returned no image URL or base64 data');
}

/**
 * Generates a clean gradient background (no objects).
 * @param {string} backgroundKey
 * @param {string} apiKey
 * @returns {Promise<Buffer>}
 */
export async function generateBackground(backgroundKey, apiKey) {
  const key = BACKGROUNDS[backgroundKey] ? backgroundKey : 'light';
  const prompt = `${BACKGROUNDS[key]}

IMPORTANT: Generate ONLY the background. No objects, no icons, no coins, no people, no text. Just the clean gradient background.`;
  console.log(`  Generating ${key} background...`);
  return generateImageBuffer(prompt, apiKey, { quality: 'medium' });
}

/**
 * Generates editorial photography for people/events.
 * @param {ImageBriefV3} brief
 * @param {string} apiKey
 * @returns {Promise<Buffer>}
 */
export async function generatePhotography(brief, apiKey) {
  console.log('  Generating editorial photography...');
  return generateImageBuffer(buildPhotographyPrompt(brief), apiKey, { quality: 'high' });
}

/**
 * Crops buffer to news header size.
 * @param {Buffer} buffer
 * @returns {Promise<Buffer>}
 */
async function cropToFinalSize(buffer) {
  return sharp(buffer)
    .resize(IMAGE_OUTPUT_WIDTH, IMAGE_OUTPUT_HEIGHT, {
      fit: 'cover',
      position: 'centre',
    })
    .png()
    .toBuffer();
}

/**
 * Composites a Coinmerce 3D icon onto a generated background.
 * @param {Buffer} backgroundBuffer
 * @param {Buffer} iconBuffer
 * @returns {Promise<Buffer>}
 */
export async function compositeIconOnBackground(backgroundBuffer, iconBuffer) {
  const bg = await cropToFinalSize(backgroundBuffer);
  const icon = await sharp(iconBuffer)
    .resize(ICON_COMPOSITE_SIZE, ICON_COMPOSITE_SIZE, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  const top = Math.round((IMAGE_OUTPUT_HEIGHT - ICON_COMPOSITE_SIZE) / 2);
  const left = Math.round(IMAGE_OUTPUT_WIDTH / 2 - ICON_COMPOSITE_SIZE / 2 - 60);

  return sharp(bg)
    .composite([{ input: icon, top, left, blend: 'over' }])
    .png()
    .toBuffer();
}

/**
 * Writes buffer to a temp (or output/) PNG path.
 * @param {Buffer} buffer
 * @param {string} slug
 * @param {{ saveToOutput?: boolean }} [options]
 * @returns {string} localPath
 */
function writeImageFile(buffer, slug, options = {}) {
  const safeSlug = (slug || 'article').replace(/[^a-z0-9-]/gi, '-').slice(0, 40);
  const filename = `news-${safeSlug}.png`;
  let localPath;
  if (options.saveToOutput) {
    if (!existsSync(OUTPUT_DIR)) mkdirSync(OUTPUT_DIR, { recursive: true });
    localPath = join(OUTPUT_DIR, filename);
  } else {
    const dir = mkdtempSync(join(tmpdir(), 'news-ai-'));
    localPath = join(dir, filename);
  }
  writeFileSync(localPath, buffer);
  return localPath;
}

/**
 * Legacy helper: generate from a freeform prompt string (Figma style path).
 * @param {string} imagePrompt
 * @param {string} apiKey
 * @param {string} [slug]
 * @returns {Promise<{ localPath: string }>}
 */
export async function generateArticleImageWithDallE(imagePrompt, apiKey, slug = 'article') {
  if (!apiKey) throw new Error('OpenAI API key required for image generation');
  const buffer = await cropToFinalSize(await generateImageBuffer(imagePrompt, apiKey));
  return { localPath: writeImageFile(buffer, slug) };
}

/**
 * Describes visual style of reference images (Figma path).
 * @param {string[]} imageUrls
 * @param {string} apiKey
 * @returns {Promise<string>}
 */
export async function describeStyleFromImageUrls(imageUrls, apiKey) {
  if (!imageUrls?.length || !apiKey) {
    return BACKGROUNDS.light.slice(0, 280);
  }
  const urls = imageUrls.slice(0, MAX_VISION_IMAGES);
  const content = [
    {
      type: 'text',
      text: `These images are Coinmerce news headers. In 2-4 short sentences, describe the visual style focusing on soft inflated 3D brand icons, clean gradient backgrounds, and calm European fintech mood. Output only the description.`,
    },
    ...urls.map((url) => ({
      type: 'image_url',
      image_url: { url, detail: 'low' },
    })),
  ];

  const res = await fetch(OPENAI_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content }],
      max_tokens: 300,
    }),
  });
  if (!res.ok) {
    throw new Error(`Vision API error ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || BACKGROUNDS.light.slice(0, 280);
}

/**
 * Cached Figma style description.
 * @param {string} fileKey
 * @param {string[]} imageUrls
 * @param {string} apiKey
 * @returns {Promise<string>}
 */
export async function getCachedStyleDescription(fileKey, imageUrls, apiKey) {
  if (styleCache.key === fileKey && styleCache.value) return styleCache.value;
  const value = await describeStyleFromImageUrls(imageUrls, apiKey);
  styleCache = { key: fileKey, value };
  return value;
}

/**
 * Full v3 pipeline: article → brief → icon+background or photography → 1104×450.
 * @param {{ title: string, description?: string, category?: string }} article
 * @param {string} apiKey
 * @param {string} [slug]
 * @returns {Promise<{ localPath: string, brief: ImageBriefV3 }>}
 */
export async function generateArticleImageFromArticle(article, apiKey, slug = 'article') {
  console.log('  Image pipeline v3: building scene brief...');
  const brief = await generateImageBriefFromArticle(article, apiKey);

  let finalBuffer;
  if (brief.medium === 'photography') {
    const photoBuffer = await generatePhotography(brief, apiKey);
    finalBuffer = await cropToFinalSize(photoBuffer);
  } else {
    const iconMeta = resolveIconMeta(brief.icon_key);
    console.log(`  Icon: ${iconMeta.name} (${iconMeta.libraryKey})`);
    const [backgroundBuffer, iconBuffer] = await Promise.all([
      generateBackground(brief.background || 'light', apiKey),
      downloadIconFromDrive(iconMeta.fileId, iconMeta.name),
    ]);
    finalBuffer = await compositeIconOnBackground(backgroundBuffer, iconBuffer);
  }

  const localPath = writeImageFile(finalBuffer, slug);
  return { localPath, brief };
}
