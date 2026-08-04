/**
 * Unit tests for knowledge-base meta helpers.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKnowledgeBaseMetaDescription,
  loadKnowledgeBaseMarkdown,
  parseKnowledgeBaseFrontmatter,
} from './knowledgeBase.js';

describe('buildKnowledgeBaseMetaDescription', () => {
  it('uses the first real paragraph and strips markdown', () => {
    const md = `# Bitcoin kopen\n\n## Intro\n\nBitcoin is de **eerste** cryptocurrency en je kunt het veilig kopen via [Coinmerce](https://coinmerce.io).\n\nMeer tekst.`;
    const desc = buildKnowledgeBaseMetaDescription(md);
    assert.match(desc, /^Bitcoin is de eerste cryptocurrency/);
    assert.doesNotMatch(desc, /\*\*/);
    assert.doesNotMatch(desc, /\[Coinmerce\]/);
  });

  it('clamps to the requested length with an ellipsis', () => {
    const long = 'woord '.repeat(80).trim();
    const desc = buildKnowledgeBaseMetaDescription(long, 60);
    assert.ok(desc.length <= 60);
    assert.match(desc, /…$/);
  });

  it('ignores frontmatter and headings', () => {
    const md = `---\ncategory: Crypto\n---\n\n# Titel\n\nEerste alinea hier.`;
    assert.equal(buildKnowledgeBaseMetaDescription(md), 'Eerste alinea hier.');
  });

  it('returns an empty string for empty input', () => {
    assert.equal(buildKnowledgeBaseMetaDescription(''), '');
  });
});

describe('loadKnowledgeBaseMarkdown meta extraction', () => {
  it('reads meta_title and meta_description from frontmatter', () => {
    const { frontmatter } = parseKnowledgeBaseFrontmatter(
      `---\nmeta_title: "Bitcoin kopen | Coinmerce"\nmeta_description: "Leer hoe je Bitcoin koopt."\ncategory: Crypto\n---\n\n# Bitcoin kopen\n\nTekst.`
    );
    assert.equal(frontmatter.meta_title, 'Bitcoin kopen | Coinmerce');
    assert.equal(frontmatter.meta_description, 'Leer hoe je Bitcoin koopt.');
  });
});
