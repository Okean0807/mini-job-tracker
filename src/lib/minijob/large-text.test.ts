import { afterEach, describe, expect, it } from "vitest";

import { isValidPayload } from "./payload";
import { getData, replaceAll, updateSettings } from "./store";
import { applyAppearance, TEXT_SCALE } from "./theme";
import { DEFAULT_SETTINGS } from "./types";

const root = document.documentElement;
const oldBackup = {
  shifts: [],
  jobs: [],
  settings: { defaultRate: 15, language: "de", textSize: "l" },
};

afterEach(() => applyAppearance(DEFAULT_SETTINGS));

describe("Großschrift-Modus: Darstellung", () => {
  it("setzt Klasse und Root-Schrift und nimmt beides wieder zurück", () => {
    applyAppearance({ ...DEFAULT_SETTINGS, largeText: true });
    expect(root.classList.contains("large-text")).toBe(true);
    expect(root.style.fontSize).toBe(TEXT_SCALE.xl);

    applyAppearance({ ...DEFAULT_SETTINGS, largeText: false });
    expect(root.classList.contains("large-text")).toBe(false);
    expect(root.style.fontSize).toBe(TEXT_SCALE.m);
  });

  it("hat Vorrang vor der Schriftgröße; danach gilt die gewählte Größe wieder", () => {
    applyAppearance({ ...DEFAULT_SETTINGS, textSize: "s", largeText: true });
    expect(root.style.fontSize).toBe(TEXT_SCALE.xl);
    applyAppearance({ ...DEFAULT_SETTINGS, textSize: "s", largeText: false });
    expect(root.style.fontSize).toBe(TEXT_SCALE.s);
  });

  it.each(["light", "dark"] as const)("wirkt unabhängig vom Farbschema (%s)", (themeMode) => {
    applyAppearance({ ...DEFAULT_SETTINGS, themeMode, largeText: true });
    expect(root.classList.contains("large-text")).toBe(true);
    expect(root.classList.contains("dark")).toBe(themeMode === "dark");
  });
});

describe("Großschrift-Modus: Einstellung und alte Backups", () => {
  it("altes JSON-Backup ohne Feld: gültig, Modus aus, übrige Einstellungen bleiben", () => {
    updateSettings({ largeText: true });
    expect(isValidPayload(oldBackup)).toBe(true);
    replaceAll(oldBackup as never);
    expect(getData().settings.largeText).toBe(false);
    expect(getData().settings.textSize).toBe("l");
    expect(getData().settings.defaultRate).toBe(15);
  });

  it("Export -> Import erhält den eingeschalteten Modus", () => {
    updateSettings({ largeText: true });
    const exported = JSON.parse(JSON.stringify(getData())) as never;
    updateSettings({ largeText: false });
    replaceAll(exported);
    expect(getData().settings.largeText).toBe(true);
  });

  it.each(["true", 1, null, {}])("ungültiger Wert %j im Backup gilt als aus", (largeText) => {
    replaceAll({ ...oldBackup, settings: { ...oldBackup.settings, largeText } } as never);
    expect(getData().settings.largeText).toBe(false);
  });
});
