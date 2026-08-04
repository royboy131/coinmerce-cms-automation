/**
 * Unit tests for Coinmerce image pipeline v3.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  parseImageBrief,
  resolveIconMeta,
  buildPhotographyPrompt,
  compositeIconOnBackground,
  TOPIC_TO_ICON,
  BACKGROUNDS,
  IMAGE_OUTPUT_WIDTH,
  IMAGE_OUTPUT_HEIGHT,
} from './aiImage.js';

describe('parseImageBrief', () => {
  it('parses v3 icon brief', () => {
    const brief = parseImageBrief(
      JSON.stringify({
        medium: 'icon',
        icon_key: 'hack',
        background: 'dark',
        people: [],
        photography_scene: '',
        seo_keywords: ['bitcoin', 'security', 'hack'],
      })
    );
    assert.equal(brief.medium, 'icon');
    assert.equal(brief.icon_key, 'hack');
    assert.equal(brief.background, 'dark');
    assert.deepEqual(brief.seo_keywords, ['bitcoin', 'security', 'hack']);
  });

  it('parses photography brief and strips fences', () => {
    const brief = parseImageBrief(
      '```json\n{"medium":"photography","icon_key":"bitcoin","background":"light","people":["Michael Saylor"],"photography_scene":"Portrait at a conference","seo_keywords":["saylor"]}\n```'
    );
    assert.equal(brief.medium, 'photography');
    assert.deepEqual(brief.people, ['Michael Saylor']);
    assert.match(brief.photography_scene, /conference/i);
  });

  it('defaults unknown medium to icon and invalid background to light', () => {
    const brief = parseImageBrief('{"medium":"3d","background":"neon"}');
    assert.equal(brief.medium, 'icon');
    assert.equal(brief.background, 'light');
  });

  it('throws on invalid JSON', () => {
    assert.throws(() => parseImageBrief('not json'), /not valid JSON/);
  });
});

describe('resolveIconMeta', () => {
  it('maps topic keys through TOPIC_TO_ICON', () => {
    assert.equal(resolveIconMeta('hack').libraryKey, 'locks-purple');
    assert.equal(resolveIconMeta('bitcoin').libraryKey, 'bitcoin');
    assert.equal(resolveIconMeta('micar').libraryKey, 'micar');
  });

  it('falls back to default for unknown keys', () => {
    assert.equal(resolveIconMeta('totally-unknown-xyz').libraryKey, 'default');
    assert.ok(TOPIC_TO_ICON.security);
    assert.ok(BACKGROUNDS.dark);
  });
});

describe('buildPhotographyPrompt', () => {
  it('includes people and scene', () => {
    const prompt = buildPhotographyPrompt({
      medium: 'photography',
      people: ['Kathy Hochul'],
      photography_scene: 'Speaking at a press conference.',
      seo_keywords: [],
    });
    assert.match(prompt, /Kathy Hochul/);
    assert.match(prompt, /press conference/i);
    assert.match(prompt, /Bloomberg/);
  });
});

describe('compositeIconOnBackground', () => {
  it('outputs 1104x450 PNG', async () => {
    const bg = await sharp({
      create: {
        width: 1536,
        height: 1024,
        channels: 3,
        background: { r: 56, g: 70, b: 140 },
      },
    })
      .png()
      .toBuffer();

    const icon = await sharp({
      create: {
        width: 512,
        height: 512,
        channels: 4,
        background: { r: 0, g: 130, b: 255, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const out = await compositeIconOnBackground(bg, icon);
    const meta = await sharp(out).metadata();
    assert.equal(meta.width, IMAGE_OUTPUT_WIDTH);
    assert.equal(meta.height, IMAGE_OUTPUT_HEIGHT);
  });
});
