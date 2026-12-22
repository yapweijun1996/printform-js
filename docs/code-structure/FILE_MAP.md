# Code Structure: File Map

This file explains the main directories and their responsibilities.

---

## Source code (`src/`)

Tags: `[pure]` = no DOM API; `[DOM]` = reads layout or mutates DOM; `[mixed]` = pure helpers next to DOM work. Pure candidates and measurement points: [engine research](../PAGINATION_ENGINE_RESEARCH_2026-12-08.md).

```
src/
├── printform.js             # [DOM] Public API + auto-init (load event + 50/150ms delay)
├── vite-entry.js            # Vite entry (bundling)
├── document-runtime-entry.js # Installs the document-core runtime on window
├── version.js               # Engine SemVer constant
└── printform/
    ├── config.js            # [mixed] Config descriptors + merge (defaults < globals < data-* < overrides)
    ├── paper-sizes.js       # [pure] Nominal paper presets (mm)
    ├── helpers.js           # [mixed] Parsing, mm->px, normalizeHeight [pure]; page-number text [DOM]
    ├── dom.js               # [DOM] measureHeight/measureHeightRaw, clones, dummy/spacer steps
    ├── dummy.js             # [DOM] Dummy row templates + measured dummy fill
    ├── text.js              # [pure] Row selector + readability word ceiling
    ├── text-ranges.js       # [DOM] Grapheme boundaries (Intl.Segmenter) -> DOM Range points, range clone, atomic detection
    ├── debug.js             # [DOM] Debug session + panel
    ├── formatter.js         # Formatter export
    └── formatter/
        ├── PrintFormFormatter.js        # Orchestrator: clone -> collect -> measure -> render -> finalize -> n-up
        ├── sections.js                  # [DOM] Collect + measure header/docinfo/rows/footers
        ├── row-types.js                 # Row type detection (PTAC/PADDT/subtotal/footer)
        ├── row-header-policy.js         # Row-header repeat policy + max repeating header height
        ├── segments-ptac.js             # PTAC registration only
        ├── segments-paddt.js            # PADDT registration only
        ├── carry-forward.js             # [DOM] Opt-in page subtotal and brought/carried forward amounts
        ├── column-flow.js               # [DOM] Two-column terms
        ├── measured-rows.js             # [mixed] continuationBudget + pre-fragment oversized rows
        ├── fragment-row.js              # [DOM] Measured row fragmentation (cut search with fits())
        ├── split-search.js              # [mixed] ENG-04 cut search [pure]; line-geometry estimate [DOM]
        ├── fragment-table.js            # [mixed] Table grid window, rowspan/colspan occupancy, column widths
        ├── pagination-context.js        # [mixed] Page limit, repeating height, measureContentHeight
        ├── pagination-render.js         # Attaches renderRows/renderEmptyDocument
        ├── pagination-render-rows.js    # [DOM] Main row loop: fast path, overflow, page breaks
        ├── pagination-render-special.js # [DOM] Subtotal/footer row combos
        ├── pagination-fit.js            # [pure] 1/60px fit tolerance
        ├── pagination-keep-next.js      # [DOM] Keep-with-next probe + rollback
        ├── pagination-split-remainder.js # [DOM] Opt-in data-pf-split-row remainder split
        ├── column-flow.js               # [DOM] data-pf-columns="2" PTAC lane packing
        ├── pagination-spacing.js        # [DOM] prepareNextPage + deferred dummy/spacer fill
        ├── pagination-dummy.js          # [DOM] Footer dummy rows
        ├── pagination-finalize.js       # [mixed] heightPerPage/footerState [pure]; final footers [DOM]
        ├── pages.js                     # [DOM] Logical page + physical wrapper containers, final page height
        ├── page-chrome.js               # [DOM] Append each section once per page
        ├── rendering.js                 # [DOM] First-page/repeating sections, footers, page numbers
        └── n-up-geometry.js             # [mixed] gridFor [pure]; imposition + validation [DOM]
```

---

## Scripts (`scripts/`)

- `run-vite.js`: start Vite dev server / build / preview
- `generate-config-docs.js`: generate docs from config descriptors
- `postbuild-generate-preview.js`: copy demo HTML + README to `dist/`
- `profile-pagination.mjs`: ENG-02 three-engine pagination profile (wall time, layout-read counters, Chromium CPU profile) of `dist/printform.js`
- `compare-bundles.mjs`: proves an engine change keeps output. It formats synthetic fixtures, root demos and gallery documents with a baseline bundle and `dist/printform.js` in three engines, compares the HTML byte for byte and records per-document format time. It also offers paired timing (`--time`) and a self-control mode (`--control`).
- `pagination-fixtures.mjs`: shared synthetic documents for both scripts. It holds the profile fixtures plus edge cases for filler, CJK, RTL, paragraph cells and rowspan.

