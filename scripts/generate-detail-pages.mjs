import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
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
const projectData = JSON.parse(await readFile(path.join(root, "data", "projects.json"), "utf8"));
const sourceData = JSON.parse(await readFile(path.join(root, "data", "detail-sources.json"), "utf8"));
const baseLocales = new Map();
const detailLocales = new Map();
const projectDisplay = {
  "flamanville-3": { name: "Flamanville 3", region: "FR", design: "1 × EPR · 1\u202f630 MW" },
  "olkiluoto-3": { name: "Olkiluoto 3", region: "FI", design: "1 × EPR · 1\u202f575 MW" },
  "vogtle-3-4": { name: "Vogtle 3/4", region: "US", design: "2 × AP1000 · 2 × 1\u202f117 MW" },
  "hinkley-point-c": { name: "Hinkley Point C", region: "GB", design: "2 × EPR · 2 × 1\u202f630 MW" },
  "barakah-1-4": { name: "Barakah 1-4", region: "AE", design: "4 × APR-1400 · 4 × 1\u202f337 MW" },
  "taishan-1-2": { name: "Taishan 1/2", region: "CN", design: "2 × EPR · 2 × 1\u202f660 MW" }
};

if (!content || content.schemaVersion !== 4) {
  throw new Error("content.js does not expose schema version 4.");
}

for (const language of languages) {
  const baseLocale = JSON.parse(await readFile(path.join(root, "locales", `${language.code}.json`), "utf8"));
  const detailLocale = JSON.parse(await readFile(path.join(root, "detail-locales", `${language.code}.json`), "utf8"));
  baseLocales.set(language.code, baseLocale);
  detailLocales.set(language.code, detailLocale);
}

const english = detailLocales.get("en");
const masterDigest = digestMaster(english);
validateData();

for (const language of languages) {
  const locale = detailLocales.get(language.code);
  for (const pageId of ["projects", "system-comparison", "counterarguments", "about"]) {
    const output = path.join(root, routeFor(language, pageId), "index.html");
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, renderPage(language, locale, pageId), "utf8");
  }
}

console.log(`Generated 4 detail pages in ${languages.length} languages.`);

function validateData() {
  if (!Array.isArray(projectData.projects) || projectData.projects.length !== 6) {
    throw new Error("Project data must contain exactly six case studies.");
  }
  const projectIds = new Set(projectData.projects.map((project) => project.id));
  if (projectIds.size !== 6) {
    throw new Error("Project IDs must be unique.");
  }
  for (const projectId of projectIds) {
    if (!sourceData.projectSources[projectId]) {
      throw new Error(`Project '${projectId}' has no curated source list.`);
    }
  }

  for (const language of languages) {
    const locale = detailLocales.get(language.code);
    if (locale.code !== language.code || locale.sourceRevision !== content.revision) {
      throw new Error(`Detail locale '${language.code}' is missing or stale.`);
    }
    if (locale.sourceDigest !== masterDigest) {
      throw new Error(`Detail locale '${language.code}' does not match the current English master digest.`);
    }
    if (language.code === "en" && locale.translationStatus !== "master") {
      throw new Error("The English detail locale must be the master text.");
    }
    if (language.code !== "en" && !["machine-assisted", "editor-reviewed", "native-reviewed"].includes(locale.translationStatus)) {
      throw new Error(`Detail locale '${language.code}' has no honest translation status.`);
    }
    if (JSON.stringify(locale).includes("\u2014")) {
      throw new Error(`Detail locale '${language.code}' contains an em dash.`);
    }
    compareShape(english, locale, language.code);
    for (const projectId of projectIds) {
      if (!locale.projects.cases[projectId]) {
        throw new Error(`Detail locale '${language.code}' is missing project '${projectId}'.`);
      }
    }
    for (const objection of locale.counterarguments.items) {
      if (!sourceData.objectionSources[objection.id]) {
        throw new Error(`Objection '${objection.id}' has no curated source list.`);
      }
    }
  }

  for (const sourceId of new Set([
    ...Object.values(sourceData.projectSources).flat(),
    ...sourceData.systemSources,
    ...Object.values(sourceData.objectionSources).flat()
  ])) {
    const source = sourceData.sources[sourceId];
    if (!source || new URL(source.url).protocol !== "https:") {
      throw new Error(`Detail source '${sourceId}' is missing or unsafe.`);
    }
  }
}

