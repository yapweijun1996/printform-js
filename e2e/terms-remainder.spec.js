import { expect, test } from "@playwright/test";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

for (const precedingHeight of [160, 295]) {
  test(`opted-in terms preserve text when preceding content is ${precedingHeight}px high`, async ({ page }) => {
    await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
    await page.addScriptTag({ path: path.resolve(process.env.PF_TEST_RUNTIME || "dist/printform.js") });
    const result = await page.evaluate((height) => {
      const form = document.createElement("div");
      form.className = "printform";
      form.style.cssText = "font:12px/16px Arial;width:420px";
      const words = Array.from({ length: 600 }, (_, index) => `word${index}`);
      form.innerHTML = `<table class="prowitem" style="height:${height}px;width:420px"><tr><td>Item</td></tr></table>` +
        `<table class="ptac" data-pf-split-row="true" style="width:420px;table-layout:fixed"><tr>` +
        `<td style="width:15px"></td><td><p style="margin:0"><strong>Terms:</strong> ${words.slice(0, 300).join(" ")} </p>` +
        `<p style="margin:0">${words.slice(300).join(" ")}</p></td><td style="width:15px"></td></tr></table>`;
      const text = form.querySelector(".ptac").textContent;
      document.body.append(form);
      const output = window.PrintForm.format(form, {
        papersizeWidth: 420, papersizeHeight: 300,
        repeatHeader: false, repeatRowheader: false, repeatFooter: false,
        insertDummyRowItemWhileFormatTable: false
      });
      const pages = [...output.querySelectorAll(".printform_page")];
      const terms = [...output.querySelectorAll(".ptac-rowitem_processed")];
      return {
        original: text,
        actual: terms.map((node) => node.textContent).join(""),
        firstTermsPage: pages.findIndex((node) => node.contains(terms[0])),
        pageCount: pages.length,
        fragments: terms.map((node) => ({ source: node.dataset.pfSourceRow, index: node.dataset.pfFragmentIndex, count: node.dataset.pfFragmentCount })),
        heading: output.querySelectorAll(".ptac-rowitem_processed strong").length,
        overflows: terms.some((node) => node.getBoundingClientRect().bottom > node.closest(".printform_page").getBoundingClientRect().bottom + 1)
      };
    }, precedingHeight);
    expect(result.actual).toBe(result.original);
    expect(result.pageCount).toBeGreaterThan(1);
    expect(result.firstTermsPage).toBe(precedingHeight === 160 ? 0 : 1);
    expect(result.overflows).toBe(false);
    expect(result.heading).toBe(1);
    expect(new Set(result.fragments.map((fragment) => fragment.source)).size).toBe(1);
    expect(result.fragments.map((fragment) => Number(fragment.index))).toEqual(result.fragments.map((_, index) => index));
    if (test.info().project.name === "chromium") {
      const bytes = await page.pdf({ width: "420px", height: "300px", margin: { top: "0", bottom: "0", left: "0", right: "0" } });
      const loading = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
      const pdf = await loading.promise;
      expect(pdf.numPages).toBe(result.pageCount);
      await loading.destroy();
    }
  });
}

test("terms use the actual remainder on a page without the first-page header", async ({ page }) => {
  await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
  await page.addScriptTag({ path: path.resolve(process.env.PF_TEST_RUNTIME || "dist/printform.js") });
  const result = await page.evaluate(() => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/16px Arial;width:420px";
    const text = Array.from({ length: 600 }, (_, index) => `word${index}`).join(" ");
    form.innerHTML = '<table class="pheader" style="height:100px;width:420px"><tr><td>Header</td></tr></table>' +
      '<table class="prowitem" style="height:160px;width:420px"><tr><td>First</td></tr></table>' +
      '<table class="prowitem" style="height:100px;width:420px"><tr><td>Second</td></tr></table>' +
      `<table class="ptac" data-pf-split-row="true" style="width:420px;table-layout:fixed"><tr><td>${text}</td></tr></table>`;
    document.body.append(form);
    const output = window.PrintForm.format(form, { papersizeWidth: 420, papersizeHeight: 300,
      repeatHeader: false, repeatRowheader: false, repeatFooter: false, insertDummyRowItemWhileFormatTable: false });
    const pages = [...output.querySelectorAll(".printform_page")];
    const terms = [...output.querySelectorAll(".ptac-rowitem_processed")];
    return { text, actual: terms.map((node) => node.textContent).join(""),
      firstTermsPage: pages.findIndex((node) => node.contains(terms[0])),
      remaining: pages[1].getBoundingClientRect().bottom - terms[0].getBoundingClientRect().bottom };
  });
  expect(result.actual).toBe(result.text);
  expect(result.firstTermsPage).toBe(1);
  expect(result.remaining).toBeLessThan(25);
});

test("terms use the real remaining height when source and rendered row heights differ", async ({ page }) => {
  await page.setContent('<!doctype html><html><head><style>.prowitem{height:160px}.prowitem_processed{height:60px}</style></head><body style="margin:0"></body></html>');
  await page.addScriptTag({ path: path.resolve(process.env.PF_TEST_RUNTIME || "dist/printform.js") });
  const result = await page.evaluate(() => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/16px Arial;width:420px";
    const text = Array.from({ length: 600 }, (_, index) => `word${index}`).join(" ");
    form.innerHTML = '<table class="prowitem" style="width:420px"><tr><td>Item</td></tr></table>' +
      `<table class="ptac" data-pf-split-row="true" style="width:420px;table-layout:fixed"><tr><td>${text}</td></tr></table>`;
    document.body.append(form);
    const output = window.PrintForm.format(form, { papersizeWidth: 420, papersizeHeight: 300,
      repeatHeader: false, repeatRowheader: false, repeatFooter: false, insertDummyRowItemWhileFormatTable: false });
    const pages = [...output.querySelectorAll(".printform_page")];
    const terms = [...output.querySelectorAll(".ptac-rowitem_processed")];
    return { text, actual: terms.map((node) => node.textContent).join(""),
      remaining: pages[0].getBoundingClientRect().bottom - terms[0].getBoundingClientRect().bottom };
  });
  expect(result.actual).toBe(result.text);
  expect(result.remaining).toBeLessThan(25);
});

