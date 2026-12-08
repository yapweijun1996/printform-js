#!/usr/bin/env node
// Prove an engine change keeps pagination output: format the same documents with a baseline
// bundle and a candidate bundle, in Chromium, Firefox and WebKit, and compare the formatted
// HTML byte for byte. Optional paired timing alternates the two bundles on synthetic fixtures.
// Prerequisite: `npm run build:assets`, plus a copy of the baseline dist/printform.js.
// Usage: node scripts/compare-bundles.mjs --baseline=old.js [--candidate=dist/printform.js]
//          [--engines=chromium,firefox,webkit] [--only=regex] [--control] [--concurrency=4]
//          [--time=long-descriptions,long-terms] [--rounds=7]
// --control compares the baseline with itself to list documents that differ on every load.
// Exit code 1 when any formatted document differs.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "@playwright/test";
import { EDGE_FIXTURES, FIXTURES, HOST } from "./pagination-fixtures.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(process.argv.slice(2).map((arg) => { const [key, ...rest] = arg.replace(/^--/, "").split("="); return [key, rest.join("=") || "true"]; }));
if (!args.baseline) throw new Error("--baseline=<path to the old dist/printform.js> is required");
const baseline = fs.readFileSync(path.resolve(args.baseline));
const candidate = args.control ? baseline : fs.readFileSync(path.resolve(args.candidate || path.join(root, "dist/printform.js")));
const ORIGIN = "http://printform-compare.test";
const SYNTHETIC = { ...FIXTURES, ...EDGE_FIXTURES };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf" };

