# 01 — Problem & scope

## Probleem

Coinmerce heeft groeiende **knowledge base**- en **news**-content in DatoCMS (NL/EN/DE). Interne links tussen pagina’s (KB ↔ KB, news → KB, soms news → news) worden nu niet systematisch gezet. Dat kost SEO-waarde (topic clusters, crawl depth) en gebruikersgemak (doorverwijzen naar uitleg / gerelateerde artikelen).

## Doel

Een tool die:

1. Alle relevante content ophaalt (KB + news, per locale).
2. Een catalogus bouwt van **linkbare bestemmingen** (slug, titel, synoniemen/keywords).
3. Bodies naloopt en **interne links** voorstelt of plaatst waar een term voorkomt.
4. Veilig werkt: dry-run, limieten per pagina, geen overschrijven van bestaande links zonder regels.

## In scope (v1)

- Content types: `knowledge_base_record` + `news`
- Locales: `nl`, `en`, `de` (apart indexeren — geen cross-locale links)
- Output: dry-run rapport + optioneel write-back naar DatoCMS
- Linkvorm: inline links in structured text / markdown-equivalent
- Prioriteit: **news → knowledge base** en **KB → KB**; news → news optioneel later

## Out of scope (v1)

- Externe SEO (backlinks, Ahrefs, etc.)
- Frontend routing / Next.js — alleen CMS-content
- Automatisch nieuwe landingspagina’s aanmaken
- Full rewrite van artikelen (alleen link-injectie)
- Live publish zonder review (tenzij expliciet geconfigureerd)

## Succescriteria

- Editor kan in één run zien: “artikel X krijgt N voorgestelde links naar Y”
- Geen broken interne URLs
- Max. N links per artikel / 1 link per keyword-target
- Bestaande markdown/DAST-links blijven intact of worden netjes gemerged
