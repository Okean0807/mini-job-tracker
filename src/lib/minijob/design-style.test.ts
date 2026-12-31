import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { isValidPayload } from "./payload";
import { getData, replaceAll, updateSettings } from "./store";
import { applyAppearance, DESIGN_STYLES } from "./theme";
import { DEFAULT_SETTINGS, type DesignStyle, type Settings } from "./types";

const root = document.documentElement;
const STYLES: DesignStyle[] = ["fintech", "journal", "bento"];
const oldBackup = { shifts: [], jobs: [], settings: { defaultRate: 15, language: "de" } };

afterEach(() => {
  localStorage.clear();
  applyAppearance(DEFAULT_SETTINGS);
});

describe("designStyle: Attribut und Kompatibilität", () => {
  it.each(STYLES)("%s setzt data-design-style, auch mit dunkel und Großschrift", (designStyle) => {
    applyAppearance({ ...DEFAULT_SETTINGS, designStyle, themeMode: "dark", largeText: true });
    expect(root.getAttribute("data-design-style")).toBe(designStyle);
    expect(root.classList.contains("dark")).toBe(true);
    expect(root.classList.contains("large-text")).toBe(true);
  });

  it("altes Backup ohne Feld ist gültig und bekommt fintech", () => {
    updateSettings({ designStyle: "bento" });
    expect(isValidPayload(oldBackup)).toBe(true);
    replaceAll(oldBackup as never);
    expect(getData().settings.designStyle).toBe("fintech");
    expect(getData().settings.defaultRate).toBe(15);
  });

  it.each(["neon", "", 1, null, {}])("ungültiger Wert %j wird fintech", (designStyle) => {
    replaceAll({ ...oldBackup, settings: { ...oldBackup.settings, designStyle } } as never);
    expect(getData().settings.designStyle).toBe("fintech");
  });

  it.each(STYLES)("Export -> Import erhält %s", (designStyle) => {
    updateSettings({ designStyle });
    const exported = JSON.parse(JSON.stringify(getData())) as never;
    updateSettings({ designStyle: "fintech" });
    replaceAll(exported);
    expect(getData().settings.designStyle).toBe(designStyle);
  });
});

describe("theme-boot.js entspricht applyAppearance", () => {
  const source = readFileSync(resolve("public/theme-boot.js"), "utf8");
  const snapshot = () => ({
    classes: [...root.classList].sort(),
    data: { ...root.dataset },
    fontSize: root.style.fontSize,
  });
  const boot = (raw: string | null, scope = "guest") => {
    localStorage.clear();
    localStorage.setItem("minijob-active-scope-v1", scope);
    if (raw !== null) localStorage.setItem(`minijob-tracker-v1:${scope}`, raw);
    root.removeAttribute("class");
    root.removeAttribute("style");
    for (const key of Object.keys(root.dataset)) delete root.dataset[key];
    Reflect.construct(Function, [source])();
    return snapshot();
  };

  const cases: Partial<Settings>[] = [
    {},
    { designStyle: "bento", themeMode: "dark", largeText: true, textSize: "s" },
    { designStyle: "journal", themeMode: "light", textSize: "l", accent: "red" },
    { highContrast: true, reduceMotion: true, touchSize: "glove", uiMode: "pro", textSize: "xl" },
  ];
  it.each(cases)("%j", (partial) => {
    const booted = boot(JSON.stringify({ settings: partial }), "u:1");
    applyAppearance({ ...DEFAULT_SETTINGS, ...partial });
    expect(booted).toEqual(snapshot());
  });

  it("ohne Daten: Standard; unlesbare Daten: kein Fehler", () => {
    expect(boot(null).data["designStyle"]).toBe("fintech");
    expect(() => boot("{kaputt")).not.toThrow();
  });
});

