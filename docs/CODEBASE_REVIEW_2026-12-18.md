# Codebase review — 2026-12-18

Scope: the pagination engine (`src/printform`), the Gallery index page, the test and release gates, and the link to the Rust `html-pdf` engine in the Pomelo-Stem-Rust repository. Each item says whether it was verified in this review or reported by a delegated run. Work that is not on `main` is marked as such.

Related notes: [engine research](PAGINATION_ENGINE_RESEARCH_2026-12-08.md) · [Studio v3](STUDIO_V3.md) · [task board](../TASK.md)

## 1. Summary

| Area | State |
| --- | --- |
| Pagination engine | Two defects fixed and on `main`. No known open defect. Its unit tests had no failures in the baseline run |
| Release gate | `npm run build:site` fails at a Studio v3 release review gate. Open |
| Test baseline | 25 Vitest failures in 15 files, none in the engine. Open |
| Gallery index | Redesign, six languages, light/dark/system theme and four palettes are on `main` (merge `7232737`). The PF-068 data defect is fixed |
| Rust PDF output | The link works end to end. 5 of 24 demos get extra PDF pages; causes found, fix designed, not built |

## 2. Bugs

### Fixed, on `main`

| # | Defect | Root cause | Fix | Evidence |
| --- | --- | --- | --- | --- |
| B1 | `index021` threw a page-height error | A custom dummy spacer had a CSS minimum height larger than the small gap it was asked to fill, so inserting it pushed a page that fitted over its height | `finalizePageHeight` (`src/printform/formatter/pages.js`) removes the spacer when a page that fitted before no longer fits after it. Commit `6994c33` | `e2e/dummy-spacer-fit.spec.js` (2 tests); `index021` gives 2 pages in Chromium and Firefox |
| B2 | Overrides passed to `formatAll()` during a pending format were dropped silently | The pending Promise is shared by design; the second caller's options were never read and nothing said so | A console warning; the shared-Promise contract is unchanged. Commit `e94790f` | `tests/font-readiness.test.js` (+1 test) |

### Open

| # | Defect | Root cause | Impact | Suggested action |
| --- | --- | --- | --- | --- |
| B3 | `npm run build:site` exits with an error, and GitHub Pages has not deployed since 2026-11-24 | The Studio v3 agent release review gate (`scripts/studio-v3-agent-review.mjs`) found 37 agent capability or guide changes since the last recorded baseline (`97a7d92`, 2026-11-20) with no owner disposition; `docs/studio-v3-agent-release/review.json` holds 0. The gate ran inside the site build, so every push to `main` failed the Pages workflow at `npm run build:site` and skipped the deploy (public Actions data: all six latest runs failed, 237 earlier successes). Not a code defect: the gate works as designed | The live site is older than `main`, including the Gallery redesign | **Mitigated** on branch `fix/pages-build-release-gate`: the site build now reports a pending review and continues. The gate still blocks with `npm run check:studio-v3-agent` or `STUDIO_V3_ENFORCE_RELEASE_REVIEW=1`. The 37 dispositions are still owed before Studio v3 is published as reviewed |
| B4 | 25 Vitest tests fail | Not investigated per test. All are in Studio v3, Gallery, coding-runner and serve-site | A red baseline hides new failures; every change must compare failure lists by hand | Triage in one pass: fix, or delete tests for retired code |
| B5 | Gallery card PF-068 shows `???` in Chinese | The Chinese strings in `gallery/manifest.json` (near line 1436) are literal question marks: the text was saved through an encoding that cannot hold Chinese. Predates the redesign | One card unreadable in Chinese | **Fixed** in `100325a`. The strings were already question marks when PF-068 was first added, so nothing could be recovered; the Chinese is a new translation and needs an owner read. No other entry had the same damage |
| B6 | Three Gallery offline e2e specs fail in Chromium | Not investigated. `gallery-filters` (precache reload), `gallery-masonry-offline`, `gallery-mobile-offline`. Same list before and after the redesign | The PWA offline path has no passing proof | Investigate together with the `pwa` unit failure in B4 |

### Checked, not a defect

`pagination-render-special.js` lines 49 and 93 compare with strict `>`. A reading of the code suggested an off-by-one. A reproduction showed the strict comparison is the safer behaviour. No change.

## 3. Root causes of the extra PDF pages

The paginated DOM was rendered by the Rust `html-pdf` engine: 19 of 24 root demos keep PrintForm's page count, 5 get more pages. The font (Arial against Noto Sans) was tested first and ruled out.

| Cause | Documents | Detail |
| --- | --- | --- |
| R1 Font metric rounding in `html-pdf` | index018, index019 | Ascent, descent and line gap are rounded up; Firefox on Windows rounds to nearest. index018: 1054.5 px against Firefox's 1052 px |
| R2 Firefox against Chromium | index018 | The same page is 2 px taller in Firefox (1052 against 1050 px) on lines that mix font sizes under a fixed line height. Not a defect of either engine |
| R3 Invisible overflow below the last page box | index019, delivery_order_test | A 0.5 px inline box, and an empty 18 px spacer, become an empty last page |
| R4 `display: grid` not implemented in `html-pdf` | demo002 | 22 PDF pages for 11 boxes |
| Not traced | index020 | The box is 19 px (1.8 %) too tall; the elements were not identified |

The common root: pages are decided twice, first by PrintForm in the browser and again by the PDF engine from overflow. R2 shows the two can never agree exactly. The design answer is a page-box mode in `html-pdf`: one `.printform_page` (or `.physical_page_wrapper` for N-up) box becomes exactly one PDF page. Design note: `docs/roadmap/html-pdf-page-box-mode.md` in Pomelo-Stem-Rust, local branch only.

