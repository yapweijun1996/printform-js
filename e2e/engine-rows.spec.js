import { expect, test } from "@playwright/test";

const overrides = {
  papersizeWidth: 300, papersizeHeight: 400,
  insertDummyRowItemWhileFormatTable: false,
  insertDummyRowWhileFormatTable: false,
  insertFooterSpacerWhileFormatTable: false,
  insertFooterSpacerWithDummyRowItemWhileFormatTable: false,
  fillPageHeightAfterFooter: false
};

const row = (text, attributes = "", classes = "") =>
  `<div class="prowitem ${classes}" style="height:30px" ${attributes}>${text}</div>`;
const marker = '<div class="prowitem tb_page_break_before"></div>';
const rows = Array.from({ length: 5 }, (_, i) => row(`ROW${i + 1};`)).join("");
const documentHtml = '<div class="pheader" style="height:40px">HDR</div>' + rows +
  '<div class="pfooter" style="height:30px">TOTAL</div>';

async function openFixture(page) {
  await page.goto("/index001.html");
  await page.waitForFunction(() => window.__printFormProcessed === true);
  await page.evaluate(() => {
    document.body.replaceChildren();
  });
}

for (const kind of ["ancestor", "stylesheet"]) {
  test(`rejects a form hidden by ${kind} and retries after showing it`, async ({ page }) => {
    await openFixture(page);
    const result = await page.evaluate(async ({ kind, html, overrides }) => {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = `<div class="printform" data-papersize-height="300">${html}</div>`;
      document.body.append(wrapper);
      const form = wrapper.firstElementChild;
      const firstRow = form.querySelector(".prowitem");
      const style = document.createElement("style");
      if (kind === "ancestor") wrapper.style.display = "none";
      else {
        style.textContent = ".printform { display: none; }";
        document.head.append(style);
      }
      const before = wrapper.innerHTML;
      const failed = await window.PrintForm.formatAll({ ...overrides, papersizeHeight: 300 })
        .catch(error => ({ message: error.errors?.[0]?.message, report: error.report }));
      const preserved = wrapper.innerHTML === before && form.querySelector(".prowitem") === firstRow && form.isConnected;
      const processedOnFailure = window.__printFormProcessed;
      wrapper.style.display = "";
      style.remove();
      const retry = await window.PrintForm.formatAll({ ...overrides, papersizeHeight: 300 });
      return {
        failed, preserved, processedOnFailure, retry,
        processedOnRetry: window.__printFormProcessed,
        rows: Array.from(wrapper.querySelectorAll(".prowitem_processed"), node => node.textContent),
        pages: wrapper.querySelectorAll(".printform_page").length,
        text: wrapper.textContent
      };
    }, { kind, html: documentHtml, overrides });
    expect(result.failed.message).toMatch(/layout box/i);
    expect(result.failed.report).toEqual({ formattedCount: 0, failedCount: 1 });
    expect(result.preserved).toBe(true);
    expect(result.processedOnFailure).toBe(false);
    expect(result.retry).toEqual({ formattedCount: 1, failedCount: 0 });
    expect(result.processedOnRetry).toBe(true);
    expect(result.rows).toEqual(["ROW1;", "ROW2;", "ROW3;", "ROW4;", "ROW5;"]);
    expect(result.pages).toBe(1);
    expect(result.text).toContain("HDR");
    expect(result.text).toContain("TOTAL");
  });
}

async function render(page, html, rootStyle = "", formatOverrides = {}) {
  await openFixture(page);
  return page.evaluate(({ html, rootStyle, overrides }) => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = rootStyle;
    form.innerHTML = html;
    document.body.append(form);
    const output = window.PrintForm.format(form, overrides);
    return Array.from(output.querySelectorAll(".printform_page"), page =>
      Array.from(page.querySelectorAll(".prowheader_processed, .prowitem_processed"), node => node.textContent));
  }, { html, rootStyle, overrides: { ...overrides, ...formatOverrides } });
}

for (const style of ["visibility:hidden", "position:absolute;left:-10000px"]) {
  test(`preserves rows in a laid-out form with ${style}`, async ({ page }) => {
    expect(await render(page, documentHtml, style)).toEqual([["ROW1;", "ROW2;", "ROW3;", "ROW4;", "ROW5;"]]);
  });
}

for (const repeat of ["true", "false"]) {
  test(`explicit breaks keep the next table header with its row (repeat=${repeat})`, async ({ page }) => {
    const html = '<div class="prowheader" data-pf-table-id="A" style="height:20px">COL-A</div>' +
      `<div class="prowheader" data-pf-table-id="B" data-pf-repeat-rowheader="${repeat}" style="height:20px">COL-B</div>` +
      row("item-A", 'data-pf-table-id="A"') + row("item-B", 'data-pf-table-id="B"', "tb_page_break_before");
    expect(await render(page, html)).toEqual([["COL-A", "item-A"], ["COL-B", "item-B"]]);
  });
}

test("empty break markers move the next row to page two", async ({ page }) => {
  expect(await render(page, row("ROW1") + row("ROW2") + marker + row("AFTER")))
    .toEqual([["ROW1", "ROW2"], ["AFTER"]]);
});

test("leading, consecutive and trailing break markers do not add blank pages", async ({ page }) => {
  expect(await render(page, marker + row("ROW1") + marker + marker + row("AFTER") + marker))
    .toEqual([["ROW1"], ["AFTER"]]);
});

test("honors an explicit break on the first nonempty row", async ({ page }) => {
  expect(await render(page, row("FIRST", "", "tb_page_break_before") + row("SECOND")))
    .toEqual([[], ["FIRST", "SECOND"]]);
});

test("keeps the document header on page one when the first body row has an explicit break", async ({ page }) => {
  const html = '<div class="pheader" style="height:40px">HDR</div>' +
    row("FOOTER", "", "tb_page_break_before");
  expect(await render(page, html, "", { repeatHeader: false })).toEqual([[], ["FOOTER"]]);
  const pages = page.locator(".printform_page");
  await expect(pages.nth(0)).toHaveText("HDR");
  await expect(pages.nth(1)).toHaveText("FOOTER");
});
