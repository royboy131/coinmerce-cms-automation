# 04 — Linking rules (redactioneel + SEO)

## Do’s

- Link naar **canonieke, evergreen KB**-pagina’s vanuit news waar een begrip wordt uitgelegd (Bitcoin, MiCA, staking, …).
- Max **1 link per target-URL** per artikel.
- Max **~3–5 interne links** per artikel (configureerbaar) — voorkom link-spam.
- Alleen de **eerste zinvolle occurrence** van een term linken.
- Locale-match: NL body → NL URL, etc.
- Prefer **langere phrases** (“MiCA-regelgeving”) boven korte (“MiCA”) als beide targets bestaan.

## Don’ts

- Niet linken in H1/titel; voorzichtig met H2 (vaak UX-rommel).
- Geen self-links (artikel linkt niet naar zichzelf).
- Geen overschrijven van bestaande hyperlinks op dezelfde span.
- Geen links op puur generieke woorden (“crypto”, “markt”, “prijs”) tenzij er een bewuste alias in de catalog staat.
- Geen cross-type chaos: news hoeft niet naar elke andere news te linken (thin / temporary content).
- Geen affiliate / externe “promo” vermommen als internal link.

## Catalog aliases (voorbeeld)

| Keyword / alias | Target type | Target slug (voorbeeld) |
|-----------------|-------------|-------------------------|
| MiCA, MiCA-regelgeving | KB | `mica-regelgeving` |
| Bitcoin, BTC | KB | `wat-is-bitcoin` |
| Ethereum, ETH | KB | `wat-is-ethereum` |
| Binance naar Coinmerce | KB | `binance-naar-coinmerce` |

Aliases moeten **handmatig of semi-automatisch** beheerd worden (CMS veld of YAML in de linker-repo). Alleen op titel matchen is te zwak.

## Review workflow

1. Dry-run → export  
2. Content/SEO review  
3. Apply op drafts of met `--item-id`  
4. Spot-check op site staging  

## Measurable KPIs (later)

- % KB-pagina’s met ≥1 inbound internal link  
- Avg internal links per news article  
- Crawl depth / orphan pages in Search Console  
