/**
 * Unit tests for coin-specific numbered-steps copy builders.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCopy } from './apply-numbered-steps.js';

describe('buildCopy', () => {
  it('uses the coin display name in nl / en / de titles and final step', () => {
    const copy = buildCopy('Xai');

    assert.equal(copy.nl.title, 'Xai kopen is makkelijk');
    assert.equal(copy.en.title, 'Buying Xai is easy');
    assert.equal(copy.de.title, 'Xai kaufen ist einfach');

    assert.equal(copy.nl.steps[2].title, 'Koop Xai');
    assert.equal(copy.en.steps[2].title, 'Buy Xai');
    assert.equal(copy.de.steps[2].title, 'Xai kaufen');
  });

  it('mentions the coin in every step description', () => {
    const copy = buildCopy('Zilliqa');

    for (const loc of ['nl', 'en', 'de']) {
      assert.equal(copy[loc].steps.length, 3);
      for (const step of copy[loc].steps) {
        assert.match(step.description, /Zilliqa/);
      }
    }
  });
});
