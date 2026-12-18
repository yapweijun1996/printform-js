# Pagination Engine Research (2026-12-08)

> Read-only review of the `src/printform` pagination engine: what a Rust WASM port could take over, and what to learn from [chenglou/pretext](https://github.com/chenglou/pretext). This file owns the findings, decisions and proposed ENG tasks; [TASK.md](../TASK.md) links here.

Status: ENG-01, ENG-02, ENG-06 and ENG-07 are **done** (see sections 4.1–4.4). ENG-04 is **done locally** (section 4.5). Section 4.6 holds the check of this work on real business documents, plus the root cause and local fix of the existing `index021.html` failure. ENG-03 remains **Proposed**; ENG-05 is **Deferred**.

---

## 1. Where the engine spends work

Every pagination decision is made by the browser's real layout. The engine appends a clone, measures it, and keeps or rolls back the clone. These are the main measurement points:

| Point | File | Behaviour |
| --- | --- | --- |
| Section and row heights | `formatter/sections.js`, `formatter/pagination-render-rows.js` | Row heights are read in one batch before the loop (`rowHeightCache`). This avoids reads interleaved with appends. |
| Arithmetic fast path | `formatter/pagination-render-rows.js` | A row is appended without re-measuring when `current + rowHeight + 50px <= limit`. Otherwise the page is re-measured. |
| Measured row fragmentation | `formatter/fragment-row.js`, `formatter/split-search.js` | Each split cell first checks whether its whole remaining window fits. If not, the cut is estimated from that layout's line positions and confirmed by a few `fits()` checks; edge cases use a binary search (ENG-04). Every check replaces the fragment content and calls `fits()`, which reads `getBoundingClientRect`, walks the cells, and calls `Range.getClientRects` for each text node. |
| Content boundaries | `text-ranges.js` | `Intl.Segmenter` graphemes mapped back to DOM Range points; `getComputedStyle` decides which content is atomic. |
| Keep-with-next probe | `formatter/pagination-keep-next.js` | Clones the group into the current or a hidden next page, measures it, then rolls back. |
| Two-column flow | `formatter/column-flow.js` | Greedy lane packing plus a balance search. Every trial is measured. |
| Final footers and filler | `formatter/pagination-finalize.js`, `formatter/pagination-spacing.js`, `dummy.js` | Final footers are measured at output width. Spacers are measured after insertion. Dummy rows are measured once for the first row, then once for the whole batch, with a per-row fallback (ENG-07). |
| N-up imposition | `formatter/n-up-geometry.js` | Validates every logical page's child and text rects, then checks the imposed sheet geometry. |

Root constraint: CSS layout (fonts, tables, borders, margins, line wrapping) is only known after the browser lays out the content. The cost of these points is layout and reflow, not JavaScript arithmetic. ENG-02 measured this: layout reads took 43–69% of format time in every engine (section 4.2).

---

## 2. Rust WASM assessment

**Decision D1:** do not port the engine, or parts of it, to Rust WASM now. Revisit only if an ENG-02 profile shows that pure computation, not layout, is a significant share of format time. ENG-02 (section 4.2) did not show this: in every Chromium profile the biggest self-time item was `getBoundingClientRect`, and no arithmetic helper appeared in the top items.

Reasons:

1. WASM cannot read or change the DOM. Every measurement in section 1 must stay in JavaScript.
2. The pure-computation part is small: roughly 200–300 lines of the ~3,700 lines in `src/` (estimate). It is not where the engine spends work.
3. The library ships as one zero-dependency `dist/printform.js`. A `.wasm` module needs a separate fetch or base64 inlining.
4. A host page whose CSP blocks `'wasm-unsafe-eval'` cannot compile WASM. ERP hosts may enforce such a CSP.
5. Calling between JS and WASM, and copying data across, costs time. For many small calculations that cost can exceed the arithmetic itself.

### Pure-computation candidates (no DOM API)

| Function | File | Purpose |
| --- | --- | --- |
| `fitsWithinHeight` | `formatter/pagination-fit.js` | 1/60 px layout-unit tolerance |
| `resolvePaperDimensions`, `mmToPx`, `normalizeHeight`, `parseBooleanFlag`, `parseNumber` | `helpers.js`, `paper-sizes.js` | Paper presets and value parsing |
| `computeHeightPerPage`, `computeFooterState` | `formatter/pagination-finalize.js` | Body budget per page and footer reservations |
| `computeRepeatingHeightForPage`, limit maths in `refreshPageContextForRow` | `formatter/pagination-context.js` | Repeating chrome height and page limit |
| `continuationBudget` (arithmetic part) | `formatter/measured-rows.js` | Body budget on a fresh continuation page |
| `gridFor` | `formatter/n-up-geometry.js` | N-up columns, rows and scale |
| `wordCeilingEnd` | `text.js` | Readability word ceiling over boundary points |
| Span occupancy and column-weight maths | `formatter/fragment-table.js` | rowspan/colspan grid and proportional widths (inputs come from DOM rects) |

### DOM-bound logic (must stay in JavaScript)

`dom.js` measurement, `fits()` and the cut search in `fragment-row.js` / `split-search.js`, Range cloning in `text-ranges.js`, the keep-with-next probe, column-flow packing, dummy-row and spacer fill, page and chrome cloning, page-number writes, and n-up style application and validation.

---

## 3. Lessons from pretext

Pretext measures text width with canvas once in `prepare()` and caches the results by font and segment. `layout(prepared, maxWidth, lineHeight)` then returns `{ height, lineCount }` as pure arithmetic without DOM reflow. `layoutNextLineRange` resumes from a line cursor with a per-call width. Height is `lineCount × lineHeight`. Tables, images and general inline CSS are out of scope. Its README says fonts must be loaded first, and it keeps per-engine break profiles (Blink, WebKit, Gecko) plus a `PLATFORM_BUGS.md` ledger.

**Decision D2:** do not add pretext as a dependency.

- printform rows hold tables, images, mixed inline styles and borders. Pretext supports none of these.
- Pretext's accuracy is measured against canvas plus engine emulation, not against the host's print CSS.
- Adding it would break the zero-dependency single-file distribution.

Ideas worth adopting:

| # | Pretext idea | printform today | Adoption |
| --- | --- | --- | --- |
| L1 | Measure once, then use arithmetic | `fragment-row.js` re-measures the DOM at every binary-search step | ENG-04: lay out a row once, read line rects once, choose the cut by arithmetic, keep the final real-layout check |
| L2 | Load fonts before measuring | Before ENG-01, `src/printform.js` waited only for `load` plus a 50/150 ms timeout | Adopted in ENG-01 |
| L3 | Per-engine behaviour ledger | Engine quirks live only in code comments, such as the 1/60 px unit in `pagination-fit.js` | Record quirks with their evidence when ENG-03 finds them |
| L4 | Corpus comparison against real browsers | E2E tests check outcomes, but nothing records how far predictions are from real measurements | ENG-03 |

Sources read: the pretext README plus `src/prepare.ts`, `src/layout.ts` and `src/analysis.ts`, and parts of `src/measurement.ts` and `src/line-break.ts`. Not read: its tests, `harness/`, `corpora/` and `LICENSE`. Its performance and accuracy figures are self-reported, and its license is unverified.

---

## 4. Proposed tasks

Order follows risk and dependency. Each task needs its own acceptance evidence before it is marked Done.

| ID | Work | Acceptance | Depends on | Status |
| --- | --- | --- | --- | --- |
| ENG-01 | Font readiness before formatting | Reproduce a wrong page break caused by a slow-loading web font. If reproduced, wait for `document.fonts.ready` (with a bounded timeout) before auto-format. Requires a failing-then-passing regression in Chromium, Firefox and WebKit, and unchanged output for pages without web fonts. | None | Done locally (section 4.1) |
| ENG-02 | Measurement profile | Record performance traces for long fixtures (for example 500/1000 rows, long PTAC, keep-with-next, N-up). Attribute format time to `fits()`, `measureHeightRaw`, probes, filler and n-up validation. | None | Done locally (section 4.2) |
| ENG-03 | Prediction-versus-layout harness | For a fixture corpus, record arithmetic predictions (fast path, continuation budget) next to real measured heights per engine. Report the spread and any engine-specific quirks. | ENG-02 | Proposed |
| ENG-04 | Line-rect split design | Design note only: read line rects of a laid-out row once, pick the cut arithmetically, and verify the final fragment with real layout. Must define behaviour for tables, atomic content and RTL text. No code until reviewed. | ENG-02, ENG-03 | Done locally (section 4.5) |
| ENG-06 | N-up marker cleanup cost | `applyNUpGeometry` removes 16 `data-pf-*` markers from every output node before checking `nUp`. With `nUp=1` this took 12–15% of Chromium format time for 500/1000 rows. Touch only nodes that carry a marker. Page output and marker reset must stay identical (unit test + n-up e2e). | ENG-02 | Done locally (section 4.3) |
| ENG-07 | Dummy fill measurement count | `appendMeasuredDummyRows` re-measures the page after every inserted dummy row. This took 6–22% of Chromium format time. Measure fewer times, but keep the real-layout check on the final fill. | ENG-02 | Done locally (section 4.4) |
| ENG-05 | DOM-free pure core | Move section 2's pure functions into a module with no DOM access, covered by unit tests. This is a prerequisite for any later server-side reuse or WASM reconsideration. | ENG-02 | Deferred (no current consumer) |

Invariants for all ENG work: preserve the real-layout verdict before committing a page, fail-closed `RangeError` paths, row order, money and keep-together semantics, page-number accuracy and the zero-dependency single-file build.

### 4.1 ENG-01 result (2026-12-08)

**Root cause.** Auto-init waited for `load` plus 50/150 ms. When the content, and the web font it uses, first appears after `load`, the font request starts at insertion. Pagination then measures with fallback metrics, and the pages overflow once the real font swaps in.

**Reproduction.** The fixture is 24 rows on 360×420 px paper, using Amiri served with a 1.5 s delay.
- A 404 font control gives 8 rows per page; the real font gives 6. This proves the fixture depends on the font.
- Content and script inserted after `load`, in Chromium and WebKit: formatted before the font loaded, and 3 of 4 pages were 509–546 px tall.
- Firefox: its `load` event waited for the font, so there was no failure.
- Static pages (content present at `load`), all three engines: no failure, including 5 s delays and `font-display: block` or `swap`.

**Fix.** `formatBatch` in `src/printform.js` now forces layout of the source forms, then awaits `document.fonts.ready`, bounded by 3000 ms. On timeout it logs `console.warn` and keeps the old behaviour. The synchronous `format(formEl)` is unchanged. The Gallery callers' own font waits remain. Contract: [SPEC.md](../SPEC.md).

**Evidence.**
- `e2e/font-readiness.spec.js` failed in Chromium and WebKit before the fix and passed 3/3 after it.
- `tests/font-readiness.test.js` failed 2/3 before the fix and passed 3/3 after it.
- Engine e2e specs (core, golden, footer-flow, inline-fragmentation) had the same 13 failures before and after the fix, with no new failures.
- Full Vitest after the fix: 23 failures. The 21 that also appear in a pre-fix run of the same files fail the same way without the fix. The other 2 were 5 s timeouts under full-suite load and passed when rerun in isolation with the fix.
- `node scripts/build-site.mjs` fails at the Studio v3 agent release review gate (37 entries changed since the 2026-11-20 baseline), with or without this change. The engine bundle is copied to `site-dist` before that gate.

**Limits.** The tests ran on local Windows only. They do not cover real printers, mobile devices, fonts whose loading is never triggered by layout, or slow image loads.

### 4.2 ENG-02 result (2026-12-08)

**Method.** Run `npm run build:assets`, then `node scripts/profile-pagination.mjs --runs=3 [--engines=...] [--out=result.json]`. The script profiles the shipped, unminified `dist/printform.js` on six fictional fixtures (750×1050 px paper, Arial). For each fixture and engine it records:
- the median of 3 uninstrumented `formatAll()` timings;
- one instrumented run that counts layout-reading calls (`getBoundingClientRect`, `getClientRects`, `offsetHeight`, `scrollWidth`, `clientWidth`, `getComputedStyle`) and their time;
- in Chromium only, a 100 µs CDP sampling profile that gives the inclusive time of named engine functions.

Every engine produced the same page counts.

| Fixture | Pages | Chromium | Firefox | WebKit |
| --- | ---: | ---: | ---: | ---: |
| rows-500 | 12 | 145 ms (52%) | 192 ms (63%) | 159 ms (54%) |
| rows-1000 | 23 | 334 ms (61%) | 242 ms (66%) | 429 ms (65%) |
| long-descriptions (60 rows, 150–1050 words) | 84 | 1244 ms (69%) | 826 ms (60%) | 2475 ms (68%) |
| long-terms (20 rows + 60-paragraph PTAC) | 11 | 216 ms (55%) | 275 ms (53%) | 370 ms (43%) |
| keep-with-next (300 rows, groups of 3) | 7 | 137 ms (59%) | 217 ms (67%) | 282 ms (63%) |
| n-up-2 (300 rows) | 7 | 169 ms (58%) | 123 ms (66%) | 325 ms (64%) |

Each cell gives the median format time, then in brackets the share of the instrumented run spent inside layout-reading calls.

Chromium inclusive time per path, as a share of `formatBatch` samples:

| Fixture | Top cost |
| --- | --- |
| rows-500 / rows-1000 | `renderRows` 39–43%; `measureSections` 19%; `applyNUpGeometry` 12–15% at `nUp=1` (mostly `removeAttribute`); deferred dummy fill 8–11% |
| long-descriptions | `fragmentMeasuredRow` 57% (`fits()` 39%); deferred dummy fill 22%; 8,118 `getBoundingClientRect` calls |
| long-terms | `fragmentMeasuredRow` 74% (`fits()` 50%) |
| keep-with-next | `shouldMoveKeepWithNextGroup` probe 55% |
| n-up-2 | `applyNUpGeometry` 42% (`measureLogicalPage` validation 9%) |

**Findings.**
1. Layout reads dominate in every engine. Arithmetic helpers do not appear among the top self-time items. This confirms D1 and points to measuring less often, not computing faster.
2. Measured fragmentation is the most expensive path, and WebKit is the slowest engine on it (2.5 s for 84 pages). ENG-04 targets the `fits()` binary search.
3. There are two cheap, low-risk savings: N-up marker cleanup even when `nUp=1` (ENG-06) and per-insertion dummy measurement (ENG-07).
4. Ordinary row documents already finish 1000 rows in about 0.25–0.45 s, so the arithmetic fast path is working.

**Limits.**
- Each figure comes from one Windows machine with 3 runs; wall times varied by about ±30% between runs.
- The instrumented and profiled runs carry their own overhead. Use their numbers as shares, not absolute times.
- `getComputedStyle` timing excludes the later style resolution when properties are read.
- The fixtures are synthetic, and the profile does not cover column flow, PADDT, images or real ERP templates.
- Small `offsetHeight` reads in `measureHeight` averaged 0.05–0.09 ms each in the row fixtures. That may mean layout is invalidated between batched reads; this has not been investigated.

### 4.3 ENG-06 result (2026-12-08)

**Change.** `applyNUpGeometry` now finds nodes with one attribute selector over the 16 imposition markers and clears only those nodes plus the output root. It no longer calls `removeAttribute` 16 times on every output node. The marker list is still the single source of both the selector and the attribute names.

**Behaviour.** A new unit test checks that stale markers on nested nodes are cleared and that unrelated `data-pf-*` attributes (`data-pf-source-row`, `data-pf-keep-together`) are kept. It passes before and after the change. In a direct comparison on the same output, both the old and new loops leave zero markers behind.

**Evidence.**
- `tests/n-up-geometry.test.js`: 9/9 pass.
- n-up, core-pagination and font-readiness e2e in Chromium, Firefox and WebKit: 31 passed, 0 failed, 2 skipped by the spec.
- Profiler page counts are unchanged.
- Full Vitest: no new failures. The two extra failures were 5 s timeouts under full-suite load and passed 33/33 in isolation.

**Gain.** Measured on the same formatted 1000-row output (7,249 nodes), median of 15 runs:

| Engine | Old loop | New loop |
| --- | ---: | ---: |
| Chromium | 10.7 ms | 1.2 ms |
| Firefox | 19 ms | 2 ms |
| WebKit | 21 ms | 1 ms |

In the Chromium CPU profile, `applyNUpGeometry` fell from 20.7 to 0.7 ms (rows-500) and from 25.5 to 1.2 ms (rows-1000). This is roughly 5–10% of a 1000-row format.

**Limits.** Wall-time medians of whole formats vary too much between runs to show the gain on their own, so the claim rests on the direct loop comparison above. The n-up imposition path for `nUp>1` was not changed beyond this reset step.

### 4.4 ENG-07 result (2026-12-08)

**Change.** `appendMeasuredDummyRows` (`dummy.js`) still measures the first clone to find the row increment and the row count. It then inserts the remaining clones together and measures once. It keeps the batch only when the batch stays within the budget and adds the expected height (row count × increment) to within half an increment. Otherwise it removes the batch and runs the previous per-row loop. That loop measures after each clone and stops at a clone that adds no height or overflows. For uniform rows the fill takes 3 measurements instead of one per row plus one.

**Assumption.** Clones of one dummy template are not styled by their position, for example through `:nth-child`. If such styling makes one clone add no height and another clone add extra height, so that the total still matches, the batch is kept even though the per-row loop would have stopped earlier.

**Behaviour evidence.**
- `tests/dummy-fill.test.js` keeps the pre-ENG-07 loop as a reference. It requires the same height, the same node order and no more than one extra measurement across 10 layout shapes: uniform rows, a full budget, sub-pixel rows that fit or overflow, a zero-height clone, a taller clone, a shrinking clone, a single row, a too-tall first row and a zero-height first row. Before the change, its measurement-count test failed with 21 calls against the expected 3.
- Old and new bundles formatted the 23 `index*.html` demos and 7 synthetic documents (default, fractional, custom and footer-spacer dummies, a special footer row, 500 rows and long descriptions) in Chromium, Firefox and WebKit. All 84 outputs are byte-identical; 73 of them contain dummy rows. The debug log panel was excluded because it holds wall-clock timestamps. A control run of the old bundle against itself confirmed that the panel was the only difference.
- Tests: unit `pagination-dummy` + `dummy-fill` 18/18. The 11 engine e2e specs had 199 passed, 4 skipped and 25 failed, and all 25 also fail with the old bundle: 13 are the known baseline and 12 are `erp-business-scenarios` sample-picker cases. Full Vitest showed no new failures; the variable ones are 5 s timeouts.

**Gain.** Layout reads (`getBoundingClientRect`) on long-descriptions fell from 8,118 to 6,931. Chromium CPU time in the fill fell from 256 to 35 ms on long-descriptions and from 14 to 3 ms on long-terms. A paired run alternated the old and new bundle 7 times per engine on long-descriptions. Median format time:

| Engine | Old | New |
| --- | ---: | ---: |
| Chromium | 532 ms | 473 ms |
| Firefox | 704 ms | 577 ms |
| WebKit | 3425 ms | 1990 ms |

Ordinary row documents gain little, because their pages leave room for only one or two filler rows.

**Limits.** All timings come from one Windows machine. The debug panel content itself was not compared.

### 4.5 ENG-04 result (2026-12-08)

The design and its probe are in [PAGINATION_ENG04_SPLIT_DESIGN_2026-12-08.md](PAGINATION_ENG04_SPLIT_DESIGN_2026-12-08.md); section 7 there holds the full implementation evidence.

**Change.** `formatter/split-search.js` replaces the per-cell binary search in `fragment-row.js`. Each split cell first checks whether its whole remaining window fits. If it does not, the cut is estimated from that layout's line positions and confirmed by real `fits()` checks next to the estimate. In every other case the search falls back to the unchanged binary search.

**Behaviour evidence.**
- A seeded test compares the new search with the old binary search over 20,000 random cases: identical final cuts.
- Old and new bundles produced byte-identical output for 102 runs: 21 demos plus 13 synthetic documents (including CJK, RTL, rowspan and dummy fill), in three engines.
- Engine e2e and full Vitest show no new failures.

**Gain.** On long-descriptions, layout reads fell from about 6,900 to about 2,900. Paired median format time:

| Engine | Old | New |
| --- | ---: | ---: |
| Chromium | 472 ms | 327 ms |
| Firefox | 616 ms | 533 ms |
| WebKit | 1,656 ms | 885 ms |

On long-terms, profiler medians fell from 133 to 68 ms (Chromium), 164 to 94 ms (Firefox) and 323 to 157 ms (WebKit).

**Limits.**
- The search assumes that adding content never makes a fragment fit again (monotone `fits`).
- For the results on the repository's business documents, see section 4.6.

### 4.6 Real-document validation (2026-12-08)

This section checks the ENG work on the repository's own business documents. It is **not** ENG-03: ENG-03 is the prediction-versus-layout harness and is still Proposed.

**Method.** `scripts/compare-bundles.mjs` formats each document twice, once with an old bundle and once with the new one, in Chromium, Firefox and WebKit. It then compares the formatted HTML byte for byte, leaving out the debug panel.
- The corpus holds 106 documents:
  - 27 root demos (demo001, demo002, the delivery order, the subtotal test and index001–021);
  - 64 gallery business documents (invoices, statements, receipts, pick lists and school invoices);
  - 15 synthetic documents from `scripts/pagination-fixtures.mjs`: the 6 profile fixtures plus edge cases for filler, CJK, RTL, paragraph cells and rowspan.
- A control run compared one bundle with itself in Chromium: 106 of 106 were identical. Once the debug panel is left out, no document changes from one load to the next.

**Output.**

| Comparison | Runs (documents × engines) | Identical | Different |
| --- | ---: | ---: | ---: |
| ENG-04 only (main `0aaabb6` → ENG-04) | 318 | 318 | 0 |
| All work of this date (`a68259e`, before ENG-01 → ENG-04) | 318 | 318 | 0 |

The system stopped the second run for low memory after 317 runs. The missing run, WebKit `index021.html`, had already been compared on its own: identical.

**Speed (ENG-04 only).** The run measured one sample per document and bundle, one document at a time. It timed each format with the engine's own `__printFormProcessing` flag.

| Engine | 7 documents that split rows | Documents that do not split rows |
| --- | ---: | ---: |
| Chromium | 1,194 → 895 ms (−25%) | 2,445 → 2,392 ms (83 documents) |
| Firefox | 1,274 → 1,100 ms (−14%) | 4,328 → 4,498 ms (84 documents) |
| WebKit | 1,616 → 1,090 ms (−33%) | 8,002 → 7,927 ms (83 documents) |

- The documents that split rows are demo001, demo002 and index013, 014, 017, 019 and 020.
- The other documents never split a row, so ENG-04 leaves their work almost unchanged. Their differences (−2% to +4%) are within the noise of a single sample.

**Existing problem found (fixed locally, 2026-12-18).** `index021.html` (a delivery note) failed to paginate in Chromium and WebKit ("1 print form(s) failed to paginate"). It failed with every bundle tested, including `a68259e` from before this work. Firefox paginated it into 2 pages. After the fix it gives 2 pages in Chromium, Firefox and WebKit.

*Root cause:*
- On the last page, dummy-row fill leaves a 1.375px gap, so `finalizePageHeight` inserts the page's custom spacer at that height.
- The spacer cannot shrink below 5px. The page CSS `td { padding: 2px }` plus a 1px border sets its minimum.
- So the page grows to 1053.625px, over its 1050px height, and the strict height check added in `adc5f46` throws.
- In Firefox the gap is 14.333px, so the spacer fits.

*Fix (`finalizePageHeight`, `formatter/pages.js`):* after inserting the spacer the page is measured again. If the page fitted before the spacer and no longer fits after it, the spacer is removed and the small gap stays. A page that already overflowed before the spacer still throws as before. I chose "no spacer" over a plain `div` fallback because it is the smaller change, and the gap is smaller than the spacer's own minimum height. A `div` fallback would add a second filler that differs from the author's template.

*Evidence:*
- `e2e/dummy-spacer-fit.spec.js` builds a 100px page whose dummy fill leaves a gap of about 1.4px, with a custom spacer of `min-height:5px`. Without the fix the small-gap test throws `RangeError` in Chromium, Firefox and WebKit (3 of 3 fail). With the fix all 6 tests (2 per engine) pass. The second test checks that a larger gap still gets its spacer.
- `scripts/compare-bundles.mjs` against the bundle before the fix: all 106 documents in three engines (318 runs, `--concurrency=2`): 316 byte-identical, 2 different. The two differences are `index021.html` in Chromium and WebKit, which went from a failed format (0 pages) to 2 pages. In Firefox `index021.html` is identical (2 pages).
- Earlier proof still holds: the spacer renders 5px for requested heights of 0.5, 1.375 and 3px in all three engines, and `.dummy_spacer td { padding: 0 }` on a copy of the page also made all three engines paginate it.

**Limits.**
- The gallery documents are designed samples with fictional data, not production ERP output.
- There is one timing sample per document. Paired timing lives in section 4.5.
- Re-run after any engine change: `node scripts/compare-bundles.mjs --baseline=<old dist/printform.js>`. It exits with code 1 if any document differs. Lower `--concurrency` when memory is short.

---

## 5. Evidence limits

- Sections 1–3 come from reading the code. Section 4 records the browser and test evidence for each completed ENG task.
- The hot-spot ranking in section 1 is now backed by ENG-02's synthetic-fixture profile (section 4.2). Real ERP templates may rank differently.
- ENG-01 was reproduced in three engines before it was fixed (section 4.1).

**Last updated:** 2026-12-08
