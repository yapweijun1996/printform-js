#!/usr/bin/env node
// ENG-02: measure where PrintForm pagination spends time on long synthetic documents.
// Prerequisite: `npm run build:assets` (profiles the shipped, unminified dist/printform.js).
// Usage: node scripts/profile-pagination.mjs [--engines=chromium,firefox,webkit] [--runs=3]
//          [--fixtures=rows-500,...] [--out=result.json]
// Modes per fixture/engine: wall (uninstrumented median), api (layout-read counters),
// cpu (Chromium CDP sampling profile, inclusive time per engine function).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")));
const ORIGIN = "http://printform-profile.test";
const bundle = fs.readFileSync(path.join(root, "dist/printform.js"));

// Fictional, deterministic content. Word counts vary so rows wrap differently.
const VOCAB = "alpha bravo cedar delta ember fjord granite harbor island juniper kestrel lantern meadow nickel orchard pewter quartz river saffron timber umber valley willow xenon yarrow zephyr".split(" ");
const text = (count, seed) => Array.from({ length: count }, (_, i) => VOCAB[(seed * 7 + i * 3) % VOCAB.length]).join(" ");
const money = (i) => ((i * 7919) % 100000 / 100).toFixed(2);
const row = (i, words, attrs = "") => `<table class="prowitem" ${attrs} style="width:100%;border-collapse:collapse;table-layout:fixed"><tr>` +
  `<td style="width:55%">${i + 1}. ${text(words, i)}</td><td style="text-align:right">${(i % 9) + 1}</td>` +
  `<td style="text-align:right">${money(i)}</td><td style="text-align:right">${money(i * 3)}</td></tr></table>`;
const rows = (count, words, attrs = () => "") => Array.from({ length: count }, (_, i) =>
  row(i, typeof words === "function" ? words(i) : words, attrs(i))).join("");
const terms = (paragraphs, words) => `<table class="ptac" style="width:100%"><tr><td>` +
  Array.from({ length: paragraphs }, (_, i) => `<p style="margin:0 0 8px">${text(words, i + 101)}</p>`).join("") + `</td></tr></table>`;
const form = (body, attrs = "") => `<div class="printform" data-papersize-width="750" data-papersize-height="1050" ${attrs}>` +
  `<div class="pheader" style="height:60px">Fictional Supplies Ltd</div><div class="pdocinfo" style="height:50px">Invoice INV-0001</div>` +
  `<table class="prowheader" style="width:100%;table-layout:fixed"><tr><td style="width:55%">Description</td><td>Qty</td><td>Price</td><td>Amount</td></tr></table>` +
  `${body}<div class="pfooter" style="height:40px">Total</div></div>`;

const FIXTURES = {
  "rows-500": () => form(rows(500, 8)),
  "rows-1000": () => form(rows(1000, 8)),
  "long-descriptions": () => form(rows(60, (i) => 150 + (i * 53) % 900)),
  "long-terms": () => form(rows(20, 8) + terms(60, 110)),
  "keep-with-next": () => form(rows(300, 8, (i) => (i % 3 !== 2 ? 'data-pf-keep-with-next="true"' : ""))),
  "n-up-2": () => form(rows(300, 8), 'data-n-up="2"')
};
// Engine functions whose inclusive time is reported (names as emitted in dist/printform.js).
const FUNCTIONS = ["formatBatch", "collectSections", "measureSections", "expandMeasuredRows", "fragmentMeasuredRow", "fits",
  "contentBoundaries", "cloneContentRange", "renderRows", "renderSpecialRow", "shouldMoveKeepWithNextGroup",
  "trySplitIntoPageRemainder", "prepareNextPage", "finalizeDocument", "applyDeferredRemainderSpacing",
  "appendMeasuredDummyRows", "finalizePageHeight", "applyNUpGeometry", "measureLogicalPage", "measureHeight", "measureHeightRaw"];