function digestMaster(locale) {
  const copy = structuredClone(locale);
  delete copy.code;
  delete copy.sourceRevision;
  delete copy.sourceDigest;
  delete copy.translationStatus;
  return createHash("sha256").update(JSON.stringify(copy)).digest("hex");
}

function compareShape(master, translation, languageCode, label = "detail") {
  if (Array.isArray(master)) {
    if (!Array.isArray(translation) || master.length !== translation.length) {
      throw new Error(`${languageCode}: array structure differs at ${label}.`);
    }
    master.forEach((item, index) => compareShape(item, translation[index], languageCode, `${label}[${index}]`));
    return;
  }
  if (master && typeof master === "object") {
    if (!translation || typeof translation !== "object" || Array.isArray(translation)) {
      throw new Error(`${languageCode}: object structure differs at ${label}.`);
    }
    const masterKeys = Object.keys(master).sort();
    const translatedKeys = Object.keys(translation).sort();
    if (JSON.stringify(masterKeys) !== JSON.stringify(translatedKeys)) {
      throw new Error(`${languageCode}: keys differ at ${label}.`);
    }
    masterKeys.forEach((key) => compareShape(master[key], translation[key], languageCode, `${label}.${key}`));
    return;
  }
  if (typeof master !== typeof translation) {
    throw new Error(`${languageCode}: value type differs at ${label}.`);
  }
  if (typeof translation === "string" && translation.trim() === "") {
    throw new Error(`${languageCode}: empty text at ${label}.`);
  }
  if (typeof master === "string" && typeof translation === "string") {
    const substantive = master.length >= 32 && master.trim().split(/\s+/).length >= 6;
    if (languageCode !== "en" && substantive && master === translation) {
      throw new Error(`${languageCode}: untranslated English remains at ${label}.`);
    }
  }
}

function routeFor(language, pageId = "home") {
  const slug = content.pages[pageId]?.slug;
  if (slug === undefined) {
    throw new Error(`Unknown page '${pageId}'.`);
  }
  const prefix = language.code === "en" ? "/" : `/${language.code}/`;
  return slug ? `${prefix}${slug}/` : prefix;
}

