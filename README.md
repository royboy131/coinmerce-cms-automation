# News Article Generator (Coinmerce)

Automatisch 2 nieuwsartikelen per dag publiceren op DatoCMS: [NewsAPI.ai](https://newsapi.ai/) als bron, selectie op relevantie voor Coinmerce, herschrijven in brand voice, en afbeeldingen (OG-image of placeholder).

## Vereisten

- Node.js 18+
- [NewsAPI.ai](https://newsapi.ai/) API key
- DatoCMS project met het News-model (zie export). Management API token met rechten om items en uploads aan te maken.

## Installatie

```bash
npm install
cp .env.example .env
# Vul .env in: NEWSAPI_AI_API_KEY, DATOCMS_API_TOKEN, optioneel OPENAI_API_KEY
```

## Gebruik

**Eén run (2 artikelen):**

```bash
npm run run
```

**Dry run (alleen NewsAPI.ai ophalen en selectie, geen DatoCMS):**

```bash
node src/run.js --dry-run
```

**Artikel in de terminal (rewrite, geen publish/images):**

```bash
node src/run.js --dry-run --show-articles
```

Bij een normale run wordt na elke rewrite het volledige artikel (titel, slug, preview, body, image) ook in de terminal geprint.

## Scheduling (2x per dag)

Voer het script 2x per dag uit (bijv. 08:00 en 14:00).

**Cron (Linux/macOS):**

```cron
0 8,14 * * * cd /pad/naar/ihl && /usr/bin/env node src/run.js >> /var/log/news-generator.log 2>&1
```

**GitHub Actions** (voorbeeld): maak `.github/workflows/news-generator.yml` met een schedule `0 8,14 * * *` en een step die `npm run run` uitvoert; zet `NEWSAPI_AI_API_KEY` en `DATOCMS_API_TOKEN` als repository secrets.

**Vercel Cron:** gebruik een serverless function die het run-script aanroept of dezelfde logica in de function implementeert, en plan die via `vercel.json` of het Vercel dashboard.

## Contentregels

- **Titels**: max 75 tekens, pakkend maar eerlijk (geen clickbait). Worden door de rewrite gegenereerd of uit de bron getruncated.
- **Body**: 1000–2000 tekens (bij OpenAI-rewrite); anders titel + beschrijving. Altijd een **disclaimer** aan het eind (standaard Engelse “no financial advice”-tekst; overschrijf met `DISCLAIMER` in `.env`). Artikelen worden in het Engels gepubliceerd.
- **Coin symbol**: veld `coin_symbol` (DatoCMS) wordt gezet vanuit artikel-assets of afgeleid uit titel/categorie (bijv. Bitcoin → BTC, Ethereum → ETH).

## Figma-afbeeldingen

Twee opties (zie [docs/FIGMA.md](docs/FIGMA.md)):

- **Alle voorbeelden + AI**: zet `FIGMA_ACCESS_TOKEN`, `FIGMA_FILE_KEY` en `OPENAI_API_KEY`; laat `FIGMA_NODE_ID` leeg. Het script haalt alle frames uit het bestand op als inspiratie, laat Vision de stijl beschrijven en genereert met DALL·E 3 een **nieuwe** afbeelding per artikel.
- **Eén template + overlay**: vul ook `FIGMA_NODE_ID` in; dan wordt die ene frame geëxporteerd en titel/categorie erop gezet (geen DALL·E).

## Configuratie

- `.env`: `NEWSAPI_AI_API_KEY`, `DATOCMS_API_TOKEN`, optioneel `OPENAI_API_KEY`, `DEFAULT_LOCALE` (default `nl`), `CREATE_AS_DRAFT` (default `true`), optioneel `DISCLAIMER`, `FIGMA_ACCESS_TOKEN`, `FIGMA_FILE_KEY`, `FIGMA_NODE_ID`.
- DatoCMS item type IDs kunnen via env worden overschreven: `DATOCMS_NEWS_ITEM_TYPE_ID`, `DATOCMS_NEWS_CATEGORY_ITEM_TYPE_ID`, enz. (zie `.env.example` of `src/config.js`).

## Tests

```bash
npm test
```
