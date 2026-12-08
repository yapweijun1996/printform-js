import { DomHelpers } from "../dom.js";
import { contentBoundaries } from "../text-ranges.js";

// ENG-04: choose how much of a split cell fits, with few forced layouts.
// See docs/PAGINATION_ENG04_SPLIT_DESIGN_2026-12-08.md.
const MAX_LOCAL_STEPS = 3;
const MAX_EMPTY_SCAN = 16;

// Largest index in (end, high] for which fitsAt is true, assuming fitsAt(end).
export function binarySearchEnd(fitsAt, end, high) {
  let low = end + 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (fitsAt(middle)) { end = middle; low = middle + 1; }
    else high = middle - 1;
  }
  return end;
}

// Largest fitting cut candidate in (end, high), starting the real-layout checks
// at `guess`; null when none fits nearby, so the caller can use binary search.
// fitsAt(end) is known true and fitsAt(high) known false.
function candidateSearch(fitsAt, end, high, isCandidate, guess) {
  let index = Math.min(Math.max(guess, end), high - 1);
  while (index > end && !isCandidate(index)) index -= 1;
  let steps = 0;
  if (index > end && !fitsAt(index)) {
    for (let prev = index - 1; prev > end; prev -= 1) {
      if (!isCandidate(prev)) continue;
      if (fitsAt(prev)) return prev;
      if (++steps >= MAX_LOCAL_STEPS) return null;
    }
    return null;
  }
  for (let next = index + 1; ; next = index + 1) {
    while (next < high && !isCandidate(next)) next += 1;
    if (next >= high || !fitsAt(next)) break;
    index = next;
    if (++steps >= MAX_LOCAL_STEPS) return null;
  }
  return index > end ? index : null;
}

// For a monotone fitsAt, the result after preferWordBoundary equals that of the
// plain binary search: the whole window is tried first, then the largest fitting
// candidate is found next to the estimate. A missing estimate, no fitting
// candidate or a long walk falls back to the plain binary search.
export function findFittingEnd({ fitsAt, end, high, isCandidate, estimate, eligible = true }) {
  if (!eligible || high <= end) return binarySearchEnd(fitsAt, end, high);
  if (fitsAt(high)) return high;
  const guess = estimate();
  const found = Number.isInteger(guess) ? candidateSearch(fitsAt, end, high, isCandidate, guess) : null;
  return found ?? binarySearchEnd(fitsAt, end, high);
}

// Line positions are only comparable for horizontal, greedily wrapped text.
export function geometryEligible(target) {
  const doc = target.ownerDocument;
  if (typeof doc.createRange().getClientRects !== "function") return false;
  const style = doc.defaultView?.getComputedStyle(target);
  if (!style) return false;
  const wrap = `${style.textWrap || ""} ${style.textWrapStyle || ""}`;
  return (style.writingMode || "horizontal-tb") === "horizontal-tb" && !/balance|pretty/.test(wrap);
}

// Read-only estimate from the layout of the whole window [cursor, high], which
// must be the current content of `target`: the last source boundary whose
// grapheme bottom stays above the overflow. Never decides the cut by itself.
export function estimateFromLineGeometry({ target, fragment, budget, cursor, end, high }) {
  const overflow = DomHelpers.measureHeightRaw(fragment) - budget;
  if (!(overflow > 0)) return null;
  const points = contentBoundaries(target);
  if (points.length !== high - cursor + 1) return null;
  const range = target.ownerDocument.createRange();
  const bottomAt = (index) => {
    for (let at = index; at > 0 && at > index - MAX_EMPTY_SCAN; at -= 1) {
      range.setStart(points[at - 1].node, points[at - 1].offset);
      range.setEnd(points[at].node, points[at].offset);
      let bottom = -Infinity;
      for (const rect of range.getClientRects()) if (rect.width || rect.height) bottom = Math.max(bottom, rect.bottom);
      if (bottom > -Infinity) return bottom;
    }
    return -Infinity;
  };
  const limit = bottomAt(points.length - 1) - overflow;
  if (!Number.isFinite(limit)) return null;
  let low = end - cursor, last = high - cursor - 1, best = low;
  while (low <= last) {
    const middle = (low + last) >> 1;
    if (bottomAt(middle) <= limit + 0.01) { best = middle; low = middle + 1; }
    else last = middle - 1;
  }
  return cursor + best;
}
