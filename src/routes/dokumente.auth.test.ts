import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../components/minijob/EarlierUploads.tsx"),
  "utf8",
);

describe("Früher hochgeladene Dateien: Anmeldung", () => {
  it("uses shared useAuthSession instead of getSession-then-subscribe", () => {
    expect(src).toMatch(/useAuthSession/);
    expect(src).not.toMatch(/getSession\(/);
    expect(src).not.toMatch(/onAuthStateChange/);
  });

  it("offers only open and delete, never upload", () => {
    expect(src).not.toMatch(/uploadDocument|type="file"/);
    expect(src).toMatch(/deleteDocument/);
  });
});
