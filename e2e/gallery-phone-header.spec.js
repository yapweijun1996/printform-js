import { test, expect } from "@playwright/test";
import { languages } from "../gallery/js/i18n.js";

// Phones: the header is one row (wordmark + three 44px icon buttons) and the native language select still works.
const header = (page) => page.evaluate(() => {
  const top = (selector) => document.querySelector(selector).getBoundingClientRect().top;
  return {
    height: document.querySelector(".topbar").getBoundingClientRect().height,
    tops: [".brand", "#language-select", ".appearance summary", ".topbar-update summary"].map(top),
    overflow: document.documentElement.scrollWidth > innerWidth
  };
});

for (const width of [360, 390, 430]) {
  test(`phone header is one row at ${width}px and every language is selectable`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/gallery/");
    await expect(page.locator(".gallery-card").first()).toBeVisible();
    for (const { code, lang } of languages) {
      await page.locator("#language-select").selectOption(code);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      const metrics = await header(page);
      expect(metrics.height).toBeLessThan(72);
      expect(Math.max(...metrics.tops) - Math.min(...metrics.tops)).toBeLessThanOrEqual(4);
      expect(metrics.overflow).toBe(false);
      // The active language is shown as a short code painted over the icon-only select.
      const label = await page.locator(".language").evaluate((element) => getComputedStyle(element, "::after").content);
      expect(label).not.toBe("none");
      const box = await page.locator("#language-select").boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
}

// Tablets: a long update status must be cut with an ellipsis instead of wrapping the header.
for (const width of [701, 768, 1024]) {
  test(`tablet header is one row at ${width}px in all six languages`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/gallery/");
    await expect(page.locator(".gallery-card").first()).toBeVisible();
    for (const { code } of languages) {
      await page.locator("#language-select").selectOption(code);
      const metrics = await header(page);
      expect(metrics.height, code).toBeLessThan(72);
      expect(Math.max(...metrics.tops) - Math.min(...metrics.tops), code).toBeLessThanOrEqual(4);
      expect(metrics.overflow).toBe(false);
    }
  });
}

test("language select changes language from the keyboard", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit needs Alt+Arrow or the picker to change a closed select");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/gallery/");
  await page.locator("#language-select").selectOption("en");
  await page.locator("#language-select").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
});
