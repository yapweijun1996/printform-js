import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrintFormFormatter } from "../src/printform/formatter/PrintFormFormatter.js";
import { getPrintformConfig } from "../src/printform/config.js";
import { FOOTER_OVERRIDES } from "./fixtures/footer-flow.js";

// jsdom has no layout: model the authored block heights as in footer-flow.test.js.
function declaredHeight(node) {
  return Number.parseFloat(node.style.height) || Array.from(node.children).reduce((sum, child) => sum + declaredHeight(child), 0);
}

function renderFixture(html, overrides = {}) {
  const form = document.createElement("div");
  form.className = "printform";
  form.dataset.papersizeHeight = "1000";
  form.dataset.repeatHeader = "n";
  form.innerHTML = html;
  document.body.append(form);
  const config = getPrintformConfig(form, { ...FOOTER_OVERRIDES, ...overrides });
  return { form, formatter: new PrintFormFormatter(form, config) };
}

function fixture(chrome, rowHeight = 600, overrides = {}) {
  return renderFixture(`${chrome}<div class="prowitem"><div style="height:${rowHeight}px"><svg width="100" height="${rowHeight}"></svg></div></div>`, overrides);
}

const header = '<div class="pheader" style="height:500px">BIG</div>';
function lines(count) {
  return Array.from({ length: count }, (_, index) => `line ${index + 1}`);
}
function paragraphs(count) {
  return lines(count).map(line => `<p style="height:20px;margin:0">${line}</p>`).join("");
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const height = declaredHeight(this);
    return { x: 0, y: 0, left: 0, right: 750, top: 0, bottom: height, width: 750, height };
  });
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((node, pseudo) =>
    pseudo ? { content: "none" } : getComputedStyle(node));
});

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

describe("atomic row continuation budget", () => {
  it.each([["prowitem", 35], ["ptac", 35], ["prowitem", 70]])("keeps the first 25 of %s's %i lines on the header page", (kind, count) => {
    const { formatter } = renderFixture(`${header}<div class="${kind}">${paragraphs(count)}</div>`);
    const output = formatter.format();
    const pages = Array.from(output.querySelectorAll(".printform_page"));
    expect(pages.map(page => Array.from(page.querySelectorAll("p"), node => node.textContent))).toEqual([
      lines(count).slice(0, 25), lines(count).slice(25)
    ]);
    expect(pages.map(declaredHeight)).toEqual([1000, (count - 25) * 20]);
    expect(pages[0].querySelector(".pheader_processed")).not.toBeNull();
    expect(pages[1].querySelector(".pheader_processed")).toBeNull();
  });

  it("keeps splittable text on the header page and moves the large atomic element to the continuation", () => {
    const { formatter } = renderFixture(`${header}<div class="prowitem">${paragraphs(5)}<div style="height:600px"><svg width="100" height="600"></svg></div><p style="height:20px;margin:0">Tail</p></div>`);
    const output = formatter.format();
    const pages = Array.from(output.querySelectorAll(".printform_page"));
    expect(pages.map(page => Array.from(page.querySelectorAll("p"), node => node.textContent))).toEqual([lines(5), ["Tail"]]);
    expect(pages[0].querySelector("svg")).toBeNull();
    expect(pages[1].querySelector("svg").getAttribute("height")).toBe("600");
    expect(output.querySelectorAll("svg")).toHaveLength(1);
    expect(pages.map(declaredHeight)).toEqual([600, 620]);
  });

  it("moves an explicitly indivisible text row intact onto a continuation", () => {
    const { formatter } = renderFixture(`${header}<div class="prowitem" data-pf-keep-together="true">${paragraphs(35)}</div>`);
    const output = formatter.format();
    const pages = Array.from(output.querySelectorAll(".printform_page"));
    expect(pages.map(page => Array.from(page.querySelectorAll("p"), node => node.textContent))).toEqual([[], lines(35)]);
    expect(output.querySelectorAll("[data-pf-fragment-index]")).toHaveLength(0);
  });

  it.each([
    ["header", '<div class="pheader" style="height:500px">BIG</div>', {}, ".pheader_processed"],
    ["document info", '<div class="pheader" style="height:100px">Repeated</div><div class="pdocinfo" style="height:500px">BIG</div><div class="pfooter" style="height:100px">Repeated footer</div>',
      { repeatHeader: true, repeatDocinfo: false, repeatFooter: true }, ".pdocinfo_processed"]
  ])("moves an intact SVG row past first-only %s", (_name, chrome, overrides, selector) => {
    const { formatter } = fixture(chrome, 600, overrides);
    const output = formatter.format();
    const pages = Array.from(output.querySelectorAll(".printform_page"));
    expect(pages).toHaveLength(2);
    expect(pages[0].querySelector(selector)).not.toBeNull();
    expect(pages[1].querySelector(selector)).toBeNull();
    expect(pages[0].querySelector(".prowitem_processed")).toBeNull();
    const row = pages[1].querySelector(".prowitem_processed");
    expect(row.querySelector("svg").getAttribute("height")).toBe("600");
    expect(row.hasAttribute("data-pf-fragment-index")).toBe(false);
    expect(output.querySelectorAll("svg")).toHaveLength(1);
    expect(pages.every(page => declaredHeight(page) <= 1000)).toBe(true);
  });

  it.each([
    ["repeated header", '<div class="pheader" style="height:500px">BIG</div>', 600, { repeatHeader: true }],
    ["repeated document info", '<div class="pdocinfo" style="height:500px">BIG</div>', 600, { repeatDocinfo: true }],
    ["repeated footer", '<div class="pfooter" style="height:500px">BIG</div>', 600, { repeatFooter: true }],
    ["paper height", '<div class="pheader" style="height:500px">BIG</div>', 1001, {}]
  ])("still rejects an atomic row exceeding the budget imposed by %s", (_name, chrome, height, overrides) => {
    const { form, formatter } = fixture(chrome, height, overrides);
    const original = form.outerHTML;
    expect(() => formatter.format()).toThrow(RangeError);
    expect(form.outerHTML).toBe(original);
    expect(form.isConnected).toBe(true);
    expect(document.querySelector(".printform_formatter,.printform_formatter_processed")).toBeNull();
  });
});
