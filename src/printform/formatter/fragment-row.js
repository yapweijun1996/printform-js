import { DomHelpers } from "../dom.js";
import { cloneAuthoredContent } from "../clone-content.js";
import { cloneContentRange, contentBoundaries, hasGeneratedContent, isKeepTogetherContent } from "../text-ranges.js";
import { wordCeilingEnd } from "../text.js";
import { measuredCellLayout } from "./fragment-table.js";
import { estimateFromLineGeometry, findFittingEnd, geometryEligible } from "./split-search.js";

const POLICIES = new Set(["split", "first", "last", "repeat"]);

function fail(row, reason) {
  throw new RangeError(`Printform row exceeds configured height; unsplittable content or chrome does not fit (${row.dataset.pfSourceRow || row.id || "row"}: ${reason})`);
}


function fits(row, height, width) {
  if (DomHelpers.measureHeightRaw(row) > height + 0.01) return false;
  const rect = row.getBoundingClientRect();
  if (rect.width > width + 0.01 || row.scrollWidth > rect.width + 1) return false;
  const contained = Array.from(row.querySelectorAll("td,th,img,svg,canvas")).every((node) => {
    const child = node.getBoundingClientRect();
    return child.left >= rect.left - 0.01 && child.right <= rect.right + 0.01 &&
      node.scrollWidth <= node.clientWidth + 1;
  });
  if (!contained) return false;
  const walker = row.ownerDocument.createTreeWalker(row, 4);
  const range = row.ownerDocument.createRange();
  if (typeof range.getClientRects !== "function") return true;
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    const owner = walker.currentNode.parentElement.closest("td,th") || row;
    const bounds = owner.getBoundingClientRect();
    if (Array.from(range.getClientRects()).some((text) => text.width > 0 &&
      (text.left < bounds.left - 0.01 || text.right > bounds.right + 0.01)) &&
      hasVisibleTextOverflow(walker.currentNode, bounds, range)) return false;
  }
  return true;
}

// Browsers can place preserved wrapping spaces just outside a cell even when
// all visible glyphs fit. Only perform this slower check after a range exceeds
// the boundary, so actual clipped letters still fail the fit test.
function hasVisibleTextOverflow(node, bounds, range) {
  let offset = 0;
  for (const character of node.nodeValue) {
    const end = offset + character.length;
    if (!/\s/u.test(character)) {
      range.setStart(node, offset);
      range.setEnd(node, end);
      if (Array.from(range.getClientRects()).some((rect) => rect.width > 0 &&
        (rect.left < bounds.left - 0.01 || rect.right > bounds.right + 0.01))) return true;
    }
    offset = end;
  }
  return false;
}

const LATIN_CHAR = /[A-Za-z0-9À-ɏ]/;

// True when the boundary sits between two Latin letters/digits (inside a word).
function insideLatinWord(point) {
  const text = point.node.nodeType === 3 ? point.node.nodeValue : "";
  return Boolean(point.inWord) && LATIN_CHAR.test(text[point.offset - 1] || "") && LATIN_CHAR.test(text[point.offset] || "");
}

// Prefer ending a fragment between words. Falls back to the exact fitting boundary when the
// current word is the only content that fits (no earlier boundary after `cursor`), so progress
// is never lost. Text without spaces (CJK etc.) is untouched: it never counts as a Latin word.
function preferWordBoundary(points, cursor, end) {
  let back = end;
  while (back > cursor && insideLatinWord(points[back])) back -= 1;
  return back > cursor ? back : end;
}

