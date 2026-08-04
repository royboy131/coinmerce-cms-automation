# Coinmerce News Articles — How We Create Them

High-level documentation for Jira / Confluence.

---

## Purpose

Coinmerce publishes crypto news on the website via DatoCMS.  
Articles are produced by an automated **News Article Generator**: it finds relevant crypto news, rewrites it in Coinmerce voice, generates a branded header image, and creates a draft (or published) News item in DatoCMS — in **Dutch, English, and German**.

---

## End-to-end flow

```
News sources (NewsAPI.ai)
        ↓
Select best articles (relevance, category, quality)
        ↓
Rewrite in Coinmerce brand voice (NL / EN / DE)
        ↓
Generate header image (AI + Coinmerce visual style)
        ↓
Create News item in DatoCMS (draft by default)
```

---

## Step 1 — Find news

- We pull recent crypto / finance articles from **NewsAPI.ai** (last ~24 hours).
- Typical fetch: up to ~50 candidates per run.

---

## Step 2 — Select what to publish

The system scores and filters articles for Coinmerce, for example:

- Relevance to Bitcoin, Ethereum, altcoins, regulation, markets, etc.
- Preference for trusted / educational sources
- Avoid near-duplicates of titles already selected
- Lower priority for unsuitable formats (e.g. webinars we didn’t host)

Default: **2 articles per run** (configurable).

Categories used on the site include e.g.:

- Bitcoin  
- Ethereum  
- Altcoins  
- Regulations  
- Market Analysis  
- Cryptocurrencies  
- Blockchain Technology  

---

## Step 3 — Rewrite content

Each selected article is rewritten with OpenAI into Coinmerce style:

| Rule | Detail |
|------|--------|
| Tone | Clear, trustworthy, European fintech — not hype |
| Structure | Short intro, clear sections, bullets where useful |
| Length | Roughly 1000–2000 characters per locale |
| Locales | **NL, EN, DE** (same story, localized) |
| Disclaimer | Always ends with “not financial advice / DYOR” |
| Attribution | Source link kept; we report news, we don’t invent events |

Important content rule: Coinmerce is written as a **news desk**, not as the host of webinars or events unless that is actually true.

---

## Step 4 — Header image

Every article gets a custom **1104 × 450** header image.

### Image pipeline (v2)

1. **Read the article** → AI creates a short visual brief (JSON): medium, hero object, background, coins, people, SEO keywords  
2. **Generate image** with GPT Image using Coinmerce visual rules  
3. **Crop** to 1104 × 450  
4. **Optional coin logos** composited on top (Bitcoin, Ethereum, etc.)

### Medium choice

| Medium | When |
|--------|------|
| **Photography** | People, governments, regulation, real-world events |
| **3D illustration** | Coins, markets, blockchain, tech, abstract finance |

### Visual style (summary)

- Soft, inflated 3D forms; calm, premium, European fintech look  
- Brand colors (e.g. `#0082FF`, `#38468C`, `#ACCDFF`, `#CDCEEE`, `#FFFBFB`)  
- No charts, rockets, moons, memes, or text in the image  

---

## Step 5 — Publish to DatoCMS

For each article we create a **News** item with:

- Localized title, preview, slug, body (structured text)  
- Category  
- Coin symbol (when relevant, e.g. BTC / ETH)  
- Header / preview image  
- Meta fields (SEO title & description)  
- Link back to the original source  

**Default:** items are created as **drafts** (`CREATE_AS_DRAFT=true`) so editors can review before going live.

---

## How a run is triggered

From the project root:

```bash
node src/run.js --limit 2
```

Useful options:

| Option | Meaning |
|--------|---------|
| `--limit 2` | Number of articles |
| `--category Bitcoin` | Only that category |
| `--dry-run` | Select/rewrite only, no DatoCMS |
| `--mock` | Use mock articles (no news API) |

Can be scheduled (e.g. cron / CI) for regular daily publishing.

---

## Roles & review

| Role | Responsibility |
|------|----------------|
| Automation | Fetch → select → rewrite → image → DatoCMS draft |
| Editor / marketing | Review draft, adjust if needed, publish live |
| Engineering | Maintain generator, prompts, DatoCMS mapping |

---

## Tools involved

| Tool | Role |
|------|------|
| NewsAPI.ai | Source news feed |
| OpenAI | Rewrite + image brief + image generation |
| Sharp | Crop / coin logo overlay |
| DatoCMS | CMS / website content |
| Node.js script | Orchestrates the full pipeline |

---

## Quality & compliance (high level)

- No financial advice; disclaimer on every article  
- No invented webinars / Coinmerce events  
- On-brand tone and imagery  
- Multilingual from day one (NL / EN / DE)  
- Draft-first publishing for human review  

---

## Related repo

Internal codebase: **News-article-generator**  
Main entry: `src/run.js`

---

*Last updated: July 2026 — reflects image pipeline v2 and multilingual DatoCMS publishing.*
