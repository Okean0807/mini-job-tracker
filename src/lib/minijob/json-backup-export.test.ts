import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { APP_VERSION } from "@/lib/app-version";

import { jsonBackupText } from "./json-backup-export";
import { createXlsxBook } from "./xlsx-export";
import { isValidPayload } from "./payload";
import { EMPTY_DATA, getData, replaceAll } from "./store";
import type { AppData } from "./types";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

describe("App-Version in Exporten", () => {
  const data = {
    ...EMPTY_DATA,
    jobs: [{ id: "j1", name: "Café", color: "#0d9488", mode: "flex" }],
  } as AppData;

  it("JSON nennt die Version; das Datenformat bleibt sonst gleich", () => {
    expect(APP_VERSION).toBe(pkg.version);
    const { appVersion, ...rest } = JSON.parse(jsonBackupText(data));
    expect(appVersion).toBe(pkg.version);
    expect(rest).toEqual(JSON.parse(JSON.stringify(data)));
    expect(rest).not.toHaveProperty("schemaVersion");
  });

  it("Excel nennt die Version in den Dateieigenschaften", () => {
    expect(createXlsxBook().Props?.Comments).toBe(`MiniJob Tracker ${pkg.version}`);
  });

  it("die eigene Sicherung lässt sich einlesen, appVersion landet nicht im Bestand", () => {
    const parsed: unknown = JSON.parse(jsonBackupText(data));
    expect(isValidPayload(parsed)).toBe(true);
    replaceAll(parsed as AppData);
    expect(getData().jobs.map((j) => j.name)).toEqual(["Café"]);
    expect(getData()).not.toHaveProperty("appVersion");
  });
});
