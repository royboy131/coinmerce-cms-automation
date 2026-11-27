/**
 * Unit tests for verwachting Word → markdown conversion.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { convertVerwachtingDoc } from './publish-verwachting-from-docx.js';

describe('convertVerwachtingDoc', () => {
  it('builds a ticker-free slug and scenario list from Word text', () => {
    const raw = `Meta title: Ondo (ONDO) verwachting 2026-2030 | Coinmerce
Meta description: Lees de Ondo verwachting.
Ondo (ONDO) verwachting 2026-2030
Intro over Ondo.
Ondo verwachting 2026
Neutraal scenario 2026
Scenario
Minimale koers
Gemiddelde koers
Maximale koers
Neutraal
€0,32
€0,48
€0,68
Veelgestelde vragen over Ondo
Is Ondo geschikt voor beginners?
Ja, maar verdiep je eerst.
`;
    const result = convertVerwachtingDoc(raw);
    assert.equal(result.slug, 'ondo-verwachting');
    assert.equal(result.ticker, 'ONDO');
    assert.match(result.markdown, /category: "Koersverwachting"/);
    assert.match(result.markdown, /## Ondo verwachting 2026/);
    assert.match(result.markdown, /\*\*Neutraal\*\*/);
    assert.match(result.markdown, /- Minimale koers: €0,32/);
    assert.match(result.markdown, /### Is Ondo geschikt voor beginners\?/);
  });
});
