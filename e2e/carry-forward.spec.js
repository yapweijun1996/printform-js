import { expect, test } from "@playwright/test";
import path from "node:path";

const BROUGHT = '<div data-pf-brought-forward style="height:20px">Brought <b data-pf-carry-value></b></div>';
const CARRIED = '<div data-pf-carried-forward style="height:20px">Carried <b data-pf-carry-value></b></div>';
const SUBTOTAL = '<div data-pf-page-subtotal style="height:20px">Page <b data-pf-carry-value></b></div>';

const head = (table = "") => `<div class="prowheader" ${table && `data-pf-table-id="${table}"`} style="height:40px">` +
  `<div style="height:20px">Item</div>${BROUGHT}</div>`;
const item = (amount, extra = "") => `<div class="prowitem" data-pf-amount="${amount}" ${extra} style="height:40px">${amount}</div>`;
const foot = `<div class="pfooter">${CARRIED}<div style="height:10px">note</div></div>`;

async function render(page, html, overrides = {}) {
  await page.setContent('<!doctype html><html><body style="margin:0;font:12px/20px Arial"></body></html>');
  await page.addScriptTag({ path: path.resolve(process.env.PF_TEST_RUNTIME || "dist/printform.js") });
  return page.evaluate(({ html, overrides }) => {
    const form = document.createElement("div");
    form.className = "printform";
    form.innerHTML = html;
    document.body.append(form);
    let output;
    try {
      output = window.PrintForm.format(form, { papersizeWidth: 420, papersizeHeight: 300,
        repeatHeader: false, repeatRowheader: true, repeatFooter: true, heightOfDummyRowItem: 5, ...overrides });
    } catch (error) {
      return { error: error.message };
    }
    const shown = (sheet, selector) => Array.from(sheet.querySelectorAll(selector))
      .filter((line) => getComputedStyle(line).display !== "none")
      .map((line) => line.querySelector("[data-pf-carry-value]").textContent);
    return { pages: Array.from(output.querySelectorAll(".printform_page"), (sheet) => {
      const box = sheet.getBoundingClientRect();
      const footer = sheet.querySelector(".pfooter_processed");
      return {
        brought: shown(sheet, "[data-pf-brought-forward]"),
        carried: shown(sheet, "[data-pf-carried-forward]"),
        subtotal: shown(sheet, "[data-pf-page-subtotal]"),
        amounts: Array.from(sheet.querySelectorAll("[data-pf-amount]"))
          .filter((row) => !(Number(row.dataset.pfFragmentIndex) > 0))
          .map((row) => Number(row.dataset.pfAmount)),
        fragments: sheet.querySelectorAll("[data-pf-fragment-index]").length,
        overflow: Array.from(sheet.children).some((node) => node.getBoundingClientRect().bottom > box.top + 300.5),
        footerBottom: footer ? Math.round(footer.getBoundingClientRect().bottom - box.top) : null
      };
    }) };
  }, { html, overrides });
}

const money = (cents) => (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });

function expectRunningTotals(pages) {
  let sum = 0;
  const count = pages.reduce((total, sheet) => total + sheet.amounts.length, 0);
  let placed = 0;
  for (const sheet of pages) {
    const before = sum;
    const had = placed;
    sum += sheet.amounts.reduce((total, amount) => total + Math.round(amount * 100), 0);
    placed += sheet.amounts.length;
    expect(sheet.brought).toEqual(sheet.amounts.length && had ? [money(before)] : []);
    expect(sheet.carried).toEqual(sheet.amounts.length && placed < count ? [money(sum)] : []);
    expect(sheet.overflow).toBe(false);
  }
}

test("each page carries its running total to the next one", async ({ page }) => {
  const rows = Array.from({ length: 14 }, (_, index) => item(index % 2 ? "0.20" : "1000.10")).join("");
  const { pages } = await render(page, head() + rows + foot);
  expect(pages.length).toBeGreaterThanOrEqual(3);
  expectRunningTotals(pages);
  expect(new Set(pages.map((sheet) => sheet.footerBottom)).size).toBe(1);
});

test("negative amounts subtract and pages without item rows show neither line", async ({ page }) => {
  const rows = Array.from({ length: 8 }, (_, index) => item(index === 6 ? "-2500.00" : "300.00")).join("");
  const terms = `<div class="ptac tb_page_break_before" style="height:60px">Terms</div>`;
  const { pages } = await render(page, head() + rows + foot + terms);
  expectRunningTotals(pages);
  const last = pages[pages.length - 1];
  expect([last.brought, last.carried]).toEqual([[], []]);
});

test("a row split over two pages is counted once", async ({ page }) => {
  const words = Array.from({ length: 500 }, (_, index) => `word${index}`).join(" ");
  const long = `<table class="prowitem" data-pf-amount="500.00" data-pf-split-row="true" style="width:420px;table-layout:fixed"><tr><td>${words}</td></tr></table>`;
  const { pages } = await render(page, head() + item("10.00") + long + item("5.00") + item("1.00") + foot);
  expect(pages.reduce((total, sheet) => total + sheet.fragments, 0)).toBeGreaterThan(1);
  expectRunningTotals(pages);
});

