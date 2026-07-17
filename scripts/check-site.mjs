import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const languages = JSON.parse(await readFile(path.join(root, "languages.json"), "utf8"));
const contentSource = await readFile(path.join(root, "content.js"), "utf8");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(contentSource, sandbox, { filename: "content.js" });
const content = sandbox.SITE_CONTENT;
const failures = [];
const oldNamePattern = new RegExp(`${["Jakob", "Oesterling"].join(" ")}|${["Jakob", "O."].join(" ").replace(".", "\\.")}`);
const englishLocale = JSON.parse(await readFile(path.join(root, "locales", "en.json"), "utf8"));
const technicalTokens = ["IPCC", "RTE", "IAEA", "IEA", "SMR", "GW", "PDF"];

expect(content.cards.length === 12, "the evidence set must contain 12 cards");
expect(content.schemaVersion === 3, "content schema version must be 3");
expect(content.cards.filter((card) => card.core).length === 2, "exactly two cards must be core arguments");

for (const language of languages) {
  const locale = JSON.parse(await readFile(path.join(root, "locales", `${language.code}.json`), "utf8"));
  const filename = language.path === "/"
    ? path.join(root, "index.html")
    : path.join(root, language.code, "index.html");
  const html = await readFile(filename, "utf8");
  const canonical = `${content.siteUrl}${language.path}`;

  expect(html.startsWith("<!DOCTYPE html>"), `${language.code}: missing doctype`);
  expect(html.includes(`<html lang="${locale.languageTag}">`), `${language.code}: wrong html lang`);
  expect(html.includes(`<link rel="canonical" href="${canonical}">`), `${language.code}: wrong canonical`);
  expect(count(html, 'rel="alternate" hreflang=') === languages.length + 1, `${language.code}: incomplete hreflang set`);
  expect(count(html, 'class="argument-item') === content.cards.length, `${language.code}: wrong card count`);
  expect(count(html, 'class="sources"') === content.cards.length, `${language.code}: wrong source-section count`);
  expect(count(html, 'class="argument-item argument-item-core"') === 2, `${language.code}: wrong core-argument count`);
  expect(count(html, 'class="summary-number"') === 3, `${language.code}: summary must contain three points`);
  expect(!html.includes('<q class="claim-copy">'), `${language.code}: old quoted claim pattern remains`);
  expect(html.includes('id="overview"'), `${language.code}: summary section missing`);
  expect(html.includes('id="balanced-case"'), `${language.code}: balanced-case section missing`);
  expect(html.includes('id="decision-test"'), `${language.code}: decision-test section missing`);
  expect(count(html, 'type="image/avif"') === content.cards.length, `${language.code}: AVIF sources missing`);
  expect(count(html, 'class="argument-image"') === content.cards.length, `${language.code}: image fallbacks missing`);
  expect(count(html, "<h1>") === 1, `${language.code}: page must have one h1`);
  expect(html.includes(escapeHtml(locale.meta.description)), `${language.code}: localized metadata missing`);
  expect(html.includes(escapeHtml(locale.cards["fleet-outages"].title)), `${language.code}: localized France card missing`);
  const sectionText = [
    locale.page.summary.heading,
    locale.page.summary.introduction,
    ...locale.page.summary.points,
    locale.page.balance.heading,
    locale.page.balance.text,
    ...locale.page.balance.strengths,
    locale.page.balance.position,
    locale.page.test.heading,
    locale.page.test.text,
    ...locale.page.test.criteria,
    locale.page.test.changeHeading,
    locale.page.test.changeText
  ];
  for (const value of sectionText) {
    expect(html.includes(escapeHtml(value)), `${language.code}: localized editorial section is stale or missing`);
  }
  for (const card of content.cards) {
    const localizedCard = locale.cards[card.id];
    const renderedCardText = [
      localizedCard.navTitle,
      localizedCard.title,
      ...localizedCard.evidence,
      localizedCard.why,
      localizedCard.context
    ];
    for (const value of renderedCardText) {
      expect(html.includes(escapeHtml(value)), `${language.code}: localized text for card '${card.id}' is stale or missing`);
    }
    for (const sourceId of card.sources) {
      expect(
        html.includes(escapeHtml(locale.sourceLocators[sourceId])),
        `${language.code}: localized source locator '${sourceId}' is stale or missing`
      );
    }
  }
  expect(!html.includes("\u2014"), `${language.code}: em dash found in generated page`);
  expect(!oldNamePattern.test(html), `${language.code}: old name found`);
  compareLocale(englishLocale, locale, language.code);

  const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), (match) => match[1]);
  const idSet = new Set(ids);
  expect(idSet.size === ids.length, `${language.code}: duplicate HTML id`);
  for (const match of html.matchAll(/<a\b[^>]*\shref="#([^"]+)"/g)) {
    expect(idSet.has(match[1]), `${language.code}: broken fragment link '#${match[1]}'`);
  }

  const structured = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!structured) {
    failures.push(`${language.code}: structured data missing`);
  } else {
    try {
      const data = JSON.parse(structured[1]);
      expect(data.url === canonical, `${language.code}: structured-data URL mismatch`);
      expect(data.inLanguage === locale.languageTag, `${language.code}: structured-data language mismatch`);
    } catch (error) {
      failures.push(`${language.code}: structured data is invalid JSON (${error.message})`);
    }
  }
}