function absoluteUrl(route) {
  return `${content.siteUrl}${route}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function alternateLinks(pageId) {
  const links = languages.map((language) => (
    `    <link rel="alternate" hreflang="${escapeHtml(language.hreflang)}" href="${escapeHtml(absoluteUrl(routeFor(language, pageId)))}">`
  ));
  const englishLanguage = languages.find((language) => language.code === "en");
  links.push(`    <link rel="alternate" hreflang="x-default" href="${escapeHtml(absoluteUrl(routeFor(englishLanguage, pageId)))}">`);
  return links.join("\n");
}

function openGraphLocales(currentLanguage) {
  const current = baseLocales.get(currentLanguage.code).languageTag.replace("-", "_");
  const alternates = languages
    .filter((language) => language.code !== currentLanguage.code)
    .map((language) => `    <meta property="og:locale:alternate" content="${escapeHtml(baseLocales.get(language.code).languageTag.replace("-", "_"))}">`);
  return [`    <meta property="og:locale" content="${escapeHtml(current)}">`, ...alternates].join("\n");
}

function languageMenu(currentLanguage, locale, pageId) {
  const items = languages.map((language) => {
    const targetBase = baseLocales.get(language.code);
    const current = language.code === currentLanguage.code;
    return `              <li><a href="${routeFor(language, pageId)}" hreflang="${language.hreflang}" lang="${escapeHtml(targetBase.languageTag)}"${current ? ' aria-current="page"' : ""}>${escapeHtml(targetBase.name)}</a></li>`;
  }).join("\n");

  return `          <details class="language-switcher">
            <summary><span>${escapeHtml(baseLocales.get(currentLanguage.code).ui.language)}:</span> ${escapeHtml(baseLocales.get(currentLanguage.code).name)}</summary>
            <ul role="list">
${items}
            </ul>
          </details>`;
}

function navigation(language, locale, pageId) {
  const links = [
    ["home", locale.nav.home],
    ["projects", locale.nav.projects],
    ["system-comparison", locale.nav.systemComparison],
    ["counterarguments", locale.nav.counterarguments],
    ["about", locale.nav.about]
  ].map(([target, label]) => (
    `<a href="${routeFor(language, target)}"${target === pageId ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`
  )).join("\n            ");

  return `<div class="site-tools">
          <nav aria-label="${escapeHtml(locale.common.primaryNavigation)}">
            ${links}
          </nav>
${languageMenu(language, locale, pageId)}
        </div>`;
}

function translationLabel(locale, displayLocale = locale) {
  const key = {
    master: "master",
    "machine-assisted": "machineAssisted",
    "editor-reviewed": "editorReviewed",
    "native-reviewed": "nativeReviewed"
  }[locale.translationStatus];
  return displayLocale.common[key];
}

function pageCopy(locale, pageId) {
  if (pageId === "system-comparison") {
    return locale.systemComparison;
  }
  return locale[pageId];
}

function socialImage(pageId) {
  const cardId = content.pages[pageId].socialCard;
  return content.cards.find((card) => card.id === cardId).image;
}

function structuredData(language, locale, pageId, copy, canonical) {
  const base = baseLocales.get(language.code);
  const page = content.pages[pageId];
  const graph = [
    {
      "@type": page.schemaType,
      "@id": `${canonical}#page`,
      url: canonical,
      name: copy.metaTitle,
      ...(page.schemaType === "Article" ? { headline: copy.title } : {}),
      description: copy.metaDescription,
      inLanguage: base.languageTag,
      datePublished: page.publishedAt,
      dateModified: page.modifiedAt,
      author: { "@id": `${absoluteUrl(routeFor(language, "about"))}#author` },
      isPartOf: { "@id": `${content.siteUrl}/#website` },
      breadcrumb: { "@id": `${canonical}#breadcrumb` }
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${canonical}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: locale.nav.home,
          item: absoluteUrl(routeFor(language, "home"))
        },
        {
          "@type": "ListItem",
          position: 2,
          name: copy.title,
          item: canonical
        }
      ]
    },
    {
      "@type": "Person",
      "@id": `${absoluteUrl(routeFor(language, "about"))}#author`,
      name: "Jodie O.",
      url: absoluteUrl(routeFor(language, "about")),
      sameAs: "https://github.com/TheAnonymous"
    },
    {
      "@type": "WebSite",
      "@id": `${content.siteUrl}/#website`,
      url: `${content.siteUrl}/`,
      name: "Nuclear energy is not the solution"
    }
  ];

  if (pageId === "projects") {
    graph.push({
      "@type": "Dataset",
      "@id": `${canonical}#dataset`,
      name: copy.title,
      description: copy.metaDescription,
      version: content.revision,
      dateModified: content.reviewedAt,
      license: `${content.repository.url}/blob/main/LICENSE`,
      isAccessibleForFree: true,
      creator: { "@id": `${absoluteUrl(routeFor(language, "about"))}#author` },
      temporalCoverage: `2005/${content.reviewedAt}`,
      distribution: [
        {
          "@type": "DataDownload",
          encodingFormat: "application/json",
          contentUrl: `${content.siteUrl}/data/projects.json`
        },
        {
          "@type": "DataDownload",
          encodingFormat: "text/csv",
          contentUrl: `${content.siteUrl}/data/projects.csv`
        }
      ]
    });
  }

  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll("<", "\\u003c");
}