const HOST = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pagination profile</title>
<style>body{margin:0;font:13px/16px Arial,sans-serif}td{padding:2px 4px;vertical-align:top}</style>
<script src="/dist/printform.js"></script></head><body></body></html>`;

// Wraps layout-reading APIs; time covers the call (and any layout it forces), not later style reads.
function installCounters() {
  const stats = {};
  const wrap = (owner, name, label, getter = false) => {
    const descriptor = Object.getOwnPropertyDescriptor(owner, name);
    const original = getter ? descriptor.get : descriptor.value;
    const timed = function (...params) {
      const start = performance.now();
      try { return original.apply(this, params); } finally {
        const entry = stats[label] ||= { calls: 0, ms: 0 };
        entry.calls += 1; entry.ms += performance.now() - start;
      }
    };
    Object.defineProperty(owner, name, getter ? { ...descriptor, get: timed } : { ...descriptor, value: timed });
  };
  wrap(Element.prototype, "getBoundingClientRect", "Element.getBoundingClientRect");
  wrap(Element.prototype, "getClientRects", "Element.getClientRects");
  wrap(Range.prototype, "getClientRects", "Range.getClientRects");
  wrap(window, "getComputedStyle", "getComputedStyle");
  wrap(HTMLElement.prototype, "offsetHeight", "offsetHeight", true);
  wrap(Element.prototype, "scrollWidth", "scrollWidth", true);
  wrap(Element.prototype, "clientWidth", "clientWidth", true);
  window.__pfLayoutStats = stats;
}

async function openFixture(browser, fixture) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/host.html") return route.fulfill({ contentType: "text/html", body: HOST });
    if (pathname === "/dist/printform.js") return route.fulfill({ contentType: "text/javascript", body: bundle });
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(`${ORIGIN}/host.html`);
  await page.waitForFunction(() => window.__printFormProcessed === true && window.__printFormProcessing === false);
  await page.evaluate((markup) => { document.body.innerHTML = markup; return document.body.offsetHeight; }, FIXTURES[fixture]());
  return page;
}

const formatTimed = (page) => page.evaluate(async () => {
  const start = performance.now();
  await window.PrintForm.formatAll();
  return { ms: performance.now() - start, pages: document.querySelectorAll(".printform_page").length,
    sheets: document.querySelectorAll(".physical_page_wrapper").length, layout: window.__pfLayoutStats || null };
});

function inclusiveTimes(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map();
  for (const node of profile.nodes) for (const child of node.children || []) parents.set(child, node.id);
  const inclusive = Object.fromEntries(FUNCTIONS.map((name) => [name, 0]));
  const leaves = {};
  profile.samples.forEach((id, index) => {
    const ms = (profile.timeDeltas[index + 1] ?? 0) / 1000;
    const stack = new Set();
    for (let current = id; current !== undefined; current = parents.get(current)) stack.add(nodes.get(current).callFrame.functionName);
    if (!stack.has("formatBatch")) return;
    for (const name of FUNCTIONS) if (stack.has(name)) inclusive[name] += ms;
    const leaf = nodes.get(id).callFrame.functionName || "(anonymous)";
    leaves[leaf] = (leaves[leaf] || 0) + ms;
  });
  const topLeaves = Object.entries(leaves).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return { inclusive, topLeaves };
}

async function profileOne(type, fixture, runs) {
  const launch = type.name() === "firefox" && process.platform === "win32" ? { args: ["--disable-gpu"] } : {};
  const browser = await type.launch(launch);
  try {
    const wall = [];
    let shape;
    for (let run = 0; run < runs; run += 1) {
      const page = await openFixture(browser, fixture);
      const result = await formatTimed(page);
      wall.push(result.ms); shape = { pages: result.pages, sheets: result.sheets };
      await page.close();
    }
    const counted = await openFixture(browser, fixture);
    await counted.evaluate(installCounters);
    const { layout, ms: instrumentedMs } = await formatTimed(counted);
    await counted.close();
    let cpu = null;
    if (type.name() === "chromium") {
      const page = await openFixture(browser, fixture);
      const session = await page.context().newCDPSession(page);
      await session.send("Profiler.enable");
      await session.send("Profiler.setSamplingInterval", { interval: 100 });
      await session.send("Profiler.start");
      await formatTimed(page);
      const { profile } = await session.send("Profiler.stop");
      cpu = inclusiveTimes(profile);
      await page.close();
    }
    wall.sort((a, b) => a - b);
    return { engine: type.name(), fixture, ...shape, medianMs: wall[Math.floor(wall.length / 2)], wallMs: wall, instrumentedMs, layout, cpu };
  } finally {
    await browser.close();
  }
}

const types = { chromium, firefox, webkit };
const engines = (args.engines || "chromium,firefox,webkit").split(",");
const fixtures = (args.fixtures || Object.keys(FIXTURES).join(",")).split(",");
const runs = Math.max(1, Number(args.runs) || 3);
const results = [];
for (const engine of engines) {
  for (const fixture of fixtures) {
    const result = await profileOne(types[engine], fixture, runs);
    results.push(result);
    const reads = Object.values(result.layout || {}).reduce((sum, entry) => sum + entry.ms, 0);
    console.log(`${engine.padEnd(8)} ${fixture.padEnd(18)} pages=${String(result.pages).padStart(4)} median=${result.medianMs.toFixed(0).padStart(6)}ms` +
      ` layoutReads=${reads.toFixed(0)}ms/${result.instrumentedMs.toFixed(0)}ms`);
  }
}
if (args.out) fs.writeFileSync(path.resolve(args.out), `${JSON.stringify({ date: new Date().toISOString(), runs, results }, null, 2)}\n`);
