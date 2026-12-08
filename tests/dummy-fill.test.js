import { describe, expect, it } from "vitest";
import { appendMeasuredDummyRows, createDummyRowItem } from "../src/printform/dummy.js";

// The measured fill before ENG-07, kept verbatim as the reference the batched
// fill must match: one clone per step, re-measured after every insertion.
function legacyAppend(config, target, availableHeight, measure, before = null) {
  if (!config.insertDummyRowItemWhileFormatTable || availableHeight <= 0) return 0;
  const initialHeight = measure(target);
  let usedHeight = 0;
  const template = createDummyRowItem(config);
  let maxRows = 1;
  for (let index = 0; index < maxRows; index += 1) {
    const node = template.cloneNode(true);
    target.insertBefore(node, before);
    const nextHeight = measure(target) - initialHeight;
    const increment = nextHeight - usedHeight;
    if (increment <= 0 || nextHeight > availableHeight) {
      node.remove();
      break;
    }
    usedHeight = nextHeight;
    if (index === 0) maxRows = Math.floor(availableHeight / increment);
  }
  return usedHeight;
}

const config = { insertDummyRowItemWhileFormatTable: true, heightOfDummyRowItem: 20 };

// jsdom has no layout: the container height is a chosen function of how many
// dummy clones it holds, so each layout shape below is reproducible.
function run(fill, cumulative, available) {
  const target = document.createElement("div");
  target.innerHTML = '<div class="row">row</div><div class="pfooter_processed">footer</div>';
  const footer = target.lastElementChild;
  let calls = 0;
  const measure = (node) => {
    calls += 1;
    return 40 + cumulative(node.querySelectorAll(":scope > .prowitem_dummy").length);
  };
  const height = fill(config, target, available, measure, footer);
  const order = Array.from(target.children, (node) => node.classList.contains("prowitem_dummy") ? "dummy" : node.className);
  return { height, order, calls };
}

const LAYOUTS = {
  "uniform 20px rows": [(n) => n * 20, 95],
  "budget exactly filled": [(n) => n * 20, 100],
  "sub-pixel rows that fit": [(n) => Math.round(n * 18.4), 92],
  "sub-pixel rows whose last row overflows": [(n) => Math.round(n * 18.4), 91],
  "third clone collapses to zero height": [(n) => [0, 20, 40, 40, 60, 80][n], 100],
  "third clone is taller than the first": [(n) => [0, 20, 40, 65][n], 60],
  "a later clone shrinks the container": [(n) => [0, 20, 40, 30, 50][n], 80],
  "only one row fits": [(n) => n * 20, 39],
  "first row is taller than the budget": [(n) => n * 20, 19],
  "first row has no height": [() => 0, 100]
};

describe("measured dummy fill (ENG-07)", () => {
  it.each(Object.entries(LAYOUTS))("matches the per-row fill for %s", (_, [cumulative, available]) => {
    const expected = run(legacyAppend, cumulative, available);
    const actual = run(appendMeasuredDummyRows, cumulative, available);
    expect(actual.height).toBe(expected.height);
    expect(actual.order).toEqual(expected.order);
    expect(actual.calls).toBeLessThanOrEqual(expected.calls + 1);
  });

  it("measures three times for uniform rows instead of once per row", () => {
    const uniform = (n) => n * 20;
    expect(run(legacyAppend, uniform, 400).calls).toBe(21);
    const actual = run(appendMeasuredDummyRows, uniform, 400);
    expect(actual.calls).toBe(3);
    expect(actual.height).toBe(400);
    expect(actual.order.filter((name) => name === "dummy")).toHaveLength(20);
    expect(actual.order.at(-1)).toBe("pfooter_processed");
  });

  it("keeps the disabled switch and an empty budget as no-ops", () => {
    const uniform = (n) => n * 20;
    expect(run((c, ...rest) => appendMeasuredDummyRows({ ...c, insertDummyRowItemWhileFormatTable: false }, ...rest), uniform, 100))
      .toMatchObject({ height: 0, calls: 0 });
    expect(run(appendMeasuredDummyRows, uniform, 0)).toMatchObject({ height: 0, calls: 0 });
  });
});
