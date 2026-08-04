# 03 — DatoCMS context (uit News-article-generator)

Feiten zoals gebruikt in deze repo — ter start van de linker. **Valideer altijd in het live DatoCMS-project** (IDs kunnen per environment verschillen).

## Content types

### News (`news`)

| Aspect | Waarde / notitie |
|--------|------------------|
| Item type id (default) | `2041965` (override: `DATOCMS_NEWS_ITEM_TYPE_ID`) |
| Localized fields | `page_name`, `preview_title`, `preview_text`, `slug`, `content`, `header_image`, `preview_image`, `meta_fields` |
| Body | `content` = array van blocks: **text block** + **link button** (bron) |
| Text block type id | `2041959` |
| Link button type id | `UVoEzvhCRx-39uo0OJ5Ddw` |
| Category | Link naar news category records |
| Coin | `coin_symbol` (bijv. BTC, ETH) |
| Author defaults | `Coinmerce` / `Redactie` |

Interne links horen in het **text block** (structured text / DAST), niet in de externe “bron”-linkbutton.

### Knowledge base (`knowledge_base_record`)

| Aspect | Waarde / notitie |
|--------|------------------|
| Item type id | `KFpXyLNqTf66t-qWTWL3hQ` |
| Fields | `label` (titel), `slug`, `category`, `content` (structured_text, localized), `canonical_enabled` |
| Source in repo | Markdown → preprocess → `buildTextBlockDast` → create item |

## Locales

Config: `CONTENT_LOCALES` default `nl,en,de`.  
Link catalog en matching **per locale** — geen NL-tekst linken naar EN-slug.

## DAST / structured text

- News & KB bodies gebruiken DatoCMS **DAST** (`schema: "dast"`).  
- Helper in deze repo: `src/dast.js` → `buildTextBlockDast(markdown)`  
  - Headings `##` / `###`  
  - Paragraphs, **bold**, bullet lists  
  - Geen volledige markdown-link parser in huidige flow (KB preprocess stripte `[text](url)` naar plain text + URL in parentheses)

**Implicatie voor de linker:** huidige KB-pipeline bewaart bestaande markdown-links niet als echte link nodes. De linker moet ofwel:

1. DAST link-nodes schrijven (voorkeur, als schema inline links ondersteunt), of  
2. Markdown met `[term](/path)` genereren en opnieuw naar DAST converteren (alleen als `dast.js` links leert ondersteunen).

→ Eerste taak in linker-project: **DAST link mark/node formaat in DatoCMS schema verifiëren**.

## API access

- Management API token: `DATOCMS_API_TOKEN`  
- Client: `@datocms/cma-client-node` (al in deze repo)  
- Patterns: `client.items.list`, `find`, `update`, `publish`

## Publish policy

News generator default: **draft** (`CREATE_AS_DRAFT=true`).  
Linker zou hetzelfde moeten doen bij apply, of alleen drafts updaten tot review.
