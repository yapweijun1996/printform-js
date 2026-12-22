// Opt-in per-page amounts: page subtotal, brought forward and carried forward.
// Item rows declare a number and the template declares where it prints, with its
// own wording; the engine only adds and places it.
const BROUGHT = "[data-pf-brought-forward]";
const CARRIED = "[data-pf-carried-forward]";
const SUBTOTAL = "[data-pf-page-subtotal]";
const AMOUNT = /^-?\d+(?:\.(\d+))?$/;

// Sums run in whole minor units so 0.1 + 0.2 stays exact.
function parseUnits(row, decimals) {
  const text = row.getAttribute("data-pf-amount").trim();
  const match = AMOUNT.exec(text);
  if (!match || (match[1] || "").length > decimals) {
    throw new Error(`Invalid data-pf-amount "${text}": use a plain number with at most ${decimals} decimals`);
  }
  const units = Math.round(Number(text) * 10 ** decimals);
  if (!Number.isSafeInteger(units)) throw new RangeError(`data-pf-amount "${text}" is too large to add exactly`);
  return units;
}

// data-amount-locale picks the separators, so the printed figure follows the document's language.
function amountPrinter({ amountDecimals: decimals, amountLocale: locale }) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
    throw new RangeError("data-amount-decimals must be a whole number from 0 to 6");
  }
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (units) => {
    if (!Number.isSafeInteger(units)) throw new RangeError("Carried amount is too large to add exactly");
    return number.format((units || 0) / 10 ** decimals);
  };
}

function setValue(line, text) {
  const target = line.querySelector("[data-pf-carry-value]");
  if (!target) throw new Error("A page subtotal or brought/carried forward line needs a data-pf-carry-value element inside it");
  target.textContent = text;
}

// Validate the source rows and print the widest possible value into every line
// before heights are measured, so the reserved space fits the final text.
export function prepareCarryForward(form, config) {
  const lines = form.querySelectorAll(`${BROUGHT}, ${CARRIED}, ${SUBTOTAL}`);
  if (!lines.length) return false;
  const print = amountPrinter(config);
  const decimals = config.amountDecimals;
  let widest = 0;
  form.querySelectorAll("[data-pf-amount]").forEach((row) => {
    if (!row.matches(".prowitem") || row.matches(".prowitem_subtotal, .prowitem_footer")) {
      throw new Error("data-pf-amount belongs on an item row (.prowitem), not on a subtotal, footer or inner element");
    }
    widest += Math.abs(parseUnits(row, decimals));
  });
  lines.forEach((line) => setValue(line, print(widest)));
  return true;
}

// A split row is counted once, on the fragment that prints its amount.
function printsAmount(row) {
  const index = row.dataset.pfFragmentIndex;
  if (index === undefined) return true;
  const printsLast = row.querySelector('[data-pf-cell-policy="last"]');
  return Number(index) === (printsLast ? Number(row.dataset.pfFragmentCount) - 1 : 0);
}

function tableOf(node) {
  const owner = node.closest("[data-pf-table-id], [data-pf-table]");
  return owner ? owner.getAttribute("data-pf-table-id") || owner.getAttribute("data-pf-table") : null;
}

function place(line, show, units, print, page, freed) {
  if (show) setValue(line, print(units));
  else {
    line.style.display = "none";
    freed.add(page);
  }
}

// Runs after every page has its sections and before cosmetic filler, so a hidden
// line's space is refilled and footers stay where they are. Each table id keeps
// its own running sum. Returns the pages that gained space from a hidden line.
export function applyCarryForward(container, config) {
  const print = amountPrinter(config);
  const decimals = config.amountDecimals;
  const pages = Array.from(container.querySelectorAll(".printform_page"), (page) => ({
    page,
    rows: Array.from(page.querySelectorAll("[data-pf-amount]")).filter(printsAmount)
      .map((row) => ({ table: tableOf(row) || "default", units: parseUnits(row, decimals) }))
  }));
  const left = new Map();
  pages.forEach(({ rows }) => rows.forEach(({ table }) => left.set(table, (left.get(table) || 0) + 1)));
  const sums = new Map();
  const freed = new Set();
  pages.forEach(({ page, rows }) => {
    const before = new Map(sums);
    rows.forEach(({ table, units }) => {
      sums.set(table, (sums.get(table) || 0) + units);
      left.set(table, left.get(table) - 1);
    });
    const onPage = (table) => rows.some((row) => row.table === table);
    page.querySelectorAll(BROUGHT).forEach((line) => {
      const table = tableOf(line) || rows[0]?.table;
      place(line, onPage(table) && before.has(table), before.get(table), print, page, freed);
    });
    page.querySelectorAll(CARRIED).forEach((line) => {
      const table = tableOf(line) || rows[rows.length - 1]?.table;
      place(line, onPage(table) && left.get(table) > 0, sums.get(table), print, page, freed);
    });
    // Only the first subtotal line of a table shows, so a total block can carry its
    // own line above the total while the footer line serves the other pages.
    const subtotalled = new Set();
    page.querySelectorAll(SUBTOTAL).forEach((line) => {
      const table = tableOf(line) || rows[rows.length - 1]?.table;
      const units = rows.reduce((sum, row) => (row.table === table ? sum + row.units : sum), 0);
      place(line, onPage(table) && !subtotalled.has(table), units, print, page, freed);
      subtotalled.add(table);
    });
  });
  return freed;
}
