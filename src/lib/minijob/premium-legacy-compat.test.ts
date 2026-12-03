/**
 * D-23: Das Feld `settings.premium` ist veraltet und wird ignoriert. Alte Daten/Backups mit
 * `premium: true` laden ohne Fehler und ohne Migration.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ replaceAll: vi.fn() }));

vi.mock("./store", () => ({
  getScopeGeneration: () => 1,
  isScopeCurrent: () => true,
  replaceAll: store.replaceAll,
}));

import { importJsonBackupFile } from "./json-backup-import";
import { isValidPayload } from "./payload";

const backup = {
  jobs: [{ id: "j1", name: "Café", color: "#0d9488", rate: 13.9, mode: "flex" }],
  shifts: [],
  settings: { premium: true, language: "de" },
};

describe("JSON-Backup mit premium:true (legacy)", () => {
  beforeEach(() => store.replaceAll.mockReset());

  it("ist ein gültiges Payload", () => {
    expect(isValidPayload(backup)).toBe(true);
    expect(isValidPayload({ ...backup, settings: { premium: false } })).toBe(true);
  });

  it("wird ohne Fehler importiert und unverändert übernommen", async () => {
    const file = { text: async () => JSON.stringify(backup) };
    await expect(importJsonBackupFile(file)).resolves.toBe("imported");
    expect(store.replaceAll).toHaveBeenCalledTimes(1);
  });
});
