# Nuclear Energy Is Not The Solution

This repository contains the static site [nuclearenergyisnotthesolution.com](https://nuclearenergyisnotthesolution.com). It sets out a sourced case against making new nuclear plants the default climate policy in Europe and North America.

The argument is about new construction. It accepts nuclear power’s low life-cycle emissions and treats decisions on existing reactors and lifetime extensions separately.

The home page leads with a 60-second summary, states the strongest case for nuclear power, explains when it can make sense and publishes conditions that would change its conclusion. Cost and delivery time are identified as the core case; the remaining cards form a broader evidence dossier rather than twelve equally weighted claims.

Four deeper sections make the argument testable:

- a six-project record with downloadable JSON and CSV data;
- rules for comparing complete electricity systems on equal terms;
- answers to seven strong pro-nuclear objections;
- an about page covering authorship, limits, AI use, translations, funding disclosure and corrections.

## Languages and SEO

The site has five static, crawlable page families for all 24 official EU languages plus Norwegian Bokmål, for 125 indexed URLs. Each page has localized metadata, a page-specific canonical URL, a complete reciprocal `hreflang` set and pre-rendered content. `sitemap.xml` lists every language and page combination.

English is the factual master. Every translation uses the same revision and evidence structure. Detail translations also store a digest of the English master so the build fails when the master changes without a corresponding translation review. Non-English pages are visibly marked as machine-assisted until a stronger review status is justified. They are not official translations issued by the cited institutions. Corrections from fluent speakers are welcome through the issue tracker.

## Editing the site

- `content.js` holds shared section targets, source links, images, review dates and card structure.
- `locales/*.json` holds the page copy and source locators for each language.
- `detail-locales/*.json` holds the four detailed page families and their translation status.
- `data/projects.json` and `data/projects.csv` publish the project comparison in reusable form.
- `data/detail-sources.json` maps each project, comparison rule and objection to its supporting sources.
- `assets/images/editorial/` contains the 1600 × 900 AVIF illustrations and their WebP fallbacks.
- `scripts/generate-pages.mjs` creates the home pages, sitemap and robots file.
- `scripts/generate-detail-pages.mjs` creates the project, system-comparison, counterargument and about pages.
- `styles.css` contains the responsive and print design.
- `FACT_CHECKED_CONTENT.md` records the fact-check and editorial rules behind the short page copy.
- `CORRECTIONS.md` is the public material-correction log.
- `docs/WEBMASTER_SETUP.md` covers the manual Search Console and Bing ownership steps.

Run the build and checks with:

```sh
npm run build
npm run check
npm run check:links
```

Serve the repository as a static directory when previewing it locally. Keep evidence, policy conclusions and relevant counterpoints separate when changing a card. Do not update a translation digest until the affected translation has actually been reconciled with the English master.

<!-- github-cicd-policy -->
## Local validation policy

This repository does not use GitHub Actions or any other GitHub-hosted CI/CD. Run tests, linters, builds, and all other checks locally before merging. A documented successful local test run is sufficient for review and merge.
<!-- /github-cicd-policy -->
