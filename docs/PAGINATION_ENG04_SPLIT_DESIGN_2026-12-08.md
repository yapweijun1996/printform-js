# ENG-04 Design: Geometry-Guided Row Split (2026-12-08)

> Design for [ENG-04](PAGINATION_ENGINE_RESEARCH_2026-12-08.md#4-proposed-tasks) in the engine research note. **Status: proposed and awaiting review.** No engine code has changed. The evidence in section 4 comes from a scratch probe, not from a shipped implementation.

---

## 1. Problem

`fragmentMeasuredRow` (`src/printform/formatter/fragment-row.js`) runs one binary search per `split` cell to choose where a fragment ends. Each step:
- replaces the cell content with a new Range clone;
- calls `fits()`, which forces a layout and reads the row, cell and text-node rects.

ENG-02 measured this path at 57–74% of format time on fragmentation fixtures, with `fits()` alone at 39–50%.

The probe in section 4 found two kinds of waste in that search:

1. **The whole window already fits.** In 395 of 466 non-empty searches, the remaining content up to the readability ceiling (`wordCeilingEnd`) fits in full. The binary search still spends about log2(N) layouts to confirm this, where N is the number of grapheme boundaries.
2. **The real cut takes about log2(N) layouts.** A cell can hold about 7,000 graphemes, which gives about 13 layouts. One layout of the full window already shows where every line ends.

## 2. Proposed search

The new search is a drop-in replacement for the inner `while (low <= high)` loop only. Its inputs are unchanged:
- `cell` and `flow` (`points`, `cursor`);
- `target`, `fragment`, `budget` and `width`;
- `end0`, the current end, which the existing `fits()` call before the loop has already checked;
- `high`, the result of `wordCeilingEnd`.

The steps:

1. **Whole window.** Fill `target` with `[cursor, high]` and call `fits()`. If it fits, the raw end is `high`. This takes 1 layout.
2. **Estimate (no extra layout).** Step 1's layout is still clean, so the following reads do not force another layout:
   - `overflow = measureHeightRaw(fragment) − budget`;
   - the clone's boundaries, from `contentBoundaries(target)`. There must be exactly `high − cursor + 1` of them, otherwise use the fallback in step 5;
   - `yCut = bottom(full window) − overflow`.

   A binary search over boundaries, using read-only rect reads, then finds the largest boundary whose content bottom is at or above `yCut`.
3. **Snap.** Move the estimate back to the nearest *cut candidate*, which is any boundary that is not inside a Latin word. This is the same rule as `preferWordBoundary`, so every CJK boundary is a candidate.
4. **Local real-layout search.** Call `fits()` on the candidate.
   - If it fits, move forward one candidate at a time until a candidate fails.
   - If it does not fit, move back until a candidate fits, or until `end0`.

   The raw end is the largest candidate that fits. `preferWordBoundary` is then applied as today.
5. **Fallbacks: use today's binary search unchanged** in these cases:
   - no candidate after `cursor` fits (a single word wider than the remaining budget);
   - the boundary mapping fails;
   - the cell uses a `writing-mode` other than `horizontal-tb`;
   - the cell uses `text-wrap: balance` or `pretty`.
6. **Unchanged.** The final `replaceChildren`, the `endRow` loop, cell policies, `fits()` itself and all fragment metadata stay as they are.

## 3. Why the cut stays the same

- **Today.** The binary search returns `E*`, the largest boundary in `(end0, high]` for which `fits` is true. This assumes `fits` is monotone: adding content never makes a fragment fit again. The result is `preferWordBoundary(E*)`.
- **Proposed.** The search returns the largest candidate that fits.
  - Under monotone `fits`, that candidate is the start of the word that contains `E*`, or `E*` itself when `E*` is a candidate. This is exactly what `preferWordBoundary(E*)` returns.
  - When the whole window fits, both methods return `preferWordBoundary(high)`.
  - The single-word case uses the old search, so it is identical by construction.
- **The estimate does not decide the cut.** It only chooses where the real-layout checks start. A poor estimate costs extra `fits()` calls but cannot change the cut.
- **Residual risk: non-monotone `fits`.** If content could make a fragment fit again, the two searches could stop at different local edges. The probe found no such case.

## 4. Probe evidence

**Method.**
1. A scratch script patched a copy of `dist/printform.js`.
2. The original search ran unchanged and its `fits()` calls were counted.
3. The proposed search was then simulated on the same DOM state, and its cut and call count were recorded.
4. The DOM was restored.
5. The probe bundle's output was hashed against the unpatched bundle.

**Corpus.**
- 6 synthetic documents:
  - long descriptions;
  - PTAC terms with the readability limit;
  - CJK (`lang="zh"`);
  - RTL Hebrew;
  - cells with multiple paragraphs and margins;
  - a `rowspan` table.
- The 5 demos that fragment: `index013`, `index014`, `index017`, `index019` and `index020`.
- All runs in Chromium, Firefox and WebKit, so 33 runs in total.

**Correctness.** All 825 searches per engine produced the **same cut** (0 mismatches). There were 0 mapping failures and 0 single-word fallbacks. All 33 probe outputs were byte-identical to the unpatched bundle.

**Cost.** The totals for each engine:

| Engine | `fits()` calls | Search time |
| --- | ---: | ---: |
| Chromium | 3,115 → 597 | 825 → 295 ms |
| Firefox | 3,115 → 597 | 1,104 → 416 ms |
| WebKit | 3,117 → 596 | 3,211 → 805 ms |

| Document | `fits()` calls | WebKit search time |
| --- | ---: | ---: |
| long-descriptions (84 pages) | 832 → 196 | 1,154 → 321 ms |
| long-terms (PTAC) | 362 → 33 | 260 → 24 ms |
| cjk | 345 → 87 | 499 → 162 ms |
| paragraphs | 367 → 84 | 360 → 103 ms |
| rowspan | 304 → 60 | 204 → 98 ms |
| index014 demo | 296 → 36 | 263 → 22 ms |

**Search breakdown (per engine).**
- 359 searches have an empty window. Neither method runs a search for these.
- 395 searches are whole-window fits.
- 71 searches use the geometry estimate.

**Estimate accuracy.** Of the 71 estimates per engine:
- 58–59 were the final cut on the first check;
- 10 were one candidate too far and needed one step back (the rowspan document);
- 1 was one step short;
- 2 were more than two candidates away (the RTL document). The local search still found the same cut.

**Limits.**
- The simulated search ran after the original one on the same page, so caches were warm. Treat the times as estimates.
- The geometry reads took 112–229 ms per engine across the corpus. Each step reads the rects of the whole prefix range, which costs time in proportion to the prefix length.
- Total format time with the new search was not measured, because it has not been implemented.

## 5. Behaviour boundaries

| Content | Behaviour |
| --- | --- |
| Tables, `rowspan`, multi-cell rows | Cells are searched in today's order. Other cells keep their current content during a search. Probe: 0 mismatches. |
| Atomic content (images, inline-block, keep-together, currency) | Each stays one boundary. Rect bottoms include its box. The `first`, `last` and `repeat` policies never search. |
| RTL and bidi | Only vertical positions are used. Probe: 0 mismatches, though the estimate was less precise. |
| CJK and other text without spaces | Every grapheme boundary is a candidate, so the search runs at grapheme level. Probe: 0 mismatches. |
| Vertical writing modes, `text-wrap: balance` or `pretty` | A prefix's line positions differ from the full window's, so the old binary search is used. |
| A single word wider than the remaining budget | Today's grapheme binary search. |

## 6. Implementation and acceptance plan (after review)

1. Add the search as a helper module next to `fragment-row.js`, so the file stays under 300 lines. Keep the old binary search as the fallback.
2. Read the rect of the one grapheme before each boundary, instead of the whole prefix range. This makes each geometry step O(1). Measure the change.
3. Unit test: compare the new search with the old one, using mocked monotone `fits` predicates and the fallback cases.
4. Browser test: the old and new bundles must produce byte-identical output on all demos, the probe corpus and the ENG-02 fixtures, in three engines. This is the ENG-07 method.
5. Measure the gain with `scripts/profile-pagination.mjs` and a paired timing that alternates the old and new bundles. Accept only with 0 output differences.

**Open questions for the reviewer.**
- Is "largest fitting candidate under monotone `fits`" an acceptable definition of identical? The alternative is to replay the exact probe sequence of the binary search.
- ENG-03 (real ERP templates) is still open. Should it run before implementation, to confirm the waste pattern on real documents?

**Last updated:** 2026-12-08
