import {
  sanitizeLapsedMonths,
  sanitizeSickConfirmations,
  sickMonthSignature,
} from "./sick-confirmation";
import type { AppData, Job, SickConfirmation, Shift } from "./types";

/**
 * D-MT-1: Dreiseitiges Zusammenführen zweier Tabs über demselben localStorage-Schlüssel.
 *
 * - `base`:   Stand, den dieser Tab zuletzt aus dem Speicher gelesen bzw. dorthin geschrieben hat
 * - `ours`:   aktueller Stand dieses Tabs (base + eigene Änderungen)
 * - `theirs`: aktueller Stand im Speicher (base + Änderungen anderer Tabs)
 *
 * Reine Funktion: kein `window`, keine Seiteneffekte, die Eingaben werden nicht verändert.
 */

/** Alle Listen-Sammlungen von `AppData` mit `id` (explizit; ein Test prüft die Abdeckung gegen `EMPTY_DATA`). */
export const CROSS_TAB_COLLECTIONS = [
  "shifts",
  "jobs",
  "customers",
  "projects",
  "payments",
  "goals",
  "orders",
  "objects",
] as const;

type CollectionKey = (typeof CROSS_TAB_COLLECTIONS)[number];

/** JSON mit sortierten Schlüsseln: gleiche Werte in anderer Schlüsselreihenfolge gelten als gleich. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>).sort()) {
        sorted[k] = (v as Record<string, unknown>)[k];
      }
      return sorted;
    }
    return v;
  });
}

/** Gleicher Wert unabhängig von der Schlüsselreihenfolge (Vergleich über JSON mit sortierten Schlüsseln). */
export function stableEqual(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

/** Identität eines Eintrags: `id`; ohne gültige `id` der Inhalt selbst (dann = löschen + hinzufügen). */
function identity(item: unknown): string {
  const id = (item as { id?: unknown } | null)?.id;
  return typeof id === "string" && id !== "" ? `id:${id}` : `json:${stable(item)}`;
}

function mergeCollection<T>(base: readonly T[], ours: readonly T[], theirs: readonly T[]): T[] {
  const baseJson = new Map<string, string>();
  for (const item of base) baseJson.set(identity(item), stable(item));
  const oursById = new Map<string, T>();
  for (const item of ours) oursById.set(identity(item), item);

  const deletedByUs = new Set<string>();
  for (const id of baseJson.keys()) if (!oursById.has(id)) deletedByUs.add(id);

  // Von uns hinzugefügt oder geändert: bei Konflikt gewinnt "ours".
  const oursWins = new Set<string>();
  for (const [id, item] of oursById) {
    const before = baseJson.get(id);
    if (before === undefined || before !== stable(item)) oursWins.add(id);
  }

  const result: T[] = [];
  const present = new Set<string>();
  for (const item of theirs) {
    const id = identity(item);
    if (deletedByUs.has(id)) continue;
    const winner = oursWins.has(id) ? (oursById.get(id) as T) : item;
    result.push(winner);
    present.add(id);
  }
  for (const item of ours) {
    const id = identity(item);
    if (oursWins.has(id) && !present.has(id)) {
      result.push(item);
      present.add(id);
    }
  }
  return result;
}

/** Eigener Wert nur, wenn wir ihn gegenüber `base` geändert haben; sonst der aktuelle Wert der anderen Seite. */
function pick<V>(base: V, ours: V, theirs: V): V {
  return stableEqual(ours, base) ? theirs : ours;
}

function mergeKeys<T extends object>(base: T, ours: T, theirs: T): T {
  const b = base as Record<string, unknown>;
  const o = ours as Record<string, unknown>;
  const t = theirs as Record<string, unknown>;
  // Reihenfolge der Schlüssel von "theirs", danach nur bei uns vorhandene.
  const keys = [...Object.keys(t), ...Object.keys(o).filter((k) => !(k in t))];
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const value = pick(b[k], o[k], t[k]);
    if (value !== undefined) out[k] = value;
  }
  return out as T;
}

/**
 * D-9 (b): O-2-Bestätigungen dreiseitig JE MONAT (nicht der ganze Schlüssel).
 * - Ours hat einen Monat gegenüber `base` nicht angefasst → Stand von theirs.
 * - Ours hat einen Monat hinzugefügt/geändert → gilt auf theirs angewendet; hat theirs für denselben
 *   Monat eine ANDERE Signatur, gewinnt die, die zu den zusammengeführten Einträgen passt
 *   (`sickMonthSignature` auf den gemergten Daten); passt keine, gewinnt ours (die Prüfung nach
 *   dem Merge hebt sie auf, nie still).
 * - Ours hat einen Monat entfernt → er ist auch im Ergebnis entfernt.
 */
function mergeSickConfirmationList(
  base: unknown,
  ours: unknown,
  theirs: unknown,
  shifts: Shift[],
  jobs: Job[],
): SickConfirmation[] {
  const toMap = (v: unknown) => new Map(sanitizeSickConfirmations(v).map((c) => [c.month, c]));
  const b = toMap(base);
  const o = toMap(ours);
  const t = toMap(theirs);
  const out: SickConfirmation[] = [];
  for (const month of new Set([...b.keys(), ...o.keys(), ...t.keys()])) {
    const bb = b.get(month);
    const oo = o.get(month);
    const tt = t.get(month);
    const oursChanged = bb?.signature !== oo?.signature;
    if (!oursChanged) {
      if (tt) out.push(tt);
    } else if (!oo) {
      // von uns entfernt → bleibt entfernt
    } else if (!tt || tt.signature === oo.signature) {
      out.push(oo);
    } else {
      const current = sickMonthSignature(month, shifts, jobs);
      out.push(tt.signature === current && oo.signature !== current ? tt : oo);
    }
  }
  return out.sort((x, y) => x.month.localeCompare(y.month));
}

