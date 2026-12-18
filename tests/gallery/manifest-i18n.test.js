import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { languages } from "../../gallery/js/i18n.js";
import { filterDesigns } from "../../gallery/js/filter.js";
import { loadManifest } from "../../gallery/js/manifest-loader.js";

const manifest = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../gallery/manifest.json"), "utf8"));
const codes = languages.map(({ code }) => code);
const translated = ["ms", "ja", "ko", "vi"]; // zh predates this work and PF-055 keeps its English style there
// Strings that may equal the English text in a translated language (pure proper nouns); empty on purpose.
const sameAsEnglishAllowed = new Set([]);

describe("gallery manifest translations", () => {
  it("has a clean, non-empty title and style in every supported language", () => {
    for (const item of manifest) for (const field of ["title", "style"]) for (const code of codes) {
      const value = item[field][code];
      expect(value, `${item.no} ${field}.${code}`).toEqual(expect.any(String));
      expect(value.trim(), `${item.no} ${field}.${code}`).not.toBe("");
      expect(value, `${item.no} ${field}.${code}`).not.toMatch(/\?\?|�/);
    }
  });
  it("does not leave a non-English string identical to English unless allowed", () => {
    for (const item of manifest) for (const field of ["title", "style"]) for (const code of translated) {
      const value = item[field][code];
      if (value === item[field].en) expect(sameAsEnglishAllowed.has(`${item.no}.${field}.${code}`), `${item.no} ${field}.${code} equals English`).toBe(true);
    }
  });
  it("keeps the ' / ' separators of the English style in every language", () => {
    for (const item of manifest) for (const code of codes) {
      expect(item.style[code].split(" / ").length, `${item.no} style.${code}`).toBe(item.style.en.split(" / ").length);
    }
  });
  it("finds designs by their Japanese, Korean, Vietnamese and Malay titles and styles", () => {
    const find = (query) => filterDesigns(manifest, { query }).map(({ no }) => no);
    expect(find("Meridian エンタープライズ発注書")).toEqual(["PF-064"]);
    expect(find("납품서")).toContain("PF-003");
    expect(find("Phiếu giao hàng")).toContain("PF-003");
    expect(find("Nota Penghantaran Fieldway")).toEqual(["PF-003"]);
    expect(find("Xanh rừng / trắng ngà")).toEqual(["PF-067"]);
    expect(find("ミッドナイト / カッパー")).toEqual(["PF-065"]);
  });
  it("rejects a manifest entry that lacks any one of the six languages", async () => {
    const original = globalThis.fetch;
    try {
      for (const code of ["ms", "ja", "ko", "vi"]) {
        const broken = structuredClone(manifest[0]);
        delete broken.title[code];
        globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [broken] });
        await expect(loadManifest("../manifest.json")).rejects.toThrow("invalid entries");
      }
      globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => manifest });
      await expect(loadManifest("../manifest.json")).resolves.toHaveLength(manifest.length);
    } finally { globalThis.fetch = original; }
  });
});
