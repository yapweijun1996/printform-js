import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../src/printform.js';

function addForm(title) {
  const form = document.createElement('div');
  form.className = 'printform';
  form.innerHTML = `<div class="pheader">${title}</div>`;
  document.body.append(form);
  return form;
}

function setFonts(ready) {
  Object.defineProperty(document, 'fonts', { configurable: true, get: () => ({ ready }) });
}

beforeEach(async () => {
  await api.formatAll();
  document.body.replaceChildren();
});
afterEach(() => {
  delete document.fonts;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('web font readiness before pagination', () => {
  it('measures only after pending web fonts finish loading', async () => {
    let release;
    setFonts(new Promise((resolve) => { release = resolve; }));
    addForm('LATE-FONT-INVOICE');
    const done = api.formatAll();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelectorAll('.printform')).toHaveLength(1);
    expect(document.querySelector('.printform_formatter_processed')).toBeNull();
    release();
    expect(await done).toEqual({ formattedCount: 1, failedCount: 0 });
    expect(document.querySelectorAll('.printform')).toHaveLength(0);
  });

  it('paginates with current metrics and warns when fonts stay pending past the bound', async () => {
    vi.useFakeTimers();
    setFonts(new Promise(() => {}));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    addForm('STALLED-FONT-RECEIPT');
    const done = api.formatAll();
    await vi.advanceTimersByTimeAsync(2999);
    expect(document.querySelectorAll('.printform')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(await done).toEqual({ formattedCount: 1, failedCount: 0 });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('3000ms'));
  });

  it('still paginates when a non-standard font set rejects its ready promise', async () => {
    setFonts(Promise.reject(new Error('Injected font set failure')));
    addForm('REJECTED-FONT-NOTE');
    expect(await api.formatAll()).toEqual({ formattedCount: 1, failedCount: 0 });
  });

  it('does not wait or warn when fonts are already loaded', async () => {
    setFonts(Promise.resolve());
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    addForm('LOADED-FONT-ORDER');
    expect(await api.formatAll()).toEqual({ formattedCount: 1, failedCount: 0 });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns when a call made while a format is pending carries overrides that cannot apply', async () => {
    let release;
    setFonts(new Promise((resolve) => { release = resolve; }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    addForm('SHARED-PROMISE-INVOICE');
    const first = api.formatAll();
    const second = api.formatAll();
    expect(warn).not.toHaveBeenCalled();
    const third = api.formatAll({ debug: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('overrides are ignored'));
    expect(second).toBe(first);
    expect(third).toBe(first);
    release();
    expect(await first).toEqual({ formattedCount: 1, failedCount: 0 });
  });
});
