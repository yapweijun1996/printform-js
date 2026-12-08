import { describe, expect, it } from "vitest";
import { binarySearchEnd, findFittingEnd } from "../src/printform/formatter/split-search.js";

// Deterministic PRNG so every run checks the same cases.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mirrors preferWordBoundary in fragment-row.js, with candidates instead of points.
const prefer = (isCandidate, cursor, end) => {
  let back = end;
  while (back > cursor && !isCandidate(back)) back -= 1;
  return back > cursor ? back : end;
};

function scenario(next) {
  const size = 2 + Math.floor(next() * 80);
  const cursor = Math.floor(next() * Math.min(5, size));
  const end = Math.min(size, cursor + Math.floor(next() * 4));
  const high = Math.max(end - 1, Math.min(size, end + Math.floor(next() * (size - end + 2))));
  const threshold = high <= end ? end : end + Math.floor(next() * (high - end + 1));
  const density = [0, 0.2, 0.6, 1][Math.floor(next() * 4)];
  const mask = Array.from({ length: size + 1 }, (_, index) => index === size || next() < density);
  const roll = next();
  const guess = roll < 0.1 ? null : roll < 0.7
    ? threshold + Math.floor(next() * 5) - 2
    : Math.floor(next() * (size + 6)) - 3;
  return { cursor, end, high, threshold, isCandidate: (index) => mask[index], guess };
}

function runBoth({ cursor, end, high, threshold, isCandidate, guess }) {
  const probes = { old: [], next: [] };
  const fits = (log) => (index) => { log.push(index); return index <= threshold; };
  const oldEnd = binarySearchEnd(fits(probes.old), end, high);
  const newEnd = findFittingEnd({ fitsAt: fits(probes.next), end, high, isCandidate, estimate: () => guess });
  return { old: prefer(isCandidate, cursor, oldEnd), next: prefer(isCandidate, cursor, newEnd), probes };
}

describe("geometry-guided split search (ENG-04)", () => {
  it("gives the same final cut as the binary search for monotone fits", () => {
    const next = random(20261208);
    let fewer = 0;
    for (let index = 0; index < 20000; index += 1) {
      const testCase = scenario(next);
      const { old, next: actual, probes } = runBoth(testCase);
      if (actual !== old) throw new Error(`case ${index}: ${JSON.stringify({ ...testCase, isCandidate: undefined, old, actual })}`);
      expect(probes.next.length).toBeLessThanOrEqual(probes.old.length + 2 + 3 + 1);
      if (probes.next.length < probes.old.length) fewer += 1;
    }
    // Many random windows are tiny (1-2 binary steps); 6,520 of the fixed-seed cases use fewer layouts.
    expect(fewer).toBeGreaterThan(5000);
  });

  it("needs one layout when the whole window fits", () => {
    const { probes } = runBoth({ cursor: 0, end: 0, high: 4000, threshold: 4000, isCandidate: () => true, guess: 10 });
    expect(probes.next).toEqual([4000]);
    expect(probes.old.length).toBe(12);
  });

  it("needs three layouts when the estimate is the cut", () => {
    const isCandidate = (index) => index % 6 === 0;
    const { old, next, probes } = runBoth({ cursor: 0, end: 0, high: 7000, threshold: 3001, isCandidate, guess: 3001 });
    expect(next).toBe(old);
    expect(next).toBe(3000);
    expect(probes.next).toEqual([7000, 3000, 3006]);
    expect(probes.old.length).toBe(13);
  });

  it("keeps the exact old probe sequence when geometry is not eligible or not available", () => {
    const base = { cursor: 0, end: 2, high: 900, threshold: 317, isCandidate: () => true };
    const old = [];
    binarySearchEnd((index) => { old.push(index); return index <= 317; }, 2, 900);
    const ineligible = [];
    findFittingEnd({ ...base, fitsAt: (index) => { ineligible.push(index); return index <= 317; }, eligible: false, estimate: () => 317 });
    expect(ineligible).toEqual(old);
    const noEstimate = [];
    expect(findFittingEnd({ ...base, fitsAt: (index) => { noEstimate.push(index); return index <= 317; }, estimate: () => null })).toBe(317);
    expect(noEstimate).toEqual([900, ...old]);
  });

  it("falls back to an exact grapheme cut when no word boundary fits", () => {
    const isCandidate = (index) => index === 0 || index === 50;
    const { old, next } = runBoth({ cursor: 0, end: 0, high: 50, threshold: 17, isCandidate, guess: 17 });
    expect(next).toBe(old);
    expect(next).toBe(17);
  });
});
