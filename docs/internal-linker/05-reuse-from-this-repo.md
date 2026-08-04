# 05 — Hergebruik uit News-article-generator

Deze repo is **niet** de linker, maar bevat bruikbare bouwstenen.

## Direct herbruikbaar

| Bestand | Waarom |
|---------|--------|
| `src/dast.js` | Markdown → DAST; `slugFromTitle`; structured text shape |
| `src/datocms.js` | CMA patterns: create/update/publish news, localized payloads |
| `src/knowledgeBase.js` | KB model id, create flow, markdown preprocess |
| `src/config.js` | Locales, DatoCMS type ids, env loading |
| `src/publish-kb.js` | CLI-voorbeeld voor KB publish |
| `src/update-images.js` | Patroon: bestaande items updaten i.p.v. alleen create |

## Conceptueel herbruikbaar

| Concept | Bron |
|---------|------|
| Multilingual content (nl/en/de) | `rewrite.js`, `CONTENT_LOCALES` |
| Draft-first publishing | `CREATE_AS_DRAFT` |
| News process overview | `docs/JIRA-news-article-process.md` |
| Voorbeeld KB markdown | `docs/knowledge-base/binance-naar-coinmerce.md` |

## Niet hergebruiken als kern

| Onderdeel | Reden |
|-----------|--------|
| `src/run.js` news pipeline | Andere lifecycle (generate ≠ link-all) |
| Image / Figma / rewrite prompts | Irrelevant voor linking |
| Selection scoring | Alleen voor nieuwe news pick |

## Aanbevolen code-share

Opties:

1. **Copy** `dast.js` + DatoCMS helpers naar nieuw repo (snelst, wat duplicatie)  
2. **Shared npm package** `@coinmerce/cms-utils` later (als meerdere tools groeien)  
3. Monorepo: `packages/dast`, `packages/internal-linker`, `apps/news-generator`

Voor v1 is **apart repo + copy/adapt dast helpers** meestal genoeg.

## Wat de linker extra nodig heeft (nog niet in deze repo)

- `items.list` over alle news + KB met pagination  
- DAST **walker** die link nodes kan lezen/schrijven  
- Keyword catalog store (YAML/JSON of DatoCMS model)  
- Dry-run + apply CLI  
- URL path templates per site locale  
