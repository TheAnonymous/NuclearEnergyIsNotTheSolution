import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentSource = await readFile(path.join(root, "content.js"), "utf8");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(contentSource, sandbox, { filename: "content.js" });
const content = sandbox.SITE_CONTENT;
const languages = JSON.parse(await readFile(path.join(root, "languages.json"), "utf8"));
const interfaceCopy = JSON.parse(await readFile(path.join(root, "data", "interface-copy.json"), "utf8"));

if (!content || content.schemaVersion !== 4) {
  throw new Error("content.js does not expose schema version 4.");
}

validateConfiguration();

const locales = new Map();
const detailLocales = new Map();
for (const language of languages) {
  if (!interfaceCopy[language.code]) {
    throw new Error(`Interface copy is missing for '${language.code}'.`);
  }
  const filename = path.join(root, "locales", `${language.code}.json`);
  const locale = JSON.parse(await readFile(filename, "utf8"));
  validateLocale(language, locale);
  locales.set(language.code, locale);

  const detailFilename = path.join(root, "detail-locales", `${language.code}.json`);
  const detailLocale = JSON.parse(await readFile(detailFilename, "utf8"));
  if (detailLocale.code !== language.code || detailLocale.sourceRevision !== content.revision) {
    throw new Error(`Detail locale '${language.code}' is missing or stale.`);
  }
  detailLocales.set(language.code, detailLocale);
}

const english = locales.get("en");
for (const language of languages) {
  const locale = locales.get(language.code);
  const html = renderPage(language, locale);
  const output = language.path === "/"
    ? path.join(root, "index.html")
    : path.join(root, language.code, "index.html");

  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, html, "utf8");
}

