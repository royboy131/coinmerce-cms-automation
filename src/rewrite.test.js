/**
 * Unit tests for the rewrite glossary safety net and locale heading normalizer.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  enforceEnglishGlossary,
  enforceLocaleHeadings,
  KEEP_ENGLISH_TERMS,
  DO_NOT_TRANSLATE_GLOSSARY,
} from './rewrite.js';

describe('enforceEnglishGlossary', () => {
  it('replaces the Dutch "berenmarkt" with "bear market"', () => {
    assert.equal(
      enforceEnglishGlossary('De huidige berenmarkt is een correctie.'),
      'De huidige bear market is een correctie.'
    );
  });

  it('replaces the German "Bärenmarkt" with "bear market"', () => {
    assert.equal(
      enforceEnglishGlossary('Der aktuelle Bärenmarkt ist eine Korrektur.'),
      'Der aktuelle bear market ist eine Korrektur.'
    );
  });

  it('preserves leading capitalization at sentence start', () => {
    assert.equal(enforceEnglishGlossary('Berenmarkt of niet?'), 'Bear market of niet?');
  });

  it('handles hyphenated forms', () => {
    assert.equal(enforceEnglishGlossary('een Bären-markt fase'), 'een bear market fase');
  });

  it('replaces bull-market forms too', () => {
    assert.equal(enforceEnglishGlossary('de bullenmarkt keert terug'), 'de bull market keert terug');
  });

  it('does NOT touch the plain animal word "beren"', () => {
    const text = 'De beren liepen door het bos.';
    assert.equal(enforceEnglishGlossary(text), text);
  });

  it('leaves already-English text unchanged', () => {
    const text = 'The bear market may just be a correction.';
    assert.equal(enforceEnglishGlossary(text), text);
  });

  it('returns falsy input unchanged', () => {
    assert.equal(enforceEnglishGlossary(''), '');
    assert.equal(enforceEnglishGlossary(undefined), undefined);
  });
});

describe('glossary constants', () => {
  it('includes bear market and bull market', () => {
    assert.ok(KEEP_ENGLISH_TERMS.includes('bear market'));
    assert.ok(KEEP_ENGLISH_TERMS.includes('bull market'));
  });

  it('the instruction block mentions the terms', () => {
    assert.match(DO_NOT_TRANSLATE_GLOSSARY, /bear market/);
    assert.match(DO_NOT_TRANSLATE_GLOSSARY, /berenmarkt/);
  });
});

describe('enforceLocaleHeadings', () => {
  it('replaces Dutch "Wat gebeurde er" with English in en locale', () => {
    const body =
      'Intro.\n\n## Wat gebeurde er\nDetails here.\n\n## What does this mean for investors\nMore.';
    assert.equal(
      enforceLocaleHeadings(body, 'en'),
      'Intro.\n\n## What happened\nDetails here.\n\n## What does this mean for investors\nMore.'
    );
  });

  it('maps English headings to Dutch for nl locale', () => {
    const body = '## What happened\nTekst.';
    assert.equal(enforceLocaleHeadings(body, 'nl'), '## Wat gebeurde er\nTekst.');
  });

  it('maps to German for de locale', () => {
    const body = '## Wat gebeurde er\nText.';
    assert.equal(enforceLocaleHeadings(body, 'de'), '## Was ist passiert\nText.');
  });

  it('leaves unknown headings unchanged', () => {
    const body = '## Market reaction\nText.';
    assert.equal(enforceLocaleHeadings(body, 'en'), body);
  });

  it('returns falsy input unchanged', () => {
    assert.equal(enforceLocaleHeadings('', 'en'), '');
    assert.equal(enforceLocaleHeadings(undefined, 'en'), undefined);
  });
});
