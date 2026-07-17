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
const interfaceCopy = JSON.parse(await readFile(path.join(root, "data", "interface-copy.json"), "utf8"));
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
  if (!interfaceCopy[language.code]) {
    throw new Error(`Interface copy is missing for '${language.code}'.`);
  }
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

function shareIcon() {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M12 3v12m0-12 4 4m-4-4L8 7M5 11v8h14v-8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
}

function tableIcon() {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v14M15 5v14" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
}

function shareButton(ui, title, url, compact = false) {
  return `<button class="share-action${compact ? " share-action-compact" : ""}" type="button" data-share-url="current" data-share-title="${escapeHtml(title)}" data-share-success="${escapeHtml(ui.linkCopied)}" aria-label="${escapeHtml(ui.sharePage)}">${shareIcon()}<span>${escapeHtml(ui.share)}</span></button>`;
}

function navigation(language, locale, pageId, copy) {
  const ui = interfaceCopy[language.code];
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
          <nav class="primary-nav" aria-label="${escapeHtml(locale.common.primaryNavigation)}">
            ${links}
          </nav>
          <div class="desktop-language">${languageMenu(language, locale, pageId)}</div>
          <details class="mobile-menu">
            <summary>${escapeHtml(ui.menu)}</summary>
            <div class="mobile-menu-panel">
              <nav aria-label="${escapeHtml(locale.common.primaryNavigation)}">${links}</nav>
              ${languageMenu(language, locale, pageId)}
            </div>
          </details>
          ${shareButton(ui, copy.metaTitle, absoluteUrl(routeFor(language, pageId)), true)}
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
      breadcrumb: { "@id": `${canonical}#breadcrumb` },
      mainEntityOfPage: canonical,
      image: `${content.siteUrl}${socialImage(pageId).fallback}`,
      about: pageId === "projects"
        ? ["nuclear construction schedules", "nuclear construction costs", "infrastructure finance"]
        : ["nuclear energy", "electricity systems", "climate policy"]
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
      ],
      variableMeasured: [
        "construction start",
        "initial operation target",
        "actual or forecast operation date",
        "schedule delay",
        "published cost evidence",
        "financing structure"
      ],
      measurementTechnique: projectData.methodology.costs
    });
  }

  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll("<", "\\u003c");
}