// Cells advance through the same DOM Range flow, including cells whose table
// grid rectangle intersects several logical rows or physical continuations.
// `firstHeight` (optional) is the budget of the FIRST fragment only: the space left on the
// current page. Later fragments keep the full-page `height`. Omitted = old behaviour.
export function fragmentMeasuredRow(row, { height, firstHeight = height, width, sourceId, maxWords = Infinity }) {
  const readabilitySplit = Number.isFinite(maxWords) && (row.textContent.match(/\S+/g) || []).length > maxWords;
  const keepTogether = isKeepTogetherContent(row);
  if (DomHelpers.measureHeightRaw(row) <= firstHeight + 0.01 && (!readabilitySplit || keepTogether)) return [row];
  if (!(firstHeight > 0) || !(height > 0) || keepTogether) fail(row, "atomic row or no body budget");
  const layout = measuredCellLayout(row, width, fail);
  if ([row, ...layout.rows, ...layout.cells.map(cell => cell.source)].some(hasGeneratedContent)) {
    fail(row, "generated row/cell chrome cannot be duplicated across continuations");
  }
  const flows = new Map(layout.cells.map((cell) => {
    const source = cell.source;
    let policy = source.dataset.pfCellPolicy || "split";
    if (!POLICIES.has(policy)) fail(row, `unknown cell policy ${policy}`);
    if (policy === "split" && (source.dataset.pfKeepTogether === "true" ||
      source.dataset.pfFormat === "currency" || source.dataset.pfMonetary === "currency")) policy = "first";
    return [cell, { policy, points: policy === "split" ? contentBoundaries(source) : null, cursor: 0, emitted: false }];
  }));
  const fragments = [];
  let startRow = 0;
  while (startRow < layout.rows.length) {
    const budget = fragments.length === 0 ? firstHeight : height;
    let best = null;
    for (let endRow = startRow + 1; endRow <= layout.rows.length; endRow += 1) {
      const candidate = layout.slice(startRow, endRow, fragments.length === 0);
      const { fragment, targets } = candidate;
      if (row.tagName !== "TABLE") targets.set(layout.cells[0], fragment);
      const visibility = fragment.style.visibility;
      fragment.style.visibility = "hidden";
      row.parentNode.insertBefore(fragment, row);
      let viable = false;
      try {
        // Reserve indivisible content before measuring any text. In particular,
        // a last-policy amount cannot be displaced by a greedy description.
        targets.forEach((target, cell) => {
          const flow = flows.get(cell);
          if (flow.policy === "split") {
            const selected = best?.ends.get(cell) ?? flow.cursor;
            target.append(cloneContentRange(cell.source, flow.points, flow.cursor, selected));
          } else if (flow.policy === "repeat" || (flow.policy === "first" && !flow.emitted) ||
            (flow.policy === "last" && cell.end <= endRow)) {
            target.append(...Array.from(cell.source.childNodes, cloneAuthoredContent));
          }
        });
        if (!fits(fragment, budget, width)) {
          if (!best) fail(row, "atomic cell, row or table chrome cannot fit intact");
          break;
        }
        const ends = new Map();
        targets.forEach((target, cell) => {
          const flow = flows.get(cell);
          if (flow.policy !== "split") return;
          const start = best?.ends.get(cell) ?? flow.cursor;
          const high = wordCeilingEnd(flow.points, flow.cursor, maxWords);
          const fitsAt = (index) => {
            target.replaceChildren(cloneContentRange(cell.source, flow.points, flow.cursor, index));
            return fits(fragment, budget, width);
          };
          let end = findFittingEnd({
            fitsAt, end: start, high, eligible: geometryEligible(target),
            isCandidate: (index) => !insideLatinWord(flow.points[index]),
            estimate: () => estimateFromLineGeometry({ target, fragment, budget, cursor: flow.cursor, end: start, high })
          });
          end = preferWordBoundary(flow.points, flow.cursor, end);
          target.replaceChildren(cloneContentRange(cell.source, flow.points, flow.cursor, end));
          ends.set(cell, end);
        });
        const complete = Array.from(targets.keys()).every((cell) => {
          const flow = flows.get(cell);
          return cell.end > endRow || flow.policy !== "split" || ends.get(cell) === flow.points.length - 1;
        });
        targets.forEach((target, cell) => {
          if (flows.get(cell).policy === "last" && (cell.end > endRow || (!complete && cell.end === endRow))) target.replaceChildren();
        });
        const progress = complete || Array.from(ends).some(([cell, end]) => end > flows.get(cell).cursor);
        if (!progress) fail(row, "cell has an atomic element, grapheme or fixed chrome larger than its budget");
        fragment.style.visibility = visibility;
        best = { fragment, ends, targets, endRow, complete };
        viable = true;
        if (!complete) break;
      } finally {
        fragment.remove();
        if (!viable) fragment.style.visibility = visibility;
      }
    }
    if (!best) fail(row, "table continuation made no progress");
    best.ends.forEach((end, cell) => { flows.get(cell).cursor = end; });
    best.targets.forEach((_target, cell) => {
      if (flows.get(cell).policy === "first") flows.get(cell).emitted = true;
    });
    fragments.push(best.fragment);
    startRow = best.complete ? best.endRow : best.endRow - 1;
  }
  fragments.forEach((fragment, index) => {
    fragment.dataset.pfSourceRow = sourceId;
    fragment.dataset.pfFragmentIndex = String(index);
    fragment.dataset.pfFragmentCount = String(fragments.length);
    if (index > 0) fragment.classList.remove("tb_page_break_before");
  });
  return fragments;
}
