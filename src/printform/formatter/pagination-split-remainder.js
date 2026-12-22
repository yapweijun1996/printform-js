import { DomHelpers } from "../dom.js";
import { fragmentMeasuredRow } from "./fragment-row.js";
import { continuationBudget } from "./measured-rows.js";
import { fitsWithinHeight } from "./pagination-fit.js";

let remainderSequence = 0;

// A row with data-pf-split-row="true", or a long terms block (see expandMeasuredRows), may be
// split so that its first fragment fills the space left on the current page. Other rows that
// do not fit move to the next page whole.
export function wantsRemainderSplit(row) {
  return (row?.dataset?.pfSplitRow === "true" || Boolean(row?.pfFallbackFragments)) &&
    !row.hasAttribute("data-pf-fragment-index");
}

// Swaps a long terms block for its pre-cut chunks when it cannot be split against the page.
export function useFallbackFragments(sections, rowHeightCache, index, row) {
  const fragments = row.pfFallbackFragments;
  row.replaceWith(...fragments);
  sections.rows.splice(index, 1, ...fragments);
  rowHeightCache.splice(index, 1, ...fragments.map((fragment) => DomHelpers.measureHeight(fragment)));
}

const hasContent = (cell) => cell.textContent.trim() !== "" || Boolean(cell.querySelector("svg,img,canvas"));

// A split that places nothing of some non-empty cell on the first page would leave the rest of
// the row (e.g. the description) stranded away from that cell. Only checked for plain one-row
// tables, where source and fragment cells line up one to one.
function leavesContentCellEmpty(row, first) {
  const source = Array.from(row.querySelectorAll("td,th"));
  const placed = Array.from(first.querySelectorAll("td,th"));
  if (source.length !== placed.length) return false;
  return source.some((cell, index) => hasContent(cell) && !hasContent(placed[index]));
}

// Returns true when `row` was replaced by fragments and the first one is on the current page.
// Returns false (and leaves page and source untouched) when the row cannot be split here, so
// the caller falls back to "move the whole row to the next page".
export function trySplitIntoPageRemainder(formatter, ctx) {
  const { container, row, priorHeight, pageLimit, repeatingHeight, sections, heights, footerState, baseClass } = ctx;
  const remainder = pageLimit - priorHeight;
  const fullBudget = continuationBudget(formatter, sections, heights, footerState, row);
  if (!(remainder > 0) || !(fullBudget > 0) ||
      (!formatter.isPtacRow(row) && remainder >= fullBudget)) return null;
  let fragments;
  try {
    fragments = fragmentMeasuredRow(row, {
      height: fullBudget, firstHeight: formatter.isPtacRow(row) ? remainder : Math.min(remainder, fullBudget),
      width: formatter.config.papersizeWidth,
      sourceId: `pf-rem-${++remainderSequence}`,
      maxWords: Infinity
    });
  } catch (error) {
    if (error instanceof RangeError) return null; // does not fit intact: keep legacy behaviour
    throw error;
  }
  if (fragments.length < 2) return null;
  const [first, ...rest] = fragments;
  if (leavesContentCellEmpty(row, first)) return null; // would orphan e.g. a description from its remarks
  const placed = DomHelpers.appendRowItem(container, first, null, 0, baseClass);
  DomHelpers.markAsProcessed(placed, baseClass);
  const used = formatter.measureContentHeight(container, repeatingHeight);
  if (!fitsWithinHeight(used, pageLimit)) { // real layout disagrees with the estimate
    container.removeChild(placed);
    return null;
  }
  row.replaceWith(...fragments);
  rest[0].classList.add("tb_page_break_before"); // the page is full: continue on the next one
  return { rest, currentHeight: used };
}