/** D-9 (b): Liste "aufgehobener" Monate dreiseitig je Monat (Schließen durch ours bleibt wirksam). */
function mergeLapsedList(base: unknown, ours: unknown, theirs: unknown): string[] {
  const b = new Set(sanitizeLapsedMonths(base));
  const o = new Set(sanitizeLapsedMonths(ours));
  const t = new Set(sanitizeLapsedMonths(theirs));
  const out: string[] = [];
  for (const month of new Set([...b, ...o, ...t])) {
    const oursChanged = b.has(month) !== o.has(month);
    if (oursChanged ? o.has(month) : t.has(month)) out.push(month);
  }
  return out.sort();
}

/**
 * D-15: Nach dem Zusammenführen darf kein Kind-Eintrag (Schicht → Job, Projekt → Kunde) auf ein fehlendes Eltern-Objekt
 * zeigen (ein Tab löschte es samt Kindern, der andere Tab hat parallel ein Kind angelegt/geändert). Datensicherheit geht
 * vor Löschen: das Eltern-Objekt wird wiederhergestellt – aus `oursParents`, sonst aus `baseParents`, unverändert (auch
 * das Archiv-Flag) – und ans Ende gestellt. Ein Eltern-Objekt, das in keinem der Stände existiert, wird nicht erfunden
 * (das Kind bleibt wie es ist).
 */
function restoreMissingParents<P extends { id: string }, K extends string>(
  parents: readonly P[],
  children: readonly { [F in K]?: string | undefined }[],
  field: K,
  baseParents: readonly P[],
  oursParents: readonly P[],
): P[] {
  const result = [...parents];
  const known = new Set(result.map((p) => p.id));
  for (const child of children) {
    const parentId = child[field];
    if (typeof parentId !== "string" || parentId === "" || known.has(parentId)) continue;
    const source =
      oursParents.find((p) => p.id === parentId) ?? baseParents.find((p) => p.id === parentId);
    if (!source) continue;
    result.push(source);
    known.add(parentId);
  }
  return result;
}

export function mergeAppData(base: AppData, ours: AppData, theirs: AppData): AppData {
  const collections = {} as { [K in CollectionKey]: AppData[K] };
  for (const key of CROSS_TAB_COLLECTIONS) {
    (collections as Record<string, unknown>)[key] = mergeCollection(
      base[key] as readonly unknown[],
      ours[key] as readonly unknown[],
      theirs[key] as readonly unknown[],
    );
  }
  collections.jobs = restoreMissingParents(
    collections.jobs,
    collections.shifts,
    "jobId",
    base.jobs,
    ours.jobs,
  );
  collections.customers = restoreMissingParents(
    collections.customers,
    collections.projects,
    "customerId",
    base.customers,
    ours.customers,
  );
  const settings = mergeKeys(base.settings, ours.settings, theirs.settings) as unknown as Record<
    string,
    unknown
  >;
  // BL-16: activeJobId darf nicht auf ein durch das Zusammenführen entfernte Job zeigen (Job im anderen Tab gelöscht) –
  // Schlüssel entfernen, wie `deleteJob` es ohne Ersatz-Job tut; Verbraucher fallen dann auf das erste Job zurück.
  // Ein Job, das in keinem Stand (base/ours) je existierte, ist nicht Ergebnis des Zusammenführens → unverändert.
  const activeJobId = settings["activeJobId"];
  if (
    typeof activeJobId === "string" &&
    !collections.jobs.some((j) => j.id === activeJobId) &&
    [...base.jobs, ...ours.jobs].some((j) => j.id === activeJobId)
  ) {
    delete settings["activeJobId"];
  }
  const confirmations = mergeSickConfirmationList(
    base.settings.sickContinuousConfirmations,
    ours.settings.sickContinuousConfirmations,
    theirs.settings.sickContinuousConfirmations,
    collections.shifts,
    collections.jobs,
  );
  if (confirmations.length) settings["sickContinuousConfirmations"] = confirmations;
  else delete settings["sickContinuousConfirmations"];
  const lapsed = mergeLapsedList(
    base.settings.sickConfirmationsLapsed,
    ours.settings.sickConfirmationsLapsed,
    theirs.settings.sickConfirmationsLapsed,
  );
  if (lapsed.length) settings["sickConfirmationsLapsed"] = lapsed;
  else delete settings["sickConfirmationsLapsed"];
  return {
    shifts: collections.shifts,
    jobs: collections.jobs,
    customers: collections.customers,
    projects: collections.projects,
    payments: collections.payments,
    goals: collections.goals,
    orders: collections.orders,
    objects: collections.objects,
    settings: settings as unknown as AppData["settings"],
    timer: pick(base.timer ?? null, ours.timer ?? null, theirs.timer ?? null),
  };
}
