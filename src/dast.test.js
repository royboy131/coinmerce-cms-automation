/**
 * Unit tests for DAST builders and helpers.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  buildTextBlockDast,
  buildNewsContentDast,
  slugFromTitle,
  truncateForMeta,
} from './dast.js';

describe('buildTextBlockDast', () => {
  it('returns schema and root document', () => {
    const dast = buildTextBlockDast('Hello world');
    assert.strictEqual(dast.schema, 'dast');
    assert.strictEqual(dast.document.type, 'root');
    assert.ok(Array.isArray(dast.document.children));
  });

  it('splits body by double newline into paragraphs', () => {
    const dast = buildTextBlockDast('First para.\n\nSecond para.');
    assert.strictEqual(dast.document.children.length, 2);
    assert.strictEqual(dast.document.children[0].type, 'paragraph');
    assert.strictEqual(dast.document.children[0].children[0].value, 'First para.');
    assert.strictEqual(dast.document.children[1].children[0].value, 'Second para.');
  });

  it('converts ## lines to heading level 2', () => {
    const dast = buildTextBlockDast('Intro.\n\n## Key takeaway\n\nMore text.');
    assert.strictEqual(dast.document.children[1].type, 'heading');
    assert.strictEqual(dast.document.children[1].level, 2);
    assert.strictEqual(dast.document.children[1].children[0].value, 'Key takeaway');
  });

  it('converts **bold** to strong spans', () => {
    const dast = buildTextBlockDast('Price hit **$100k** today.');
    assert.strictEqual(dast.document.children[0].children.length, 3);
    assert.deepStrictEqual(dast.document.children[0].children[1].marks, ['strong']);
    assert.strictEqual(dast.document.children[0].children[1].value, '$100k');
  });

  it('converts bullet lines to a bulleted list', () => {
    const dast = buildTextBlockDast('- First point\n- Second point');
    assert.strictEqual(dast.document.children[0].type, 'list');
    assert.strictEqual(dast.document.children[0].style, 'bulleted');
    assert.strictEqual(dast.document.children[0].children.length, 2);
  });

  it('converts ### lines to heading level 3', () => {
    const dast = buildTextBlockDast('Intro.\n\n### Sub section\n\nMore text.');
    assert.strictEqual(dast.document.children[1].type, 'heading');
    assert.strictEqual(dast.document.children[1].level, 3);
    assert.strictEqual(dast.document.children[1].children[0].value, 'Sub section');
  });

  it('groups bullet lines even when separated by blank lines', () => {
    const dast = buildTextBlockDast('Intro.\n\n- First point\n\n- Second point\n\nOutro.');
    assert.strictEqual(dast.document.children[1].type, 'list');
    assert.strictEqual(dast.document.children[1].children.length, 2);
    assert.strictEqual(dast.document.children[2].type, 'paragraph');
  });

  it('does not leave markdown markers in paragraph text', () => {
    const dast = buildTextBlockDast('## Wat gebeurde er?\nDit is de uitleg.');
    assert.strictEqual(dast.document.children[0].type, 'heading');
    assert.strictEqual(dast.document.children[1].type, 'paragraph');
    assert.ok(!dast.document.children[1].children[0].value.includes('##'));
  });

  it('handles empty string with one empty paragraph', () => {
    const dast = buildTextBlockDast('');
    assert.strictEqual(dast.document.children.length, 1);
    assert.strictEqual(dast.document.children[0].children[0].value, '');
  });
});

describe('buildNewsContentDast', () => {
  it('returns block nodes for each id', () => {
    const dast = buildNewsContentDast(['id1', 'id2']);
    assert.strictEqual(dast.document.children.length, 2);
    assert.deepStrictEqual(dast.document.children[0], { type: 'block', item: 'id1' });
    assert.deepStrictEqual(dast.document.children[1], { type: 'block', item: 'id2' });
  });

  it('handles empty ids with fallback paragraph', () => {
    const dast = buildNewsContentDast([]);
    assert.ok(dast.document.children.length >= 1);
  });
});

describe('slugFromTitle', () => {
  it('lowercases and replaces spaces with hyphens', () => {
    assert.strictEqual(slugFromTitle('Bitcoin Price Update'), 'bitcoin-price-update');
  });

  it('strips non-alphanumeric except spaces and hyphens', () => {
    assert.strictEqual(slugFromTitle('Test!'), 'test');
  });

  it('transliterates umlauts for DatoCMS slug validation', () => {
    assert.strictEqual(
      slugFromTitle('Bitcoin signalisiert Boden, während 125.000 BTC absorbiert werden'),
      'bitcoin-signalisiert-boden-wahrend-125000-btc-absorbiert-werden'
    );
  });

  it('handles empty title', () => {
    assert.strictEqual(slugFromTitle(''), '');
  });
});

describe('truncateForMeta', () => {
  it('returns as-is when under max', () => {
    assert.strictEqual(truncateForMeta('Short', 60), 'Short');
  });

  it('truncates and adds ellipsis when over max', () => {
    const long = 'a'.repeat(100);
    const result = truncateForMeta(long, 60);
    assert.ok(result.length <= 60 + 1);
    assert.ok(result.endsWith('…') || result.length <= 60);
  });
});
