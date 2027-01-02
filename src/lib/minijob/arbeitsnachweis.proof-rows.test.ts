import { beforeEach, describe, expect, it, vi } from "vitest";

const saveMock = vi.hoisted(() =>
  vi.fn((opts: { bytes: ArrayBuffer; filename: string; category: string }) => ({
    id: "gen-proof-1",
    name: opts.filename,
    category: opts.category,
    mimeType: "application/pdf",
    size: opts.bytes.byteLength,
    createdAt: new Date().toISOString(),
    dataUrl: "",
    source: "generated" as const,
  })),
);

vi.mock("./generated-docs", async () => {
  const actual = await vi.importActual<typeof import("./generated-docs")>("./generated-docs");
  return {
    ...actual,
    saveAndRegisterBytes: saveMock,
  };
});

import {
  buildProofTableRows,
  exportArbeitsnachweisPdf,
  filledAtLabel,
  proofColumns,
  proofTableHead,
} from "./arbeitsnachweis";
import type { Job, Shift } from "./types";

function makeJob(patch: Partial<Job> = {}): Job {
  return {
    id: "j1",
    name: "Reinigung",
    color: "#000",
    mode: "flex",
    rate: 15,
    ...patch,
  } as Job;
}

function makeShift(patch: Partial<Shift> = {}): Shift {
  return {
    id: "s1",
    kind: "arbeit",
    jobId: "j1",
    date: "2026-09-20",
    start: "06:00",
    end: "07:00",
    breakMinutes: 0,
    rate: 15,
    ...patch,
  };
}

/** Decode PDF bytes without pdftotext (CI has no poppler-utils). */
function pdfLatin1FromLastSave(): string {
  const call = saveMock.mock.calls.at(-1)?.[0] as { bytes: ArrayBuffer } | undefined;
  expect(call?.bytes).toBeTruthy();
  expect(call!.bytes.byteLength).toBeGreaterThan(100);
  const latin1 = Buffer.from(call!.bytes).toString("latin1");
  expect(latin1.startsWith("%PDF")).toBe(true);
  return latin1;
}

beforeEach(() => {
  saveMock.mockClear();
});

const ALL = { workCode: true, task: true, note: true };

describe("proofTableHead", () => {
  it("uses §7 columns; Tätigkeit between Leistungsart and Notiz", () => {
    expect(proofTableHead(ALL)).toEqual([
      "Datum",
      "Eintragsart",
      "Beginn",
      "Ende",
      "Pause",
      "Stunden",
      "Leistungsart",
      "Tätigkeit",
      "Notiz",
    ]);
    expect(proofTableHead(ALL).join("|")).not.toContain("Tätigkeiten");
    expect(proofTableHead(ALL).join("|")).not.toContain("Einsatzort / Objekt");
  });
});

