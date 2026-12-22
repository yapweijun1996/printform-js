# Code Structure: Pagination Pipeline

This file describes the end-to-end pagination flow.

---

## 1) Entry and auto-init

- Entry: `src/printform.js`
- Auto-runs after `load` (with a small delay; longer on mobile)
- Exposes `PrintForm.formatAll()` and `PrintForm.format()`

---

## 2) Config resolution

`getPrintformConfig(formEl, overrides)` merges:

```
DEFAULT_CONFIG
  < legacy globals (window.*)
  < data-* attributes
  < overrides (JS API)
```

If `data-papersize-width/height` are not supplied, it resolves
`data-paper-size` + `data-dpi` + `data-orientation` to pixels.

---

## 3) Section collection

`collectSections()` finds:
- `.pheader`
- `.pdocinfo`..`.pdocinfo005`
- `.prowheader`
- `.pfooter`..`.pfooter005`
- `.pfooter_logo`, `.pfooter_pagenum`
- rows: `.prowitem`, `.ptac-rowitem`, `.paddt-rowitem`

PTAC/PADDT tables (`.ptac`, `.paddt`) are expanded into row segments first.

---

## 4) Height measurement

`measureSections()` measures section heights using `getBoundingClientRect`
with mobile-safe normalization.

---

## 5) Rendering and pagination

`renderRows()`:
- starts a logical page
- appends rows one by one
- checks height against the per-page limit
- creates new pages on overflow or `tb_page_break_before`

Row header repeat logic respects:
- global flags (`data-repeat-rowheader`)
- per-row overrides (`without_prowheader`, `tb_without_rowheader`)
- PTAC/PADDT-specific toggles

Measurement points (current code):
- row heights are read once before the loop; a row is appended without re-measuring when it fits with a 50px margin, otherwise the page is re-measured
- oversized rows are pre-fragmented (`measured-rows.js` -> `fragment-row.js` -> `split-search.js`). Each split cell first tries its whole remaining window. If that fails, the cut is estimated from that layout's line positions and confirmed by a few real-layout checks, with binary search as the fallback.
- keep-with-next, `data-pf-split-row`, two-column flow, final footers, dummy fill and n-up validation each measure and roll back on failure

Every verdict comes from real browser layout. See the
[engine research](../PAGINATION_ENGINE_RESEARCH_2026-12-08.md) for cost, Rust WASM and pretext findings.

---

## 6) Finalization

`finalizeDocument()`:
- inserts dummy rows and footer spacers
- applies repeating footers
- updates logical/physical page numbers
- sets final page heights without forcing `min-height`

Order of the last steps in `PrintFormFormatter.format()`: page totals, then per-page amounts (`carry-forward.js`, only when the form has amount lines), then deferred filler rows, then page heights. Amounts are filled before the filler so that a hidden line's space is refilled; on such a page the filler goes above a `prowitem_footer` sign-off.

Output:
- original `.printform` is removed
- new `.printform_formatter_processed` container is inserted
- each page is `.printform_page` inside `.physical_page_wrapper`

---

## 7) PADDT flow

If PADDT rows exist:
- they render after all main pages and footers
- PADDT pages only include logo + page number footers
- PADDT-specific docinfo flags are applied

---

## 8) Studio v2 candidate and transaction flow

Studio v2 keeps pagination ownership in the engine. A design request follows this
bounded path:

```text
single-HTML project
  -> ProjectModel / CommandBus
  -> semantic operations
  -> uncommitted candidate
  -> visible sandbox render + RenderReport
  -> transaction approval + candidate hash
  -> atomic CAS commit
  -> revision / audit / Evidence Pack / export readiness
```

`preview_changes` creates the candidate and render provenance. Public
`apply_changes` accepts only an approved transaction with the expected revision
and candidate hash; it does not provide a direct `operations[]` write path.
`ui/agent-panel-runtime.js` may orchestrate the current embedded auto-apply
workflow, and it uses the same transaction gate. Review repairs now consult the
shared preview-first/auto-eligibility decision; the domain scope guard rejects
out-of-scope or ambiguous operations. Full PROD-01/02/03 acceptance remains open.
See the
[production plan](../STUDIO_V2_PRODUCTION_PLAN.md); preview DOM remains derived output.

