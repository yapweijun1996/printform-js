# Context for coding agents

Read this first to find the right file quickly. It points to the owning documents instead of repeating them. Current code and test output outrank anything written here.

- Rules of work: [AGENTS.md](AGENTS.md)
- Feature to code to test lookup: [FEATURE_MAP.md](FEATURE_MAP.md)
- Task status: [TASK.md](TASK.md)

## What this is

PrintForm.js splits an HTML document into printable pages in the browser. It has no runtime dependencies. Around the engine are Studio v3 (form designer), a Gallery of sample designs and an isolated coding runner.

## State as of 2026-12-22

- `main` is pushed and deployed to GitHub Pages; the latest engine change is `e98a33b`.
- Newest engine feature: page subtotal and brought / carried forward amounts. It is opt-in and not wired into Studio v3 or the Gallery.
- `.ptac` terms longer than 200 words fill the page remainder (behaviour change, see [CHANGELOG.md](CHANGELOG.md)).
- [demo002.html](demo002.html) is the reference layout for a purchase order built only with engine features.

## Where to start, by task

| Task | Start with | Then |
| --- | --- | --- |
| Pagination behaviour | [FEATURE_MAP.md](FEATURE_MAP.md) | [pipeline](docs/code-structure/PIPELINE.md), [file map](docs/code-structure/FILE_MAP.md) |
| Form settings | [configuration reference](docs/CONFIGURATION.md) | `src/printform/config.js`; regenerate with `npm run docs` |
| Writing a form | [usage guide](docs/USAGE_GUIDE.md) | `demo002.html` |
| Studio v3 | [Studio v3](docs/STUDIO_V3.md) | [feature ledger](docs/STUDIO_V3_FEATURE_LEDGER.md) |
| Known defects and decisions | [review 2026-12-22](docs/CODEBASE_REVIEW_2026-12-22.md) | [review 2026-12-18](docs/CODEBASE_REVIEW_2026-12-18.md) |

## Decisions that shape the work

- ERP templates read business data through fixed interfaces and contain no SQL and no JavaScript, only declarative `data-*` rules. New template behaviour therefore belongs in the engine.
- Lay out with engine mechanisms (section classes, footer rows, filler rows), not absolute CSS positioning.
- Studio AI design edits apply automatically; the user reverses them with Undo / Redo.
- ERP-supplied financial values stay authoritative. The engine only adds the `data-pf-amount` values it is given and never prints a grand total.

## Engine facts that are easy to get wrong

- Pagination renames section classes (`pheader` becomes `pheader_processed`), so style inner elements.
- `.pfooter002` without repeat prints on the last page of the whole document, not the last item page. Use a `prowitem_footer` row for a sign-off after the items.
- Filler rows are added at the end of formatting. Anything that changes a line's height must happen before that step.

## Build and test

```bash
npm run build:assets && node scripts/build-site.mjs      # rebuild before browser tests
npx playwright test e2e/carry-forward.spec.js --workers=1
npx vitest run
npm run check:studio-v3-agent                            # release review gate
```

- GitHub Actions runs `npm ci` and `npm run build:site` on every push to `main`, then deploys. It does not run Playwright.
- Engine changes also need the Studio specs; one has caught a page-break regression that engine specs missed.
- On a low-memory machine run the full Chromium suite as `--shard=1/8` to `8/8`.
- After dependency changes on Windows, check the lock file with `npx npm@11 ci --os=linux --cpu=x64 --libc=glibc --ignore-scripts`.

## Known limits

- About 22 Vitest cases fail on Windows only (symlinks, Docker, line endings). Compare failure lists against `main`, not counts.
- Full Firefox and WebKit suites and real printers have not been run since the latest engine changes.
- WebKit on Windows fails `pf057-placemat.spec.js` on `file://` with an internal error.

## Keeping this file current

Update "State as of" and "Known limits" when a change is delivered. Keep it under 120 lines; move detail to the owning document.
