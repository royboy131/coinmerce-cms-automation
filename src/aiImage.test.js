/**
 * Unit tests for Coinmerce image pipeline v4 (editorial finance headers).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  parseImageBrief,
  resolveIconMeta,
  buildEditorialHeaderPrompt,
  buildPhotographyPrompt,
  compositeIconOnBackground,
  TOPIC_TO_ICON,
  BACKGROUNDS,
  IMAGE_OUTPUT_WIDTH,
  IMAGE_OUTPUT_HEIGHT,
  EDITORIAL_HEADER_PROMPT_TEMPLATE,
} from './aiImage.js';

describe('parseImageBrief', () => {
  it('parses editorial scene brief', () => {
    const brief = parseImageBrief(
      JSON.stringify({
        scene: 'Quiet trading floor with soft blue chart silhouettes',
        people: [],
        seo_keywords: ['bitcoin', 'markets', 'trading'],
      })
    );
    assert.equal(brief.medium, 'editorial');
    assert.match(brief.scene, /trading floor/i);
    assert.equal(brief.photography_scene, brief.scene);
    assert.deepEqual(brief.seo_keywords, ['bitcoin', 'markets', 'trading']);
  });

  it('accepts photography_scene alias and strips fences', () => {
    const brief = parseImageBrief(
      '```json\n{"medium":"photography","people":["Michael Saylor"],"photography_scene":"Glass atrium with soft market light","seo_keywords":["saylor"]}\n```'
    );
    assert.equal(brief.medium, 'editorial');
    assert.deepEqual(brief.people, ['Michael Saylor']);
    assert.match(brief.photography_scene, /Glass atrium/i);
    assert.match(brief.scene, /Glass atrium/i);
  });

  it('forces editorial medium and defaults invalid background to gradient', () => {
    const brief = parseImageBrief('{"medium":"icon","background":"neon"}');
    assert.equal(brief.medium, 'editorial');
    assert.equal(brief.background, 'gradient');
  });

  it('throws on invalid JSON', () => {
    assert.throws(() => parseImageBrief('not json'), /not valid JSON/);
  });
});

describe('resolveIconMeta', () => {
  it('still maps legacy topic keys (kept for Drive helpers)', () => {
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

describe('buildEditorialHeaderPrompt', () => {
  it('uses the Coinmerce editorial template with scene', () => {
    const prompt = buildEditorialHeaderPrompt({
      scene: 'Macro trading floor with navy glass reflections',
      people: [],
      seo_keywords: [],
    });
    assert.match(prompt, /Wide horizontal editorial news header for Coinmerce/);
    assert.match(prompt, /Macro trading floor/);
    assert.match(prompt, /navy\/cobalt\/lavender/);
    assert.match(prompt, /No text, no logos/);
    assert.match(prompt, /no 3D icon on a plain gradient/i);
    assert.ok(EDITORIAL_HEADER_PROMPT_TEMPLATE.includes('{{SCENE}}'));
  });

  it('includes people hint without requiring logos', () => {
    const prompt = buildEditorialHeaderPrompt({
      photography_scene: 'Speaking at a press conference.',
      people: ['Kathy Hochul'],
      seo_keywords: [],
    });
    assert.match(prompt, /Kathy Hochul/);
    assert.match(prompt, /press conference/i);
    assert.doesNotMatch(prompt, /Bloomberg/);
  });

  it('buildPhotographyPrompt aliases to editorial prompt', () => {
    const a = buildEditorialHeaderPrompt({ scene: 'Soft chart glow over a city skyline' });
    const b = buildPhotographyPrompt({ scene: 'Soft chart glow over a city skyline' });
    assert.equal(a, b);
  });
});

describe('compositeIconOnBackground', () => {
  it('outputs 1104x450 PNG (legacy helper)', async () => {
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
