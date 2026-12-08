import fs from "node:fs";
import { expect, test } from "@playwright/test";

// ENG-01: content (and the web font it uses) can appear after window load. Measuring before
// that font arrives paginates with fallback metrics, and the pages overflow once it swaps in.
const PAPER_HEIGHT = 420;
const ROW_COUNT = 24;
const FONT_DELAY_MS = 1500;
const lateFont = fs.readFileSync("e2e/fonts/Amiri-Regular.ttf");
const words = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua";
const rows = Array.from({ length: ROW_COUNT }, (_, index) =>
  `<table class="prowitem" style="width:100%"><tr><td>${index + 1}. ${words.slice(0, 40 + (index * 13) % 80)}</td></tr></table>`).join("");
const form = `<div class="printform" data-papersize-width="360" data-papersize-height="${PAPER_HEIGHT}"
  data-insert-dummy-row-item-while-format-table="n">
  <div class="pheader"><div style="height:40px">Fictional header</div></div>${rows}
  <div class="pfooter"><div style="height:30px">Fictional footer</div></div></div>`;
const host = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Late font pagination</title><style>
@font-face { font-family: "LateFont"; src: url("/font-readiness/late-font.ttf") format("truetype"); font-display: swap; }
body { margin: 0; font-family: "LateFont", Arial, sans-serif; font-size: 15px; }
td { line-height: normal; padding: 2px 4px; }
</style></head><body></body></html>`;

test("waits for a late web font before paginating content inserted after load", async ({ page }) => {
  await page.route("**/font-readiness/host.html", (route) => route.fulfill({ contentType: "text/html", body: host }));
  await page.route("**/font-readiness/late-font.ttf", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, FONT_DELAY_MS));
    await route.fulfill({ contentType: "font/ttf", body: lateFont });
  });
  await page.goto("/font-readiness/host.html");
  await page.evaluate((markup) => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector(".printform_formatter_processed")) return;
      window.__lateFontLoadedAtFormat = document.fonts.check('15px "LateFont"') &&
        [...document.fonts].some((face) => face.family.replace(/"/g, "") === "LateFont" && face.status === "loaded");
      observer.disconnect();
    }).observe(document.body, { childList: true, subtree: true });
    document.body.insertAdjacentHTML("afterbegin", markup);
    const script = document.createElement("script");
    script.src = "/dist/printform.js";
    document.body.append(script);
  }, form);
  await page.waitForFunction(() => window.__printFormProcessed === true && window.__printFormProcessing === false,
    null, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);

  const result = await page.evaluate(() => {
    const pages = Array.from(document.querySelectorAll(".printform_page"));
    return {
      loadedAtFormat: window.__lateFontLoadedAtFormat,
      heights: pages.map((node) => node.getBoundingClientRect().height),
      rows: pages.reduce((sum, node) => sum + node.querySelectorAll(".prowitem_processed").length, 0)
    };
  });
  expect(result.loadedAtFormat).toBe(true);
  expect(result.rows).toBe(ROW_COUNT);
  expect(result.heights.length).toBeGreaterThan(1);
  for (const height of result.heights) expect(Math.abs(height - PAPER_HEIGHT)).toBeLessThanOrEqual(1);
});