function renderPage(language, locale, pageId) {
  const copy = pageCopy(locale, pageId);
  const base = baseLocales.get(language.code);
  const canonical = absoluteUrl(routeFor(language, pageId));
  const image = socialImage(pageId);
  const status = translationLabel(locale);
  const body = {
    projects: renderProjects,
    "system-comparison": renderSystemComparison,
    counterarguments: renderCounterarguments,
    about: renderAbout
  }[pageId](language, locale);

  return `<!DOCTYPE html>
<html lang="${escapeHtml(base.languageTag)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#171d21">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <meta name="description" content="${escapeHtml(copy.metaDescription)}">
    <meta property="og:type" content="${pageId === "about" ? "website" : "article"}">
    <meta property="og:title" content="${escapeHtml(copy.metaTitle)}">
    <meta property="og:description" content="${escapeHtml(copy.metaDescription)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:site_name" content="Nuclear energy is not the solution">
${openGraphLocales(language)}
    <meta property="og:image" content="${content.siteUrl}${image.fallback}">
    <meta property="og:image:width" content="${image.width}">
    <meta property="og:image:height" content="${image.height}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(copy.metaTitle)}">
    <meta name="twitter:description" content="${escapeHtml(copy.metaDescription)}">
    <meta name="twitter:image" content="${content.siteUrl}${image.fallback}">
    <link rel="canonical" href="${canonical}">
${alternateLinks(pageId)}
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/styles.css">
    <title>${escapeHtml(copy.metaTitle)}</title>
    <script type="application/ld+json">${structuredData(language, locale, pageId, copy, canonical)}</script>
  </head>
  <body class="detail-page">
    <a class="skip-link" href="#main-content">${escapeHtml(locale.common.skipToContent)}</a>
    <header class="site-header detail-header" id="top">
      <div class="site-nav container">
        <a class="site-name" href="${routeFor(language, "home")}">${escapeHtml(base.meta.title)}</a>
        ${navigation(language, locale, pageId)}
      </div>
      <div class="detail-hero container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">
          <a href="${routeFor(language, "home")}">${escapeHtml(locale.nav.home)}</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">${escapeHtml(copy.title)}</span>
        </nav>
        <div class="detail-hero-grid">
          <div>
            <h1>${escapeHtml(copy.title)}</h1>
            <p class="hero-introduction">${escapeHtml(copy.intro)}</p>
          </div>
          <dl class="evidence-stamp">
            <div><dt>${escapeHtml(locale.common.evidenceReviewed)}</dt><dd><time datetime="${content.pages[pageId].modifiedAt}">${escapeHtml(content.pages[pageId].modifiedAt)}</time></dd></div>
            <div><dt>${escapeHtml(locale.common.translationStatus)}</dt><dd>${escapeHtml(status)}</dd></div>
            <div><dt>Revision</dt><dd>${escapeHtml(content.revision)}</dd></div>
          </dl>
        </div>
      </div>
    </header>
    <main id="main-content" tabindex="-1">
${body}
    </main>
    <footer class="site-footer">
      <div class="container footer-layout">
        <p>Jodie O. · ${escapeHtml(locale.common.evidenceReviewed)} <time datetime="${content.pages[pageId].modifiedAt}">${escapeHtml(content.pages[pageId].modifiedAt)}</time></p>
        <p>
          <a href="${routeFor(language, "about")}">${escapeHtml(locale.nav.about)}</a>
          <span aria-hidden="true">·</span>
          <a href="${content.repository.url}/blob/main/CORRECTIONS.md">${escapeHtml(locale.common.corrections)}</a>
          <span aria-hidden="true">·</span>
          <a href="${content.repository.url}">${escapeHtml(locale.common.github)}</a>
        </p>
      </div>
    </footer>
  </body>
</html>
`;
}

