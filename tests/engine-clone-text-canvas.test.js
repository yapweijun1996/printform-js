import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrintFormFormatter } from "../src/printform/formatter/PrintFormFormatter.js";
import { getPrintformConfig } from "../src/printform/config.js";
import { DomHelpers } from "../src/printform/dom.js";
import { cloneContentRange, contentBoundaries } from "../src/printform/text-ranges.js";
import { columnFlowChildren, packColumnFragment } from "../src/printform/formatter/column-flow.js";
import { FOOTER_OVERRIDES } from "./fixtures/footer-flow.js";

let pixels;
beforeEach(() => {
  // jsdom has no canvas bitmap. Track draws separately from DOM attributes.
  pixels = new WeakMap();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function () {
    if (this.dataset.noContext) return null;
    return { drawImage: source => pixels.set(this, pixels.get(source)) };
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const height = Number.parseFloat(this.style.height) || Array.from(this.children).reduce((sum, child) => sum + child.getBoundingClientRect().height, 0);
    return { x: 0, y: 0, left: 0, right: 260, top: 0, bottom: height, width: 260, height };
  });
});
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

describe("authored canvas cloning", () => {
  it.each([1, 2])("preserves every repeated header, row and footer bitmap with nUp=%s", nUp => {
    const form = document.createElement("div");
    form.className = "printform";
    form.innerHTML = '<div class="pheader" style="height:20px"><canvas data-pixel="header"></canvas></div>' +
      '<div class="prowitem" style="height:40px"><canvas data-pixel="row1"></canvas></div>' +
      '<div class="prowitem" style="height:40px"><canvas data-pixel="row2"></canvas></div>' +
      '<div class="pfooter" style="height:10px"><canvas data-pixel="footer"></canvas></div>' +
      '<div class="pfooter_pagenum" style="height:10px"><canvas data-pixel="page"></canvas><span data-page-number></span></div>';
    document.body.append(form);
    form.querySelectorAll("canvas").forEach(canvas => pixels.set(canvas, canvas.dataset.pixel));
    const options = { ...FOOTER_OVERRIDES, papersizeWidth: 260, papersizeHeight: 100, repeatHeader: true, repeatFooter: true, nUp };
    const output = new PrintFormFormatter(form, getPrintformConfig(form, options), options).format();
    expect(output.querySelectorAll(".printform_page")).toHaveLength(2);
    const canvases = Array.from(output.querySelectorAll("canvas"));
    expect(canvases.map(canvas => canvas.dataset.pixel)).toEqual(["header", "row1", "footer", "page", "header", "row2", "footer", "page"]);
    expect(canvases.map(canvas => pixels.get(canvas))).toEqual(canvases.map(canvas => canvas.dataset.pixel));
    expect(form.isConnected).toBe(false);
  });

  it("retains the correct atomic bitmap in each Range fragment", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>A<canvas></canvas>B<canvas></canvas>C</p>";
    root.querySelectorAll("canvas").forEach((canvas, i) => pixels.set(canvas, i + 1));
    const points = contentBoundaries(root);
    const canvases = points.slice(1).flatMap((_point, index) => Array.from(cloneContentRange(root, points, index, index + 1).querySelectorAll("canvas")));
    expect(canvases.map(canvas => pixels.get(canvas))).toEqual([1, 2]);
  });

  it("preserves canvas roots and skips empty or unavailable contexts", () => {
    const target = document.createElement("div");
    const source = document.createElement("canvas");
    pixels.set(source, "root");
    expect(pixels.get(DomHelpers.appendClone(target, source))).toBe("root");
    source.width = 0;
    expect(pixels.has(DomHelpers.appendClone(target, source))).toBe(false);
    source.width = 40;
    source.dataset.noContext = "true";
    expect(pixels.has(DomHelpers.appendClone(target, source))).toBe(false);
  });

  it("preserves column-flow canvases during final balancing", () => {
    const row = document.createElement("div");
    row.className = "ptac";
    row.dataset.pfColumns = "2";
    row.innerHTML = '<p style="height:20px"><canvas></canvas></p><p style="height:20px"><canvas></canvas></p>';
    row.querySelectorAll("canvas").forEach((canvas, i) => pixels.set(canvas, i + 1));
    const page = document.createElement("div");
    document.body.append(page);
    const result = packColumnFragment(row, columnFlowChildren(row), 0, page, 100, "10px");
    expect(result.end).toBe(2);
    expect(Array.from(result.fragment.querySelectorAll("canvas"), canvas => pixels.get(canvas))).toEqual([1, 2]);
  });
});
