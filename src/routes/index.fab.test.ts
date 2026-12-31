import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "index.tsx"), "utf8");
const dock = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../components/minijob/BottomDock.tsx"),
  "utf8",
);
const newEntry = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../components/minijob/NewEntryDialogs.tsx"),
  "utf8",
);
const shiftDialog = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../components/minijob/ShiftDialog.tsx"),
  "utf8",
);

describe("Neuer Eintrag: Dock-„+“ statt FAB (v2.0)", () => {
  it("removes floating Urlaub/Krank AbsenceDialog trigger", () => {
    expect(src).not.toMatch(/t\("dash\.absence"\)/);
    expect(src).not.toMatch(/Palmtree/);
    // Genau ein schwebender Knopf: das „+“ im Dock
    expect(src).not.toMatch(/dash-fab/);
    expect(dock.match(/dock\.newEntry/g)).toHaveLength(1);
  });

  it("keeps new entry on the overview and ShiftDialog", () => {
    expect(src).toMatch(/openNew\(isoDate\(new Date\(\)\)\)/);
    expect(src).toMatch(/ShiftDialog/);
  });

  it("ShiftDialog still offers Arbeit|Urlaub|Krank|Feiertag|Frei|Sonstige; new absence routes to AbsenceDialog", () => {
    expect(shiftDialog).toMatch(/"arbeit"/);
    expect(shiftDialog).toMatch(/"urlaub"/);
    expect(shiftDialog).toMatch(/"krank"/);
    expect(shiftDialog).toMatch(/"feiertag"/);
    expect(shiftDialog).toMatch(/"frei"/);
    expect(shiftDialog).toMatch(/"sonstige"/);
    expect(shiftDialog).toMatch(/onRequestAbsence/);
    expect(src).toMatch(/onRequestAbsence=\{requestAbsence\}/);
    expect(newEntry).toMatch(/onRequestAbsence=/);
    expect(newEntry).toMatch(/<AbsenceDialog/);
  });

  it("AbsenceDialog remains for calendar edit of existing absences", () => {
    expect(src).toMatch(/AbsenceDialog/);
    expect(src).toMatch(/isAbsenceKind/);
  });

  it("calendar day with arbeit opens new entry (multi-interval), not openEdit first", () => {
    expect(src).not.toMatch(/else if \(existing\) openEdit\(existing\)/);
    expect(src).toMatch(/shifts\.filter\(\(s\) => s\.date === date\)/);
    expect(src).toMatch(/hasArbeitOrOther/);
    expect(src).toMatch(/openNew\(date\)/);
    // Editing remains via ShiftList onSelect={openEdit}
    expect(src).toMatch(/onSelect=\{openEdit\}/);
  });
});