test("preserved wrapping spaces do not cause premature term fragmentation", async ({ page }) => {
  await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
  await page.addScriptTag({ path: path.resolve(process.env.PF_TEST_RUNTIME || "dist/printform.js") });
  const result = await page.evaluate(() => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/16px Arial;width:750px";
    form.innerHTML = '<table class="prowitem" style="height:600px;width:750px"><tr><td>Item</td></tr></table>' +
      '<table class="ptac" data-pf-split-row="true" style="width:750px;table-layout:fixed;border-spacing:0"><tr>' +
      '<td style="width:15px"></td><td style="font:12px/16px Arial"></td><td style="width:15px"></td></tr></table>';
    const cell = form.querySelector(".ptac td:nth-child(2)");
    for (let index = 0; index < 24; index += 1) {
      const paragraph = document.createElement("p");
      paragraph.style.cssText = "margin:0;white-space:pre-wrap";
      // Synthetic glyph widths exercise a space hanging slightly beyond the cell edge in Chrome.
      paragraph.textContent = index === 4
        ? "3.\tPlj RVMPRTPtR WSZBCYCOOTfwG XyxIeM ULrxs Jdenjg Lg snrriua dat iu uxxerqgLsn wlfe tgq HoILjlga Fgvpdjyni BLuxlIixpfldL. VIfddfjLd jx LprIlkhjhrjJ ardDe Ig:"
        : `${index}.\t${"The contractor shall provide suitable materials, maintain accurate records and coordinate all scheduled activities. ".repeat(3)}`;
      cell.append(paragraph);
    }
    const original = cell.textContent;
    document.body.append(form);
    const output = window.PrintForm.format(form, { papersizeWidth:750, papersizeHeight:1025,
      repeatHeader:false, repeatRowheader:false, repeatFooter:false, insertDummyRowItemWhileFormatTable:false });
    const pages = [...output.querySelectorAll(".printform_page")];
    const terms = [...output.querySelectorAll(".ptac-rowitem_processed")];
    return { original, actual:terms.map((node) => node.querySelector("td:nth-child(2)").textContent).join(""),
      remaining:pages[0].getBoundingClientRect().bottom - terms[0].getBoundingClientRect().bottom };
  });
  expect(result.actual).toBe(result.original);
  expect(result.remaining).toBeLessThan(25);
});

// Long terms without the opt-in attribute must fill the page too (demo001 page 8 showed a
// sentence cut in two with a blank band between the halves).
async function formatPlainTerms(page, attributes, rowClass = "") {
  await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
  await page.addScriptTag({ path: path.resolve(process.env.PF_TEST_RUNTIME || "dist/printform.js") });
  return page.evaluate(({ attributes, rowClass }) => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/16px Arial;width:420px";
    const text = Array.from({ length: 600 }, (_, index) => `word${index}`).join(" ");
    form.innerHTML = '<table class="prowitem" style="height:100px;width:420px"><tr><td>Item</td></tr></table>' +
      `<table class="ptac ${rowClass}" ${attributes} style="width:420px;table-layout:fixed"><tr><td>${text}</td></tr></table>`;
    document.body.append(form);
    const output = window.PrintForm.format(form, { papersizeWidth: 420, papersizeHeight: 900,
      repeatHeader: false, repeatRowheader: false, repeatFooter: false, insertDummyRowItemWhileFormatTable: false });
    const pages = [...output.querySelectorAll(".printform_page")];
    const terms = [...output.querySelectorAll(".ptac-rowitem_processed")];
    return { text, actual: terms.map((node) => node.textContent).join(""), fragments: terms.length,
      perPage: pages.map((node) => node.querySelectorAll(".ptac-rowitem_processed").length),
      firstWords: terms[0].textContent.split(" ").length,
      overflows: terms.some((node) => node.getBoundingClientRect().bottom > node.closest(".printform_page").getBoundingClientRect().bottom + 1) };
  }, { attributes, rowClass });
}

test("long terms fill the page remainder without the opt-in attribute", async ({ page }) => {
  const result = await formatPlainTerms(page, "");
  expect(result.actual).toBe(result.text);
  expect(result.overflows).toBe(false);
  expect(result.firstWords).toBeGreaterThan(250);
  expect(Math.max(...result.perPage)).toBe(1);
  expect(result.perPage[0]).toBe(1);
});

test("long terms after an explicit page break fill the new page without overflowing", async ({ page }) => {
  const result = await formatPlainTerms(page, "", "tb_page_break_before");
  expect(result.actual).toBe(result.text);
  expect(result.overflows).toBe(false);
  expect(result.perPage[0]).toBe(0);
  expect(result.perPage[1]).toBe(1);
  expect(Math.max(...result.perPage)).toBe(1);
  expect(result.firstWords).toBeGreaterThan(250);
});

test('data-pf-split-row="false" keeps the 200-word chunks', async ({ page }) => {
  const result = await formatPlainTerms(page, 'data-pf-split-row="false"');
  expect(result.actual).toBe(result.text);
  expect(result.fragments).toBeGreaterThanOrEqual(3);
  expect(result.firstWords).toBeLessThanOrEqual(201);
});