await writeFile(path.join(root, "sitemap.xml"), renderSitemap(), "utf8");
await writeFile(
  path.join(root, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${content.siteUrl}/sitemap.xml\n`,
  "utf8"
);

function validateLocale(language, locale) {
  if (locale.code !== language.code || !locale.languageTag || !locale.name) {
    throw new Error(`Locale metadata is invalid for '${language.code}'.`);
  }

  const serialized = JSON.stringify(locale);
  if (serialized.includes("\u2014")) {
    throw new Error(`Locale '${language.code}' contains an em dash.`);
  }

  for (const key of ["title", "description", "ogDescription"]) {
    requireString(locale.meta?.[key], `${language.code}.meta.${key}`);
  }

  for (const key of [
    "skipToContent",
    "siteHomeLabel",
    "primaryNavigation",
    "argumentsNav",
    "methodNav",
    "githubNav",
    "evidenceStatus",
    "reviewed",
    "howWeCheck",
    "scopeHeading",
    "argumentsHeading",
    "argumentsIntroduction",
    "claim",
    "coreArgument",
    "why",
    "context",
    "sources",
    "cardReviewed",
    "reportCardError",
    "expandSources",
    "collapseSources",
    "jumpToArgument",
    "argumentList",
    "methodHeading",
    "reportError",
    "readEditorialNotes",
    "madeBy",
    "sourceCode",
    "corrections",
    "language",
    "chooseLanguage",
    "correctionIssueTitle",
    "correctionArgument",
    "correctionQuestion",
    "correctionSource"
  ]) {
    requireString(locale.ui?.[key], `${language.code}.ui.${key}`);
  }

  for (const key of ["title", "introduction", "scope", "method"]) {
    requireString(locale.page?.[key], `${language.code}.page.${key}`);
  }

  requireString(locale.page?.summary?.heading, `${language.code}.page.summary.heading`);
  requireString(locale.page?.summary?.introduction, `${language.code}.page.summary.introduction`);
  requireStringArray(locale.page?.summary?.points, 3, `${language.code}.page.summary.points`);

  requireString(locale.page?.balance?.heading, `${language.code}.page.balance.heading`);
  requireString(locale.page?.balance?.text, `${language.code}.page.balance.text`);
  requireStringArray(locale.page?.balance?.strengths, 4, `${language.code}.page.balance.strengths`);
  requireString(locale.page?.balance?.position, `${language.code}.page.balance.position`);

  requireString(locale.page?.test?.heading, `${language.code}.page.test.heading`);
  requireString(locale.page?.test?.text, `${language.code}.page.test.text`);
  requireStringArray(locale.page?.test?.criteria, 4, `${language.code}.page.test.criteria`);
  requireString(locale.page?.test?.changeHeading, `${language.code}.page.test.changeHeading`);
  requireString(locale.page?.test?.changeText, `${language.code}.page.test.changeText`);

  for (const card of content.cards) {
    const copy = locale.cards?.[card.id];
    if (!copy || !Array.isArray(copy.evidence) || copy.evidence.length === 0) {
      throw new Error(`Locale '${language.code}' is missing card '${card.id}'.`);
    }
    for (const key of ["navTitle", "title", "claim", "why", "context"]) {
      requireString(copy[key], `${language.code}.cards.${card.id}.${key}`);
    }
    copy.evidence.forEach((paragraph, index) => {
      requireString(paragraph, `${language.code}.cards.${card.id}.evidence[${index}]`);
    });
  }

  for (const sourceId of Object.keys(content.sources)) {
    requireString(
      locale.sourceLocators?.[sourceId],
      `${language.code}.sourceLocators.${sourceId}`
    );
  }
}

function validateConfiguration() {
  const languageCodes = new Set();
  const languagePaths = new Set();
  const hreflangs = new Set();
  for (const language of languages) {
    if (!/^[a-z]{2}$/.test(language.code)) {
      throw new Error(`Invalid language code '${language.code}'.`);
    }
    if (language.path !== (language.code === "en" ? "/" : `/${language.code}/`)) {
      throw new Error(`Unexpected path '${language.path}' for '${language.code}'.`);
    }
    if (!/^[a-z]{2}(?:-[A-Z]{2})?$/.test(language.hreflang)) {
      throw new Error(`Invalid hreflang '${language.hreflang}'.`);
    }
    if (languageCodes.has(language.code) || languagePaths.has(language.path) || hreflangs.has(language.hreflang)) {
      throw new Error(`Duplicate language route for '${language.code}'.`);
    }
    languageCodes.add(language.code);
    languagePaths.add(language.path);
    hreflangs.add(language.hreflang);
  }

  const cardIds = new Set();
  for (const card of content.cards) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(card.id) || cardIds.has(card.id)) {
      throw new Error(`Invalid or duplicate card ID '${card.id}'.`);
    }
    cardIds.add(card.id);
    if (card.core !== undefined && typeof card.core !== "boolean") {
      throw new Error(`Card '${card.id}' has an invalid core marker.`);
    }
    for (const sourceId of card.sources) {
      if (!content.sources[sourceId]) {
        throw new Error(`Card '${card.id}' references unknown source '${sourceId}'.`);
      }
    }
    for (const imagePath of [card.image.src, card.image.fallback]) {
      if (!/^\/assets\/[a-zA-Z0-9_./-]+$/.test(imagePath) || imagePath.includes("..")) {
        throw new Error(`Unsafe image path '${imagePath}'.`);
      }
    }
  }

  if (content.cards.filter((card) => card.core).length !== 2) {
    throw new Error("Exactly two evidence cards must be marked as core arguments.");
  }

  if (!Array.isArray(content.sections?.summaryTargets) || content.sections.summaryTargets.length !== 3) {
    throw new Error("The summary must define exactly three targets.");
  }
  for (const target of content.sections.summaryTargets) {
    if (!target || typeof target.id !== "string") {
      throw new Error("Every summary target needs a stable key.");
    }
    if (target.target && !cardIds.has(target.target)) {
      throw new Error(`Summary target '${target.target}' does not exist.`);
    }
    if (target.page && !content.pages[target.page]) {
      throw new Error(`Summary page '${target.page}' does not exist.`);
    }
    if (!target.target && !target.page) {
      throw new Error(`Summary key '${target.id}' has no destination.`);
    }
  }
  if (!Array.isArray(content.sections?.balanceSources) || content.sections.balanceSources.length === 0) {
    throw new Error("The balanced case must define at least one source.");
  }
  for (const sourceId of content.sections.balanceSources) {
    if (!content.sources[sourceId]) {
      throw new Error(`The balanced case references unknown source '${sourceId}'.`);
    }
  }

  for (const [sourceId, source] of Object.entries(content.sources)) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sourceId)) {
      throw new Error(`Invalid source ID '${sourceId}'.`);
    }
    const url = new URL(source.url);
    if (url.protocol !== "https:") {
      throw new Error(`Source '${sourceId}' must use HTTPS.`);
    }
  }
}

function requireString(value, pathLabel) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing string '${pathLabel}'.`);
  }
}

