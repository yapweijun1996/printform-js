# Codebase review and fixes — 2026-12-22

Scope: a follow-up to the [2026-12-18 review](CODEBASE_REVIEW_2026-12-18.md) covering the pagination engine, Studio v3 and coding-runner security, dependencies and maintainability. Fixes were made on branch `fix/review-20261222` and merged to `main`.

## Engine defects (fixed)

Each was reproduced in headless Edge before the fix and rerun on the merged build.

| # | Defect | Result after the fix |
| --- | --- | --- |
| E1 | A form with no layout box (`display: none` on it or a parent) lost every row and was marked processed | **Behaviour change:** formatting now fails with an error and leaves the source DOM untouched. Show the form before formatting it |
| E2 | Canvas drawings were blank in paginated copies | Bitmaps are copied onto every authored clone (`src/printform/clone-content.js`). WebGL without `preserveDrawingBuffer` was not checked |
| E3 | A split ordered list restarted at 1 | The continuation keeps the numbering |
| E4 | An explicit break left the next table header on the previous page | The header moves with its row |
| E5 | With a non-repeating header, a row that fits the next page raised "cannot fit" | It moves to the next page. Splittable rows keep their previous fragment boundaries |
| E6 | An empty `tb_page_break_before` row was ignored | It breaks before the next real row |

Two first attempts were rejected during review. The E5 fix first moved splittable rows off page 1 whole. The E4/E6 fix first ignored an explicit break on the first body row, which turned a two-page Studio form into one page; the task brief caused it, and only `e2e/studio-v3-observation-comparison.spec.js` caught it.

## Security and dependencies

- Studio thumbnails are rebuilt from an element and attribute allowlist; `studio-v3/index.html` has a Content Security Policy. Its script nonce is static, so it does not stop an injection that knows the nonce.
- `npm audit` reports 0 vulnerabilities (vite 8.1.7, vitest 4.1.12, ws 8.23.4, parse5 8.1.1). The dependency upgrade alone left `dist/printform.js` byte-identical.
- Open: all GitHub Pages project sites share one origin, so another site on it can poison the Studio service-worker cache or read IndexedDB. Needs a separate origin.
- Open: coding-runner cleanup never matches volumes left by a crashed run (static reading only).
- Owner decision: Studio AI design edits apply automatically by design; the user reverses them with Undo/Redo. `AGENTS.md` still says "explicit candidate review and Apply".

## Verification (Windows, this branch)

| Check | Result |
| --- | --- |
| Vitest, three shards | 19 failures against 22 before the work. The only two names not in the earlier list are in `studio-v3-agent-knowledge-sync`, which failed as a whole file before; run alone it has one known CRLF failure |
| Chromium, engine specs and OBS-05 | 206 passed, 7 failed. The same 7 fail before the fixes (footer-flow 2, golden 3, pf057 2) |
| Chromium, Studio and Gallery specs, final build | 476 run in batches: 474 passed, 2 failed. Both fail before the fixes too (`studio-v3-mobile-shell` 320x568, `studio-v3-upgrade` line 100) |
| Firefox, WebKit, real devices, deployed site | Not run |

## Open items

1. **Studio release review:** done. The owner approved `no-impact` for the 11 stale dispositions on 2026-12-22 and `npm run check:studio-v3-agent` passes. Docker-sealed runner evaluations were not run; the records say so.
2. Maintainability, not started: about 43 source files would exceed 300 lines at a 120-column format (`studio-v3/agent-registry.js` has a 1,963-character line); `CODE_STRUCTURE.md` and `DESIGN.md` still describe retired `studio/` and `studio-v2/`.
3. `CHANGELOG.md` and `TASK.md` are at the 300-line limit; the changelog needs a split.
4. Follow-up the same day: eight of the nine long-failing Chromium specs were test-side faults and are fixed. The ninth (`golden-pagination` demo001) exposed blank space and a split sentence from 200-word terms chunks; long terms now fill the page remainder (demo001 8 to 6 pages; demo002, index013, index014 and index017 also lose pages, with identical text).

## Later the same day: purchase order layout and per-page amounts

- `demo002.html` was redesigned as a four-page purchase order with the sign-off as a `prowitem_footer` row.
- The engine gained opt-in page subtotal and brought / carried forward lines (`src/printform/formatter/carry-forward.js`). Labels come from the template; `data-amount-decimals` and `data-amount-locale` set the number format.
- The filler paragraphs in `demo002.html` were replaced with sample terms marked as demonstration only.
- Pushed and deployed at `e98a33b`; the live page showed subtotals 88,075.00 and 68,190.00.

| Check | Result |
| --- | --- |
| Chromium, full suite in 8 shards | 701 passed, 3 skipped. Shards 1 to 6 ran before the subtotal and locale edit, which only affects forms with amount lines |
| `carry-forward` spec, three browsers, final code | 30 passed |
| Vitest | The 17 files with failures were rerun on `main` and on the branch: no failure was new |
| Full Firefox and WebKit suites, real printer, ERP documents | Not run |

Open: the ERP must output `data-pf-amount` to use the amount lines; print one sample with long terms before upgrading its bundle.
