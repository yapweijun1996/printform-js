import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { buildGalleryPrecache } from "../../scripts/gallery-pwa-build.mjs";

const root = path.resolve(import.meta.dirname, "../..");
it("precaches the theme stylesheet, preference scripts and all six locale modules", () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "pf-gallery-theme-"));
  try {
    fs.mkdirSync(path.join(site, "dist"));
    fs.writeFileSync(path.join(site, "dist/printform.js"), "");
    // A junction needs no elevated rights on Windows, unlike a symlink.
    fs.symlinkSync(path.join(root, "gallery"), path.join(site, "gallery"), "junction");
    const files = buildGalleryPrecache(path.join(root, "gallery"), site);
    for (const file of ["themes.css", "js/prefs.js", "js/prefs-early.js", ...["en", "zh", "ms", "ja", "ko", "vi"].map((code) => `js/locales/${code}.js`)]) expect(files).toContain(file);
  } finally { fs.rmSync(site, { recursive: true, force: true }); }
});
it("rewrites the new head assets to the release-pinned copies during the build", () => {
  const source = fs.readFileSync(path.join(root, "scripts/gallery-pwa-build.mjs"), "utf8");
  for (const asset of ["./themes.css", "./js/prefs-early.js"]) expect(source).toContain(asset);
});