function requireStringArray(value, expectedLength, pathLabel) {
  if (!Array.isArray(value) || value.length !== expectedLength) {
    throw new Error(`'${pathLabel}' must contain exactly ${expectedLength} strings.`);
  }
  value.forEach((item, index) => requireString(item, `${pathLabel}[${index}]`));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function absoluteUrl(route) {
  return `${content.siteUrl}${route === "/" ? "/" : route}`;
}

function routeFor(language, pageId = "home") {
  const slug = content.pages[pageId]?.slug;
  if (slug === undefined) {
    throw new Error(`Unknown page '${pageId}'.`);
  }
  const prefix = language.code === "en" ? "/" : `/${language.code}/`;
  return slug ? `${prefix}${slug}/` : prefix;
}

function alternateLinks(pageId = "home") {
  const links = languages.map((language) => (
    `    <link rel="alternate" hreflang="${escapeHtml(language.hreflang)}" href="${escapeHtml(absoluteUrl(routeFor(language, pageId)))}">`
  ));
  const englishLanguage = languages.find((language) => language.code === "en");
  links.push(`    <link rel="alternate" hreflang="x-default" href="${escapeHtml(absoluteUrl(routeFor(englishLanguage, pageId)))}">`);
  return links.join("\n");
}

function openGraphLocales(currentLanguage) {
  const current = locales.get(currentLanguage.code).languageTag.replace("-", "_");
  const alternates = languages
    .filter((language) => language.code !== currentLanguage.code)
    .map((language) => (
      `    <meta property="og:locale:alternate" content="${escapeHtml(locales.get(language.code).languageTag.replace("-", "_"))}">`
    ));
  return [
    `    <meta property="og:locale" content="${escapeHtml(current)}">`,
    ...alternates
  ].join("\n");
}

function languageMenu(currentLanguage, locale, pageId = "home") {
  const items = languages.map((language) => {
    const target = locales.get(language.code);
    const current = language.code === currentLanguage.code;
    return `              <li><a href="${routeFor(language, pageId)}" hreflang="${language.hreflang}" lang="${escapeHtml(target.languageTag)}"${current ? ' aria-current="page"' : ""}>${escapeHtml(target.name)}</a></li>`;
  }).join("\n");

  return `<details class="language-switcher">
            <summary><span>${escapeHtml(locale.ui.language)}:</span> ${escapeHtml(locale.name)}</summary>
            <ul role="list">
${items}
            </ul>
          </details>`;
}

function shareIcon() {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M12 3v12m0-12 4 4m-4-4L8 7M5 11v8h14v-8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
}

function shareButton(ui, title, url, compact = false) {
  return `<button class="share-action${compact ? " share-action-compact" : ""}" type="button" data-share-url="current" data-share-title="${escapeHtml(title)}" data-share-success="${escapeHtml(ui.linkCopied)}" aria-label="${escapeHtml(ui.sharePage)}">${shareIcon()}<span>${escapeHtml(ui.share)}</span></button>`;
}

function issueUrl(copy, locale) {
  const body = [
    `${locale.ui.correctionArgument}: ${copy.title}`,
    "",
    locale.ui.correctionQuestion,
    "",
    "",
    locale.ui.correctionSource,
    ""
  ].join("\n");
  const parameters = new URLSearchParams({
    title: `${locale.ui.correctionIssueTitle}: ${copy.title}`,
    body
  });
  return `${content.repository.issuesUrl}?${parameters.toString()}`;
}

function sourceList(card, locale) {
  return card.sources.map((sourceId) => {
    const source = content.sources[sourceId];
    return `                  <li>
                    <a class="source-link" href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a>
                    <span class="source-locator">${escapeHtml(locale.sourceLocators[sourceId])}</span>
                  </li>`;
  }).join("\n");
}

function argumentNavigation(locale) {
  return content.cards.map((card, index) => {
    const copy = locale.cards[card.id];
    return `            <li><a href="#${card.id}" data-number="${String(index + 1).padStart(2, "0")}.">${escapeHtml(copy.navTitle)}</a></li>`;
  }).join("\n");
}

function summarySection(language, locale) {
  const points = locale.page.summary.points.map((point, index) => {
    const target = content.sections.summaryTargets[index];
    const href = target.target ? `#${target.target}` : routeFor(language, target.page);
    return `          <li>
            <a href="${href}">
              <span class="summary-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
              <span>${escapeHtml(point)}</span>
            </a>
          </li>`;
  }).join("\n");

  return `      <section class="summary-section" id="overview" aria-labelledby="summary-heading">
        <div class="container summary-layout">
          <div class="summary-heading">
            <h2 id="summary-heading">${escapeHtml(locale.page.summary.heading)}</h2>
            <p>${escapeHtml(locale.page.summary.introduction)}</p>
          </div>
          <ol class="summary-list">
${points}
          </ol>
        </div>
      </section>`;
}

function balanceSection(locale) {
  const strengths = locale.page.balance.strengths.map((strength) => (
    `            <li>${escapeHtml(strength)}</li>`
  )).join("\n");
  const sources = content.sections.balanceSources.map((sourceId) => {
    const source = content.sources[sourceId];
    return `              <li><a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a></li>`;
  }).join("\n");

  return `      <section class="balance-section" id="balanced-case" aria-labelledby="balance-heading">
        <div class="container balance-layout">
          <div class="balance-copy">
            <h2 id="balance-heading">${escapeHtml(locale.page.balance.heading)}</h2>
            <p>${escapeHtml(locale.page.balance.text)}</p>
            <p class="balance-position">${escapeHtml(locale.page.balance.position)}</p>
          </div>
          <div>
            <ul class="strength-list">
${strengths}
            </ul>
            <div class="section-sources">
              <p>${escapeHtml(locale.ui.sources)}</p>
              <ul>
${sources}
              </ul>
            </div>
          </div>
        </div>
      </section>`;
}

function decisionTestSection(locale) {
  const criteria = locale.page.test.criteria.map((criterion, index) => (
    `            <li><span aria-hidden="true">${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(criterion)}</p></li>`
  )).join("\n");

  return `      <section class="decision-section" id="decision-test" aria-labelledby="decision-heading">
        <div class="container decision-layout">
          <div class="decision-copy">
            <h2 id="decision-heading">${escapeHtml(locale.page.test.heading)}</h2>
            <p>${escapeHtml(locale.page.test.text)}</p>
          </div>
          <div>
            <ol class="decision-list">
${criteria}
            </ol>
            <aside class="change-panel" aria-labelledby="change-heading">
              <h3 id="change-heading">${escapeHtml(locale.page.test.changeHeading)}</h3>
              <p>${escapeHtml(locale.page.test.changeText)}</p>
            </aside>
          </div>
        </div>
      </section>`;
}

function argumentCards(locale, formattedDate, ui, canonical) {
  return content.cards.map((card, index) => {
    const copy = locale.cards[card.id];
    const evidence = copy.evidence.map((paragraph) => (
      `                <p>${escapeHtml(paragraph)}</p>`
    )).join("\n");
    const count = `${String(index + 1).padStart(2, "0")} / ${String(content.cards.length).padStart(2, "0")}`;

    const coreClass = card.core ? " argument-item-core" : "";
    const classification = card.core
      ? `              <p class="argument-tier">${escapeHtml(locale.ui.coreArgument)} <span aria-hidden="true">·</span> ${escapeHtml(copy.navTitle)}</p>`
      : `              <p class="claim-line">
                <span class="claim-label">${escapeHtml(locale.ui.claim)}</span>
                <span class="claim-copy">${escapeHtml(copy.navTitle)}</span>
              </p>`;

    return `        <li class="argument-item${coreClass}" id="${card.id}">
          <article class="argument-card" aria-labelledby="${card.id}-title">
            <div class="argument-image-frame" aria-hidden="true">
              <picture class="argument-picture">
                <source type="image/avif" srcset="${card.image.src}">
                <img class="argument-image" src="${card.image.fallback}" alt="" width="${card.image.width}" height="${card.image.height}" loading="lazy" decoding="async">
              </picture>
              <span class="argument-number">${count}</span>
            </div>
            <div class="argument-content">
${classification}
              <h3 class="argument-title" id="${card.id}-title">${escapeHtml(copy.title)}</h3>
              <div class="evidence-copy">
${evidence}
              </div>
              <section class="why-block">
                <h4>${escapeHtml(locale.ui.why)}</h4>
                <p>${escapeHtml(copy.why)}</p>
              </section>
              <section class="context-block">
                <h4>${escapeHtml(locale.ui.context)}</h4>
                <p>${escapeHtml(copy.context)}</p>
              </section>
              <details class="sources" id="${card.id}-sources">
                <summary>${escapeHtml(locale.ui.sources)} (${card.sources.length})</summary>
                <ol>
${sourceList(card, locale)}
                </ol>
              </details>
              <footer class="argument-footer">
                <span>${escapeHtml(locale.ui.cardReviewed)} <time datetime="${content.reviewedAt}">${escapeHtml(formattedDate)}</time></span>
                <div class="card-actions">
                  <button class="inline-share" type="button" data-share-url="${escapeHtml(`${canonical}#${card.id}`)}" data-share-title="${escapeHtml(copy.title)}" data-share-success="${escapeHtml(ui.linkCopied)}">${shareIcon()}<span>${escapeHtml(ui.share)}</span></button>
                  <a class="card-report-link" href="${escapeHtml(issueUrl(copy, locale))}" aria-label="${escapeHtml(`${locale.ui.reportCardError}: ${copy.title}`)}">${escapeHtml(locale.ui.reportCardError)}</a>
                </div>
              </footer>
            </div>
          </article>
        </li>`;
  }).join("\n");
}

function structuredData(language, locale, canonical) {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": ["WebPage", "CollectionPage"],
    url: canonical,
    name: locale.meta.title,
    description: locale.meta.description,
    inLanguage: locale.languageTag,
    dateModified: content.reviewedAt,
    datePublished: content.publishedAt,
    isPartOf: {
      "@type": "WebSite",
      url: `${content.siteUrl}/`,
      name: english.meta.title,
      inLanguage: languages.map((item) => locales.get(item.code).languageTag)
    },
    author: {
      "@type": "Person",
      name: "Jodie O.",
      url: absoluteUrl(routeFor(language, "about")),
      sameAs: "https://github.com/TheAnonymous"
    },
    about: ["nuclear energy", "climate policy", "electricity systems", "energy infrastructure"],
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: content.cards.length,
      itemListElement: content.cards.map((card, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: locale.cards[card.id].title,
        url: `${canonical}#${card.id}`
      }))
    }
  }).replaceAll("<", "\\u003c");
}