function renderPage(language, locale, pageId) {
  const copy = pageCopy(locale, pageId);
  const base = baseLocales.get(language.code);
  const ui = interfaceCopy[language.code];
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
    <meta name="author" content="Jodie O.">
    <meta name="description" content="${escapeHtml(copy.metaDescription)}">
    <meta property="og:type" content="${pageId === "about" ? "website" : "article"}">
    <meta property="og:title" content="${escapeHtml(copy.metaTitle)}">
    <meta property="og:description" content="${escapeHtml(copy.metaDescription)}">
    <meta property="og:url" content="${canonical}">
    <meta property="og:site_name" content="Nuclear energy is not the solution">
${openGraphLocales(language)}
    <meta property="og:image" content="${content.siteUrl}${image.fallback}">
    <meta property="og:image:secure_url" content="${content.siteUrl}${image.fallback}">
    <meta property="og:image:type" content="image/webp">
    <meta property="og:image:width" content="${image.width}">
    <meta property="og:image:height" content="${image.height}">
    <meta property="og:image:alt" content="${escapeHtml(copy.title)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(copy.metaTitle)}">
    <meta name="twitter:description" content="${escapeHtml(copy.metaDescription)}">
    <meta name="twitter:image" content="${content.siteUrl}${image.fallback}">
    <meta name="twitter:image:alt" content="${escapeHtml(copy.title)}">
    <link rel="canonical" href="${canonical}">
${alternateLinks(pageId)}
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/styles.css">
    <title>${escapeHtml(copy.metaTitle)}</title>
    <script type="application/ld+json">${structuredData(language, locale, pageId, copy, canonical)}</script>
    <script src="/app.js" defer></script>
  </head>
  <body class="detail-page">
    <a class="skip-link" href="#main-content">${escapeHtml(locale.common.skipToContent)}</a>
    <header class="site-header detail-header" id="top">
      <div class="site-nav container">
        <a class="site-name" href="${routeFor(language, "home")}">${escapeHtml(base.meta.title)}</a>
        ${navigation(language, locale, pageId, copy)}
      </div>
    </header>
    <div class="detail-hero-shell">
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
    </div>
    <div class="share-status" role="status" aria-live="polite" aria-atomic="true" hidden></div>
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
  const ui = interfaceCopy[language.code];
  const method = copy.methodText.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n");
  const timeline = [
    { id: "olkiluoto-3", initial: "2009", current: "2023", start: 2009.3, end: 2023.3, delay: 14, type: "actual" },
    { id: "flamanville-3", initial: "2012", current: "2024*", start: 2012, end: 2024.97, delay: 12, type: "actual" },
    { id: "vogtle-3-4", initial: "2016 / 2017", current: "2023 / 2024", start: 2016, end: 2024.3, delay: 7, type: "actual" },
    { id: "hinkley-point-c", initial: "2025", current: "2030*", start: 2025.95, end: 2030, delay: 5, type: "forecast" },
    { id: "barakah-1-4", initial: "2017-2020", current: "2021-2024", start: 2017, end: 2024.68, delay: 4, type: "actual" },
    { id: "taishan-1-2", initial: locale.common.unknown, current: "2018 / 2019", start: null, end: 2019.68, delay: null, type: "actual" }
  ].map((record) => ({
    ...record,
    name: projectDisplay[record.id].name,
    construction: Number(projectData.projects.find((project) => project.id === record.id).constructionStart[0].date.slice(0, 4))
  }));
  const scheduleRows = timeline.map((record, index) => renderTimelineRow(record, index, ui, locale)).join("\n");
  const tableRows = timeline.map((record) => `<tr data-project="${record.id}" data-delay="${record.delay ?? -1}" data-start="${record.construction}">
              <th scope="row"><a href="#${record.id}">${escapeHtml(record.name)}</a></th>
              <td>${escapeHtml(record.initial)}</td>
              <td>${escapeHtml(record.current)}${record.type === "forecast" ? ` · ${escapeHtml(ui.currentForecast)}` : ""}</td>
              <td>${record.delay === null ? escapeHtml(locale.common.unknown) : `+${record.delay}`}</td>
            </tr>`).join("\n");
  const costRows = projectData.projects.map((project, index) => {
    const projectCopy = copy.cases[project.id];
    return `<article class="cost-record" data-project="${project.id}" data-delay="${project.delayYears ?? -1}" data-start="${project.constructionStart[0].date.slice(0, 4)}">
            <header><span>${String(index + 1).padStart(2, "0")}</span><h3><a href="#${project.id}">${escapeHtml(projectDisplay[project.id].name)}</a></h3></header>
            <dl>
              <div><dt>${escapeHtml(locale.common.planned)}</dt><dd>${escapeHtml(formatProjectCost(project.costInitial, language.code, locale.common.unknown))}</dd></div>
              <div><dt>${escapeHtml(locale.common.currentOrActual)}</dt><dd>${escapeHtml(formatProjectCost(project.costCurrent, language.code, locale.common.unknown))}</dd></div>
            </dl>
            <p>${escapeHtml(projectCopy.cost)}</p>
            <a class="case-note-link" href="#${project.id}">${escapeHtml(ui.readCaseNote)}</a>
          </article>`;
  }).join("\n");
  const cases = projectData.projects.map((project) => renderProjectCase(language, locale, project)).join("\n");

  return `      <section class="detail-section container lead-section">
        <p class="lead-finding">${escapeHtml(copy.leadFinding)}</p>
      </section>
      <section class="detail-section container" aria-labelledby="schedule-heading">
        <div class="section-heading-row">
          <div><h2 id="schedule-heading">${escapeHtml(copy.chartHeading)}</h2><p class="section-introduction">${escapeHtml(copy.chartIntro)}</p></div>
        </div>
        <div class="project-explorer" id="project-explorer" data-project-explorer data-view="schedule">
          <div class="explorer-toolbar">
            <div class="explorer-tabs" role="tablist" aria-label="${escapeHtml(copy.chartHeading)}">
              <button id="schedule-tab" type="button" role="tab" aria-selected="true" aria-controls="schedule-panel" data-explorer-tab="schedule">${escapeHtml(ui.scheduleShift)}</button>
              <button id="cost-tab" type="button" role="tab" aria-selected="false" aria-controls="cost-panel" data-explorer-tab="cost">${escapeHtml(locale.common.costEvidence)}</button>
            </div>
            <label class="order-control">${escapeHtml(ui.order)}
              <select data-project-order>
                <option value="delay">${escapeHtml(ui.longestDelay)}</option>
                <option value="construction">${escapeHtml(locale.common.constructionStart)}</option>
              </select>
            </label>
            <div class="explorer-actions">
              <button class="share-view" type="button" data-share-view data-share-title="${escapeHtml(copy.metaTitle)}" data-share-success="${escapeHtml(ui.linkCopied)}">${shareIcon()}<span>${escapeHtml(ui.shareView)}</span></button>
              <a href="/data/projects.json" download>JSON</a>
              <a href="/data/projects.csv" download>CSV</a>
            </div>
          </div>
          <div class="explorer-panel" id="schedule-panel" role="tabpanel" aria-labelledby="schedule-tab" data-explorer-panel="schedule">
            <figure class="timeline-chart">
              <div class="timeline-heading" aria-hidden="true"><span>${escapeHtml(locale.nav.projects)}</span><span>${escapeHtml(ui.initialTarget)}</span><span>${escapeHtml(copy.chartHeading)}</span><span>${escapeHtml(ui.actualCurrent)}</span><span>${escapeHtml(ui.delay)}</span></div>
              <div class="timeline-axis" aria-hidden="true"><span>2005</span><span>2010</span><span>2015</span><span>2020</span><span>2025</span><span>2030</span></div>
              <ol class="timeline-list" data-project-list>${scheduleRows}</ol>
              <div class="timeline-legend" aria-label="Legend">
                <span class="legend-initial">${escapeHtml(ui.initialTarget)}</span>
                <span class="legend-actual">${escapeHtml(ui.actualOperation)}</span>
                <span class="legend-forecast">${escapeHtml(ui.currentForecast)}</span>
              </div>
              <figcaption>* ${escapeHtml(copy.chartCaveat)}</figcaption>
            </figure>
            <button class="view-toggle" type="button" data-view-toggle aria-expanded="false" aria-controls="schedule-table" data-chart-label="${escapeHtml(ui.viewAsChart)}" data-table-label="${escapeHtml(ui.viewAsTable)}">${tableIcon()}<span>${escapeHtml(ui.viewAsTable)}</span></button>
            <div class="table-scroll schedule-table" id="schedule-table" hidden>
              <table><thead><tr><th>${escapeHtml(locale.nav.projects)}</th><th>${escapeHtml(ui.initialTarget)}</th><th>${escapeHtml(ui.actualCurrent)}</th><th>${escapeHtml(ui.delay)}</th></tr></thead><tbody data-project-table>${tableRows}</tbody></table>
            </div>
          </div>
          <div class="explorer-panel cost-panel" id="cost-panel" role="tabpanel" aria-labelledby="cost-tab" data-explorer-panel="cost">
            <p class="cost-panel-intro">${escapeHtml(copy.caseIntro)}</p>
            <div class="cost-records" data-project-list>${costRows}</div>
          </div>
        </div>
      </section>
      <section class="detail-section detail-band" aria-labelledby="project-method-heading">
        <div class="container split-layout">
          <div><p class="eyebrow">${escapeHtml(locale.common.method)}</p><h2 id="project-method-heading">${escapeHtml(copy.methodHeading)}</h2></div>
          <ol class="method-list">${method}</ol>
        </div>
      </section>
      <section class="detail-section container" aria-labelledby="case-heading">
        <div class="detail-heading"><h2 id="case-heading">${escapeHtml(copy.caseHeading)}</h2><p>${escapeHtml(copy.caseIntro)}</p></div>
        <div class="project-cases">${cases}</div>
      </section>`;
}