Decision D1 of the engine research note stands: the pagination engine is not ported to Rust or WebAssembly.

## 4. Tasks

| Task | State |
| --- | --- |
| ENG-01, 02, 06, 07 | Done (research note 4.1 to 4.4) |
| ENG-04 line-rect split | Done locally (research note 4.5) |
| ENG-03 prediction harness, ENG-05 DOM-free core | Not started / deferred |
| Gallery index redesign, palettes, theme switch, six languages | Done, on `main`. Open: the 68 design titles and style names are English only in the four new languages; the four new UI translations were not read by a native speaker; the header wraps to two rows at 390 px |
| `html-pdf` page-box mode | Implemented on local branch `feat/html-pdf-page-box-mode` of Pomelo-Stem-Rust (not pushed, not merged). 23 of 24 demos give one PDF page per box; demo002 returns the new error because `display: grid` is not laid out. Four checks were not run (`wasm-render.mjs`, `abi-mutations.mjs`, `check-npm.mjs`, browser smoke test) |
| Font rounding measurement (R1) | Done. Changing `ceil` to `round` makes the existing Firefox oracle worse (layout 0.99 to 0.56, print words in place 0.97 to 0.75); the oracle was recorded on Firefox Nightly 163, apparently on macOS. Do not change globally; page-box mode absorbs the difference |
| Database-driven Studio | Seven owner decisions recorded (section 7); no architecture note yet |

## 5. Improvements

1. **Green baseline.** Resolve B3, B4 and B6 so that a failing test means a new problem.
2. **PDF regression corpus.** After page-box mode exists, render all root demos on every engine change and compare page counts. This is also what the Studio needs before an engine upgrade (decision 7 below).
3. **File size rule.** `README.md` has 304 lines; the repository rule is 300. `TASK.md` has 299 and takes no new groups: new work goes into a `docs/` note linked from its line 3.
4. **Debug panel in exported DOM.** With debug on, the log panel follows the page boxes. Any DOM handed to a PDF engine must be serialised with debug off; page-box mode will reject stray content.
5. **Templates that pin the page height.** `delivery_order_test` sets `.printform_page { height: 1050px }` and positions footers absolutely, which lets a spacer overflow unseen (R3). Worth a sentence in the template guidance.

## 6. UI, UX and layout — Gallery index

Before, at 1920 px wide: the hero and filters filled about half of the first screen before any document; the content column was narrow and not aligned with the header; search, filters, count and clear were spread over several rows; card text was cramped; the update error was prominent.

On `main` (reviewed from screenshots at 1920 px English, 390 px Chinese, 390 px Vietnamese, 1280 px Blueprint dark and the open appearance menu; test results reported by the delegated run): documents start about 215 px higher, one toolbar groups search, filters, clear and count, header and content share one measure, cards are about 300 px wide, the update status is a quiet dot with text. Gallery unit and Chromium e2e failure lists are the same before and after.

Added at the owner's request: a language menu (English, Chinese, Malay, Japanese, Korean, Vietnamese), a theme switch (system, light, dark) and four palettes (Paper & vermilion, Blueprint blue, Ledger green, Proof plum), saved in `printform_lang`, `printform_theme` and `printform_palette`. Colours use `light-dark()`, so a browser from about 2024 or later is needed.

Test lists reported for the merge: Gallery unit tests, the same 7 failures as before; Chromium e2e, the same 3; Firefox, 11 on `main` against 12 on the branch with the extra ones passing alone; WebKit, 19 against 18. The Firefox lists were not compared test by test. The site build stops at the Studio gate before the Gallery PWA step, so e2e ran without that last step; it was run separately on a copy and passed.

Still open: Gallery design titles in the four new languages; native review of the translations; a one-row header on phones.

## 7. Decisions

Made by the owner:

| # | Decision |
| --- | --- |
| 1 | Studio templates read data through fixed ERP interfaces; no SQL in templates |
| 2 | No JavaScript in templates; declarative rules only |
| 3 | One standard form plus a complete separate design per client |
| 4 | Draft, test, publish; every form has an id and a version, and a transaction records both |
| 5 | On reprint the user chooses the version |
| 6 | Templates are stored in the ERP's PostgreSQL |
| 7 | The engine version is recorded per template; a full regression runs before an engine upgrade |
| 8 | Page-box mode scales a box up to 2 % taller than the page, otherwise fails |
| 9 | Content outside every page box fails the render |
| 10 | Font rounding in `html-pdf` changes only after the existing oracles are measured |

Open, with a recommendation:

| # | Question | Recommendation | Why |
| --- | --- | --- | --- |
| D1 | Should published template versions be immutable and undeletable? | Yes | Decisions 4 and 5 depend on an old transaction finding its exact version |
| D2 | What prints when a client design is missing or fails? | Fall back to the standard form, with a visible notice | A document must always print |
| D3 | Keep the Studio v3 release review gate in `build:site`? | Move it out of the site build into its own check | One Pilot gate should not block the Gallery and engine deploy |
| D4 | Fix or delete the 25 failing tests? | Triage once, delete tests of retired code | See B4 |
| D5 | Translate the 68 Gallery document titles into four more languages? | UI first, titles fall back to English | Large hand translation for small gain |
| D6 | Add `display: grid` to `html-pdf`? | Not now | Affects demo002 and a few Gallery documents; ERP forms are tables |

## 8. Not verified

- The GitHub Pages workflow result after the last push.
- Full Vitest after the two engine fixes (the 25-failure baseline is from before them; the engine's own tests were run).
- Firefox on macOS for R1.
- WebKit for `index021` and the 318-run bundle comparison were reported by a delegated run, not rerun here.
