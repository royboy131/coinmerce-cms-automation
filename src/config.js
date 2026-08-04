/**
 * Configuration for the News Article Generator.
 * DatoCMS item type and field IDs are from the project export; override via env if your project differs.
 * @module config
 */

const DEFAULT_CATEGORIES = [
  'Regulations',
  'Ethereum',
  'Bitcoin',
  'Altcoins',
  'Cryptocurrencies',
  'Blockchain Technology',
  'Market Analysis',
];

/** Trusted news sources get a higher score in selection. */
const TRUSTED_SOURCE_NAMES = new Set([
  'The Block',
  'CoinDesk',
  'Decrypt',
  'The Defiant',
  'Bloomberg',
  'Reuters',
  'CryptoPotato',
  'Bitcoin Magazine',
]);

/** High-relevance assets for Coinmerce users (symbols). */
const PRIORITY_ASSET_SYMBOLS = new Set(['BTC', 'ETH', 'SOL', 'XRP', 'ADA', 'AVAX', 'LINK', 'DOT', 'MATIC', 'UNI']);

/** Keywords that suggest educational / analysis content (positive score). */
const EDUCATIONAL_KEYWORDS = [
  'analysis',
  'market',
  'outlook',
  'regulation',
  'explained',
  'guide',
  'what it means',
  'impact',
  'report',
];

/** Keywords that suggest speculation / hype (slight negative or neutral). */
const SPECULATION_KEYWORDS = ['moon', 'pump', 'get rich', '100x', 'fear', 'greed'];

/** Max length for article title (compelling but honest, no clickbait). */
const TITLE_MAX_LENGTH = 75;

/** Target content length for body text (chars). */
const CONTENT_MIN_LENGTH = 1000;
const CONTENT_MAX_LENGTH = 2000;

/** Disclaimer appended to every article per locale. */
const DISCLAIMERS_BY_LOCALE = {
  en: `This article is not financial advice. Always do your own research before making decisions about your money.`,
  nl: `Dit artikel is geen financieel advies. Doe altijd je eigen onderzoek voordat je beslissingen neemt over je geld.`,
  de: `Dieser Artikel stellt keine Finanzberatung dar. Führen Sie immer Ihre eigene Recherche durch, bevor Sie finanzielle Entscheidungen treffen.`,
};

/** Link button label per locale for the source article CTA. */
const LINK_LABEL_BY_LOCALE = {
  en: 'Read the full article',
  nl: 'Lees het volledige artikel',
  de: 'Lesen Sie den vollständigen Artikel',
};

/** Default image alt text per locale. */
const IMAGE_ALT_BY_LOCALE = {
  en: 'News image',
  nl: 'Nieuwsafbeelding',
  de: 'Nachrichtenbild',
};

/** Locales published for each news item. */
const DEFAULT_CONTENT_LOCALES = ['nl', 'en', 'de'];

/** Disclaimer appended to every article. Override via DISCLAIMER env (applies to default locale only). */
const DEFAULT_DISCLAIMER = DISCLAIMERS_BY_LOCALE.en;

/**
 * Resolves env with defaults.
 * @returns {{
 *   newsapiAiApiKey: string,
 *   datocmsApiToken: string,
 *   openaiApiKey: string | undefined,
 *   defaultLocale: string,
 *   createAsDraft: boolean,
 *   categories: string[],
 *   trustedSourceNames: Set<string>,
 *   priorityAssetSymbols: Set<string>,
 *   educationalKeywords: string[],
 *   speculationKeywords: string[],
 *   datocms: { newsItemTypeId: string, newsCategoryItemTypeId: string, textBlockItemTypeId: string, imageBlockItemTypeId: string, linkButtonItemTypeId: string }
 * }}
 */
export function loadConfig() {
  const contentLocales = (process.env.CONTENT_LOCALES || 'nl,en,de')
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);
  const defaultLocale = process.env.DEFAULT_LOCALE || 'en';
  const disclaimersByLocale = { ...DISCLAIMERS_BY_LOCALE };
  if (process.env.DISCLAIMER) {
    disclaimersByLocale[defaultLocale] = process.env.DISCLAIMER;
  }
  return {
    newsapiAiApiKey: process.env.NEWSAPI_AI_API_KEY || '',
    disclaimer: disclaimersByLocale[defaultLocale] || DISCLAIMERS_BY_LOCALE.en,
    disclaimersByLocale,
    linkLabelByLocale: { ...LINK_LABEL_BY_LOCALE },
    imageAltByLocale: { ...IMAGE_ALT_BY_LOCALE },
    contentLocales: contentLocales.length ? contentLocales : [...DEFAULT_CONTENT_LOCALES],
    titleMaxLength: TITLE_MAX_LENGTH,
    contentMinLength: CONTENT_MIN_LENGTH,
    contentMaxLength: CONTENT_MAX_LENGTH,
    datocmsApiToken: process.env.DATOCMS_API_TOKEN || '',
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    defaultLocale: process.env.DEFAULT_LOCALE || 'en',
    createAsDraft: process.env.CREATE_AS_DRAFT !== 'false',
    figmaAccessToken: process.env.FIGMA_ACCESS_TOKEN || '',
    figmaFileKey: process.env.FIGMA_FILE_KEY || '',
    figmaNodeId: process.env.FIGMA_NODE_ID || '',
    figmaPageName: process.env.FIGMA_PAGE_NAME || '',
    imageModel: process.env.IMAGE_MODEL || 'gpt-image-1',
    imageSize: process.env.IMAGE_SIZE || '1536x1024', // gpt-image-1 landscape; crop to 1104x450 in aiImage.js
    imageQuality: process.env.IMAGE_QUALITY || 'high',
    categories: [...DEFAULT_CATEGORIES],
    trustedSourceNames: TRUSTED_SOURCE_NAMES,
    priorityAssetSymbols: PRIORITY_ASSET_SYMBOLS,
    educationalKeywords: EDUCATIONAL_KEYWORDS,
    speculationKeywords: SPECULATION_KEYWORDS,
    datocms: {
      // From export (1).json – override via env if your DatoCMS project uses different IDs
      newsItemTypeId: process.env.DATOCMS_NEWS_ITEM_TYPE_ID || '2041965',
      newsCategoryItemTypeId: process.env.DATOCMS_NEWS_CATEGORY_ITEM_TYPE_ID || 'B9ttq3zcQyOias0tpvTtmw',
      textBlockItemTypeId: process.env.DATOCMS_TEXT_BLOCK_ITEM_TYPE_ID || '2041959',
      imageBlockItemTypeId: process.env.DATOCMS_IMAGE_BLOCK_ITEM_TYPE_ID || '2041961',
      linkButtonItemTypeId: process.env.DATOCMS_LINK_BUTTON_ITEM_TYPE_ID || 'UVoEzvhCRx-39uo0OJ5Ddw',
    },
  };
}

export {
  DEFAULT_CATEGORIES,
  TRUSTED_SOURCE_NAMES,
  PRIORITY_ASSET_SYMBOLS,
  EDUCATIONAL_KEYWORDS,
  SPECULATION_KEYWORDS,
  TITLE_MAX_LENGTH,
  CONTENT_MIN_LENGTH,
  CONTENT_MAX_LENGTH,
  DEFAULT_DISCLAIMER,
  DISCLAIMERS_BY_LOCALE,
  LINK_LABEL_BY_LOCALE,
  IMAGE_ALT_BY_LOCALE,
  DEFAULT_CONTENT_LOCALES,
};