---

## Docs (`docs/`)

- `CONFIGURATION.md`: auto-generated config reference
- `USAGE_GUIDE.md` / `USAGE_GUIDE.zh-CN.md`: usage rules and pitfalls
- `LOGIC_DIAGRAM.md` / `LOGIC_DIAGRAM.zh-CN.md`: flowchart
- `AUTO_DOC_GENERATION_GUIDE.md`, `MAINTAINING_DOCS.md`: doc maintenance
- `PAGINATION_ENGINE_RESEARCH_2026-12-08.md`: engine measurement points, Rust WASM assessment, pretext lessons, proposed ENG tasks
- `PAGINATION_ENG04_SPLIT_DESIGN_2026-12-08.md`: ENG-04 geometry-guided row split design, probe and implementation evidence
- `STUDIO_V2_INDEX.zh-CN.md`: authoritative v2 documentation entry and maturity matrix
- `STUDIO_V2_PRODUCT_STRATEGY.zh-CN.md`: ERP-engineer product positioning and metrics
- `STUDIO_V2_TRUST_AND_AGENT_MODEL.zh-CN.md`: Current Pilot limits, Agent Contract 4.0.0 and E14 UX trust constraints
- `STUDIO_V2_ENGINEERING_ROADMAP.zh-CN.md`: P0–P3 implementation sequence and exit criteria
- `STUDIO_DESIGN.zh-CN.md`: frozen Studio v1 design history
- `ERP_INTEGRATION.zh-CN.md`: data-binding placeholder syntax + backend integration guide

---

## Demos / fixtures

- `index.html`: primary demo
- `index001.html`..`index021.html`: scenario variants
- `tests/`: unit test suite (vitest)

---

## Studio (`studio/`)

Frozen zero-dependency v1 visual tool for building/tuning templates — no bundler, no build step, opened directly as a static HTML file (see [STUDIO_DESIGN.zh-CN.md](../STUDIO_DESIGN.zh-CN.md)).

```
studio/
├── index.html                        # App shell
├── studio.js                         # Config panel, block editor, data binding, A/B compare
├── studio.css
├── bridge.js                         # Injected into preview iframes: console/metrics relay + block click handling
├── mustache-lite.js                  # Zero-dependency {{ }} template renderer (also inlined into data-bound exports)
├── templates.json                    # Built-in template picker entries
└── sample-templates/
    └── invoice-databound.html        # Example template demonstrating {{field}} / {{#items}}...{{/items}}
```

---

## Studio v2 (`studio-v2/`)

The intended production single-HTML editor, currently at Production Pilot maturity. The legacy `studio/` remains independent; see the [v2 documentation index](../STUDIO_V2_INDEX.zh-CN.md).

```
studio-v2/
├── index.html                  # PWA shell
├── core/                       # Protocol, binding, validation, runtime, history, command bus
├── adapters/                   # WebMCP and browser command gateway
├── ui/                         # Editors, preview sandbox, files and draft recovery
├── server/                     # Bounded SQLite durable transaction service (E13-SERVER)
├── samples/                    # Invoice, purchase order and progress claim pilots
├── styles/                     # Studio UI styles, each kept below 300 lines
├── sw.js                       # Offline shell and confirmed-update flow
└── AGENT_SETUP.md              # CDP, Codex, Claude Code and Chrome DevTools MCP setup
```

Current AI Designer entry points include `ui/agent-panel-view.js` (panel
structure), `ui/agent-panel.js` (state/render binding), `ui/agent-panel-runtime.js`
(streaming and auto-apply orchestration) and `ui/agent-settings-modal.js`
(provider/vault settings). E14's visual foundation and resizable rail are Current;
domain scope/apply-policy/readiness and privacy gates are Current, while full
selection coverage, card-history semantics and combined acceptance remain Partial.
The [production plan](../STUDIO_V2_PRODUCTION_PLAN.md) owns closure criteria;
no second transaction or rendering path is proposed.

- `mcp/`: first-party stdio MCP bridge using a CDP origin allowlist.
- `src/document-runtime-entry.js`: standalone document runtime bundle entry.
- `scripts/build-site.mjs`: creates the dedicated Pages artifact in `site-dist/`.
- `scripts/validate-printform-v2.mjs`: machine-readable headless protocol validator.
- `e2e/studio-v2.spec.js`: Chromium, Firefox and WebKit contract, pagination, performance and offline tests.