test("each table keeps its own running total", async ({ page }) => {
  const block = (table, amount) => head(table) +
    Array.from({ length: 8 }, () => item(amount, `data-pf-table-id="${table}"`)).join("");
  const { pages } = await render(page, block("A", "1.00") + block("B", "100.00") + foot);
  const values = pages.flatMap((sheet) => [...sheet.brought, ...sheet.carried]).map((text) => Number(text.replace(/,/g, "")));
  expect(values.length).toBeGreaterThan(0);
  expect(values.every((value) => value <= 800 && (value <= 8 || value % 100 === 0))).toBe(true);
});

test("data-amount-decimals controls how amounts are read and printed", async ({ page }) => {
  const rows = Array.from({ length: 8 }, () => item("1.125")).join("");
  const { pages } = await render(page, head() + rows + foot, { amountDecimals: 3 });
  expect(pages[0].carried[0]).toMatch(/^\d+\.\d{3}$/);
});

test("bad amounts are rejected only by forms that carry amounts forward", async ({ page }) => {
  const invalid = await render(page, head() + item("1,000.00") + foot);
  expect(invalid.error).toContain("Invalid data-pf-amount");
  const subtotal = await render(page, head() + '<div class="prowitem prowitem_subtotal" data-pf-amount="1.00">s</div>' + foot);
  expect(subtotal.error).toContain("item row");
  const unused = await render(page, item("1,000.00"));
  expect(unused.error).toBeUndefined();
  expect(unused.pages).toHaveLength(1);
});

test("demo002 carries its item amounts to the order total", async ({ page }) => {
  await page.goto("/demo002.html");
  await page.waitForFunction(() => window.__printFormProcessed === true && window.__printFormProcessing === false);
  const sheets = await page.evaluate(() => Array.from(document.querySelectorAll(".printform_page"), (sheet) => ({
    lines: ["brought-forward", "carried-forward", "page-subtotal"].map((name) => Array.from(sheet.querySelectorAll(`[data-pf-${name}]`))
      .filter((line) => line.getClientRects().length).map((line) => line.querySelector("[data-pf-carry-value]").textContent)),
    cents: Array.from(sheet.querySelectorAll("[data-pf-amount]"), (row) => Math.round(Number(row.dataset.pfAmount) * 100)),
    total: sheet.querySelector(".po-total strong")?.textContent
  })));
  const items = sheets.filter((sheet) => sheet.cents.length);
  const first = items[0].cents.reduce((sum, value) => sum + value, 0);
  expect(items).toHaveLength(2);
  expect(items[0].lines).toEqual([[], [money(first)], [money(first)]]);
  expect(items[1].lines).toEqual([[money(first)], [], [money(15626500 - first)]]);
  expect(items[1].total).toBe("156,265.00");
  expect(items.flatMap((sheet) => sheet.cents).reduce((sum, value) => sum + value, 0)).toBe(15626500);
  expect(sheets.filter((sheet) => !sheet.cents.length).map((sheet) => sheet.lines)).toEqual(
    sheets.filter((sheet) => !sheet.cents.length).map(() => [[], [], []]));
});

test("a sign-off row stays at the bottom when a carried line is hidden above the footer", async ({ page }) => {
  const rows = Array.from({ length: 9 }, () => item("1.00")).join("");
  const sign = '<div class="prowitem prowitem_footer" style="height:30px">sign</div>';
  await render(page, head() + rows + sign + foot);
  const gap = await page.evaluate(() => {
    const signOff = document.querySelector(".printform_page .prowitem_footer");
    const footer = signOff.closest(".printform_page").querySelector(".pfooter_processed");
    return footer.getBoundingClientRect().top - signOff.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(-0.5);
  expect(gap).toBeLessThan(6);
});

test("each page prints its own subtotal, and only the first subtotal line on a page shows", async ({ page }) => {
  const rows = Array.from({ length: 10 }, (_, index) => item(index % 2 ? "2.50" : "1.00")).join("");
  const block = `<div class="prowitem">${SUBTOTAL}<div style="height:20px">total</div></div>`;
  const footer = `<div class="pfooter">${SUBTOTAL}${CARRIED}</div>`;
  const { pages } = await render(page, head() + rows + block + footer);
  expect(pages.length).toBeGreaterThanOrEqual(2);
  for (const sheet of pages) {
    const sum = sheet.amounts.reduce((total, amount) => total + Math.round(amount * 100), 0);
    expect(sheet.subtotal).toEqual(sheet.amounts.length ? [money(sum)] : []);
    expect(sheet.overflow).toBe(false);
  }
});

test("labels are the template's own wording and data-amount-locale sets the separators", async ({ page }) => {
  const rows = Array.from({ length: 8 }, () => item("1000.10")).join("");
  const footer = '<div class="pfooter"><div data-pf-carried-forward style="height:20px">转下页 <b data-pf-carry-value></b></div></div>';
  const { pages } = await render(page, head() + rows + footer, { amountLocale: "de-DE" });
  expect(pages[0].carried[0]).toMatch(/^\d\.\d{3},\d{2}$/);
  expect(await page.locator(".printform_page [data-pf-carried-forward]").first().textContent()).toContain("转下页 ");
});
