import { beforeEach, describe, expect, it, vi } from "vitest";

const saveMock = vi.hoisted(() => vi.fn((_: { bytes: ArrayBuffer }) => undefined));
vi.mock("./generated-docs", async () => ({
  ...(await vi.importActual<typeof import("./generated-docs")>("./generated-docs")),
  saveAndRegisterBytes: saveMock,
}));

import {
  buildProofTableRows,
  exportArbeitsnachweisPdf,
  proofColumns,
  proofTableHead,
} from "./arbeitsnachweis";
import { proofLegendEntries } from "./proof-legend";
import type { Job, Shift } from "./types";

const job = { id: "j1", name: "Reinigung", color: "#000", mode: "flex", rate: 15 } as Job;
const custom = [
  { code: "SN", label: "Schlüssel nehmen" },
  { code: "SA", label: "Schlüssel abgeben" },
  { code: "XX", label: "Nie benutzt" },
];
const shift = (patch: Partial<Shift> = {}): Shift => ({
  id: "s1",
  kind: "arbeit",
  jobId: "j1",
  date: "2026-09-01",
  start: "06:00",
  end: "07:00",
  breakMinutes: 0,
  rate: 15,
  ...patch,
});

function pdf(shifts: Shift[]): string {
  exportArbeitsnachweisPdf(shifts, {
    jobs: [job],
    month: 8,
    year: 2026,
    employeeName: "Anna",
    customCodes: custom,
  });
  return Buffer.from(saveMock.mock.calls.at(-1)![0].bytes).toString("latin1");
}
const pages = (raw: string) => raw.match(/\/Type \/Page\b/g)?.length ?? 0;

beforeEach(() => saveMock.mockClear());

describe("Arbeitsnachweis: Leistungsart, Tätigkeit und Legende", () => {
  const full = [
    shift({ workCode: "SN", tasks: ["#windows"], street: "Kantstraße", houseNo: "5" }),
    shift({ id: "s2", date: "2026-09-02", workCode: "FR", tasks: ["Müll", "SA"] }),
    shift({ id: "s3", date: "2026-09-03" }),
  ];

  it("zeigt beide Spalten, Vorlagen auf Deutsch und Freitext unverändert", () => {
    expect(proofTableHead(proofColumns(full)).slice(6)).toEqual([
      "Leistungsart",
      "Tätigkeit",
      "Notiz",
    ]);
    const rows = buildProofTableRows(full);
    expect(rows[1]!.slice(6, 8)).toEqual(["FR", "Müll, SA"]);
    expect(rows[2]!.slice(6, 8)).toEqual(["—", "—"]);
    expect(rows[0]![7]).not.toContain("#");
    const raw = pdf(full);
    for (const text of ["(Leistungsart)", "(Legende:)", "FR = Fensterreinigung"]) {
      expect(raw).toContain(text);
    }
    expect(raw).toContain("SN = Schl");
    expect(raw).toContain("SA = Schl");
    expect(raw).not.toContain("Nie benutzt");
    expect(raw).not.toContain("ER = ");
  });

  it("ohne Leistungsart und Tätigkeit: keine Spalten, keine Legende", () => {
    const plain = [shift()];
    expect(proofColumns(plain)).toEqual({ workCode: false, task: false, note: false });
    const raw = pdf(plain);
    expect(raw).not.toContain("(Leistungsart)");
    expect(raw).not.toContain("Legende");
  });

  it("ohne Kürzel steht die Bezeichnung in der Spalte, ohne Legende", () => {
    const named = [shift({ workCodeLabel: "Grundreinigung" })];
    expect(buildProofTableRows(named)[0]![6]).toBe("Grundreinigung");
    expect(proofLegendEntries(named)).toEqual([]);
  });

  it("viele Zeilen: mehrere Seiten, Legende und Unterschriften genau einmal, kein Euro bei Krank", () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      shift({
        id: `m${i}`,
        date: `2026-09-${String((i % 28) + 1).padStart(2, "0")}`,
        kind: i === 0 ? "krank" : "arbeit",
        workCode: "UR",
        tasks: ["#maintenance", "#sanitary"],
        note: "Treppenhaus und Eingangsbereich gründlich gereinigt",
      }),
    );
    const raw = pdf(many);
    expect(pages(raw)).toBeGreaterThan(1);
    expect(raw.match(/\(Legende:\)/g)).toHaveLength(1);
    expect(raw.match(/UR = Unterhaltsreinigung/g)).toHaveLength(1);
    expect(raw).toContain("(Krank)");
    expect(raw).not.toContain("\x80");
    expect(raw).toContain("Seite 1 von");
  });
});
