import { test, expect } from '@playwright/test';

// A custom spacer (data custom-dummy-spacer-content) can have a CSS minimum height. When the last page has
// a gap smaller than that minimum, the spacer used to push the page over its height and format() threw.
// The engine now drops the spacer and keeps the small gap. A large enough gap still gets its spacer.

// Dummy rows (27px each in the default template) fill the page first; the row height decides the final gap.
async function formatWithGap(page, rowHeight) {
  await page.goto('/gallery/index.html');
  await page.addScriptTag({ url: '/dist/printform.js' });
  return page.evaluate((height) => {
    document.body.replaceChildren();
    const form = document.createElement('div'); form.className = 'printform';
    Object.assign(form.dataset, { papersizeWidth: '400', papersizeHeight: '100', repeatHeader: 'n', repeatDocinfo: 'n',
      repeatFooter: 'n', repeatRowheader: 'n', insertDummyRowItemWhileFormatTable: 'y', heightOfDummyRowItem: '24', insertDummyRowWhileFormatTable: 'n' });
    form.innerHTML = `<template class="custom-dummy-spacer-content"><div style="min-height:5px"></div></template>
      <div class="prowitem" style="height:${height}px;margin:0;padding:0">ROW</div>`;
    document.body.append(form);
    try {
      const output = window.PrintForm.format(form);
      const pages = [...output.querySelectorAll('.printform_page')];
      const spacer = output.querySelector('.dummy_spacer');
      return { error: null, pages: pages.length, spacers: output.querySelectorAll('.dummy_spacer').length,
        spacerHeight: spacer ? spacer.getBoundingClientRect().height : 0, pageHeight: pages[0].getBoundingClientRect().height };
    } catch (error) { return { error: String(error) }; }
  }, rowHeight);
}

test('a gap smaller than the custom spacer minimum height keeps the page within its height', async ({ page }) => {
  const result = await formatWithGap(page, 71.6);
  expect(result.error).toBeNull();
  expect(result.pages).toBe(1);
  expect(result.spacers).toBe(0);
  expect(result.pageHeight).toBeLessThanOrEqual(100.01);
});

test('a gap larger than the custom spacer minimum height still gets its spacer', async ({ page }) => {
  const result = await formatWithGap(page, 20);
  expect(result.error).toBeNull();
  expect(result.pages).toBe(1);
  expect(result.spacers).toBe(1);
  expect(result.spacerHeight).toBeGreaterThanOrEqual(5);
  expect(result.pageHeight).toBeLessThanOrEqual(100.01);
});
