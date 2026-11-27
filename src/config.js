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

/**
 * Headline/body words that sound sensational or thriller-like.
 * Prefer calm, factual Coinmerce news over dramatic framing.
 */
const SENSATIONAL_KEYWORDS = [
  'epidemic',
  'massacre',
  'bloodbath',
  'devastat',
  'apocalypse',
  'catastrophe',
  'chaos',
  'panic',
  'terror',
  'shocking',
  'explosive',
  'kill switch',
  'hacked freezer',
  'crisis unfolds',
  'nightmare',
  'meltdown',
];

/**
 * Signals that the piece is actually about crypto / markets / blockchain.
 * Articles without a crypto signal are heavily downranked.
 */
const CRYPTO_SIGNAL_PATTERN =
  /\b(bitcoin|btc|ethereum|eth|solana|sol\b|xrp|ripple|cardano|ada|avax|polygon|matic|crypto|cryptocurrenc|blockchain|defi|nft|stablecoin|web3|altcoin|token|binance|coinbase|on-?chain|wallet|miner|mining|staking|dao|layer[- ]?2|\bl2\b|etf|memecoin|meme coin|tether|usdt|usdc|doge|shib)\b/i;

/**
 * Constructive / upbeat crypto news signals (adoptions, products, clarity, growth).
 * Prefer these over crackdowns, hacks, and bans when ranking the daily feed.
 */
const POSITIVE_NEWS_KEYWORDS = [
  'approval',
  'approves',
  'approved',
  'launch',
  'launches',
  'launched',
  'partnership',
  'partners with',
  'adoption',
  'adopts',
  'milestone',
  'record high',
  'all-time high',
  'ath',
  'inflow',
  'inflows',
  'integration',
  'integrates',
  'upgrade',
  'upgrades',
  'mainnet',
  'listing',
  'lists ',
  'green light',
  'opens doors',
  'expansion',
  'expands',
  'innovation',
  'breakthrough',
  'rally',
  'institutional',
  'spot etf',
  'etf approved',
  'goes live',
  'rolls out',
  'rollout',
  'unveil',
  'buys bitcoin',
  'bought bitcoin',
  'bitcoin treasury',
  'treasury holder',
  'accumulat',
];

/**
 * Heavy / negative crypto news signals. Still allowed if nothing better exists,
 * but ranked below constructive stories.
 */
const NEGATIVE_NEWS_KEYWORDS = [
  'hack',
  'hacked',
  'heist',
  'exploit',
  'breach',
  'stolen',
  'theft',
  'sanction',
  'sanctions',
  'ban',
  'banned',
  'cuts off',
  'cut off',
  'crackdown',
  'lawsuit',
  'sues',
  'sued',
  'indict',
  'fraud',
  'scam',
  'collapse',
  'bankrupt',
  'seizure',
  'illicit',
  'money laundering',
  'cyber war',
  'quantum attack',
  'losing bet',
  'tax law',
  'capital-gains tax',
  'gains levy',
];

/**
 * Stories we hard-skip when any non-negative crypto alternative exists
 * (hacks/heists dominate crypto RSS and drown out constructive news).
 */
const HARD_NEGATIVE_NEWS_PATTERN =
  /\b(hack|hacked|heist|exploit|breach|stolen|theft|cyber war|illicit|money laundering|cuts? off|sanctioned?|crackdown)\b/i;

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
 *   sensationalKeywords: string[],
 *   cryptoSignalPattern: RegExp,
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
    messariApiKey: process.env.MESSARI_API_KEY || '',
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
    sensationalKeywords: SENSATIONAL_KEYWORDS,
    cryptoSignalPattern: CRYPTO_SIGNAL_PATTERN,
    positiveNewsKeywords: POSITIVE_NEWS_KEYWORDS,
    negativeNewsKeywords: NEGATIVE_NEWS_KEYWORDS,
    hardNegativeNewsPattern: HARD_NEGATIVE_NEWS_PATTERN,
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
  SENSATIONAL_KEYWORDS,
  CRYPTO_SIGNAL_PATTERN,
  POSITIVE_NEWS_KEYWORDS,
  NEGATIVE_NEWS_KEYWORDS,
  HARD_NEGATIVE_NEWS_PATTERN,
  TITLE_MAX_LENGTH,
  CONTENT_MIN_LENGTH,
  CONTENT_MAX_LENGTH,
  DEFAULT_DISCLAIMER,
  DISCLAIMERS_BY_LOCALE,
  LINK_LABEL_BY_LOCALE,
  IMAGE_ALT_BY_LOCALE,
  DEFAULT_CONTENT_LOCALES,
};
