import { expect, test } from "@playwright/test";
import path from "node:path";

async function setup(page) {
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ path: path.resolve("dist/printform.js") });
}

for (const [kind, count] of [["prowitem", 35], ["ptac", 35], ["prowitem", 70]]) {
  test(`keeps 25 of ${count} ${kind} lines on the first-only header page`, async ({ page }) => {
    await setup(page);
    const result = await page.evaluate(({ kind, count }) => {
      const form = document.createElement("div");
      form.className = "printform";
      Object.assign(form.dataset, { papersizeWidth: "750", papersizeHeight: "1000", repeatHeader: "n" });
      const paragraphs = Array.from({ length: count }, (_, index) => `<p style="height:20px;margin:0">line ${index + 1}</p>`).join("");
      form.innerHTML = `<div class="pheader" style="height:500px">BIG</div><div class="${kind}">${paragraphs}</div>`;
      document.body.append(form);
      const output = window.PrintForm.format(form);
      return [...output.querySelectorAll(".printform_page")].map(node => ({
        lines: [...node.querySelectorAll("p")].map(p => p.textContent),
        header: node.querySelector(".pheader_processed")?.textContent ?? null,
        fits: node.getBoundingClientRect().height <= 1000.01
      }));
    }, { kind, count });
    const lines = Array.from({ length: count }, (_, index) => `line ${index + 1}`);
    expect(result).toEqual([
      { lines: lines.slice(0, 25), header: "BIG", fits: true },
      { lines: lines.slice(25), header: null, fits: true }
    ]);
  });
}

test("keeps text before a large atomic SVG on the first page", async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(() => {
    const form = document.createElement("div");
    form.className = "printform";
    Object.assign(form.dataset, { papersizeWidth: "750", papersizeHeight: "1000", repeatHeader: "n" });
    form.innerHTML = '<div class="pheader" style="height:500px">BIG</div><div class="prowitem"><p style="height:20px;margin:0">Prefix</p><div style="height:600px"><svg width="100" height="600"></svg></div><p style="height:20px;margin:0">Tail</p></div>';
    document.body.append(form);
    const output = window.PrintForm.format(form);
    return [...output.querySelectorAll(".printform_page")].map(node => ({
      lines: [...node.querySelectorAll("p")].map(p => p.textContent),
      images: [...node.querySelectorAll("svg")].map(svg => svg.getBoundingClientRect().height),
      fits: node.getBoundingClientRect().height <= 1000.01
    }));
  });
  expect(result).toEqual([
    { lines: ["Prefix"], images: [], fits: true },
    { lines: ["Tail"], images: [600], fits: true }
  ]);
});

test("moves an intact SVG row to the page without first-only header chrome", async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<div class="printform" data-papersize-height="1000" data-repeat-header="n"><div class="pheader" style="height:500px">BIG</div><div class="prowitem"><div style="height:600px"><svg width="100" height="600"></svg></div></div></div>';
    const report = await window.PrintForm.formatAll();
    const pages = [...document.querySelectorAll(".printform_page")];
    return {
      report,
      headers: pages.map(node => node.querySelectorAll(".pheader_processed").length),
      rows: pages.map(node => node.querySelectorAll(".prowitem_processed").length),
      images: pages.map(node => [...node.querySelectorAll("svg")].map(svg => svg.getBoundingClientRect().height)),
      fits: pages.every(node => node.getBoundingClientRect().height <= 1000.01),
      fragments: document.querySelectorAll("[data-pf-fragment-index]").length
    };
  });
  expect(result).toEqual({
    report: { formattedCount: 1, failedCount: 0 },
    headers: [1, 0], rows: [0, 1], images: [[], [600]], fits: true, fragments: 0
  });
});

for (const [repeat, height] of [["y", 600], ["n", 1001]]) {
  test(`rejects an oversized intact SVG row with repeat-header=${repeat}, height=${height}`, async ({ page }) => {
    await setup(page);
    const result = await page.evaluate(({ repeat, height }) => {
      const form = document.createElement("div");
      form.className = "printform";
      form.dataset.papersizeHeight = "1000";
      form.dataset.repeatHeader = repeat;
      form.innerHTML = `<div class="pheader" style="height:500px">BIG</div><div class="prowitem"><div style="height:${height}px"><svg width="100" height="${height}"></svg></div></div>`;
      document.body.append(form);
      const original = form.outerHTML;
      let error;
      try { window.PrintForm.format(form); }
      catch (caught) { error = { name: caught.name, message: caught.message }; }
      return { error, intact: form.isConnected && form.outerHTML === original,
        outputCount: document.querySelectorAll(".printform_formatter,.printform_formatter_processed").length };
    }, { repeat, height });
    expect(result.error?.name).toBe("RangeError");
    expect(result.error?.message).toContain("Printform row exceeds configured height");
    expect(result.intact).toBe(true);
    expect(result.outputCount).toBe(0);
  });
}
