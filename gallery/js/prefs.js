// Palette and theme preferences. Tokens live in ../themes.css; this file only sets data-palette / data-theme on <html>,
// keeps the radio controls in sync, persists the choice, and mirrors the page colour into <meta name="theme-color">.
export const palettes = ["paper", "blueprint", "ledger", "plum"];
export const themes = ["system", "light", "dark"];
const STORAGE = { palette: "printform_palette", theme: "printform_theme" };
const root = document.documentElement;

function stored(key, allowed) {
  try { const value = localStorage.getItem(STORAGE[key]); return allowed.includes(value) ? value : allowed[0]; }
  catch { return allowed[0]; }
}
function save(key, value) {
  try { localStorage.setItem(STORAGE[key], value); } catch { /* storage may be blocked */ }
}
// Resolve the real colour of --sheet for one colour scheme (tokens use light-dark(), so a probe element is needed).
function sheetColor(probe, scheme) {
  probe.style.cssText = `color-scheme:${scheme};color:var(--sheet)`;
  return getComputedStyle(probe).color;
}
function syncBrowserChrome() {
  const probe = document.createElement("i");
  document.body.append(probe);
  const theme = root.dataset.theme;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = meta.media.includes("dark") ? "dark" : "light";
    meta.content = sheetColor(probe, theme === "system" ? own : theme);
  }
  probe.remove();
}
function sync() {
  for (const input of document.querySelectorAll("input[name=theme], input[name=palette]")) input.checked = root.dataset[input.name] === input.value;
  syncBrowserChrome();
}
export function applyPalette(value) {
  root.dataset.palette = palettes.includes(value) ? value : palettes[0];
  save("palette", root.dataset.palette);
  sync();
}
export function applyTheme(value) {
  root.dataset.theme = themes.includes(value) ? value : themes[0];
  save("theme", root.dataset.theme);
  sync();
}

root.dataset.palette = stored("palette", palettes);
root.dataset.theme = stored("theme", themes);
sync();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (root.dataset.theme === "system") syncBrowserChrome(); });
document.querySelectorAll("input[name=theme]").forEach((input) => input.addEventListener("change", () => applyTheme(input.value)));
document.querySelectorAll("input[name=palette]").forEach((input) => input.addEventListener("change", () => applyPalette(input.value)));

// The appearance menu is a <details>: close it on outside click and Escape (returning focus to its button).
const menu = document.querySelector(".appearance");
document.addEventListener("click", (event) => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
menu.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !menu.open) return;
  menu.open = false;
  menu.querySelector("summary").focus();
});
