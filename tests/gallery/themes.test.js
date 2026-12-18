import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const css = fs.readFileSync(path.join(root, "gallery/themes.css"), "utf8");
const palettes = {};
for (const block of css.matchAll(/(?:^|\n)(:root, \[data-palette="paper"\]|\[data-palette="(\w+)"\]) \{([^}]*)\}/g)) {
  const id = block[2] || "paper";
  palettes[id] = {};
  for (const token of block[3].matchAll(/--([\w-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/g)) palettes[id][token[1]] = { light: token[2], dark: token[3] };
}
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const required = ["paper", "sheet", "ink", "on-ink", "muted", "rule", "accent", "accent-solid", "focus", "ok", "bad"];

describe("gallery colour palettes", () => {
  it("defines the four palettes with a complete token set each", () => {
    expect(Object.keys(palettes).sort()).toEqual(["blueprint", "ledger", "paper", "plum"]);
    for (const [id, tokens] of Object.entries(palettes)) expect(Object.keys(tokens).sort(), id).toEqual([...required].sort());
  });
  it("keeps every palette distinct", () => {
    const signatures = Object.values(palettes).map((tokens) => `${tokens.paper.light}${tokens.accent.light}${tokens.paper.dark}${tokens.accent.dark}`);
    expect(new Set(signatures).size).toBe(4);
  });
  for (const mode of ["light", "dark"]) for (const [id, tokens] of Object.entries(palettes)) {
    it(`meets WCAG AA contrast in ${id} / ${mode}`, () => {
      const c = (name) => tokens[name][mode];
      for (const surface of ["paper", "sheet"]) {
        for (const text of ["ink", "muted", "accent"]) expect(ratio(c(text), c(surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        for (const mark of ["focus", "ok", "bad"]) expect(ratio(c(mark), c(surface)), `${mark} on ${surface}`).toBeGreaterThanOrEqual(3);
      }
      expect(ratio(c("on-ink"), c("ink")), "selected chip").toBeGreaterThanOrEqual(4.5);
      expect(ratio("#ffffff", c("accent-solid")), "white on solid accent").toBeGreaterThanOrEqual(4.5);
    });
  }
  it("keeps colour literals out of every gallery stylesheet except themes.css", () => {
    for (const file of ["gallery/gallery.css", "gallery/shared/dialog.css"]) {
      const source = fs.readFileSync(path.join(root, file), "utf8").replace(/url\("data:[^"]*"\)/g, "");
      expect(source.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![-\w])(?:white|black)(?![-\w])/g), file).toBeNull();
    }
  });
});

describe("early preference script", () => {
  const run = (storage) => {
    const dom = new JSDOM('<!doctype html><html data-palette="paper" data-theme="system"><head></head></html>', { url: "https://example.test/gallery/", runScripts: "outside-only" });
    for (const [key, value] of Object.entries(storage)) dom.window.localStorage.setItem(key, value);
    vm.runInContext(fs.readFileSync(path.join(root, "gallery/js/prefs-early.js"), "utf8"), dom.getInternalVMContext());
    return dom.window.document.documentElement;
  };
  it("applies saved palette and theme before the module scripts run", () => {
    const html = run({ printform_palette: "ledger", printform_theme: "dark" });
    expect([html.dataset.palette, html.dataset.theme]).toEqual(["ledger", "dark"]);
  });
  it("ignores malformed values and keeps the defaults", () => {
    const html = run({ printform_palette: "<script>", printform_theme: "neon" });
    expect([html.dataset.palette, html.dataset.theme]).toEqual(["paper", "system"]);
  });
  it("is a classic script that the page CSP (script-src 'self') allows", () => {
    const html = fs.readFileSync(path.join(root, "gallery/index.html"), "utf8");
    expect(html).toContain('<script src="./js/prefs-early.js"></script>');
    expect(html).toMatch(/script-src 'self'(;|")/);
  });
});
