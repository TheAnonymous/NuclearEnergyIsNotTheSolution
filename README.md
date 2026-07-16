# Nuclear Energy Is Not The Solution

This repository contains the static site [nuclearenergyisnotthesolution.com](https://nuclearenergyisnotthesolution.com). It sets out a sourced case against making new nuclear plants the default climate policy in Europe and North America.

The argument is about new construction. It accepts nuclear power’s low life-cycle emissions and treats decisions on existing reactors and lifetime extensions separately.

## Languages and SEO

The site has static, crawlable pages for all 24 official EU languages plus Norwegian Bokmål. Each page has localized metadata, a canonical URL, a complete `hreflang` set and pre-rendered card content. `sitemap.xml` lists every language URL.

English is the factual master. Every translation uses the same dated figures, card IDs and source IDs. Language corrections are welcome through the issue tracker.

All 24 non-English pages received a language-by-language editorial pass on 16 July 2026. They are editorial translations, not official translations issued by the cited institutions.

## Editing the site

- `content.js` holds shared source links, images, review dates and card structure.
- `locales/*.json` holds the page copy and source locators for each language.
- `assets/images/editorial/` contains the 1600 × 900 AVIF illustrations and their WebP fallbacks.
- `scripts/generate-pages.mjs` creates the root page, language directories, sitemap and robots file.
- `styles.css` contains the responsive and print design.
- `FACT_CHECKED_CONTENT.md` records the fact-check and editorial rules behind the short page copy.

Run the build and checks with:

```sh
npm run build
npm run check
```

Serve the repository as a static directory when previewing it locally. Keep evidence, policy conclusions and relevant counterpoints separate when changing a card.
