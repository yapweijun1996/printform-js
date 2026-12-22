import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../src/printform.js";

const overrides = {
  papersizeWidth: 300, papersizeHeight: 400,
  insertDummyRowItemWhileFormatTable: false,
  insertDummyRowWhileFormatTable: false,
  insertFooterSpacerWhileFormatTable: false,
  insertFooterSpacerWithDummyRowItemWhileFormatTable: false,
  fillPageHeightAfterFooter: false
};

function hasLayout(element) {
  for (let node = element; node; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return false;
  }
  return true;
}

function declaredHeight(node) {
  if (!hasLayout(node)) return 0;
  return Number.parseFloat(node.style.height) ||
    Array.from(node.children).reduce((sum, child) => sum + declaredHeight(child), 0);
}

function formWith(html, parent = document.body) {
  const form = document.createElement("div");
  form.className = "printform";
  form.innerHTML = html;
  parent.append(form);
  return form;
}

function row(text, attributes = "", classes = "") {
  return `<div class="prowitem ${classes}" style="height:30px" ${attributes}>${text}</div>`;
}

function pageContents(output = document) {
  return Array.from(output.querySelectorAll(".printform_page"), page =>
    Array.from(page.querySelectorAll(".prowheader_processed, .prowitem_processed"), node => node.textContent));
}

const fiveRows = Array.from({ length: 5 }, (_, i) => row(`ROW${i + 1};`)).join("");
const headerAndRows = '<div class="pheader" style="height:40px">HDR</div>' + fiveRows +
  '<div class="pfooter" style="height:30px">TOTAL</div>';
const breakMarker = '<div class="prowitem tb_page_break_before"></div>';

beforeEach(async () => {
  await api.formatAll();
  document.body.replaceChildren();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const height = declaredHeight(this);
    const width = hasLayout(this) ? 300 : 0;
    return { x: 0, y: 0, left: 0, right: width, top: 0, bottom: height, width, height };
  });
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function () {
    return hasLayout(this) ? [this.getBoundingClientRect()] : [];
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  document.head.querySelectorAll("[data-rows-test]").forEach(node => node.remove());
});

describe("bug 1: unavailable form layout", () => {
  it.each(["ancestor", "stylesheet"])("rejects a hidden %s and retries without losing rows", async (kind) => {
    const wrapper = document.createElement("div");
    document.body.append(wrapper);
    const form = formWith(headerAndRows, wrapper);
    form.dataset.papersizeHeight = "300";
    const style = document.createElement("style");
    style.dataset.rowsTest = "";
    if (kind === "ancestor") wrapper.style.display = "none";
    else {
      style.textContent = ".printform { display: none; }";
      document.head.append(style);
    }
    const before = wrapper.innerHTML;
    const firstRow = form.querySelector(".prowitem");
    const listener = vi.fn();
    firstRow.addEventListener("click", listener);

    const failure = await api.formatAll(overrides).catch(error => error);
    expect(failure).toBeInstanceOf(AggregateError);
    expect(failure.errors[0].message).toMatch(/layout box/i);
    expect(failure.report).toEqual({ formattedCount: 0, failedCount: 1 });
    expect(window.__printFormProcessed).toBe(false);
    expect(wrapper.innerHTML).toBe(before);
    expect(form.querySelector(".prowitem")).toBe(firstRow);
    firstRow.click();
    expect(listener).toHaveBeenCalledOnce();

    wrapper.style.display = "";
    style.remove();
    expect(await api.formatAll(overrides)).toEqual({ formattedCount: 1, failedCount: 0 });
    expect(pageContents()).toEqual([["ROW1;", "ROW2;", "ROW3;", "ROW4;", "ROW5;"]]);
    expect(document.body.textContent).toContain("TOTAL");
    expect(window.__printFormProcessed).toBe(true);
  });

  it.each(["visibility:hidden", "position:absolute;left:-10000px"])("formats a laid-out form with %s", async (style) => {
    const form = formWith(headerAndRows);
    form.style.cssText = style;
    expect(await api.formatAll(overrides)).toEqual({ formattedCount: 1, failedCount: 0 });
    expect(pageContents()).toEqual([["ROW1;", "ROW2;", "ROW3;", "ROW4;", "ROW5;"]]);
  });
});

describe("bug 4: explicit table transition", () => {
  it.each(["true", "false"])("places the next table header with its row (repeat=%s)", (repeat) => {
    const form = formWith(
      '<div class="prowheader" data-pf-table-id="A" style="height:20px">COL-A</div>' +
      `<div class="prowheader" data-pf-table-id="B" data-pf-repeat-rowheader="${repeat}" style="height:20px">COL-B</div>` +
      row("item-A", 'data-pf-table-id="A"') + row("item-B", 'data-pf-table-id="B"', "tb_page_break_before")
    );
    expect(pageContents(api.format(form, overrides))).toEqual([["COL-A", "item-A"], ["COL-B", "item-B"]]);
  });
});

describe("bug 6: zero-height break markers", () => {
  it("starts the next actual row on page two after an empty break marker", () => {
    const form = formWith(row("ROW1") + row("ROW2") + breakMarker + row("AFTER"));
    expect(pageContents(api.format(form, overrides))).toEqual([["ROW1", "ROW2"], ["AFTER"]]);
  });

  it("coalesces consecutive markers and ignores leading and trailing markers", () => {
    const form = formWith(breakMarker + row("ROW1") + breakMarker + breakMarker + row("AFTER") + breakMarker);
    expect(pageContents(api.format(form, overrides))).toEqual([["ROW1"], ["AFTER"]]);
  });

  it("honors an explicit break on the first nonempty row", () => {
    const form = formWith(row("FIRST", "", "tb_page_break_before") + row("SECOND"));
    expect(pageContents(api.format(form, overrides))).toEqual([[], ["FIRST", "SECOND"]]);
  });

  it("keeps the document header on page one when the first body row has an explicit break", () => {
    const form = formWith('<div class="pheader" style="height:40px">HDR</div>' +
      row("FOOTER", "", "tb_page_break_before"));
    const output = api.format(form, { ...overrides, repeatHeader: false });
    expect(Array.from(output.querySelectorAll(".printform_page"), page => page.textContent))
      .toEqual(["HDR", "FOOTER"]);
  });
});
