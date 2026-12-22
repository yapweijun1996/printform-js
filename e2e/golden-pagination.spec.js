import { expect, test } from "@playwright/test";

// Golden-master pagination fixtures (ROADMAP.md §2.1 "分页黄金样本") — a
// stricter, purpose-built safety net for the P2 pagination-engine rewrite
// (PaginationSession/PageContext/LayoutPlan), distinct from the lighter
// smoke checks in core-pagination.spec.js. Every number here was captured
// from the CURRENT renderer via a live browser (not guessed from source),
// so a red run means the page/row distribution genuinely changed — the
// P2 rewrite's explicit acceptance bar is "no regression against the old
// samples" (ROADMAP.md §2.1), and these are exactly the samples to diff
// against. If a future intentional layout change legitimately shifts these
// numbers, update the expected arrays in the same commit as the change and
// say why in the commit message — don't loosen the assertions to "greater
// than 0".
//
// Cross-engine caveat (learned the hard way — this file turned CI red for
// three commits): an exact row-per-page split is a font-metric-dependent
// quantity. It was captured on Chromium and asserted for all three engines,
// which Chromium and WebKit happened to satisfy but Firefox did not. Where a
// document sits near a page-boundary threshold, pin the exact split to the
// Chromium reference and assert engine-independent invariants (totals,
// placement) everywhere — see delivery_order_test below.

test("demo001 (45-row ERP sales invoice + PTAC): fixed page count, item rows on pages 1-2, PTAC terms on pages 3-7", async ({ page }) => {
  await page.goto("/demo001.html");
  const pages = page.locator(".printform_page");
  await expect(pages).toHaveCount(8, { timeout: 15_000 });
  const perPage = await pages.evaluateAll((nodes) => nodes.map((node) => ({
    prowitem: node.querySelectorAll(".prowitem_processed").length,
    ptac: node.querySelectorAll(".ptac-rowitem_processed").length
  })));
  expect(perPage.map((entry) => entry.prowitem)).toEqual([23, 22, 0, 0, 0, 0, 0, 0]);
  expect(perPage.map((entry) => entry.ptac)).toEqual([0, 0, 4, 3, 3, 3, 4, 0]);
  expect(perPage.reduce((sum, entry) => sum + entry.prowitem, 0)).toBe(45);
  expect(perPage.reduce((sum, entry) => sum + entry.ptac, 0)).toBe(17);
});

async function deliveryDistribution(page) {
  await page.goto("/delivery_order_test.html");
  const pages = page.locator(".printform_page");
  await expect(pages).toHaveCount(4, { timeout: 15_000 });
  const rowsPerPage = await pages.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll(".prowitem_processed").length));
  const ptacPerPage = await pages.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll(".ptac-rowitem_processed").length));
  const paddtPerPage = await pages.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll(".paddt-rowitem_processed").length));

  // Engine-independent invariants — these held identically on Chromium,
  // Firefox and WebKit when measured, and are what actually matters:
  // nothing is dropped, and each content type lands where the architecture
  // requires.
  expect(rowsPerPage.reduce((sum, count) => sum + count, 0)).toBe(48);
  expect(rowsPerPage[3]).toBe(0);
  // PTAC fragments are measured against the page, so a short block stays whole.
  expect(ptacPerPage).toEqual([1, 0, 0, 0]);
  // PADDT is architecturally required to start a fresh physical page after
  // ALL regular footers on every prior page — it must never share a page
  // with prowitem/ptac content or appear before the final footer.
  expect(paddtPerPage).toEqual([0, 0, 0, 1]);

  return rowsPerPage;
}
test('delivery order preserves all rows, PTAC and trailing PADDT content in every engine',async({page})=> {
  await deliveryDistribution(page);
});
test('delivery order exact Chromium font-metric split reference',async({page,browserName})=> {
  test.skip(browserName !== 'chromium','Exact page split is font-metric dependent; separate semantic invariants run in every engine');
  expect(await deliveryDistribution(page)).toEqual([18,21,9,0]);
});

test("index015 (2-up A5-on-A4): logical/physical page split stays 2-per-sheet with a partial final sheet", async ({ page }) => {
  await page.goto("/index015.html");
  const logicalPages = page.locator(".printform_page");
  await expect(logicalPages).toHaveCount(7, { timeout: 15_000 });
  const physicalWrappers = page.locator(".physical_page_wrapper");
  await expect(physicalWrappers).toHaveCount(4);
  const logicalPerPhysical = await physicalWrappers.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll(".printform_page").length));
  // n_up=2: every physical sheet carries 2 logical pages except the last,
  // which carries the odd one out.
  expect(logicalPerPhysical).toEqual([2, 2, 2, 1]);
  const rowsPerPage = await logicalPages.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll(".prowitem_processed").length));
  expect(rowsPerPage).toEqual([5, 5, 5, 1, 2, 2, 2]);
});
