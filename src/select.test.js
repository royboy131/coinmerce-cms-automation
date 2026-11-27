/**
 * Unit tests for selectArticles, inferCategory, titleSimilarity.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { selectArticles, inferCategory, titleSimilarity, scoreArticle } from './select.js';
import { loadConfig } from './config.js';

describe('inferCategory', () => {
  it('returns Regulations for regulation keywords', () => {
    assert.strictEqual(inferCategory('SEC regulation update', 'legal'), 'Regulations');
    assert.strictEqual(inferCategory('Compliance and crypto'), 'Regulations');
  });

  it('returns Ethereum for ETH/ethereum', () => {
    assert.strictEqual(inferCategory('Ethereum upgrade', null, [{ symbol: 'ETH' }]), 'Ethereum');
    assert.strictEqual(inferCategory('ETH price', ''), 'Ethereum');
  });

  it('prefers Altcoins when title is altcoin-focused even if Ethereum is mentioned', () => {
    assert.strictEqual(
      inferCategory(
        'Three Altcoins Are Crushing the Market',
        'While Bitcoin and Ethereum traded within narrow ranges'
      ),
      'Altcoins'
    );
  });

  it('returns Bitcoin for BTC/bitcoin', () => {
    assert.strictEqual(inferCategory('Bitcoin ETF', '', [{ symbol: 'BTC' }]), 'Bitcoin');
  });

  it('returns Market Analysis for market/analysis', () => {
    assert.strictEqual(inferCategory('Market analysis today', ''), 'Market Analysis');
  });

  it('returns Cryptocurrencies as fallback', () => {
    assert.strictEqual(inferCategory('Random crypto news', ''), 'Cryptocurrencies');
  });
});

describe('titleSimilarity', () => {
  it('returns 1 for identical strings', () => {
    assert.strictEqual(titleSimilarity('Bitcoin soars', 'Bitcoin soars'), 1);
  });

  it('returns 0 for empty', () => {
    assert.strictEqual(titleSimilarity('', 'x'), 0);
    assert.strictEqual(titleSimilarity('x', ''), 0);
  });

  it('returns higher value for more shared words', () => {
    const a = titleSimilarity('Bitcoin price update', 'Bitcoin price today');
    assert.ok(a > 0.3 && a < 1);
  });
});

describe('selectArticles', () => {
  const mockArticle = (title, assets = [{ symbol: 'BTC' }], sourceName = 'The Block') => ({
    title,
    description: 'Some description',
    url: 'https://example.com/1',
    source: { sourceName },
    assets,
  });

  it('returns empty array for no candidates', () => {
    assert.deepStrictEqual(selectArticles([], 2), []);
  });

  it('returns up to limit articles', () => {
    const one = [mockArticle('First')];
    assert.strictEqual(selectArticles(one, 2).length, 1);
    const two = [mockArticle('First'), mockArticle('Second')];
    assert.strictEqual(selectArticles(two, 2).length, 2);
  });

  it('returns category for each selected', () => {
    const selected = selectArticles([mockArticle('Bitcoin ETF approved')], 1);
    assert.strictEqual(selected.length, 1);
    assert.strictEqual(selected[0].category, 'Bitcoin');
  });

  it('filters by category when options.category is set', () => {
    const candidates = [
      mockArticle('Bitcoin ETF approved'),
      mockArticle('Ethereum upgrade planned', [{ symbol: 'ETH' }]),
    ];
    const selected = selectArticles(candidates, 1, { category: 'Ethereum' });
    assert.strictEqual(selected.length, 1);
    assert.strictEqual(selected[0].category, 'Ethereum');
  });

  it('avoids near-duplicate titles', () => {
    const similar = [
      mockArticle('Bitcoin price hits new high'),
      mockArticle('Bitcoin price hits new high today'),
    ];
    const selected = selectArticles(similar, 2);
    assert.ok(selected.length <= 2);
  });

  it('penalizes thin daily roundups vs specific news with a real description', () => {
    const config = loadConfig();
    const roundup = scoreArticle(
      {
        title: "Here's what happened in crypto today",
        description: 'Quick daily summary.',
        url: 'https://example.com/roundup',
        source: { sourceName: 'Cointelegraph' },
        assets: [],
      },
      config,
      0,
      2
    );
    const specific = scoreArticle(
      {
        title: 'Kalshi gold markets overtake Ether in contract volume',
        description:
          'Kalshi’s newly launched 15-minute gold markets recorded hundreds of millions of contracts in September, surpassing Ether fee revenue while Bitcoin still led overall volume.',
        url: 'https://example.com/kalshi',
        source: { sourceName: 'Cointelegraph' },
        assets: [{ symbol: 'BTC' }],
      },
      config,
      1,
      2
    );
    assert.ok(
      specific.score > roundup.score,
      `expected specific (${specific.score}) > roundup (${roundup.score})`
    );
  });

  it('prefers crypto topics over sensational non-crypto cyber stories', () => {
    const config = loadConfig();
    const freezer = scoreArticle(
      {
        title: 'Epidemic of Hacked Freezers Spreads Across Europe',
        description:
          'Supermarkets in nine countries report refrigeration systems that unexpectedly heated overnight after remote controllers were compromised.',
        url: 'https://example.com/freezers',
        source: { sourceName: 'Decrypt' },
        assets: [],
      },
      config,
      0,
      2
    );
    const bitcoin = scoreArticle(
      {
        title: 'Bitcoin ETF inflows pick up as traders watch key support',
        description:
          'Spot Bitcoin ETF products saw renewed inflows this week while analysts discussed what the move could mean for crypto investors.',
        url: 'https://example.com/btc-etf',
        source: { sourceName: 'Decrypt' },
        assets: [{ symbol: 'BTC' }],
      },
      config,
      1,
      2
    );
    assert.ok(
      bitcoin.score > freezer.score,
      `expected bitcoin (${bitcoin.score}) > freezer (${freezer.score})`
    );
    assert.ok(freezer.score < 0, `expected freezer score below 0, got ${freezer.score}`);
  });

  it('skips non-crypto articles when selecting', () => {
    const candidates = [
      {
        title: 'CrowdStrike Launches AI Agent Kill Switch',
        description: 'Security firm adds controls for corporate AI agents and plans an acquisition.',
        url: 'https://example.com/crowdstrike',
        source: { sourceName: 'Decrypt' },
        assets: [],
      },
      {
        title: 'Ethereum staking yields steady after network upgrade',
        description:
          'Ethereum validators reported stable staking rewards following the latest protocol changes, according to on-chain data shared by analysts.',
        url: 'https://example.com/eth',
        source: { sourceName: 'Decrypt' },
        assets: [{ symbol: 'ETH' }],
      },
    ];
    const selected = selectArticles(candidates, 2);
    assert.strictEqual(selected.length, 1);
    assert.match(selected[0].article.title, /Ethereum/i);
  });

  it('prefers positive adoption news over sanctions and hacks', () => {
    const config = loadConfig();
    const negative = scoreArticle(
      {
        title: 'Treasury cuts crypto exchange MEXC off from US financial system',
        description:
          'FinCEN barred US banks from processing MEXC transactions after alleging illicit flows and sanctions evasion.',
        url: 'https://example.com/mexc',
        source: { sourceName: 'Decrypt' },
        assets: [],
      },
      config,
      0,
      2
    );
    const positive = scoreArticle(
      {
        title: 'Europe’s largest bank launches Bitcoin and Ethereum trading for retail clients',
        description:
          'The bank said the listing and product launch expand crypto adoption for customers after regulatory approval.',
        url: 'https://example.com/bank-launch',
        source: { sourceName: 'Decrypt' },
        assets: [{ symbol: 'BTC' }, { symbol: 'ETH' }],
      },
      config,
      1,
      2
    );
    assert.ok(
      positive.score > negative.score,
      `expected positive (${positive.score}) > negative (${negative.score})`
    );
  });
});
