/**
 * XLSX import is off; since v2.1.0 the settings have no CSV/Excel section at all (see „Exporte“).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const srcPath = join(dirname(fileURLToPath(import.meta.url)), "einstellungen.tsx");
const src = readFileSync(srcPath, "utf8");

describe("einstellungen XLSX import off", () => {
  it("does not import or mount ImportDialog", () => {
    expect(src).not.toMatch(/ImportDialog/);
    expect(src).not.toMatch(/setImportOpen/);
    expect(src).not.toMatch(/importOpen/);
  });

  it("has no data-migration section", () => {
    expect(src).not.toMatch(/DataMigration|exportXlsx|shiftsToCsv|set\.migration/);
  });
});
