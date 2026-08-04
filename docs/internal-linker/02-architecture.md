# 02 — Architecture (voorstel)

## High-level pipeline

```
DatoCMS (list news + KB)
        ↓
Build link catalog (per locale)
  - id, type, title, slug, url path, keywords/aliases
        ↓
For each content item (per locale):
  Extract plain text / walk DAST
  Match keywords (longest-first)
  Propose link insertions (with rules)
        ↓
Dry-run report (JSON/CSV)
        ↓
[optional] Apply → update DatoCMS item (draft or publish)
```

## Modules (los project)

| Module | Verantwoordelijkheid |
|--------|----------------------|
| `catalog.js` | Alle KB + news ophalen; slugs + keywords normaliseren |
| `matcher.js` | Term → target matching (case-insensitive, word boundaries) |
| `injector.js` | Links in markdown of DAST nodes zetten |
| `rules.js` | Max links, skip headings?, skip existing links, no self-link |
| `datocms.js` | CMA list/find/update/publish |
| `cli.js` | `--dry-run`, `--apply`, `--locale nl`, `--type kb\|news\|all` |

## Matching-strategie (v1 — deterministic)

Niet meteen LLM voor elke pagina (duur + minder reproduceerbaar):

1. Catalog: titel + handmatige aliases + eventueel `coin_symbol` / category labels  
2. Sort keywords by **length descending** (langer match eerst: “Bitcoin ETF” vóór “Bitcoin”)  
3. First occurrence only per target URL  
4. Skip matches inside existing links, code, of headings (configureerbaar)

LLM later optioneel: “is deze match semantisch zinvol?” als filter — niet als primaire linker.

## URL-vorm

Bevestigen met frontend (zie open questions). Typisch patroon-achtig:

- News: `/nl/news/{slug}` (of vergelijkbaar)
- KB: `/nl/knowledge-base/{slug}` of `/nl/learn/{slug}`

De linker moet **canonical path templates** per content type + locale krijgen uit config, niet hardcoden in matchers.

## Write-back

- News body zit in **modular blocks** (text block + link button) — alleen text-block DAST aanpassen  
- KB `content` is localized **structured_text** (DAST) — link nodes in paragraphs  

Hergebruik van DAST-kennis uit News-article-generator (`buildTextBlockDast`) is nuttig; reverse (DAST → markdown → DAST) is fragile — beter **DAST walk + insert link marks/nodes** als DatoCMS link-inline ondersteunt.

## Dry-run output (voorbeeld)

```json
{
  "itemId": "…",
  "type": "news",
  "locale": "nl",
  "slug": "bancastato-lanceert-bitcoin-handel",
  "proposals": [
    {
      "phrase": "Bitcoin",
      "targetType": "knowledge_base_record",
      "targetSlug": "wat-is-bitcoin",
      "targetUrl": "/nl/…/wat-is-bitcoin",
      "occurrence": 1
    }
  ]
}
```
