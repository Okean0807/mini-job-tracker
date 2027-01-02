import type { jsPDF } from "jspdf";

import { td } from "./document-i18n";
import type { Shift } from "./types";

/** Leistungsarten (DATEV-Stil Kürzel) für den Arbeitsnachweis. */
export const WORK_CODES = ["UR", "FR", "ER", "BR", "SR"] as const;
export type WorkCode = (typeof WORK_CODES)[number];

export const WORK_CODE_LABELS: Record<WorkCode, string> = {
  UR: "Unterhaltsreinigung",
  FR: "Fensterreinigung",
  ER: "Endreinigung",
  BR: "Büroreinigung",
  SR: "Sonderreinigung",
};

/**
 * „KÜRZEL = Bezeichnung“ nur für in diesen Einträgen benutzte Kürzel, deren Bezeichnung abweicht.
 * Reihenfolge der Bezeichnung: Schicht-Snapshot, eigener Katalog, Standard.
 * Eine Tätigkeit, die genau einem bekannten Kürzel entspricht, zählt mit.
 */
export function proofLegendEntries(
  shifts: Shift[],
  customCodes: { code: string; label: string }[] = [],
): string[] {
  const labels = new Map<string, string>(Object.entries(WORK_CODE_LABELS));
  customCodes.forEach((c) => labels.set(c.code, c.label));
  const known = new Map([...labels.keys()].map((code) => [code.toUpperCase(), code]));
  const used = new Set<string>();
  for (const shift of shifts) {
    const code = (shift.workCode ?? "").trim();
    if (code) used.add(code);
    for (const task of shift.tasks ?? []) {
      const match = known.get(task.trim().toUpperCase());
      if (match) used.add(match);
    }
  }
  return [...used]
    .sort((a, b) => a.localeCompare(b, "de"))
    .flatMap((code) => {
      const snapshot = shifts.find(
        (s) => (s.workCode ?? "").trim() === code && (s.workCodeLabel ?? "").trim(),
      );
      const label = (snapshot?.workCodeLabel ?? "").trim() || (labels.get(code) ?? "").trim();
      return label && label.toUpperCase() !== code.toUpperCase() ? [`${code} = ${label}`] : [];
    });
}

/** Zeilen so füllen, dass ein Paar „Kürzel = Bezeichnung“ nicht mitten durchbrochen wird. */
function legendLines(doc: jsPDF, entries: string[], maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const entry of entries) {
    const joined = line ? `${line} · ${entry}` : entry;
    if (doc.getTextWidth(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    const parts = doc.splitTextToSize(entry, maxWidth) as string[];
    line = parts.pop() ?? "";
    lines.push(...parts);
  }
  if (line) lines.push(line);
  return lines;
}

/** Legende und Unterschriftenfelder unter der Tabelle, bei Bedarf auf einer neuen Seite. */
export function drawProofClosing(
  doc: jsPDF,
  options: {
    startY: number;
    margin: number;
    header: () => void;
    legend: string[];
    signatures: string[];
  },
) {
  const { margin, header, legend, signatures } = options;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - 14;
  const lineHeight = 3.4;
  const signatureHeight = 14;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  const lines = legend.length > 0 ? legendLines(doc, legend, width) : [];
  const legendHeight = lines.length > 0 ? (lines.length + 1) * lineHeight + 2 : 0;

  let y = options.startY;
  const newPage = () => {
    doc.addPage();
    header();
    y = 40;
  };
  const write = (text: string, style: "normal" | "bold") => {
    if (y > bottom) newPage();
    doc.setFont("helvetica", style);
    doc.setFontSize(7);
    doc.setTextColor(0, 0, 0);
    doc.text(text, margin, y);
    y += lineHeight;
  };

  if (y + legendHeight + signatureHeight > bottom) newPage();
  if (lines.length > 0) {
    write(`${td("proof.legend")}:`, "bold");
    lines.forEach((line) => write(line, "normal"));
    y += 2;
  }
  if (y + signatureHeight > bottom) newPage();
  y += 10;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  const column = (width - 16) / signatures.length;
  signatures.forEach((label, i) => {
    const x = margin + i * (column + 8);
    doc.line(x, y, x + column, y);
    doc.text(label, x, y + 4);
  });
}