function renderPage(language, locale) {
  const canonical = absoluteUrl(routeFor(language, "home"));
  const formattedDate = new Intl.DateTimeFormat(locale.languageTag, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(`${content.reviewedAt}T00:00:00Z`));
  const sourcesControlled = content.cards.map((card) => `${card.id}-sources`).join(" ");
  const socialCard = content.cards.find((card) => card.id === content.pages.home.socialCard);
  const socialImage = socialCard.image;
  const detailLocale = detailLocales.get(language.code);
  const ui = interfaceCopy[language.code];
  const nav = detailLocale.nav;
  const statusKey = {
    master: "master",
    "machine-assisted": "machineAssisted",
    "editor-reviewed": "editorReviewed",
    "native-reviewed": "nativeReviewed"
  }[detailLocale.translationStatus];
  const primaryLinks = `
            <a href="${routeFor(language, "projects")}">${escapeHtml(nav.projects)}</a>
            <a href="${routeFor(language, "system-comparison")}">${escapeHtml(nav.systemComparison)}</a>
            <a href="${routeFor(language, "counterarguments")}">${escapeHtml(nav.counterarguments)}</a>
            <a href="${routeFor(language, "about")}">${escapeHtml(nav.about)}</a>`;
  const tools = `
        <div class="site-tools">
          <nav class="primary-nav" aria-label="${escapeHtml(locale.ui.primaryNavigation)}">${primaryLinks}
          </nav>
          <div class="desktop-language">${languageMenu(language, locale, "home")}</div>
          <details class="mobile-menu">
            <summary>${escapeHtml(ui.menu)}</summary>
            <div class="mobile-menu-panel">
              <nav aria-label="${escapeHtml(locale.ui.primaryNavigation)}">${primaryLinks}</nav>
              ${languageMenu(language, locale, "home")}
            </div>
          </details>
          ${shareButton(ui, locale.meta.title, canonical, true)}
        </div>`;

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale.languageTag)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#171d21">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <meta name="author" content="Jodie O.">
    <meta name="description" content="${escapeHtml(locale.meta.description)}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${escapeHtml(locale.meta.title)}">
    <meta property="og:description" content="${escapeHtml(locale.meta.ogDescription)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:site_name" content="${escapeHtml(english.meta.title)}">
    <meta property="og:image" content="${content.siteUrl}${socialImage.fallback}">
    <meta property="og:image:secure_url" content="${content.siteUrl}${socialImage.fallback}">
    <meta property="og:image:type" content="image/webp">
    <meta property="og:image:width" content="${socialImage.width}">
    <meta property="og:image:height" content="${socialImage.height}">
    <meta property="og:image:alt" content="${escapeHtml(locale.cards[socialCard.id].title)}">
