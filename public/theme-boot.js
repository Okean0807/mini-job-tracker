/*
 * Applies the saved appearance before the first paint (no flash of the default style).
 * Read-only mirror of applyAppearance() in src/lib/minijob/theme.ts; kept equal by
 * src/lib/minijob/design-style.test.ts. External file because the CSP allows no inline scripts.
 */
(function () {
  try {
    var scope = localStorage.getItem("minijob-active-scope-v1") || "guest";
    var raw = localStorage.getItem("minijob-tracker-v1:" + scope);
    var s = (raw && JSON.parse(raw).settings) || {};
    var root = document.documentElement;
    var mode = s.themeMode || (s.theme === "dark" || s.theme === "light" ? s.theme : "system");
    var dark =
      mode === "dark" ||
      (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var scale = { s: "93.75%", m: "100%", l: "112.5%", xl: "125%" };
    var large = s.largeText === true;
    root.classList.toggle("dark", dark);
    root.classList.toggle("high-contrast", Boolean(s.highContrast));
    root.classList.toggle("reduce-motion", Boolean(s.reduceMotion));
    root.classList.toggle("large-text", large);
    root.setAttribute("data-accent", s.accent || "teal");
    root.setAttribute(
      "data-design-style",
      s.designStyle === "journal" || s.designStyle === "bento" ? s.designStyle : "fintech",
    );
    root.setAttribute("data-touch", s.touchSize || "normal");
    root.setAttribute("data-ui", s.uiMode || "standard");
    root.style.fontSize = large ? scale.xl : scale[s.textSize] || "100%";
  } catch (error) {
    /* storage blocked or unreadable: the app applies the appearance after loading */
  }
})();
