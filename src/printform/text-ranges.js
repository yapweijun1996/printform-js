import { copyCanvasBitmap } from "./clone-content.js";

// DOM ranges keep markup and Unicode logical order; layout remains the browser's job.
const ATOMIC_TAGS = new Set(["IMG", "SVG", "CANVAS", "VIDEO", "AUDIO", "IFRAME", "INPUT", "TEXTAREA", "SELECT", "BR", "WBR", "TABLE"]);
const segmenters = new Map();

function segmenter(locale) {
  if (typeof Intl.Segmenter !== "function") {
    throw new RangeError("Measured pagination requires Intl.Segmenter grapheme support");
  }
  if (!segmenters.has(locale)) segmenters.set(locale, new Intl.Segmenter(locale || undefined, { granularity: "grapheme" }));
  return segmenters.get(locale);
}

export function hasGeneratedContent(node) {
  const view = node.ownerDocument.defaultView;
  return !!view && ["::before", "::after"].some((pseudo) => {
    const content = view.getComputedStyle(node, pseudo).content;
    return content && !["none", "normal", '""', "''"].includes(content);
  });
}
export function isKeepTogetherContent(node, includeDescendants = false) {
  if (node.nodeType !== 1) return false;
  const selector = '[data-pf-keep-together="true"],[data-pf-component-type="signature"],.signature-block,.pfsign';
  return node.matches(selector) || Boolean(includeDescendants && node.querySelector(selector));
}


export function isAtomicContent(node) {
  if (node.nodeType !== 1) return false;
  if (ATOMIC_TAGS.has(node.localName.toUpperCase()) || isKeepTogetherContent(node) ||
    node.dataset.pfFormat === "currency" || node.dataset.pfMonetary === "currency") return true;
  const view = node.ownerDocument.defaultView;
  const style = view?.getComputedStyle(node);
  if (!style) return false;
  return (style.whiteSpace === "nowrap" && style.display === "inline") ||
    /^(inline-block|inline-flex|inline-grid)$/.test(style.display) ||
    /^(absolute|fixed)$/.test(style.position) || /avoid/.test(style.breakInside) || hasGeneratedContent(node);
}

function completedBoundary(root, node, offset) {
  // A text-end point inside a completed block would make the next Range clone
  // its empty wrapper (including fixed height/margins). Use the outer gap instead.
  while (node !== root && offset === (node.nodeType === 3 ? node.length : node.childNodes.length)) {
    const parent = node.parentNode;
    offset = Array.prototype.indexOf.call(parent.childNodes, node) + 1;
    node = parent;
    while (offset < node.childNodes.length && node.childNodes[offset].nodeType === 8) offset += 1;
  }
  return { node, offset };
}

export function contentBoundaries(root) {
  const units = [];
  let text = "";
  function visit(node) {
    if (node.nodeType === 3) {
      const value = node.nodeValue || "";
      if (value) {
        units.push({ node, start: text.length, end: text.length + value.length, atomic: false });
        text += value;
      }
    } else if (isAtomicContent(node)) {
      units.push({ node, start: text.length, end: text.length + 1, atomic: true });
      text += "\uFFFC";
    } else Array.from(node.childNodes).forEach(visit);
  }
  Array.from(root.childNodes).forEach(visit);
  const points = [{ node: root, offset: 0, wordCount: 0 }];
  const wordStarts = Array.from(text.matchAll(/\S+/g), (match) => match.index);
  let wordIndex = 0;
  let unitIndex = 0;
  const locale = root.closest("[lang]")?.lang || root.ownerDocument.documentElement.lang;
  for (const part of segmenter(locale).segment(text)) {
    const end = part.index + part.segment.length;
    while (wordIndex < wordStarts.length && wordStarts[wordIndex] < end) wordIndex += 1;
    while (units[unitIndex].end < end) unitIndex += 1;
    const unit = units[unitIndex];
    if (unit.atomic) {
      const parent = unit.node.parentNode;
      points.push({ ...completedBoundary(root, parent, Array.prototype.indexOf.call(parent.childNodes, unit.node) + 1), wordCount: wordIndex });
    } else points.push({ ...completedBoundary(root, unit.node, end - unit.start), wordCount: wordIndex });
    points[points.length - 1].inWord = /\S/.test(text[end - 1] || "") && /\S/.test(text[end] || "");
  }
  const final = { node: root, offset: root.childNodes.length, wordCount: wordStarts.length };
  if (points.length === 1) points.push(final);
  else points[points.length - 1] = final;
  return points;
}

function listItems(list) {
  return Array.from(list.children).filter(item => item.localName === "li");
}

function listStart(list) {
  const start = Number.parseInt(list.getAttribute("start"), 10);
  return Number.isNaN(start) ? (list.reversed ? listItems(list).length : 1) : start;
}

function itemOrdinal(item) {
  const list = item.parentElement;
  let ordinal = listStart(list);
  for (const sibling of listItems(list)) {
    const value = Number.parseInt(sibling.getAttribute("value"), 10);
    if (!Number.isNaN(value)) ordinal = value;
    if (sibling === item) return ordinal;
    ordinal += list.reversed ? -1 : 1;
  }
}

function preserveListItems(root, range, fragment) {
  const items = fragment.querySelectorAll("li");
  if (!items.length) return;
  const originals = Array.from(root.querySelectorAll("li")).filter(item => range.intersectsNode(item));
  const seenLists = new Set();
  items.forEach((item, index) => {
    const original = originals[index];
    if (original.parentElement?.localName !== "ol") return;
    const list = item.parentElement;
    if (list?.localName === "ol" && !seenLists.has(list)) {
      seenLists.add(list);
      const sourceList = original.parentElement;
      const startsAtFirstItem = original === listItems(sourceList)[0];
      const start = startsAtFirstItem ? listStart(sourceList) : itemOrdinal(original);
      if (!startsAtFirstItem || start !== listStart(list)) list.start = start;
    } else if (item.parentNode === fragment && root.localName === "ol" && !seenLists.has(fragment)) {
      seenLists.add(fragment);
      // The caller supplies the shallow root wrapper when the row itself is a list.
      item.value = itemOrdinal(original);
    }
    if (original.contains(range.startContainer)) {
      item.style.listStyleType = "none";
      item.style.listStyleImage = "none";
    }
  });
}

export function cloneContentRange(root, points, start, end) {
  const range = root.ownerDocument.createRange();
  range.setStart(points[start].node, points[start].offset);
  range.setEnd(points[end].node, points[end].offset);
  const fragment = range.cloneContents();
  if (range.collapsed) return fragment;
  // cloneContents omits common ancestors, so restore their authored formatting
  // when both boundaries fall inside the same nested element.
  let ancestor = range.commonAncestorContainer;
  if (ancestor.nodeType === 3) ancestor = ancestor.parentNode;
  let content = fragment;
  while (ancestor && ancestor !== root) {
    const wrapper = ancestor.cloneNode(false);
    wrapper.append(content);
    content = wrapper;
    ancestor = ancestor.parentNode;
  }
  if (content !== fragment) fragment.append(content);
  const canvases = fragment.querySelectorAll("canvas");
  if (canvases.length) {
    const originals = Array.from(root.querySelectorAll("canvas")).filter(canvas => range.intersectsNode(canvas));
    canvases.forEach((canvas, index) => copyCanvasBitmap(originals[index], canvas));
  }
  preserveListItems(root, range, fragment);
  return fragment;
}
