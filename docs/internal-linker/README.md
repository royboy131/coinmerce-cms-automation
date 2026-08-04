# Internal Linker — project startpakket

Documentatie om een **automatische internal linker** voor Coinmerce te bouwen (knowledge base + news), zonder vanaf nul te beginnen.

---

## Advies: hier als functie of apart?

**Niet als kernfunctie in deze News-article-generator toevoegen.**

| | News Article Generator (deze repo) | Internal Linker (apart) |
|--|-----------------------------------|-------------------------|
| Doel | 1–2 *nieuwe* artikelen per run maken | *Alle* bestaande content nalopen + links zetten |
| Risico | Nieuw draft | Bestaande (live) content muteren |
| Data | Eén artikel tegelijk | Catalogus van alle KB + news + URL’s |
| Frequentie | Dagelijks / on-demand publish | Batch / periodieke SEO-job |
| Output | Nieuw DatoCMS-item | Updates op bestaande items |

### Welke setup wél praktisch is

1. **Apart project / repo** (of aparte map `tools/internal-linker` in een monorepo)  
   - Haalt alle KB + news uit DatoCMS  
   - Bouwt een **link catalog** (titel, slug, keywords, locale, type)  
   - Scant bodies, stelt links voor of past toe (dry-run eerst)  
   - Schrijft terug naar DatoCMS (draft of review-queue)

2. **Optionele lichte koppeling later**  
   - News generator (of KB publish) kan één functie aanroepen:  
     `injectInternalLinks(markdown, catalog, locale)`  
   - Alleen voor *nieuwe* content bij creatie — geen full-site crawl in deze repo.

**Kort:** hier documentatie + context bewaren; de linker zelf als **losse SEO/content-tool** bouwen.

---

## Documenten in deze map

| Bestand | Inhoud |
|---------|--------|
| [01-problem-and-scope.md](./01-problem-and-scope.md) | Probleem, doelen, scope in/out |
| [02-architecture.md](./02-architecture.md) | Voorgestelde pipeline & modules |
| [03-datocms-context.md](./03-datocms-context.md) | Models, velden, DAST — uit deze repo |
| [04-linking-rules.md](./04-linking-rules.md) | Redactionele / SEO regels |
| [05-reuse-from-this-repo.md](./05-reuse-from-this-repo.md) | Wat je kunt hergebruiken uit News-article-generator |
| [06-open-questions.md](./06-open-questions.md) | Beslissingen voor kickoff |
| [examples/](./examples/) | Voorbeeld content & link-catalog seed |

Gerelateerd in deze repo (niet gekopieerd, wel relevant):

- `docs/JIRA-news-article-process.md` — hoe news nu wordt gemaakt  
- `docs/knowledge-base/binance-naar-coinmerce.md` — voorbeeld KB-artikel  
- `src/dast.js` — markdown ↔ DatoCMS structured text  
- `src/knowledgeBase.js` / `src/datocms.js` — publish & update patterns  

---

## Eerste deliverables (suggestie)

1. Dry-run CLI: scan DatoCMS → CSV/JSON van voorgestelde links  
2. Review in spreadsheet of PR  
3. Apply-mode: schrijf links terug (optioneel per item publish)  
4. Later: hook bij nieuw news/KB artikel  

---

*Aangemaakt: juli 2026 — startpakket voor Jira / engineering kickoff.*
