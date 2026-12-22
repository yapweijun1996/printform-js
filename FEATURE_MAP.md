# Feature map

Feature to markup, code and test. Code paths are under `src/printform/` (`formatter/` omitted). Test names are `e2e/<name>.spec.js`. Settings and defaults are in the [configuration reference](docs/CONFIGURATION.md).

## Pagination engine

| Feature | Markup or setting | Code | Tests |
| --- | --- | --- | --- |
| Page sections and repeat flags | `.pheader`, `.pdocinfo`–`005`, `.prowheader`, `.prowitem`, `.pfooter`–`005`, `.pfooter_logo`, `.pfooter_pagenum`, `data-repeat-*` | `sections.js`, `pagination-finalize.js` | `core-pagination`, `golden-pagination` |
| Row headers and several tables | `data-repeat-rowheader`, `data-pf-table-id`, `without_prowheader` | `row-header-policy.js`, `row-types.js` | `active-table-pagination`, `renderer-integrity` |
| Subtotal and sign-off rows | `.prowitem_subtotal`, `.prowitem_footer` | `pagination-render-special.js` | `renderer-integrity`, `carry-forward` |
| Page subtotal, brought and carried forward | `data-pf-amount`, `data-pf-page-subtotal`, `data-pf-brought-forward`, `data-pf-carried-forward`, `data-pf-carry-value`, `data-amount-decimals`, `data-amount-locale` | `carry-forward.js` | `carry-forward` |
| Forced page break | `tb_page_break_before` | `pagination-render-rows.js` | `engine-rows`, `renderer-integrity` |
| Keep together, keep with next | `data-pf-keep-together`, `data-pf-keep-with-next` | `fragment-row.js`, `pagination-keep-next.js` | `footer-flow`, `payment-certificate` |
| Split a long row | `data-pf-split-row`, `data-pf-cell-policy` | `measured-rows.js`, `fragment-row.js`, `pagination-split-remainder.js` | `split-row-remainder`, `inline-fragmentation` |
| Long terms | `.ptac` | `segments-ptac.js`, `measured-rows.js` | `terms-remainder`, `complex-pagination` |
| Two-column terms | `data-pf-columns="2"` | `column-flow.js` | `column-flow`, `column-flow-continuation` |
| Attachment pages | `.paddt`, `data-repeat-paddt-*` | `segments-paddt.js`, `PrintFormFormatter.js` | `complex-pagination`, `golden-pagination` |
| Filler rows and spacers | `data-insert-*`, `template.custom-dummy-row-item-content` | `dummy.js`, `pagination-spacing.js`, `pages.js` | `dummy-spacer-fit` |
| Page numbers | `data-page-number`, `data-page-total`, physical variants | `rendering.js`, `../helpers.js` | `n-up-geometry`, `complex-pagination` |
| Paper size and N-up | `data-paper-size`, `data-orientation`, `data-dpi`, `data-n-up` | `paper-sizes.js`, `n-up-geometry.js` | `n-up-geometry`, `letter-legal-paper-matrix` |
| Web font readiness | automatic | `../printform.js` | `font-readiness` |
| JavaScript API | `PrintForm.format`, `PrintForm.formatAll` | `../printform.js` | `engine-budget` |

## Applications

| Area | Folder | Entry document |
| --- | --- | --- |
| Studio v3 designer and AI assistant | `studio-v3/` | [docs/STUDIO_V3.md](docs/STUDIO_V3.md) |
| Shared document contracts | `document-core/` | [docs/STUDIO_V3.md](docs/STUDIO_V3.md) |
| Gallery of sample designs | `gallery/` | [docs/GENERAL_BUSINESS_FORMS.zh-CN.md](docs/GENERAL_BUSINESS_FORMS.zh-CN.md) |
| Isolated source execution | `coding-runner/` | [AGENTS.md](AGENTS.md) |
| Site build and local preview | `scripts/build-site.mjs`, `scripts/serve-site.mjs` | [QUICK_START.md](QUICK_START.md) |

## Examples

- `demo002.html`: purchase order with amounts per page, sign-off at page bottom and two-column terms.
- `demo001.html`: invoice with long terms filling the page.
- `index*.html`: engine option examples.

## Not provided

- The engine does not print a grand total or calculate tax.
- Studio v3 and Gallery forms do not use the per-page amount lines yet.

Add a row here when a feature is added, and keep the test column pointing at a test that exercises it.
