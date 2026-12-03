/**
 * T-24 (BL-2): Erscheinungsbild und Sprache aus einer anderen Vorlage (Tab).
 * Zwei Tabs = zwei Instanzen von `store` über demselben localStorage. Tab B rendert einen Mini-Baum mit demselben
 * Effekt wie `RootComponent` (`applyAppearance(settings)`); dessen Abhängigkeitsliste wird aus dem Quelltext von
 * `__root.tsx` gelesen, damit der Test genau diese Liste prüft. (Das volle Root benötigt Router/Supabase.)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const rootSrc = readFileSync(join(here, "__root.tsx"), "utf8");
const themeSrc = readFileSync(join(here, "../lib/minijob/theme.ts"), "utf8");

/** Abhängigkeiten des applyAppearance-Effekts in RootComponent (`settings.<feld>`). */
function effectDeps(): string[] {
  const m = rootSrc.match(/applyAppearance\(settings\);\s*\}, \[([^\]]*)\]\);/);
  expect(m, "applyAppearance-Effekt in __root.tsx gefunden").not.toBeNull();
  return [...m![1]!.matchAll(/settings\.(\w+)/g)].map((x) => x[1]!);
}

/** Felder von AppearanceInput in theme.ts. */
function appearanceInputKeys(): string[] {
  const m = themeSrc.match(/type AppearanceInput = Pick<\s*Settings,([^>]*)>/);
  expect(m, "AppearanceInput gefunden").not.toBeNull();
  return [...m![1]!.matchAll(/"(\w+)"/g)].map((x) => x[1]!);
}

/** Felder, die applyAppearance tatsächlich liest (`settings.<feld>`). */
function applyAppearanceReads(): string[] {
  const start = themeSrc.indexOf("export function applyAppearance");
  const body = themeSrc.slice(start, themeSrc.indexOf("\n}\n", start));
  return [...new Set([...body.matchAll(/settings\.(\w+)/g)].map((x) => x[1]!))];
}

describe("BL-2 (c): Abhängigkeiten des Erscheinungsbild-Effekts", () => {
  it("enthalten jedes Feld von AppearanceInput und jedes von applyAppearance gelesene Feld", () => {
    const deps = effectDeps().sort();
    expect(deps).toEqual([...appearanceInputKeys()].sort());
    expect(deps).toEqual([...applyAppearanceReads()].sort());
  });
});

describe("BL-2 (a)/(b): Änderung in Tab A wirkt in Tab B ohne Neuladen", () => {
  type StoreTab = typeof import("./../lib/minijob/store");

  beforeEach(() => {
    window.localStorage.clear();
    const root = document.documentElement;
    root.className = "";
    root.removeAttribute("data-accent");
    root.removeAttribute("data-touch");
    root.removeAttribute("data-ui");
    root.style.fontSize = "";
  });

  async function openTabs() {
    vi.resetModules();
    const tabA: StoreTab = await import("../lib/minijob/store");
    tabA.loadFromStorage();
    // Tab B: eigene Modulinstanz (store, i18n, theme, React) über demselben localStorage.
    vi.resetModules();
    const store: StoreTab = await import("../lib/minijob/store");
    store.loadFromStorage();
    const { useT } = await import("../lib/i18n");
    const { applyAppearance } = await import("../lib/minijob/theme");
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    return { tabA, store, useT, applyAppearance, React, createRoot };
  }

  async function mountB() {
    const ctx = await openTabs();
    const { React, store, useT, applyAppearance } = ctx;
    const keys = effectDeps();
    function Harness() {
      const { settings } = store.useAppData();
      const { t } = useT();
      // Abhängigkeiten exakt wie in __root.tsx (aus dem Quelltext gelesen)
      const deps = keys.map((k) => (settings as unknown as Record<string, unknown>)[k]);
      const apply = () => applyAppearance(settings);
      /* eslint-disable react-hooks/exhaustive-deps */
      React.useEffect(apply, deps);
      /* eslint-enable react-hooks/exhaustive-deps */
      return React.createElement("p", { "data-testid": "label" }, t("retro.cancel"));
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = ctx.createRoot(container);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await React.act(async () => {
      root.render(React.createElement(Harness));
    });
    return { ...ctx, container, root };
  }

  function storageEvent(tab: StoreTab, before: string | null) {
    const key = tab.dataStorageKey();
    window.dispatchEvent(
      new StorageEvent("storage", {
        key,
        oldValue: before,
        newValue: window.localStorage.getItem(key),
        storageArea: window.localStorage,
      }),
    );
  }

  it("(a) Theme-Modus, Akzent, Schrift-/Touchgröße, Kontrast, Bewegung, UI-Modus landen im DOM von Tab B", async () => {
    const b = await mountB();
    const html = document.documentElement;
    expect(html.classList.contains("dark")).toBe(false);
    const before = window.localStorage.getItem(b.tabA.dataStorageKey());
    b.tabA.updateSettings({
      themeMode: "dark",
      accent: "purple",
      textSize: "xl",
      touchSize: "glove",
      highContrast: true,
      reduceMotion: true,
      uiMode: "simple",
    } as never);
    await b.React.act(async () => storageEvent(b.tabA, before));
    expect(html.classList.contains("dark")).toBe(true);
    expect(html.dataset["accent"]).toBe("purple");
    expect(html.style.fontSize).toBe("125%");
    expect(html.dataset["touch"]).toBe("glove");
    expect(html.classList.contains("high-contrast")).toBe(true);
    expect(html.classList.contains("reduce-motion")).toBe(true);
    expect(html.dataset["ui"]).toBe("simple");
    await b.React.act(async () => b.root.unmount());
  });

  it("(b) Sprachwechsel in Tab A: Texte in Tab B wechseln ohne Neuladen", async () => {
    const b = await mountB();
    const { tl } = await import("../lib/i18n");
    const start = b.store.getData().settings.language;
    const target = start === "en" ? "de" : "en";
    expect(b.container.textContent).toBe(tl(start, "retro.cancel"));
    expect(tl(target, "retro.cancel")).not.toBe(tl(start, "retro.cancel"));
    const before = window.localStorage.getItem(b.tabA.dataStorageKey());
    b.tabA.updateSettings({ language: target } as never);
    await b.React.act(async () => storageEvent(b.tabA, before));
    expect(b.container.textContent).toBe(tl(target, "retro.cancel"));
    await b.React.act(async () => b.root.unmount());
  });
});