${openGraphLocales(language)}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(locale.meta.title)}">
    <meta name="twitter:description" content="${escapeHtml(locale.meta.ogDescription)}">
    <meta name="twitter:image" content="${content.siteUrl}${socialImage.fallback}">
    <meta name="twitter:image:alt" content="${escapeHtml(locale.cards[socialCard.id].title)}">
    <link rel="canonical" href="${canonical}">
${alternateLinks("home")}
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="preload" href="/assets/images/editorial/time.webp" as="image" type="image/webp" fetchpriority="high">
    <link rel="stylesheet" href="/styles.css">
    <title>${escapeHtml(locale.meta.title)}</title>
    <script type="application/ld+json">${structuredData(language, locale, canonical)}</script>
    <script src="/app.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#main-content">${escapeHtml(locale.ui.skipToContent)}</a>

    <header class="site-header">
      <div class="site-nav container">
        <a class="site-name" href="${routeFor(language, "home")}" aria-label="${escapeHtml(locale.ui.siteHomeLabel)}">${escapeHtml(locale.meta.title)}</a>${tools}
      </div>

      <div class="hero container" id="top">
        <div class="hero-copy">
          <h1>${escapeHtml(locale.page.title)}</h1>
          <p class="hero-introduction">${escapeHtml(locale.page.introduction)}</p>
          <div class="hero-actions">
            <a class="button button-primary" href="${routeFor(language, "projects")}">${escapeHtml(ui.exploreProjects)}</a>
            <a class="hero-text-link" href="#overview">${escapeHtml(ui.readSummary)}</a>
          </div>
          <div class="hero-evidence" role="group" aria-label="${escapeHtml(locale.ui.evidenceStatus)}">
            <span>${escapeHtml(locale.ui.reviewed)} · <time datetime="${content.reviewedAt}">${escapeHtml(formattedDate)}</time></span>
            <span>${escapeHtml(detailLocale.common.translationStatus)} · <strong>${escapeHtml(detailLocale.common[statusKey])}</strong></span>
            <a href="${routeFor(language, "about")}">${escapeHtml(locale.ui.howWeCheck)}</a>
          </div>
        </div>
        <picture class="hero-visual">
          <img src="/assets/images/editorial/time.webp" alt="" width="1600" height="900" fetchpriority="high" decoding="sync">
        </picture>
      </div>
    </header>
    <div class="share-status" role="status" aria-live="polite" aria-atomic="true" hidden></div>

    <main id="main-content" tabindex="-1">
