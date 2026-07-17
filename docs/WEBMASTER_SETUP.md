# Search engine setup

This checklist covers the manual account steps that cannot be completed from the repository. Do not commit placeholder or real verification tokens to the project.

## Google Search Console

1. Sign in to [Google Search Console](https://search.google.com/search-console/).
2. Add a Domain property for `nuclearenergyisnotthesolution.com`.
3. Copy the DNS TXT value supplied by Google into the domain's DNS settings.
4. Complete verification and leave the TXT record in DNS so ownership can be checked again later.
5. Submit `https://nuclearenergyisnotthesolution.com/sitemap.xml` in the Sitemaps report.
6. Use URL Inspection on a small representative set after a release:
   - `https://nuclearenergyisnotthesolution.com/`
   - `https://nuclearenergyisnotthesolution.com/de/`
   - `https://nuclearenergyisnotthesolution.com/about/`
   - `https://nuclearenergyisnotthesolution.com/de/about/`
   - One project or analysis page in English and German
7. Request indexing once for newly introduced page types. Repeated requests do not make indexing faster.
8. Review the Page indexing, Sitemaps, Core Web Vitals, and Search results reports after Google has collected data.

The Domain property is preferable here because it covers the HTTPS site and any future subdomains. Google documents the available verification methods in [Verify your site ownership](https://support.google.com/webmasters/answer/9008080). Sitemap submission is documented in [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).

## Bing Webmaster Tools

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters/).
2. Import the verified property from Google Search Console. This is the simplest route and can also import submitted sitemaps.
3. If import is not desired, add the domain manually and use one of Bing's supported verification methods: DNS, XML file, meta tag, or CNAME.
4. Submit `https://nuclearenergyisnotthesolution.com/sitemap.xml` if it was not imported.
5. Run Site Scan after the expanded page set has been indexed.
6. Check Search Performance and Site Explorer periodically for crawl errors and unexpected URL variants.

Bing describes import and manual verification in [Add and verify site](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b).

## International pages

For every page type, confirm that:

- the canonical URL points to that exact language page;
- all `hreflang` links point to the equivalent page, not a different section or the home page;
- every language version links back to all other versions;
- `x-default` points to the English counterpart;
- the sitemap contains the same language family;
- the visible language and the HTML `lang` value agree.

Google's current guidance is in [Localized versions of your pages](https://developers.google.com/search/docs/specialty/international/localized-versions).

## Release routine

- Run `npm run build` and `npm run check` before publishing.
- Run `npm run check:links` when evidence is reviewed or sources are changed.
- Submit the sitemap once. Search engines will fetch it again when it changes.
- Inspect new page types rather than requesting every translated URL individually.
- Record material factual changes in `CORRECTIONS.md`.
- Never add an empty `google-site-verification` or Bing verification meta tag.
