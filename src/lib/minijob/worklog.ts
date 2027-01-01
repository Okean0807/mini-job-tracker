import { t, type TFunction } from "@/lib/i18n";

/** Vordefinierte Reinigungs-Tätigkeiten (Schlüssel, lokalisiert über task.*). */
export const CLEANING_TASKS = [
  "maintenance",
  "deep",
  "vacuum",
  "mopping",
  "sanitary",
  "waste",
  "windows",
  "kitchen",
  "surfaces",
  "stairs",
  "disinfect",
  "supplies",
  "floorcare",
  "special",
] as const;

export type CleaningTask = (typeof CLEANING_TASKS)[number];

/** Vorlagen werden als "#key" gespeichert, freier Text unverändert. */
export function templateValue(key: string): string {
  return `#${key}`;
}

export function taskLabel(task: string, translate: TFunction = t): string {
  return task.startsWith("#") ? translate(`task.${task.slice(1)}`) : task;
}

export function taskListLabel(tasks: string[] | undefined, translate: TFunction = t): string {
  return (tasks ?? []).map((task) => taskLabel(task, translate)).join(", ");
}

/** Bild auf Maximalbreite verkleinern und als JPEG-DataURL zurückgeben. */
export async function compressPhoto(file: File, max = 900, quality = 0.6): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}

export function formatGps(gps: { lat: number; lng: number }): string {
  return `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`;
}
