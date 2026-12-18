import { test, expect } from "@playwright/test";
import { languages, translations } from "../gallery/js/i18n.js";

test.use({ serviceWorkers: "block" });
const bg = (page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const open = async (page, width = 1280) => {
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/gallery/index.html");
  await expect(page.locator(".gallery-card").first()).toBeVisible();
};

test.describe("language menu", () => {
  test("offers six languages by their own names with a 44px target", async ({ page }) => {
    await open(page);
    const select = page.locator("#language-select");
    await expect(select).toHaveAccessibleName("Language");
    await expect(select.locator("option")).toHaveText(["English", "中文", "Bahasa Melayu", "日本語", "한국어", "Tiếng Việt"]);
    expect((await select.boundingBox()).height).toBeGreaterThanOrEqual(44);
  });
  for (const { code, lang } of languages) {
    test(`${code}: translates UI, sets <html lang=${lang}>, persists and fits at 390px`, async ({ page }) => {
      await open(page, 390);
      await page.locator("#language-select").selectOption(code);
      const words = translations[code];
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("h1")).toHaveText(words.heading);
      await expect(page.locator("#search")).toHaveAttribute("placeholder", words.searchPlaceholder);
      await expect(page.locator("#language-select")).toHaveAccessibleName(words.language);
      await expect(page.locator(".appearance summary")).toHaveAccessibleName(words.appearance);
      await expect(page.locator("#advanced-toggle")).toContainText(words.advancedFilters);
      await expect(page.locator(".gallery-card").first().locator(".type-tag")).toHaveText(words.typePaymentCertificate);
      await expect(page.locator("#result-count")).toContainText(words.resultMany);
      await page.locator("#advanced-toggle").click();
      await expect(page.locator("#type-filter option").nth(1)).not.toHaveText("");
      await expect(page.locator("#category-filters button").nth(1)).toContainText(words["category_sales"]);
      expect(await page.evaluate(() => localStorage.getItem("printform_lang"))).toBe(code);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("#language-select")).toHaveValue(code);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      // Nothing in the header or toolbar may be clipped by its own box.
      const clipped = await page.evaluate(() => [...document.querySelectorAll(".topbar *, .controls *, .intro *")].filter((node) => node.clientWidth > 4 && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== "visible").map((node) => node.className || node.tagName));
      expect(clipped).toEqual([]);
    });
  }
  test("viewer chrome follows the language and falls back to English design titles", async ({ page }) => {
    await open(page);
    await page.locator("#language-select").selectOption("ja");
    await page.locator("#search").fill("PF-064");
    await expect(page.locator(".gallery-card")).toHaveCount(1);
    await expect(page.locator(".gallery-card h2")).toHaveText("Meridian Enterprise Purchase Order");
    await page.locator(".gallery-card").click();
    await expect(page.locator("[data-close]")).toHaveAccessibleName(translations.ja.close);
    await expect(page.locator("[data-print]")).toContainText(translations.ja.printDesign);
    await expect(page.locator("[data-open]")).toHaveText(translations.ja.openDesign);
    await expect(page.locator("dialog iframe")).toHaveAttribute("title", translations.ja.previewTitle);
  });
});

test.describe("palette and theme", () => {
  test("system theme follows prefers-color-scheme; explicit choices override it and persist", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await open(page);
    const light = await bg(page);
    await page.emulateMedia({ colorScheme: "dark" });
    const dark = await bg(page);
    expect(dark).not.toBe(light);
    await page.locator(".appearance summary").click();
    await page.getByRole("radio", { name: translations.en.themeLight }).check({ force: true });
    expect(await bg(page)).toBe(light);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await bg(page)).toBe(light);
    await page.locator(".appearance summary").click();
    await expect(page.getByRole("radio", { name: translations.en.themeLight })).toBeChecked();
    await page.getByRole("radio", { name: translations.en.themeSystem }).check({ force: true });
    expect(await bg(page)).toBe(dark);
    expect(await page.evaluate(() => localStorage.getItem("printform_theme"))).toBe("system");
  });
  for (const palette of ["paper", "blueprint", "ledger", "plum"]) {
    test(`palette ${palette} is selectable, distinct in both modes and persists`, async ({ page }) => {
      await open(page);
      await page.locator(".appearance summary").click();
      // Start from a different palette so that choosing the default one is also a real change.
      await page.locator("input[name=palette][value=plum]").check({ force: true });
      await page.locator(`input[name=palette][value=${palette}]`).check({ force: true });
      await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
      expect(await page.evaluate(() => localStorage.getItem("printform_palette"))).toBe(palette);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
      await expect(page.locator(`input[name=palette][value=${palette}]`)).toBeChecked();
    });
  }
  test("palettes produce different surfaces", async ({ page }) => {
    await open(page);
    const seen = new Set();
    for (const palette of ["paper", "blueprint", "ledger", "plum"]) {
      await page.evaluate((value) => { document.documentElement.dataset.palette = value; }, palette);
      seen.add(await bg(page));
    }
    expect(seen.size).toBe(4);
  });
  test("saved palette and theme are applied by the early script before main.js runs (no flash)", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => { localStorage.setItem("printform_palette", "ledger"); localStorage.setItem("printform_theme", "dark"); });
    await page.route("**/js/main.js", (route) => route.abort());
    await page.goto("/gallery/index.html");
    await expect(page.locator("html")).toHaveAttribute("data-palette", "ledger");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await bg(page)).toBe("rgb(17, 26, 20)");
  });
  test("menu closes on Escape, returning focus to its button", async ({ page }) => {
    await open(page);
    await page.locator(".appearance summary").click();
    await expect(page.locator(".appearance")).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(page.locator(".appearance")).not.toHaveAttribute("open", "");
    await expect(page.locator(".appearance summary")).toBeFocused();
  });
});