function renderTimelineRow(record, index, ui, locale) {
  const axisStart = 2005;
  const axisEnd = 2031;
  const position = (value) => `${Math.max(0, Math.min(100, (value - axisStart) / (axisEnd - axisStart) * 100)).toFixed(2)}%`;
  const start = record.start === null ? position(record.end) : position(record.start);
  const end = position(record.end);
  return `<li class="timeline-row${index === 0 ? " is-selected" : ""}" data-project="${record.id}" data-delay="${record.delay ?? -1}" data-start="${record.construction}">
              <a class="timeline-project" href="#${record.id}"><span>${String(index + 1).padStart(2, "0")}</span><strong>${escapeHtml(record.name)}</strong></a>
              <span class="timeline-target" data-label="${escapeHtml(ui.initialTarget)}">${escapeHtml(record.initial)}</span>
              <span class="timeline-interval${record.type === "forecast" ? " is-forecast" : ""}${record.start === null ? " current-only" : ""}" style="--start:${start};--end:${end}" aria-hidden="true"><i class="timeline-line"></i><i class="timeline-marker marker-start"></i><i class="timeline-marker marker-end"></i></span>
              <span class="timeline-current" data-label="${escapeHtml(ui.actualCurrent)}">${escapeHtml(record.current)}${record.type === "forecast" ? `<small>${escapeHtml(ui.currentForecast)}</small>` : ""}</span>
              <strong class="timeline-delay" data-label="${escapeHtml(ui.delay)}">${record.delay === null ? "?" : `+${record.delay}`}</strong>
              <a class="mobile-case-link" href="#${record.id}">${escapeHtml(ui.readCaseNote)}</a>
            </li>`;
}

function formatProjectCost(cost, languageCode, unknown) {
  if (!cost || typeof cost.amount !== "number") {
    return unknown;
  }
  const multiplier = cost.scale === "billion" ? 1_000_000_000 : 1;
  return new Intl.NumberFormat(baseLocales.get(languageCode).languageTag, {
    style: "currency",
    currency: cost.currency,
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 3
  }).format(cost.amount * multiplier);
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
  const ui = interfaceCopy[language.code];
  const canonical = absoluteUrl(routeFor(language, "counterarguments"));
  const items = copy.items.map((item, index) => `<article class="objection-card" id="${item.id}">
          <header><span>${String(index + 1).padStart(2, "0")}</span><h2>${escapeHtml(item.title)}</h2><button class="inline-share objection-share" type="button" data-share-url="${escapeHtml(`${canonical}#${item.id}`)}" data-share-title="${escapeHtml(item.title)}" data-share-success="${escapeHtml(ui.linkCopied)}">${shareIcon()}<span>${escapeHtml(ui.share)}</span></button></header>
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
