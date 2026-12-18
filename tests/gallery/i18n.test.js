import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { languages, translations } from "../../gallery/js/i18n.js";
import { categories } from "../../gallery/js/categories.js";

const root = path.resolve(import.meta.dirname, "../..");
const html = fs.readFileSync(path.join(root, "gallery/index.html"), "utf8");
const document = new JSDOM(html).window.document;
const manifest = JSON.parse(fs.readFileSync(path.join(root, "gallery/manifest.json"), "utf8"));
const codes = ["en", "zh", "ms", "ja", "ko", "vi"];
const usedKeys = () => new Set([
  ...[...document.querySelectorAll("[data-i18n]")].map((element) => element.dataset.i18n),
  ...[...document.querySelectorAll("[data-i18n-placeholder]")].map((element) => element.dataset.i18nPlaceholder),
  ...[...document.querySelectorAll("[data-i18n-aria]")].map((element) => element.dataset.i18nAria),
  ...[...document.querySelectorAll("[data-i18n-title]")].map((element) => element.dataset.i18nTitle),
  // Keys that scripts resolve at run time (viewer chrome, status states, update messages, categories, document types).
  "vPreview", "vSettings", "vFit", "vZoomOut", "vZoomIn", "vZoomPct", "vPrev", "vNext", "vPage", "vViewport", "vHint", "backToPreview", "read", "readAria", "zoomPresets", "panHint",
  "checking", "preparing", "preparingSlow", "upToDate", "updateFailed", "unsupported", "offline", "online", "readyOffline", "updateDeferred", "localBuild", "updateAvailable", "updateNow", "updating",
  "previewLoading", "previewError", "loadError", "pageOne", "pageMany", "resultOne", "resultMany", "activeFilters",
  ...categories.map(({ id }) => `category_${id}`),
  ...manifest.map(({ type }) => `type${type.replace(/\s+/g, "")}`)
]);

describe("gallery translations", () => {
  it("ships exactly the six supported languages with their own names and html lang tags", () => {
    expect(languages.map(({ code }) => code)).toEqual(codes);
    expect(Object.keys(translations)).toEqual(codes);
    expect(languages.map(({ name }) => name)).toEqual(["English", "中文", "Bahasa Melayu", "日本語", "한국어", "Tiếng Việt"]);
    expect(languages.map(({ lang }) => lang)).toEqual(["en", "zh-Hans", "ms", "ja", "ko", "vi"]);
  });
  it("has the same keys in every locale, with no empty or untranslated placeholder text", () => {
    const reference = Object.keys(translations.en).sort();
    for (const code of codes) {
      expect(Object.keys(translations[code]).sort(), `${code} keys`).toEqual(reference);
      for (const [key, value] of Object.entries(translations[code])) expect(value?.trim(), `${code}.${key}`).toBeTruthy();
    }
  });
  it("covers every key the page, scripts, categories and manifest document types use, in all six languages", () => {
    for (const key of usedKeys()) for (const code of codes) expect(translations[code][key], `${code}.${key}`).toBeTruthy();
  });
  it("actually translates the UI: non-English locales differ from English for the main labels", () => {
    for (const code of codes.slice(1)) for (const key of ["heading", "searchLabel", "clearFilters", "themeLabel", "paletteLabel", "openDesign", "typeInvoice"]) {
      expect(translations[code][key], `${code}.${key}`).not.toBe(translations.en[key]);
    }
  });
});