// Repository pages that load the engine bundle: root demos and gallery business documents.
function pageTargets() {
  const list = (dir) => fs.readdirSync(path.join(root, dir)).filter((name) => name.endsWith(".html"))
    .map((name) => path.posix.join(dir, name))
    .filter((file) => fs.readFileSync(path.join(root, file), "utf8").includes("dist/printform.js"));
  return [...list("."), ...list("gallery/designs")].map((file) => file.replace(/^\.\//, ""));
}

// Times every formatAll batch through the engine's own __printFormProcessing flag.
function recordFormatTime() {
  let value, start = null;
  const spans = window.__pfFormatSpans = [];
  Object.defineProperty(window, "__printFormProcessing", { configurable: true, get: () => value, set: (next) => {
    if (next && !value) start = performance.now();
    if (!next && value && start !== null) { spans.push(performance.now() - start); start = null; }
    value = next;
  } });
}

async function openPage(browser, bundle, target) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(recordFormatTime);
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname === "/dist/printform.js") return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (url.pathname === "/host.html") return route.fulfill({ contentType: "text/html", body: HOST });
    const file = path.resolve(root, `.${decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const synthetic = target.startsWith("synthetic:");
  await page.goto(`${ORIGIN}/${synthetic ? "host.html" : target}`);
  const ready = () => page.waitForFunction(() => window.__printFormProcessed === true && window.__printFormProcessing === false, null, { timeout: 60000 });
  return { context, page, errors, synthetic, ready };
}

async function capture(browser, bundle, target) {
  const { context, page, errors, synthetic, ready } = await openPage(browser, bundle, target);
  let status = "ok";
  try {
    await ready();
    if (synthetic) {
      const markup = SYNTHETIC[target.slice(10)]();
      status = await page.evaluate(async (html) => {
        document.body.innerHTML = html;
        try { await window.PrintForm.formatAll(); return "ok"; } catch (error) { return `error: ${error.message}`; }
      }, markup);
    } else {
      await page.evaluate(async () => { await document.fonts?.ready; await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); });
      await ready();
    }
  } catch { status = "timeout"; }
  // data-debug pages append a log panel with wall-clock timestamps; it is not page output.
  const out = await page.evaluate(() => {
    const clean = (node) => { const copy = node.cloneNode(true); copy.querySelectorAll('[data-printform-debug-panel="true"]').forEach((panel) => panel.remove()); return copy.outerHTML; };
    return { html: Array.from(document.querySelectorAll(".printform_formatter_processed"), clean).join("\n"),
      pages: document.querySelectorAll(".printform_page").length,
      fragments: document.querySelectorAll("[data-pf-fragment-index]").length,
      ms: window.__pfFormatSpans.reduce((sum, span) => sum + span, 0) };
  }).catch(() => ({ html: "", pages: 0, fragments: 0, ms: 0 }));
  await context.close();
  return { status, errors: errors.length, pages: out.pages, fragments: out.fragments, ms: out.ms,
    hash: crypto.createHash("sha256").update(out.html).digest("hex").slice(0, 16) };
}

async function pool(items, size, worker) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await worker(queue.shift());
  }));
}

async function pairedTiming(browser, name, fixtures, rounds) {
  for (const fixture of fixtures) {
    const times = { baseline: [], candidate: [] };
    for (let round = 0; round < rounds; round += 1) {
      for (const label of round % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"]) {
        const { context, page, ready } = await openPage(browser, label === "baseline" ? baseline : candidate, "synthetic:timing");
        await ready();
        times[label].push(await page.evaluate(async (html) => {
          document.body.innerHTML = html; void document.body.offsetHeight;
          const start = performance.now(); await window.PrintForm.formatAll(); return performance.now() - start;
        }, SYNTHETIC[fixture]()));
        await context.close();
      }
    }
    const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
    console.log(`TIME ${name.padEnd(8)} ${fixture.padEnd(26)} baseline=${median(times.baseline).toFixed(0)}ms candidate=${median(times.candidate).toFixed(0)}ms (median of ${rounds}, alternating)`);
  }
}

const types = { chromium, firefox, webkit };
const only = args.only ? new RegExp(args.only) : null;
const targets = [...Object.keys(SYNTHETIC).map((name) => `synthetic:${name}`), ...pageTargets()].filter((target) => !only || only.test(target));
const summary = { compared: 0, same: 0, different: [], unformatted: [], time: {} };
for (const name of (args.engines || "chromium,firefox,webkit").split(",")) {
  const browser = await types[name].launch(name === "firefox" && process.platform === "win32" ? { args: ["--disable-gpu"] } : {});
  try {
    if (args.time) await pairedTiming(browser, name, args.time.split(","), Math.max(1, Number(args.rounds) || 7));
    else await pool(targets, Math.max(1, Number(args.concurrency) || 4), async (target) => {
      const before = await capture(browser, baseline, target);
      const after = await capture(browser, candidate, target);
      const same = before.hash === after.hash && before.status === after.status && before.errors === after.errors;
      summary.compared += 1;
      if (same) summary.same += 1; else summary.different.push(`${name} ${target}`);
      if (!after.pages) summary.unformatted.push(`${name} ${target} (${after.status})`);
      const time = summary.time[name] ||= { documents: 0, baseline: 0, candidate: 0, fragmented: 0 };
      if (before.pages && after.pages) {
        time.documents += 1; time.baseline += before.ms; time.candidate += after.ms;
        if (after.fragments) time.fragmented += 1;
      }
      console.log(`${same ? "SAME" : "DIFF"} ${name.padEnd(8)} ${target.padEnd(60)} ${after.status} pages=${before.pages}->${after.pages}` +
        ` fragments=${after.fragments} errors=${before.errors}->${after.errors} ms=${before.ms.toFixed(0)}->${after.ms.toFixed(0)}`);
    });
  } finally {
    await browser.close();
  }
}
if (!args.time) {
  console.log(`compared=${summary.compared} same=${summary.same} different=${summary.different.length} unformatted=${summary.unformatted.length}`);
  // One sample per bundle and document; use --concurrency=1 for cleaner timing.
  for (const [name, time] of Object.entries(summary.time)) {
    console.log(`format time ${name}: ${time.documents} documents (${time.fragmented} with fragments) baseline=${time.baseline.toFixed(0)}ms candidate=${time.candidate.toFixed(0)}ms`);
  }
  summary.different.forEach((entry) => console.log(`  DIFF ${entry}`));
  summary.unformatted.forEach((entry) => console.log(`  NO PAGES ${entry}`));
  if (summary.different.length) process.exitCode = 1;
}
