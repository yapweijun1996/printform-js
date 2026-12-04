import { expect, test } from "@playwright/test";
import path from "node:path";

async function setup(page) {
  await page.setContent('<!doctype html><html><head><style>.nowrap{white-space:nowrap}</style></head><body></body></html>');
  await page.addScriptTag({ path: path.resolve('dist/printform.js') });
}

test('retains nested inline formatting in every continuation', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(() => {
    const form = document.createElement('div');
    form.className = 'printform';
    form.style.cssText = 'font:12px/16px Arial;width:220px';
    const text = Array.from({ length: 300 }, (_, i) => `word${i}`).join(' ');
    form.innerHTML = `<table class="ptac" data-pf-split-row="true" style="width:220px;table-layout:fixed"><tr><td><p style="margin:0"><strong class="highlight" style="color:red">${text}</strong></p></td></tr></table>`;
    document.body.append(form);
    const output = window.PrintForm.format(form, { papersizeWidth:220, papersizeHeight:180,
      repeatHeader:false, repeatRowheader:false, repeatFooter:false, insertDummyRowItemWhileFormatTable:false });
    const fragments = [...output.querySelectorAll('.ptac-rowitem_processed')];
    return { text, actual:fragments.map(node => node.textContent).join(''),
      formatted:fragments.every(node => node.querySelector('p > strong.highlight')?.textContent === node.textContent), count:fragments.length };
  });
  expect(result.count).toBeGreaterThan(2);
  expect(result.actual).toBe(result.text);
  expect(result.formatted).toBe(true);
});

test('keeps a nowrap span intact across pagination', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(() => {
    const form = document.createElement('div');
    form.className = 'printform';
    form.style.cssText = 'font:12px/16px Arial;width:220px';
    const prefix = Array.from({length:45}, (_, i) => `word${i}`).join(' ');
    form.innerHTML = `<table class="ptac" data-pf-split-row="true" style="width:220px;table-layout:fixed"><tr><td>${prefix} <span class="nowrap">KEEP THIS TOGETHER</span> ${prefix}</td></tr></table>`;
    const text = form.textContent;
    document.body.append(form);
    const output = window.PrintForm.format(form, { papersizeWidth:220, papersizeHeight:180,
      repeatHeader:false, repeatRowheader:false, repeatFooter:false, insertDummyRowItemWhileFormatTable:false });
    return { text, actual:output.textContent, spans:[...output.querySelectorAll('.nowrap')].map(node => node.textContent) };
  });
  expect(result.actual).toContain(result.text);
  expect(result.spans).toEqual(['KEEP THIS TOGETHER']);
});

test('rejects an oversized nowrap span without damaging the source', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(() => {
    const form = document.createElement('div');
    form.className = 'printform';
    form.style.cssText = 'font:12px/16px Arial;width:220px';
    form.innerHTML = `<table class="ptac" data-pf-split-row="true" style="width:220px;table-layout:fixed"><tr><td>${'word '.repeat(100)}<span class="nowrap">${'W'.repeat(200)}</span></td></tr></table>`;
    document.body.append(form);
    const text = form.textContent;
    let error = '';
    try { window.PrintForm.format(form, { papersizeWidth:220, papersizeHeight:180,
      repeatHeader:false, repeatRowheader:false, repeatFooter:false, insertDummyRowItemWhileFormatTable:false }); }
    catch (caught) { error = caught.name; }
    return { error, text, source:form.textContent, connected:form.isConnected };
  });
  expect(result.error).toBe('RangeError');
  expect(result.source).toBe(result.text);
  expect(result.connected).toBe(true);
});
