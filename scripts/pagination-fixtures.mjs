// Shared synthetic pagination documents for the dev scripts (profile-pagination, compare-bundles).
// Fictional, deterministic content. Word counts vary so rows wrap differently.
const VOCAB = "alpha bravo cedar delta ember fjord granite harbor island juniper kestrel lantern meadow nickel orchard pewter quartz river saffron timber umber valley willow xenon yarrow zephyr".split(" ");
const text = (count, seed) => Array.from({ length: count }, (_, i) => VOCAB[(seed * 7 + i * 3) % VOCAB.length]).join(" ");
const money = (i) => ((i * 7919) % 100000 / 100).toFixed(2);
const cellRow = (i, body, attrs = "", className = "prowitem") => `<table class="${className}" ${attrs} style="width:100%;border-collapse:collapse;table-layout:fixed"><tr>` +
  `<td style="width:55%">${body}</td><td style="text-align:right">${(i % 9) + 1}</td>` +
  `<td style="text-align:right">${money(i)}</td><td style="text-align:right">${money(i * 3)}</td></tr></table>`;
const row = (i, words, attrs = "") => cellRow(i, `${i + 1}. ${text(words, i)}`, attrs);
const rows = (count, words, attrs = () => "") => Array.from({ length: count }, (_, i) =>
  row(i, typeof words === "function" ? words(i) : words, attrs(i))).join("");
const terms = (paragraphs, words) => `<table class="ptac" style="width:100%"><tr><td>` +
  Array.from({ length: paragraphs }, (_, i) => `<p style="margin:0 0 8px">${text(words, i + 101)}</p>`).join("") + `</td></tr></table>`;
const form = (body, attrs = "") => `<div class="printform" data-papersize-width="750" data-papersize-height="1050" ${attrs}>` +
  `<div class="pheader" style="height:60px">Fictional Supplies Ltd</div><div class="pdocinfo" style="height:50px">Invoice INV-0001</div>` +
  `<table class="prowheader" style="width:100%;table-layout:fixed"><tr><td style="width:55%">Description</td><td>Qty</td><td>Price</td><td>Amount</td></tr></table>` +
  `${body}<div class="pfooter" style="height:40px">Total</div></div>`;

// Host page: loads the bundle, waits for auto-init, then receives a fixture in <body>.
export const HOST = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pagination profile</title>
<style>body{margin:0;font:13px/16px Arial,sans-serif}td{padding:2px 4px;vertical-align:top}</style>
<script src="/dist/printform.js"></script></head><body></body></html>`;

// Long documents for performance profiling (ENG-02). Keep their markup stable so profiles stay comparable.
export const FIXTURES = {
  "rows-500": () => form(rows(500, 8)),
  "rows-1000": () => form(rows(1000, 8)),
  "long-descriptions": () => form(rows(60, (i) => 150 + (i * 53) % 900)),
  "long-terms": () => form(rows(20, 8) + terms(60, 110)),
  "keep-with-next": () => form(rows(300, 8, (i) => (i % 3 !== 2 ? 'data-pf-keep-with-next="true"' : ""))),
  "n-up-2": () => form(rows(300, 8), 'data-n-up="2"')
};

const uneven = (count) => rows(count, (i) => 4 + (i * 37) % 60);
const CJK = "供应商发票说明本合同条款适用于所有交付货物付款期限为三十天逾期将收取利息双方同意以下规定。";
const HEBREW = "ספק חשבונית תנאים תשלום משלוח הסכם מוצר כמות מחיר סכום".split(" ");
const CUSTOM_DUMMY = '<table style="width:100%;height:18.4px;border-collapse:collapse"><tr><td style="border-bottom:1px dotted #ccc"></td></tr></table>';

// Edge cases for output comparison: filler variants, scripts, block content and table spans.
export const EDGE_FIXTURES = {
  "dummy-default": () => form(uneven(90)),
  "dummy-fractional-height": () => form(uneven(70), 'data-height-of-dummy-row-item="17.5"'),
  "dummy-custom-fractional": () => form(uneven(70), `data-custom-dummy-row-item-content='${CUSTOM_DUMMY}'`),
  "footer-spacer-with-dummy": () => form(uneven(80), 'data-insert-footer-spacer-with-dummy-row-item-while-format-table="y"'),
  "special-footer-row": () => form(uneven(45) + cellRow(99, "Grand total", "", "prowitem prowitem_footer")),
  "cjk-long-rows": () => `<div lang="zh">${form(Array.from({ length: 20 }, (_, i) => cellRow(i, CJK.repeat(20 + (i * 7) % 60))).join(""))}</div>`,
  "rtl-long-rows": () => `<div lang="he" dir="rtl">${form(Array.from({ length: 20 }, (_, i) =>
    cellRow(i, Array.from({ length: 300 + (i * 41) % 500 }, (_, k) => HEBREW[(i + k * 3) % HEBREW.length]).join(" "))).join(""))}</div>`,
  "paragraph-cells": () => form(Array.from({ length: 12 }, (_, i) => cellRow(i, Array.from({ length: 8 }, (_, p) =>
    `<p style="margin:0 0 10px"><b>${p + 1}.</b> ${text(60 + (p * 17) % 80, i + p)}</p>`).join(""))).join("")),
  "rowspan-table": () => form(Array.from({ length: 6 }, (_, i) => `<table class="prowitem" style="width:100%;border-collapse:collapse;table-layout:fixed">` +
    `<tr><td rowspan="3" style="width:55%">${text(500 + i * 90, i)}</td><td>a</td><td>${money(i)}</td></tr>` +
    `<tr><td>b</td><td>${text(40, i + 3)}</td></tr><tr><td>c</td><td>${money(i * 5)}</td></tr></table>`).join(""))
};