function renderProjects(language, locale) {
  const copy = locale.projects;
  const method = copy.methodText.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n");
  const scheduleRows = [
    ["Flamanville 3", "2012", "2024*", 12],
    ["Olkiluoto 3", "2009", "2023", 14],
    ["Vogtle 4", "2017", "2024", 7],
    ["Hinkley Point C 1", "2025", "2030*", 5],
    ["Barakah 4", "2020", "2024", 4],
    ["Taishan 1/2", locale.common.unknown, "2018 / 2019", null]
  ].map(([name, planned, actual, delay]) => `<li>
            <div class="schedule-label"><strong>${name}</strong><span>${planned} → ${actual}</span></div>
            <div class="schedule-track${delay === null ? " schedule-track-unknown" : ""}" aria-label="${delay === null ? escapeHtml(locale.common.unknown) : `+${delay}`}"><span${delay === null ? "" : ` style="--bar-width: ${Math.round(delay / 14 * 100)}%"`}></span></div>
            <strong class="schedule-delay">${delay === null ? "?" : `+${delay}`}</strong>
          </li>`).join("\n");
  const cases = projectData.projects.map((project) => renderProjectCase(language, locale, project)).join("\n");

  return `      <section class="detail-section container lead-section">
        <p class="lead-finding">${escapeHtml(copy.leadFinding)}</p>
      </section>
      <section class="detail-section detail-band" aria-labelledby="project-method-heading">
        <div class="container split-layout">
          <div><p class="eyebrow">${escapeHtml(locale.common.method)}</p><h2 id="project-method-heading">${escapeHtml(copy.methodHeading)}</h2></div>
          <ol class="method-list">${method}</ol>
        </div>
      </section>
      <section class="detail-section container" aria-labelledby="schedule-heading">
        <div class="section-heading-row">
          <div><h2 id="schedule-heading">${escapeHtml(copy.chartHeading)}</h2><p class="section-introduction">${escapeHtml(copy.chartIntro)}</p></div>
          <div class="download-panel"><strong>${escapeHtml(locale.common.dataDownloads)}</strong><a href="/data/projects.json" download>${escapeHtml(locale.common.downloadJson)}</a><a href="/data/projects.csv" download>${escapeHtml(locale.common.downloadCsv)}</a></div>
        </div>
        <figure class="schedule-chart">
          <ol>${scheduleRows}</ol>
          <figcaption>* ${escapeHtml(copy.chartCaveat)}</figcaption>
        </figure>
      </section>
      <section class="detail-section container" aria-labelledby="case-heading">
        <div class="detail-heading"><h2 id="case-heading">${escapeHtml(copy.caseHeading)}</h2><p>${escapeHtml(copy.caseIntro)}</p></div>
        <div class="project-cases">${cases}</div>
      </section>`;
}

function renderProjectCase(language, locale, project) {
  const copy = locale.projects.cases[project.id];
  const starts = project.constructionStart.map((item) => formatDate(item.date, language.code)).join(", ");
  return `<article class="project-case" id="${project.id}">
          <header><p class="eyebrow">${escapeHtml(regionName(project.id, language.code))}</p><h3>${escapeHtml(projectDisplay[project.id].name)}</h3><p>${escapeHtml(projectDisplay[project.id].design)}</p></header>
          <dl class="case-facts">
            <div><dt>${escapeHtml(locale.common.constructionStart)}</dt><dd>${escapeHtml(starts)}</dd></div>
            <div><dt>${escapeHtml(locale.common.currentOrActual)}</dt><dd>${escapeHtml(copy.schedule)}</dd></div>
            <div><dt>${escapeHtml(locale.common.costEvidence)}</dt><dd>${escapeHtml(copy.cost)}</dd></div>
            <div><dt>${escapeHtml(locale.common.financingRisk)}</dt><dd>${escapeHtml(copy.financing)}</dd></div>
          </dl>
          <aside class="fair-reading"><h4>${escapeHtml(locale.common.fairReading)}</h4><p>${escapeHtml(copy.fairReading)}</p></aside>
          ${renderSources(sourceData.projectSources[project.id], locale, `${project.id}-sources`)}
        </article>`;
}

function renderSystemComparison(language, locale) {
  const copy = locale.systemComparison;
  const decisions = copy.decisions.map((item, index) => `<li><span>${String(index + 1).padStart(2, "0")}</span><div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.text)}</p></div></li>`).join("\n");
  const tests = copy.tests.map((item) => `<article><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.text)}</p></article>`).join("\n");
  const included = copy.includeItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n");
  return `      <section class="detail-section container lead-section"><h2>${escapeHtml(copy.principleHeading)}</h2><p class="lead-finding">${escapeHtml(copy.principleText)}</p></section>
      <section class="detail-section detail-band" aria-labelledby="decision-rules-heading"><div class="container"><h2 id="decision-rules-heading">${escapeHtml(copy.decisionHeading)}</h2><ol class="decision-rule-grid">${decisions}</ol></div></section>
      <section class="detail-section container" aria-labelledby="tests-heading"><h2 id="tests-heading">${escapeHtml(copy.testsHeading)}</h2><div class="test-grid">${tests}</div></section>
      <section class="detail-section container split-layout" aria-labelledby="include-heading"><div><h2 id="include-heading">${escapeHtml(copy.includeHeading)}</h2></div><ul class="inclusion-list">${included}</ul></section>
      <section class="detail-section detail-band"><div class="container split-layout"><div><h2>${escapeHtml(copy.stressHeading)}</h2><p>${escapeHtml(copy.stressText)}</p></div><aside class="limits-panel"><h3>${escapeHtml(copy.limitsHeading)}</h3><p>${escapeHtml(copy.limitsText)}</p></aside></div></section>
      <section class="detail-section container"><h2>${escapeHtml(copy.sourcesHeading)}</h2>${renderSources(sourceData.systemSources, locale, "system-sources")}</section>`;
}