describe("buildProofTableRows", () => {
  it("maps kind/street/houseNo/workCode into §7 row (Eintragsart statt Jobname)", () => {
    const job = makeJob({ name: "Reinigung" });
    const shift = makeShift({
      street: "Musterstraße",
      houseNo: "10",
      workCode: "UR",
      start: "06:00",
      end: "07:00",
      date: "2026-09-20",
    });
    const [row] = buildProofTableRows([shift], [job]);
    expect(row).toEqual([
      "20.09.2026",
      "Arbeit",
      "06:00",
      "07:00",
      "0 Min.",
      "1,00 h",
      "UR",
      expect.stringContaining("Musterstraße 10"),
    ]);
    expect(row![7]).toBe("Musterstraße 10");
  });

  it("keeps two same-day shifts with distinct Leistungsart and Notiz", () => {
    const job = makeJob({ name: "Reinigung" });
    const a = makeShift({
      id: "a",
      street: "Musterstraße",
      houseNo: "10",
      workCode: "UR",
      start: "06:00",
      end: "07:00",
    });
    const b = makeShift({
      id: "b",
      street: "Bahnhofstraße",
      houseNo: "20",
      workCode: "FR",
      start: "08:00",
      end: "09:30",
    });
    const rows = buildProofTableRows([a, b], [job]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual([
      "20.09.2026",
      "Arbeit",
      "06:00",
      "07:00",
      "0 Min.",
      "1,00 h",
      "UR",
      "Musterstraße 10",
    ]);
    expect(rows[1]).toEqual([
      "20.09.2026",
      "Arbeit",
      "08:00",
      "09:30",
      "0 Min.",
      "1,50 h",
      "FR",
      "Bahnhofstraße 20",
    ]);
  });

  it("sorts same-day entries by start time", () => {
    const sa = makeShift({ id: "sa", start: "06:00", end: "07:00", workCode: "SA" });
    const er = makeShift({ id: "er", start: "06:15", end: "07:15", workCode: "ER" });
    const rows = buildProofTableRows([er, sa], [makeJob()]);

    expect(rows.map((row) => [row[2], row[6]])).toEqual([
      ["06:00", "SA"],
      ["06:15", "ER"],
    ]);
  });

  it("keeps three same-day work blocks as three independent rows", () => {
    const job = makeJob({ name: "Reinigung" });
    const rows = buildProofTableRows(
      [
        makeShift({
          id: "c",
          date: "2026-09-19",
          start: "17:00",
          end: "18:00",
          workCode: "FR",
          workplace: "Fenster",
        }),
        makeShift({
          id: "a",
          date: "2026-09-19",
          start: "06:00",
          end: "06:15",
          workCode: "SA",
          workplace: "Büro",
        }),
        makeShift({
          id: "b",
          date: "2026-09-19",
          start: "06:15",
          end: "16:30",
          workCode: "ER",
          street: "Fehrenwinkel",
          houseNo: "16",
          workplace: "Fehrenwinkel 16",
        }),
      ],
      [job],
    );
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => [row[0], row[1], row[2], row[3], row[5], row[6]])).toEqual([
      ["19.09.2026", "Arbeit", "06:00", "06:15", "0,25 h", "SA"],
      ["19.09.2026", "Arbeit", "06:15", "16:30", "10,25 h", "ER"],
      ["19.09.2026", "Arbeit", "17:00", "18:00", "1,00 h", "FR"],
    ]);
    expect(rows[1]![7]).toContain("Fehrenwinkel 16");
  });

  it("keeps four same-day work blocks as four PDF rows", () => {
    const rows = buildProofTableRows(
      [
        makeShift({ id: "a", date: "2026-09-19", start: "06:00", end: "06:15", workCode: "SA", workplace: "Büro" }),
        makeShift({
          id: "b",
          date: "2026-09-19",
          start: "06:15",
          end: "16:30",
          workCode: "ER",
          workplace: "Fehrenwinkel 16",
        }),
        makeShift({ id: "c", date: "2026-09-19", start: "17:00", end: "18:00", workCode: "FR", workplace: "Fenster" }),
        makeShift({ id: "d", date: "2026-09-19", start: "18:15", end: "19:00", workCode: "UR", workplace: "Nachgang" }),
      ],
      [makeJob()],
    );
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row[2])).toEqual(["06:00", "06:15", "17:00", "18:15"]);
    expect(new Set(rows.map((row) => row[6])).size).toBe(4);
  });

  it("uses stable id secondary when date and start match", () => {
    const b = makeShift({ id: "b-id", start: "06:00", end: "07:00", workCode: "UR" });
    const a = makeShift({ id: "a-id", start: "06:00", end: "07:00", workCode: "FR" });
    const rows = buildProofTableRows([b, a], [makeJob()]);
    expect(rows.map((row) => row[6])).toEqual(["FR", "UR"]);
  });

  it("sorts multiple days by date and then start time", () => {
    const rows = buildProofTableRows(
      [
        makeShift({ id: "d20-late", date: "2026-09-20", start: "08:00", workCode: "ER" }),
        makeShift({ id: "d19-late", date: "2026-09-19", start: "06:15", workCode: "FR" }),
        makeShift({ id: "d20-early", date: "2026-09-20", start: "05:30", workCode: "UR" }),
        makeShift({ id: "d19-early", date: "2026-09-19", start: "06:00", workCode: "SA" }),
      ],
      [makeJob()],
    );

    expect(rows.map((row) => [row[0], row[2], row[6]])).toEqual([
      ["19.09.2026", "06:00", "SA"],
      ["19.09.2026", "06:15", "FR"],
      ["20.09.2026", "05:30", "UR"],
      ["20.09.2026", "08:00", "ER"],
    ]);
  });

  it("column 2 is the Eintragsart, not workplace/job name; empty workCode → —", () => {
    const rows = buildProofTableRows(
      [makeShift({ workplace: "Objekt Nord" })],
      [makeJob()],
    );
    expect(rows[0]![1]).toBe("Arbeit");
    expect(rows[0]).toHaveLength(6);
  });

  it("Spalten Leistungsart und Notiz nur, wenn mindestens ein Eintrag sie braucht", () => {
    const plain = makeShift({ id: "a" });
    const code = makeShift({ id: "b", start: "08:00", end: "09:00", workCode: "UR" });
    const address = makeShift({ id: "c", start: "10:00", end: "11:00", street: "Hauptstraße" });
    const note = makeShift({ id: "d", start: "12:00", end: "13:00", note: "Schlüssel" });
    expect(proofColumns([plain])).toEqual({ workCode: false, task: false, note: false });
    expect(proofTableHead(proofColumns([plain]))).toEqual([
      "Datum",
      "Eintragsart",
      "Beginn",
      "Ende",
      "Pause",
      "Stunden",
    ]);
    expect(proofColumns([plain, code])).toEqual({ workCode: true, task: false, note: false });
    expect(proofColumns([plain, address])).toEqual({ workCode: false, task: false, note: true });
    expect(proofColumns([note])).toEqual({ workCode: false, task: false, note: true });
    const rows = buildProofTableRows([plain, code, address], [makeJob()]);
    expect(rows.map((r) => r[6])).toEqual(["—", "UR", "—"]);
    expect(rows[2]![7]).toBe("Hauptstraße");
    for (const shifts of [[plain], [plain, code], [plain, address], [note, code]]) {
      const width = proofTableHead(proofColumns(shifts)).length;
      for (const row of buildProofTableRows(shifts, [makeJob()])) expect(row).toHaveLength(width);
    }
  });
});

