import { fragmentMeasuredRow } from "./fragment-row.js";
import { columnFlowChildren } from "./column-flow.js";
import { DEFAULT_READABILITY_WORD_LIMIT } from "../text.js";
import { isKeepTogetherContent } from "../text-ranges.js";

let documentSequence = 0;
const RESERVED = ["data-pf-source-row", "data-pf-fragment-index", "data-pf-fragment-count"];

export function resetFragmentMetadata(form) {
  [form, ...form.querySelectorAll(RESERVED.map((name) => `[${name}]`).join(","))].forEach((node) => {
    RESERVED.forEach((name) => node.removeAttribute(name));
  });
}

// Body height available to one row on a fresh continuation page.
export function continuationBudget(formatter, sections, heights, footerState, row) {
  const headerHeight = formatter.config.repeatHeader ? heights.header || 0 : 0;
  const docInfoHeight = sections.docInfos.reduce((sum, info) =>
    sum + (formatter.config[info.repeatFlag] ? heights.docInfos[info.key] || 0 : 0), 0);
  const tableId = formatter.getRowTableId(row);
  const rowHeaderHeight = formatter.shouldSkipRowHeaderForRow(row) || !formatter.getSectionRowHeader(sections, tableId)
    ? 0 : (heights.rowHeaders?.[tableId] ?? heights.rowHeader ?? 0);
  // A first-only table header may still move with its first business row.
  return formatter.config.papersizeHeight - headerHeight - docInfoHeight - rowHeaderHeight - footerState.repeating;
}

function fragmentWithFirstPageBudget(row, options, firstHeight) {
  const { height } = options;
  if (firstHeight > 0 && firstHeight < height) {
    // Preserve existing fragment boundaries when the original budget works.
    // If it fails, let later fragments use the full continuation window.
    for (const budget of [{ height: firstHeight }, { height, firstHeight }]) {
      try {
        return fragmentMeasuredRow(row, { ...options, ...budget });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
      }
    }
  }
  // Content that cannot start on the first page may fit on a continuation.
  return fragmentMeasuredRow(row, options);
}

export function expandMeasuredRows(formatter, sections, heights, footerState) {
  const documentId = ++documentSequence;
  const firstHeaderHeight = formatter.config.repeatHeader ? 0 : heights.header || 0;
  const firstDocInfoHeight = sections.docInfos.reduce((sum, info) =>
    sum + (formatter.config[info.repeatFlag] ? 0 : heights.docInfos[info.key] || 0), 0);
  return sections.rows.flatMap((row, index) => {
    if (row.hasAttribute("data-pf-columns")) {
      columnFlowChildren(row);
      return [row]; // Its first fragment depends on the actual current-page remainder.
    }
    // An opted-in terms block must be measured against the actual page remainder,
    // not fragmented in advance using a continuation-page budget.
    if (formatter.isPtacRow(row) && row.dataset.pfSplitRow === "true") return [row];
    // Totals/subtotal combinations retain their atomic business semantics.
    if (formatter.isSubtotalRow(row) || formatter.isFooterRow(row)) return [row];
    const height = continuationBudget(formatter, sections, heights, footerState, row);
    const firstHeight = isKeepTogetherContent(row, true) ? height : height - firstHeaderHeight - firstDocInfoHeight;
    const fragments = fragmentWithFirstPageBudget(row, {
      height, width: formatter.config.papersizeWidth, sourceId: `pf-${documentId}-${index}`,
      maxWords: formatter.isPaddtRow(row) ? formatter.paddtConfig.paddtMaxWordsPerSegment
        : formatter.isPtacRow(row) ? DEFAULT_READABILITY_WORD_LIMIT : Infinity
    }, firstHeight);
    // Terms longer than the word ceiling fill the real page remainder instead of being cut
    // in advance; data-pf-split-row="false" keeps the old chunks. They remain the fallback.
    if (formatter.isPtacRow(row) && fragments.length > 1 && row.dataset.pfSplitRow !== "false" &&
        (row.textContent.match(/\S+/g) || []).length > DEFAULT_READABILITY_WORD_LIMIT) {
      row.pfFallbackFragments = fragments;
      return [row];
    }
    if (fragments.length > 1 || fragments[0] !== row) row.replaceWith(...fragments);
    return fragments;
  });
}
