// Classic (non-module) script run synchronously from <head> so the saved palette and theme are on <html> before first paint.
// Values are only shape-checked here; prefs.js owns the allowed lists and corrects anything unknown after load.
(function () {
  try {
    var root = document.documentElement;
    var palette = localStorage.getItem("printform_palette");
    var theme = localStorage.getItem("printform_theme");
    if (palette && /^[a-z-]{1,24}$/.test(palette)) root.setAttribute("data-palette", palette);
    if (theme === "light" || theme === "dark" || theme === "system") root.setAttribute("data-theme", theme);
  } catch (error) { /* storage may be blocked; the defaults in index.html apply */ }
})();
