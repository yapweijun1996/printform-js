import { describe, expect, it } from "vitest";
import { cloneContentRange, contentBoundaries } from "../src/printform/text-ranges.js";

function split(html, cut) {
  const root = document.createElement("div");
  root.innerHTML = html;
  const points = contentBoundaries(root);
  return [cloneContentRange(root, points, 0, cut), cloneContentRange(root, points, cut, points.length - 1)];
}

describe("ordered list Range continuations", () => {
  it.each([
    ["", "", 3, 1],
    ['start="5"', "", 7, 5],
    ["reversed", "", 2, 4],
    ['reversed start="10"', "", 8, 10],
    ["", 'value="20"', 21, 1],
    ["reversed", 'value="20"', 19, 4]
  ])("continues the original ordinal with %s and %s", (attributes, value, next, first) => {
    const [head, tail] = split(`<ol ${attributes}><li>A</li><li ${value}>B</li><li>C</li><li>D</li></ol>`, 2);
    expect(head.querySelector("ol").start).toBe(first);
    expect(tail.querySelector("ol").start).toBe(next);
    expect(tail.querySelector("ol").hasAttribute("reversed")).toBe(attributes.includes("reversed"));
    expect(head.textContent + tail.textContent).toBe("ABCD");
  });

  it("suppresses only the marker of a partially consumed list item", () => {
    const [head, tail] = split('<ol start="7"><li><strong>ABC</strong></li><li>D</li></ol>', 1);
    expect(head.querySelector("li").style.listStyleType).toBe("");
    expect(tail.querySelector("ol").start).toBe(7);
    expect(tail.querySelector("li").style.listStyleType).toBe("none");
    expect(tail.querySelector("li:last-child").style.listStyleType).toBe("");
    expect(tail.textContent).toBe("BCD");
  });

  it("continues nested lists independently when both ancestor items span a cut", () => {
    const [head, tail] = split('<ol start="5"><li>A<ol reversed><li>B</li><li>CD</li><li>E</li></ol></li><li>F</li></ol>', 3);
    expect(head.textContent + tail.textContent).toBe("ABCDEF");
    expect(Array.from(tail.querySelectorAll("ol"), list => list.start)).toEqual([5, 2]);
    expect(Array.from(tail.querySelectorAll("li"), item => item.style.listStyleType)).toEqual(["none", "none", "", ""]);
  });
});
