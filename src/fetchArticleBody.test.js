/**
 * Unit tests for HTML → article body extraction.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractArticleBodyFromHtml, htmlToPlainText } from './fetchArticleBody.js';

describe('htmlToPlainText', () => {
  it('strips tags and keeps paragraph breaks', () => {
    const text = htmlToPlainText('<p>Hello <strong>world</strong>.</p><p>Second.</p>');
    assert.match(text, /Hello world\./);
    assert.match(text, /Second\./);
  });
});

describe('extractArticleBodyFromHtml', () => {
  it('prefers article paragraphs over chrome', () => {
    const html = `
      <html><body>
        <nav>Home About</nav>
        <article>
          <p>Bitcoin rose after ETF inflows surprised traders this week.</p>
          <p>Analysts said liquidity remained strong across major exchanges.</p>
        </article>
        <footer>Copyright</footer>
      </body></html>`;
    const body = extractArticleBodyFromHtml(html);
    assert.match(body, /Bitcoin rose after ETF/);
    assert.match(body, /liquidity remained strong/);
    assert.doesNotMatch(body, /Copyright/);
  });

  it('reads JSON-LD articleBody when present', () => {
    const html = `
      <script type="application/ld+json">
        {"@type":"NewsArticle","articleBody":"Kalshi gold markets overtook Ether in contract volume last month."}
      </script>`;
    const body = extractArticleBodyFromHtml(html);
    assert.match(body, /Kalshi gold markets overtook Ether/);
  });

  it('falls back to og:description', () => {
    const html = `<meta property="og:description" content="Ledger confirmed a hardware implant amid reported losses." />`;
    const body = extractArticleBodyFromHtml(html);
    assert.match(body, /Ledger confirmed a hardware implant/);
  });
});
