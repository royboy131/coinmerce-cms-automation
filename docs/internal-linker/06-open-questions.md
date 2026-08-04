# 06 — Open questions (kickoff)

Beantwoord deze vóór of tijdens de eerste build-sprint.

## Product / SEO

1. Welke URL-paden heeft de live site voor news en KB per locale?  
2. Mag news → news linken, of alleen news → KB en KB → KB?  
3. Soft limit: hoeveel interne links per pagina?  
4. Wie reviewt dry-runs (SEO, content, engineering)?  
5. Linken we alleen published items, of ook drafts als target?

## Technisch

6. Ondersteunt structured text in DatoCMS **inline links** in text blocks? Welk node/mark-formaat?  
7. Zijn slug-velden uniek per locale? Conflicten tussen news en KB slugs?  
8. Staging vs production DatoCMS — welke environment voor apply?  
9. Moet apply items opnieuw **publishen** of alleen draft updaten?  
10. Bestaande `[text](url)` in KB-markdown: terugzetten als echte links of negeren?

## Catalog

11. Wie beheert aliases (YAML in Git vs veld in CMS)?  
12. Automatisch keywords uit titels, of alleen curated list?  
13. Coinmerce productpagina’s (coins) ook als link targets, of alleen editorial?

## Organisatie

14. Eigen Jira epic/repo-naam?  
15. Eigenaar: SEO, content, of engineering?

---

## Voorgestelde default-antwoorden (tot tegengesproken)

| # | Default |
|---|---------|
| 2 | v1: news→KB + KB→KB only |
| 3 | max 5 links / artikel |
| 5 | alleen published als target |
| 9 | update draft of unpublish→edit→republish met flag; default geen auto-publish |
| 12 | curated aliases + titel als keyword |
| 14 | apart repo `coinmerce-internal-linker` |