describe("Kontrast (WCAG AA) der 6 Kombinationen", () => {
  const css = readFileSync(resolve("src/design-styles.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.trim(),
    body: m[2]!,
  }));

  function tokens(style: DesignStyle, dark: boolean, hero = false): Record<string, string> {
    const out: Record<string, string> = {};
    for (const { selector, body } of rules) {
      const isBase = selector === ":root" || (dark && selector === ".dark");
      const isStyle =
        selector.startsWith(":root") &&
        selector.includes(`[data-design-style="${style}"]`) &&
        !selector.endsWith(" body") &&
        (dark || !selector.includes(".dark"));
      if (!isBase && !isStyle && !(hero && selector === ".limit-hero")) continue;
      for (const d of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
    }
    if (out["primary"] === "var(--style-accent)") out["primary"] = out["style-accent"]!;
    return out;
  }
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (top: string, under: string, alpha: number) =>
    `#${rgb(top)
      .map((c, i) => Math.round(c * alpha + rgb(under)[i]! * (1 - alpha)))
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")}`;
  const luminance = (hex: string) => {
    const [r, g, b] = rgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };

  const combos = STYLES.flatMap((s) => [
    [s, false],
    [s, true],
  ]) as [DesignStyle, boolean][];

  it.each(combos)("%s, dunkel=%s", (style, dark) => {
    const c = tokens(style, dark);
    const stops = [...c["gradient-primary"]!.matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0]);
    const text: [string, string, string][] = [
      ["foreground/background", c["foreground"]!, c["background"]!],
      ["card-foreground/card", c["card-foreground"]!, c["card"]!],
      ["muted-foreground/background", c["muted-foreground"]!, c["background"]!],
      ["muted-foreground/card", c["muted-foreground"]!, c["card"]!],
      ["muted-foreground/muted", c["muted-foreground"]!, c["muted"]!],
      ["secondary-foreground/secondary", c["secondary-foreground"]!, c["secondary"]!],
      ["accent-foreground/accent", c["accent-foreground"]!, c["accent"]!],
      // Hintergrundschein und durchscheinende Karten (shell.css)
      ["Schein", c["muted-foreground"]!, mix(c["primary"]!, c["background"]!, 0.1)],
      ["primary/Schein", c["primary"]!, mix(c["primary"]!, c["background"]!, 0.1)],
      ["Karte 82 %", c["muted-foreground"]!, mix(c["card"]!, c["background"]!, 0.82)],
      ["primary/Karte 82 %", c["primary"]!, mix(c["card"]!, c["background"]!, 0.82)],
      ["Banner", c["accent-foreground"]!, mix(c["accent"]!, c["background"]!, 0.2)],
      ["primary-foreground/primary", c["primary-foreground"]!, c["primary"]!],
      ["Button hover", c["primary-foreground"]!, mix(c["primary"]!, c["background"]!, 0.9)],
      ["primary/background", c["primary"]!, c["background"]!],
      ["primary/card", c["primary"]!, c["card"]!],
      ["primary/ausgewählt", c["primary"]!, mix(c["primary"]!, c["card"]!, 0.1)],
      ["muted/ausgewählt", c["muted-foreground"]!, mix(c["primary"]!, c["card"]!, 0.1)],
      ["destructive-foreground", c["destructive-foreground"]!, c["destructive"]!],
      ["destructive/card", c["destructive"]!, c["card"]!],
      ["destructive/Hinweis", c["destructive"]!, mix(c["destructive"]!, c["background"]!, 0.1)],
      ["limit-near-text/card", c["limit-near-text"]!, c["card"]!],
      ...stops.map((stop): [string, string, string] => [
        `Verlauf ${stop}`,
        mix(c["primary-foreground"]!, stop, 0.9),
        stop,
      ]),
    ];
    const low = text
      .map(([name, a, b]) => ({ name, ratio: contrast(a, b) }))
      .filter(({ ratio }) => ratio < 4.5);
    expect(low).toEqual([]);

    const graphics = ["limit-ok", "limit-near", "limit-over"].map((k) =>
      contrast(c[k]!, c["card"]!),
    );
    expect(Math.min(...graphics)).toBeGreaterThanOrEqual(3);
  });

  it("Bento-Akzentkarte", () => {
    const c = tokens("bento", false, true);
    for (const key of [
      "card-foreground",
      "muted-foreground",
      "destructive",
      "limit-ok",
      "limit-near",
      "limit-over",
    ])
      expect(contrast(c[key]!, c["card"]!)).toBeGreaterThanOrEqual(4.5);
  });

  it("Vorschaufarben der Auswahl entsprechen den Tokens", () => {
    for (const { id, light, dark } of DESIGN_STYLES)
      for (const [colors, isDark] of [
        [light, false],
        [dark, true],
      ] as const) {
        const c = tokens(id, isDark);
        expect(colors).toEqual([c["background"], c["primary"], c["secondary"]]);
      }
  });
});
