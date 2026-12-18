import en from "./locales/en.js";
import zh from "./locales/zh.js";
import ms from "./locales/ms.js";
import ja from "./locales/ja.js";
import ko from "./locales/ko.js";
import vi from "./locales/vi.js";

// One locale file per language under ./locales; English is the fallback for any missing UI key.
export const translations = { en, zh, ms, ja, ko, vi };
// `lang` is the BCP 47 tag written to <html lang>; `name` is shown in the language menu in its own language.
export const languages = [
  { code: "en", lang: "en", name: "English" },
  { code: "zh", lang: "zh-Hans", name: "中文" },
  { code: "ms", lang: "ms", name: "Bahasa Melayu" },
  { code: "ja", lang: "ja", name: "日本語" },
  { code: "ko", lang: "ko", name: "한국어" },
  { code: "vi", lang: "vi", name: "Tiếng Việt" }
];

let language = "en";
export function currentLanguage() { return language; }
export function normalizeLanguage(value) { return translations[value] ? value : "en"; }
export function text(key) { return translations[language][key] ?? translations.en[key]; }
// Per-design data (title, style) carries all six languages in manifest.json (the loader enforces it); English is only a last-resort fallback.
export function localized(value) { return value?.[language] || value?.en; }

export function setLanguage(next) {
  language = normalizeLanguage(next);
  document.documentElement.lang = languages.find((item) => item.code === language).lang;
  document.querySelectorAll("[data-i18n]").forEach((element) => { element.textContent = text(element.dataset.i18n); });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => { element.placeholder = text(element.dataset.i18nPlaceholder); });
  document.querySelectorAll("[data-i18n-aria]").forEach((element) => { element.setAttribute("aria-label", text(element.dataset.i18nAria)); });
  document.querySelectorAll("[data-i18n-title]").forEach((element) => { element.setAttribute("title", text(element.dataset.i18nTitle)); });
  const select = document.querySelector("#language-select");
  if (select) select.value = language;
  document.querySelector("[data-close]")?.setAttribute("aria-label", text("close"));
  try { localStorage.setItem("printform_lang", language); } catch { /* storage may be blocked */ }
  document.dispatchEvent(new CustomEvent("gallery-language-change", { detail: language }));
}
export function typeName(type) {
  return text(`type${type.replace(/\s+/g, "")}`) || type;
}
export function pageCount(pages) {
  return `${pages} ${text(pages === 1 ? "pageOne" : "pageMany")}`;
}