function renderCounterarguments(language, locale) {
  const copy = locale.counterarguments;
  const items = copy.items.map((item, index) => `<article class="objection-card" id="${item.id}">
          <header><span>${String(index + 1).padStart(2, "0")}</span><h2>${escapeHtml(item.title)}</h2></header>
          <div class="objection-grid">
            <section><h3>${escapeHtml(copy.labels.true)}</h3><p>${escapeHtml(item.true)}</p></section>
            <section><h3>${escapeHtml(copy.labels.notDecisive)}</h3><p>${escapeHtml(item.notDecisive)}</p></section>
            <section><h3>${escapeHtml(copy.labels.changeAssessment)}</h3><p>${escapeHtml(item.changeAssessment)}</p></section>
          </div>
          ${renderSources(sourceData.objectionSources[item.id], locale, `${item.id}-sources`)}
        </article>`).join("\n");
  return `      <section class="detail-section container"><div class="objection-list">${items}</div></section>`;
}

function renderAbout(language, locale) {
  const copy = locale.about;
  const sections = [
    [copy.scopeHeading, copy.scopeText],
    [copy.authorHeading, `${copy.authorText} ${copy.qualificationLimit}`],
    [copy.sourceHeading, copy.sourceText],
    [copy.reviewHeading, copy.reviewText],
    [copy.aiHeading, copy.aiText],
    [copy.translationHeading, copy.translationText],
    [copy.fundingHeading, copy.fundingText],
    [copy.correctionsHeading, copy.correctionsText],
    [copy.changeLogHeading, copy.changeLogText]
  ].map(([heading, text]) => `<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(text)}</p></section>`).join("\n");
  const rows = languages.map((targetLanguage) => {
    const target = detailLocales.get(targetLanguage.code);
    return `<tr><th scope="row"><a href="${routeFor(targetLanguage, "about")}" lang="${escapeHtml(baseLocales.get(targetLanguage.code).languageTag)}">${escapeHtml(baseLocales.get(targetLanguage.code).name)}</a></th><td>${escapeHtml(translationLabel(target, locale))}</td><td>${escapeHtml(target.sourceRevision)}</td></tr>`;
  }).join("\n");
  return `      <section class="detail-section container about-layout"><div class="about-copy">${sections}</div><aside class="about-links"><h2>${escapeHtml(locale.common.corrections)}</h2><a class="button button-primary" href="${content.repository.correctionUrl}">${escapeHtml(locale.common.corrections)}</a><a class="button button-secondary" href="${content.repository.url}/blob/main/CORRECTIONS.md">CORRECTIONS.md</a><a class="button button-secondary" href="${content.repository.url}">${escapeHtml(locale.common.github)}</a></aside></section>
      <section class="detail-section detail-band"><div class="container"><div class="detail-heading"><h2>${escapeHtml(copy.translationHeading)}</h2><p>${escapeHtml(copy.translationText)}</p></div><div class="table-scroll"><table class="translation-table"><thead><tr><th>${escapeHtml(locale.common.translationStatus)}</th><th>Status</th><th>Revision</th></tr></thead><tbody>${rows}</tbody></table></div></div></section>`;
}

function renderSources(sourceIds, locale, id) {
  const links = sourceIds.map((sourceId) => {
    const source = sourceData.sources[sourceId];
    return `<li><a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a></li>`;
  }).join("\n");
  return `<details class="sources detail-sources" id="${id}"><summary>${escapeHtml(locale.common.sources)} (${sourceIds.length})</summary><ol>${links}</ol></details>`;
}

function formatDate(value, languageCode) {
  const locale = baseLocales.get(languageCode);
  return new Intl.DateTimeFormat(locale.languageTag, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(new Date(`${value}T00:00:00Z`));
}

function regionName(projectId, languageCode) {
  const locale = baseLocales.get(languageCode);
  return new Intl.DisplayNames([locale.languageTag], { type: "region" }).of(projectDisplay[projectId].region);
}
