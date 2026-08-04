/**
 * Mock Messari-style articles for testing without the Messari API.
 * Use with: node src/run.js --mock [--dry-run]
 * @module mockArticles
 */

/** @type {import('./types.js').MessariArticle[]} */
export const MOCK_ARTICLES = [
  {
    title: "Bitcoin catching up to gold hints at an 'opportunity within risk'",
    description:
      "Bitcoin showed early signs of overtaking gold in the market as new data outlined an opportunity based on historical returns around the US midterm elections. BTC–gold ratio shows bullish divergence; macro creates an opportunity window for Bitcoin.",
    url: 'https://cointelegraph.com/news/bitcoin-gold-opportunity-within-risk',
    source: {
      id: 'mock-cointelegraph',
      sourceName: 'Cointelegraph',
      sourceType: 'News',
    },
    assets: [
      { id: 'mock-btc', name: 'Bitcoin', slug: 'bitcoin', symbol: 'BTC' },
      { id: 'mock-gold', name: 'Gold', slug: 'gold', symbol: 'GLD' },
    ],
    publishTime: new Date().toISOString(),
    publishTimeMillis: Date.now(),
    category: null,
    subcategory: null,
  },
  {
    title: 'Ethereum layer-2 activity hits new high as rollups cut costs',
    description:
      'Layer-2 networks built on Ethereum have seen a sharp increase in daily active addresses and transaction volume, with lower fees drawing more users and developers.',
    url: 'https://example.com/ethereum-l2-activity',
    source: {
      id: 'mock-theblock',
      sourceName: 'The Block',
      sourceType: 'News',
    },
    assets: [
      { id: 'mock-eth', name: 'Ethereum', slug: 'ethereum', symbol: 'ETH' },
    ],
    publishTime: new Date(Date.now() - 3600000).toISOString(),
    publishTimeMillis: Date.now() - 3600000,
    category: null,
    subcategory: null,
  },
];
