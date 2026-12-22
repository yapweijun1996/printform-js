# Codebase review and fixes — 2026-12-22

Scope: a follow-up to the [2026-12-18 review](CODEBASE_REVIEW_2026-12-18.md) covering the pagination engine, Studio v3 and coding-runner security, dependencies and maintainability. Fixes are on branch `fix/review-20261222`; they are not merged to `main` or deployed.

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
| Chromium, Studio and Gallery specs | Two specs fail before and after (`studio-v3-mobile-shell` 320x568, `studio-v3-upgrade` line 100). The others passed across batched runs; no single full run. These batches ran before the last first-row break fix; after it only the engine specs and OBS-05 were rerun |
| Firefox, WebKit, real devices, deployed site | Not run |

## Open items

1. **Studio release review:** `npm run check:studio-v3-agent` fails with 11 stale dispositions (source-workspace tools and knowledge) because `preview.js` and `index.html` changed. It needs the owner's approval. The site build only warns.
2. Maintainability, not started: about 43 source files would exceed 300 lines at a 120-column format (`studio-v3/agent-registry.js` has a 1,963-character line); `CODE_STRUCTURE.md` and `DESIGN.md` still describe retired `studio/` and `studio-v2/`.
3. `CHANGELOG.md` and `TASK.md` are at the 300-line limit; the changelog needs a split.