describe("filledAtLabel", () => {
  it("formats export timestamp as DD.MM.YYYY", () => {
    expect(filledAtLabel(new Date("2026-09-20T10:00:00.000Z"))).toBe("20.09.2026");
  });
});

describe("PDF export regression (real jspdf, no pdftotext)", () => {
  const job = makeJob();
  const shifts = [
    makeShift({
      street: "Musterstraße",
      houseNo: "10",
      workCode: "UR",
      start: "06:00",
      end: "07:00",
    }),
  ];

  function assertProofPdfMarkers(raw: string) {
    expect(raw).toContain("Leistungsart");
    expect(raw).toContain("UR");
    // ASCII-safe prefix; full "Musterstraße 10" also present with jspdf Helvetica
    expect(raw).toContain("Musterstra");
    expect(raw).toContain("3. OG");
    expect(raw).toContain("linke T");
    expect(raw).toContain("30159");
    expect(raw).toContain("Hannover");
    expect(raw).toContain("Ausgefüllt");
    expect(raw).not.toContain("Tätigkeiten");
  }

  const richShifts = [
    makeShift({
      street: "Musterstraße",
      houseNo: "10",
      floor: "3. OG",
      doorSide: "linke Tür",
      zip: "30159",
      city: "Hannover",
      workCode: "UR",
      start: "06:00",
      end: "07:00",
    }),
  ];

  it("exportArbeitsnachweisPdf embeds Leistungsart/UR/address/Ausgefüllt, not Tätigkeiten", () => {
    exportArbeitsnachweisPdf(richShifts, {
      jobs: [job],
      month: 8,
      year: 2026,
      employeeName: "Max Mustermann",
      employer: "Putz GmbH",
    });
    const raw = pdfLatin1FromLastSave();
    assertProofPdfMarkers(raw);
    expect(raw).toContain("Eintragsart");
    expect(raw).toContain("Arbeit");
  });

  it("kompakter Nachweis ohne Zusatzangaben: keine leeren Spalten", () => {
    exportArbeitsnachweisPdf([makeShift()], {
      jobs: [job],
      month: 8,
      year: 2026,
      employeeName: "Max Mustermann",
    });
    const raw = pdfLatin1FromLastSave();
    expect(raw).toContain("(Stunden)");
    expect(raw).not.toContain("(Leistungsart)");
    expect(raw).not.toContain("(Notiz)");
  });

  it("old shift without floor/door/zip/city still exports street only", () => {
    exportArbeitsnachweisPdf(shifts, {
      jobs: [job],
      month: 8,
      year: 2026,
      employeeName: "Max Mustermann",
    });
    const raw = pdfLatin1FromLastSave();
    expect(raw).toContain("Musterstra");
    expect(raw).toContain("UR");
    expect(raw).not.toContain("Tätigkeiten");
  });

  it("PLZ/Ort appears exactly once in Notiz (no autoTable+didDrawCell double paint)", () => {
    // Single-shift export: each Notiz line must appear exactly once in the PDF stream.
    exportArbeitsnachweisPdf(richShifts, {
      jobs: [job],
      month: 8,
      year: 2026,
      employeeName: "Max Mustermann",
      employer: "Putz GmbH",
    });
    const raw = pdfLatin1FromLastSave();
    expect(raw.split("30159 Hannover").length - 1).toBe(1);
    expect(raw.split("Musterstraße").length - 1).toBe(1);
    expect(raw).toContain("Musterstraße 10, 3. OG, linke Tür");
    // Keep #102 markers
    assertProofPdfMarkers(raw);
  });

  it("four same-day shifts stay four rows with per-shift address and Leistungsart", () => {
    const four = [
      makeShift({
        id: "a",
        date: "2026-09-19",
        start: "06:00",
        end: "06:15",
        workCode: "SA",
        workplace: "Büro",
        street: "Büro",
      }),
      makeShift({
        id: "b",
        date: "2026-09-19",
        start: "06:15",
        end: "16:30",
        workCode: "ER",
        workplace: "Fehrenwinkel 16",
        street: "Fehrenwinkel",
        houseNo: "16",
      }),
      makeShift({
        id: "c",
        date: "2026-09-19",
        start: "17:00",
        end: "18:00",
        workCode: "FR",
        workplace: "Fenster",
      }),
      makeShift({
        id: "d",
        date: "2026-09-19",
        start: "18:15",
        end: "19:00",
        workCode: "UR",
        workplace: "Nachgang",
        street: "Musterstraße",
        houseNo: "10",
        floor: "3. OG",
        doorSide: "linke Tür",
        zip: "30159",
        city: "Hannover",
      }),
    ];
    exportArbeitsnachweisPdf(four, {
      jobs: [job],
      month: 8,
      year: 2026,
      employeeName: "Max Mustermann",
    });
    const raw = pdfLatin1FromLastSave();
    expect(raw).toContain("SA");
    expect(raw).toContain("ER");
    expect(raw).toContain("FR");
    expect(raw).toContain("UR");
    expect(raw).toContain("06:00");
    expect(raw).toContain("06:15");
    expect(raw).toContain("17:00");
    expect(raw).toContain("18:15");
    expect(raw).toContain("B");
    expect(raw).toContain("Fehrenwinkel");
    expect(raw).toContain("Musterstra");
    expect(raw.split("19.09.2026").length - 1).toBeGreaterThanOrEqual(4);
    expect(raw).toContain("Ausgefüllt");
  });
});

