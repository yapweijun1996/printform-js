import { test, expect } from '@playwright/test';

// A row marked data-pf-split-row="true" that does not fit the space left on the page is split:
// its first fragment fills the remainder, the rest continues on the next page.
// Rows without the attribute, or rows that cannot be split, keep the old "move whole row" behaviour.

async function host(page) {
  await page.goto('/gallery/index.html');
  await page.addScriptTag({ url: '/dist/printform.js' });
  await page.evaluate(() => {
    document.body.replaceChildren();
    window.makeSplitRowTest = ({ split = true, atomic = false } = {}) => {
      const words = Array.from({ length: 90 }, (_, i) => `word${i + 1}`).join(' ');
      const notes = atomic ? '<svg width="40" height="200"></svg>' : words;
      const form = document.createElement('div'); form.className = 'printform';
      Object.assign(form.dataset, { papersizeWidth: '420', papersizeHeight: '300', repeatHeader: 'n',
        repeatDocinfo: 'n', repeatFooter: 'n', repeatRowheader: 'n', insertDummyRowItemWhileFormatTable: 'n',
        insertDummyRowWhileFormatTable: 'n' });
      form.innerHTML = `<div class="prowitem" id="prior" style="height:140px">PRIOR</div>
        <table class="prowitem" id="long" ${split ? 'data-pf-split-row="true"' : ''}
          style="width:400px;table-layout:fixed;border-spacing:0;font:14px/20px Arial">
          <colgroup><col style="width:100px"><col></colgroup>
          <tr><td style="vertical-align:top;padding:0">DESC</td>
          <td style="vertical-align:top;padding:0">${notes}</td></tr></table>`;
      document.body.append(form); return { form, words };
    };
  });
}

const inspect = (page, options) => page.evaluate((opts) => {
  const { form, words } = window.makeSplitRowTest(opts);
  const output = window.PrintForm.format(form);
  const pages = [...output.querySelectorAll('.printform_page')];
  return {
    words,
    pages: pages.map(p => {
      const box = p.getBoundingClientRect();
      const rows = [...p.querySelectorAll('table')].map(t => ({
        fragment: t.dataset.pfFragmentIndex ?? null, count: t.dataset.pfFragmentCount ?? null,
        text: [...t.querySelectorAll('td')].map(td => td.textContent.trim()),
        outside: t.getBoundingClientRect().bottom > box.bottom + 0.5
      }));
      return { height: box.height, hasPrior: !!p.querySelector('#prior, .prowitem_processed:not(table)'), rows };
    })
  };
}, options);

test('opted-in row fills the page remainder and continues on the next page', async ({ page }) => {
  await host(page);
  const result = await inspect(page, { split: true });
  expect(result.pages.length).toBe(2);
  const [first, second] = result.pages.map(p => p.rows[0]);
  expect(first.fragment).toBe('0');
  expect(Number(first.count)).toBeGreaterThanOrEqual(2);
  expect(second.fragment).toBe('1');
  for (const p of result.pages) {
    expect(p.height).toBeCloseTo(300, 1);
    expect(p.rows.some(r => r.outside)).toBe(false);
  }
  // Nothing is lost or duplicated, and cuts fall between words.
  const joined = result.pages.flatMap(p => p.rows.map(r => r.text[1])).join(' ').replace(/\s+/g, ' ').trim();
  expect(joined).toBe(result.words);
  expect(first.text[1].endsWith(' ') || /word\d+$/.test(first.text[1])).toBe(true);
  expect(first.text[1].length).toBeGreaterThan(0);
  expect(second.text[0]).toBe('');
});

test('without data-pf-split-row the whole row moves to the next page (unchanged behaviour)', async ({ page }) => {
  await host(page);
  const result = await inspect(page, { split: false });
  expect(result.pages.length).toBe(2);
  const row = result.pages[1].rows[0];
  expect(row.fragment).toBeNull();
  expect(row.text[1].replace(/\s+/g, ' ').trim()).toBe(result.words);
});

test('an unsplittable row falls back to moving the whole row, without error', async ({ page }) => {
  await host(page);
  const result = await inspect(page, { split: true, atomic: true });
  expect(result.pages.length).toBe(2);
  expect(result.pages[1].rows[0].fragment).toBeNull();
  for (const p of result.pages) expect(p.rows.some(r => r.outside)).toBe(false);
});