${summarySection(language, locale)}

      <section class="scope-section" aria-labelledby="scope-heading">
        <div class="container scope-layout">
          <h2 id="scope-heading">${escapeHtml(locale.ui.scopeHeading)}</h2>
          <p>${escapeHtml(locale.page.scope)}</p>
        </div>
      </section>

${balanceSection(locale)}

${decisionTestSection(locale)}

      <section class="evidence-section container" id="evidence" aria-labelledby="arguments-heading">
        <div class="section-heading-row">
          <div>
            <h2 id="arguments-heading">${escapeHtml(locale.ui.argumentsHeading)}</h2>
            <p class="section-introduction">${escapeHtml(locale.ui.argumentsIntroduction)}</p>
          </div>
          <button class="sources-toggle" id="sources-toggle" type="button" aria-controls="${sourcesControlled}" aria-expanded="false" data-expand-label="${escapeHtml(locale.ui.expandSources)}" data-collapse-label="${escapeHtml(locale.ui.collapseSources)}" hidden>${escapeHtml(locale.ui.expandSources)}</button>
        </div>

        <nav class="argument-navigation" aria-label="${escapeHtml(locale.ui.jumpToArgument)}">
          <ol role="list">
${argumentNavigation(locale)}
          </ol>
        </nav>

        <ol id="argument-list" class="argument-grid" role="list" aria-label="${escapeHtml(locale.ui.argumentList)}">