describe("Arbeitsnachweis – Legende der Leistungsarten (Snapshot + Fallback)", () => {
  const ctxBase = { jobs: [makeJob()], month: 8, year: 2026, employeeName: "Anna" };

  it("bevorzugt die Bezeichnung aus dem Schicht-Snapshot vor dem aktuellen Katalog", () => {
    exportArbeitsnachweisPdf([makeShift({ workCode: "XY", workCodeLabel: "Snapshotname" })], {
      ...ctxBase,
      customCodes: [{ code: "XY", label: "Katalogname" }],
    });
    const raw = pdfLatin1FromLastSave();
    expect(raw).toContain("XY = Snapshotname");
    expect(raw).not.toContain("XY = Katalogname");
  });

  it("fällt ohne Snapshot auf Katalog, dann Standard-Bezeichnung zurück; Code ohne Bezeichnung entfällt", () => {
    exportArbeitsnachweisPdf(
      [
        makeShift({ id: "a", workCode: "XY" }),
        makeShift({ id: "b", workCode: "UR", start: "08:00", end: "09:00" }),
        makeShift({ id: "c", workCode: "ZQ", workCodeLabel: "  ", start: "10:00", end: "11:00" }),
      ],
      { ...ctxBase, customCodes: [{ code: "XY", label: "Katalogname" }] },
    );
    const raw = pdfLatin1FromLastSave();
    expect(raw).toContain("XY = Katalogname");
    expect(raw).toContain("UR = Unterhaltsreinigung");
    expect(raw).not.toContain("ZQ =");
  });
});