for (const card of content.cards) {
  for (const imagePath of [card.image.src, card.image.fallback]) {
    const filename = path.join(root, imagePath.replace(/^\//, ""));
    try {
      const info = await stat(filename);
      expect(info.size > 1000, `image is unexpectedly small: ${imagePath}`);
      const data = await readFile(filename);
      if (path.extname(filename) === ".avif") {
        expect(data.subarray(4, 12).toString("ascii").startsWith("ftypavi"), `invalid AVIF image: ${imagePath}`);
      } else if (path.extname(filename) === ".webp") {
        expect(
          data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP",
          `invalid WebP image: ${imagePath}`
        );
      }
    } catch {
      failures.push(`missing image: ${imagePath}`);
    }
  }
}

const sitemap = await readFile(path.join(root, "sitemap.xml"), "utf8");
expect(count(sitemap, "<url>") === languages.length, "sitemap URL count is wrong");
for (const language of languages) {
  expect(sitemap.includes(`<loc>${content.siteUrl}${language.path}</loc>`), `sitemap is missing ${language.code}`);
}

const robots = await readFile(path.join(root, "robots.txt"), "utf8");
expect(robots.includes(`Sitemap: ${content.siteUrl}/sitemap.xml`), "robots.txt has no sitemap URL");

const css = await readFile(path.join(root, "styles.css"), "utf8");
expect(css.includes("--radius-small: 0;"), "small corner radius is not zero");
expect(css.includes("--radius-medium: 0;"), "medium corner radius is not zero");
expect(!/border-radius:\s*50%/.test(css), "round badge remains in CSS");

for (const filename of await textFiles(root)) {
  const text = await readFile(filename, "utf8");
  const relative = path.relative(root, filename);
  expect(!text.includes("\u2014"), `em dash found in ${relative}`);
  expect(!oldNamePattern.test(text), `old name found in ${relative}`);
}

if (failures.length > 0) {
  throw new Error(`Site checks failed:\n- ${failures.join("\n- ")}`);
}

console.log(`Site checks passed for ${languages.length} languages and ${content.cards.length} cards.`);

function expect(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

function count(value, needle) {
  return value.split(needle).length - 1;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function numericTokens(value) {
  return Array.from(
    JSON.stringify(value).matchAll(/\d{1,3}(?:[\u00a0\u202f ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*/g),
    (match) => normalizeNumberToken(match[0])
  ).sort();
}

function normalizeNumberToken(token) {
  const compact = token.replace(/[\u00a0\u202f ]/g, "");
  const groups = compact.split(/[.,]/);
  if (groups.length === 1) {
    return compact;
  }
  if (groups.slice(1).every((group) => group.length === 3)) {
    return groups.join("");
  }
  return `${groups.slice(0, -1).join("")}.${groups.at(-1)}`;
}

function compareLocale(master, translation, languageCode, pathLabel = "locale") {
  if (Array.isArray(master)) {
    expect(Array.isArray(translation), `${languageCode}: ${pathLabel} must remain an array`);
    if (!Array.isArray(translation)) {
      return;
    }
    expect(master.length === translation.length, `${languageCode}: array length differs at ${pathLabel}`);
    master.forEach((item, index) => compareLocale(item, translation[index], languageCode, `${pathLabel}[${index}]`));
    return;
  }

  if (master && typeof master === "object") {
    expect(translation && typeof translation === "object" && !Array.isArray(translation), `${languageCode}: ${pathLabel} must remain an object`);
    if (!translation || typeof translation !== "object" || Array.isArray(translation)) {
      return;
    }
    const masterKeys = Object.keys(master).sort();
    const translatedKeys = Object.keys(translation).sort();
    expect(JSON.stringify(masterKeys) === JSON.stringify(translatedKeys), `${languageCode}: keys differ at ${pathLabel}`);
    masterKeys.forEach((key) => compareLocale(master[key], translation[key], languageCode, `${pathLabel}.${key}`));
    return;
  }

  expect(typeof master === typeof translation, `${languageCode}: value type differs at ${pathLabel}`);
  if (typeof master !== "string" || typeof translation !== "string") {
    return;
  }

  expect(
    JSON.stringify(numericTokens(translation)) === JSON.stringify(numericTokens(master)),
    `${languageCode}: translated figures differ at ${pathLabel}`
  );
  for (const token of technicalTokens) {
    expect(count(translation, token) === count(master, token), `${languageCode}: ${token} count differs at ${pathLabel}`);
  }

  const isSubstantiveEnglish = master.length >= 28 && master.trim().split(/\s+/).length >= 5;
  if (languageCode !== "en" && isSubstantiveEnglish) {
    expect(translation !== master, `${languageCode}: untranslated English remains at ${pathLabel}`);
  }
}

async function textFiles(directory) {
  const ignored = new Set([".git", "node_modules", "assets"]);
  const extensions = new Set([".css", ".html", ".js", ".json", ".md", ".mjs", ".txt", ".xml"]);
  const output = [];

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) {
      continue;
    }
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      output.push(...await textFiles(filename));
    } else if (extensions.has(path.extname(entry.name))) {
      output.push(filename);
    }
  }
  return output;
}
