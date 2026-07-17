import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentSource = await readFile(path.join(root, "content.js"), "utf8");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(contentSource, sandbox, { filename: "content.js" });

const content = sandbox.SITE_CONTENT;
if (!content?.sources || !content?.repository) {
  throw new Error("content.js does not expose sources and repository links.");
}
const detailSources = JSON.parse(await readFile(path.join(root, "data", "detail-sources.json"), "utf8"));
const projectData = JSON.parse(await readFile(path.join(root, "data", "projects.json"), "utf8"));

const accessWarningAllowlist = new Map([
  [
    "https://www.iaea.org/newscenter/news/iaea-expands-global-initiative-to-boost-knowledge-of-small-modular-reactors",
    { expiresAt: "2026-10-17", reason: "IAEA blocks this automated request with HTTP 403." }
  ],
  [
    "https://www.iaea.org/topics/safeguards-and-verification",
    { expiresAt: "2026-10-17", reason: "IAEA blocks this automated request with HTTP 403." }
  ],
  [
    "https://www.nrc.gov/reading-rm/doc-collections/fact-sheets/radwaste",
    { expiresAt: "2026-10-17", reason: "NRC blocks this automated request with HTTP 403." }
  ],
  [
    "https://www.oecd.org/en/publications/technical-and-economic-aspects-of-load-following-with-nuclear-power-plants_29e7df00-en.html",
    { expiresAt: "2026-10-17", reason: "OECD blocks this automated request with HTTP 403." }
  ]
]);

const targets = new Map();

for (const [sourceId, source] of Object.entries(content.sources)) {
  addTarget(source.url, `source:${sourceId}`);
}

for (const [key, value] of Object.entries(content.repository)) {
  if (typeof value === "string" && /^https:\/\//.test(value)) {
    addTarget(value, `repository:${key}`);
  }
}

for (const [sourceId, source] of Object.entries(detailSources.sources)) {
  addTarget(source.url, `detail-source:${sourceId}`);
}

for (const project of projectData.projects) {
  for (const [index, url] of project.sourceUrls.entries()) {
    addTarget(url, `project:${project.id}:${index + 1}`);
  }
}

const entries = Array.from(targets, ([url, labels]) => ({
  url,
  labels: Array.from(labels).sort()
})).sort((left, right) => left.url.localeCompare(right.url));

const results = await runPool(entries, 5, checkTarget);
const failures = results.filter((result) => result.level === "failure");
const warnings = results.filter((result) => result.level === "warning");

for (const result of results) {
  const prefix = result.level === "success"
    ? "OK"
    : result.level === "warning"
      ? "WARN"
      : "FAIL";
  console.log(`${prefix} ${result.status} ${result.url} (${result.labels.join(", ")})`);
  if (result.note) {
    console.log(`  ${result.note}`);
  }
}

console.log(
  `Checked ${results.length} external URLs: ${failures.length} failures, ${warnings.length} warnings.`
);

if (failures.length > 0) {
  process.exitCode = 1;
}

function addTarget(rawUrl, label) {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:") {
    throw new Error(`External URL must use HTTPS: ${rawUrl}`);
  }
  if (!targets.has(url.href)) {
    targets.set(url.href, new Set());
  }
  targets.get(url.href).add(label);
}

async function checkTarget(entry) {
  const head = await request(entry.url, "HEAD");
  if (isSuccess(head.status)) {
    return resultFor(entry, head, "HEAD");
  }

  const get = await request(entry.url, "GET");
  return resultFor(entry, get, "GET with Range", head);
}

async function request(url, method) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(url, {
      method,
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": "NuclearEnergyEvidenceLinkChecker/1.0 (+https://nuclearenergyisnotthesolution.com/)",
        Accept: "text/html,application/pdf;q=0.9,*/*;q=0.8",
        ...(method === "GET" ? { Range: "bytes=0-1023" } : {})
      }
    });

    await response.body?.cancel();
    return { status: response.status, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: null, error: message };
  } finally {
    clearTimeout(timer);
  }
}

function resultFor(entry, finalAttempt, method, headAttempt = null) {
  const status = finalAttempt.status ?? "network";
  const noteParts = [];

  if (headAttempt) {
    noteParts.push(`HEAD returned ${headAttempt.status ?? headAttempt.error ?? "an unknown error"}; used ${method}.`);
  }
  if (finalAttempt.error) {
    noteParts.push(finalAttempt.error);
  }

  if (isSuccess(finalAttempt.status)) {
    return { ...entry, status, level: "success", note: noteParts.join(" ") };
  }

  if (finalAttempt.status === 429 || (finalAttempt.status !== null && finalAttempt.status >= 500)) {
    return { ...entry, status, level: "warning", note: noteParts.join(" ") || "Access-controlled or temporary server response." };
  }

  if (finalAttempt.status !== null && finalAttempt.status >= 400 && finalAttempt.status < 500) {
    const exception = accessWarningAllowlist.get(entry.url);
    if (exception && Date.parse(`${exception.expiresAt}T23:59:59Z`) >= Date.now()) {
      noteParts.push(`${exception.reason} Allowlist expires ${exception.expiresAt}.`);
      return { ...entry, status, level: "warning", note: noteParts.join(" ") };
    }
    return { ...entry, status, level: "failure", note: noteParts.join(" ") || "Permanent client error after fallback." };
  }

  return { ...entry, status, level: "warning", note: noteParts.join(" ") || "Network request did not complete." };
}

function isSuccess(status) {
  return status !== null && status >= 200 && status < 400;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker())
  );
  return results;
}
