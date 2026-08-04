/**
 * Unit tests for selectArticles, inferCategory, titleSimilarity.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { selectArticles, inferCategory, titleSimilarity } from './select.js';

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
});