${argumentCards(locale, formattedDate, ui, canonical)}
        </ol>
      </section>

      <section class="method-section" id="method" aria-labelledby="method-heading">
        <div class="container method-layout">
          <div>
            <h2 id="method-heading">${escapeHtml(locale.ui.methodHeading)}</h2>
            <p>${escapeHtml(locale.page.method)}</p>
          </div>
          <div class="method-actions">
            <a class="button button-primary" href="${routeFor(language, "about")}">${escapeHtml(nav.about)}</a>
            <a class="button button-secondary" href="${content.repository.issuesUrl}">${escapeHtml(locale.ui.reportError)}</a>
          </div>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="container footer-layout">
        <p>${escapeHtml(locale.ui.madeBy)} <a href="https://github.com/TheAnonymous">Jodie O.</a> · ${escapeHtml(locale.ui.reviewed)} <time datetime="${content.reviewedAt}">${escapeHtml(formattedDate)}</time>.</p>
        <p>
          <a href="${content.repository.url}">${escapeHtml(locale.ui.sourceCode)}</a>
          <span aria-hidden="true">·</span>
          <a href="${routeFor(language, "about")}">${escapeHtml(nav.about)}</a>
          <span aria-hidden="true">·</span>
          <a href="${content.repository.url}/blob/main/CORRECTIONS.md">${escapeHtml(locale.ui.corrections)}</a>
        </p>
      </div>
    </footer>
  </body>
</html>
`;
}

function renderSitemap() {
  const englishLanguage = languages.find((language) => language.code === "en");
  const urls = Object.entries(content.pages).flatMap(([pageId, page]) => {
    const alternateElements = languages.map((language) => (
      `    <xhtml:link rel="alternate" hreflang="${escapeXml(language.hreflang)}" href="${escapeXml(absoluteUrl(routeFor(language, pageId)))}"/>`
    )).concat([
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(absoluteUrl(routeFor(englishLanguage, pageId)))}"/>`
    ]).join("\n");

    return languages.map((language) => `  <url>
    <loc>${escapeXml(absoluteUrl(routeFor(language, pageId)))}</loc>
    <lastmod>${escapeXml(page.modifiedAt)}</lastmod>
${alternateElements}
  </url>`);
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}
