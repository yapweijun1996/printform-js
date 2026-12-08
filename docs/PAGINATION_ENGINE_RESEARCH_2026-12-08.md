# Pagination Engine Research (2026-12-08)

> Read-only review of the `src/printform` pagination engine: what a Rust WASM port could take over, and what to learn from [chenglou/pretext](https://github.com/chenglou/pretext). This file owns the findings, decisions and proposed ENG tasks; [TASK.md](../TASK.md) links here.

Status: ENG-01 is **done locally** (see section 4.1). ENG-02..05 remain **Proposed** and have no implementation or test evidence.

---

## 1. Where the engine spends work

Every pagination decision is made by the browser's real layout. The engine appends a clone, measures it, and keeps or rolls back the clone. These are the main measurement points:

| Point | File | Behaviour |
| --- | --- | --- |
| Section and row heights | `formatter/sections.js`, `formatter/pagination-render-rows.js` | Row heights are read in one batch before the loop (`rowHeightCache`). This avoids reads interleaved with appends. |
| Arithmetic fast path | `formatter/pagination-render-rows.js` | A row is appended without re-measuring when `current + rowHeight + 50px <= limit`. Otherwise the page is re-measured. |
| Measured row fragmentation | `formatter/fragment-row.js` | Binary search over content boundaries. Each step replaces fragment content and calls `fits()`. `fits()` reads `getBoundingClientRect`, walks the cells, and calls `Range.getClientRects` for each text node. |
| Content boundaries | `text-ranges.js` | `Intl.Segmenter` graphemes mapped back to DOM Range points; `getComputedStyle` decides which content is atomic. |
| Keep-with-next probe | `formatter/pagination-keep-next.js` | Clones the group into the current or a hidden next page, measures it, then rolls back. |
| Two-column flow | `formatter/column-flow.js` | Greedy lane packing plus a balance search. Every trial is measured. |
| Final footers and filler | `formatter/pagination-finalize.js`, `formatter/pagination-spacing.js`, `dummy.js` | Final footers are measured at output width. Dummy rows and spacers are added one at a time and re-measured. |
| N-up imposition | `formatter/n-up-geometry.js` | Validates every logical page's child and text rects, then checks the imposed sheet geometry. |

Root constraint: CSS layout (fonts, tables, borders, margins, line wrapping) is only known after the browser lays out the content. The cost of these points is layout and reflow, not JavaScript arithmetic. This is inferred from the code structure; no performance profile exists yet (see ENG-02).

---

## 2. Rust WASM assessment

**Decision D1:** do not port the engine, or parts of it, to Rust WASM now. Revisit only if an ENG-02 profile shows that pure computation, not layout, is a significant share of format time.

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

`dom.js` measurement, `fits()` and the binary search in `fragment-row.js`, Range cloning in `text-ranges.js`, the keep-with-next probe, column-flow packing, dummy-row and spacer fill, page and chrome cloning, page-number writes, and n-up style application and validation.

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
| ENG-02 | Measurement profile | Record performance traces for long fixtures (for example 500/1000 rows, long PTAC, keep-with-next, N-up). Attribute format time to `fits()`, `measureHeightRaw`, probes, filler and n-up validation. | None | Proposed |
| ENG-03 | Prediction-versus-layout harness | For a fixture corpus, record arithmetic predictions (fast path, continuation budget) next to real measured heights per engine. Report the spread and any engine-specific quirks. | ENG-02 | Proposed |
| ENG-04 | Line-rect split design | Design note only: read line rects of a laid-out row once, pick the cut arithmetically, and verify the final fragment with real layout. Must define behaviour for tables, atomic content and RTL text. No code until reviewed. | ENG-02, ENG-03 | Proposed |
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

---

## 5. Evidence limits

- The findings come from reading the code. No tests, builds or browser runs were done for this note.
- The hot-spot ranking in section 1 is a hypothesis until ENG-02 is done.
- ENG-01's risk is a code-level observation. A wrong page break has not been reproduced.

**Last updated:** 2026-12-08
