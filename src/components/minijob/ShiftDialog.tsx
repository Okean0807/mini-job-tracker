import {
  CalendarDays,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  MapPin,
  Mic,
  Minus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import {
  clearEntryDraft,
  entryDraftStorageKey,
  loadEntryDraft,
  saveEntryDraft,
  type EntryDraftFields,
} from "@/lib/minijob/entry-draft";
import { DurationChips } from "./DurationChips";
import { ObjectPicker } from "./ObjectPicker";
import { PauseChips } from "./PauseChips";
import { TimeTemplateChips } from "./TimeTemplateChips";
import { useSheetDrag } from "@/hooks/use-sheet-drag";
import { formatDate, formatEuro, isoDate, monthNames, shiftBreakdown } from "@/lib/minijob/calc";
import { entryLimitWarning } from "@/lib/minijob/entry-limit-warning";
import {
  extrasSummaryParts,
  formatExactRate,
  formatRateInput,
  formatWorkDuration,
  hasHiddenRatePrecision,
  sanitizeRateInput,
} from "@/lib/minijob/entry-format";
import {
  applyContinuationTo,
  continuationStart,
  endFromDuration,
  isTimeValue,
  defaultBreakMinutes,
  pauseSuggestionFromHistory,
  repeatPayload,
  reseedTimeFields,
  taskSuggestionsFromHistory,
  type ContinuationSuggestion,
} from "@/lib/minijob/entry-suggest";
import { objectUsageFromHistory } from "@/lib/minijob/entry-objects";
import {
  EMPTY_VALIDATION,
  fieldIssues,
  validateEntry,
  type EntryIssue,
} from "@/lib/minijob/entry-validate";
import { isSickPayEstimateEnabled } from "@/lib/minijob/feature-flags";
import { timeTemplates, type TimeTemplate } from "@/lib/minijob/time-templates";
import { adjacentExplicitSickCase, shiftPayroll } from "@/lib/minijob/payroll";
import { confirmedSickMonths, sickRuleForSave } from "@/lib/minijob/sick-confirmation";
import { absenceDayTimes } from "@/lib/minijob/schedule";
import { holidayName } from "@/lib/minijob/holidays";
import { parseEditedRateInput, rateFieldValue, suggestedRate } from "@/lib/minijob/rate";
import { ObjectDialog } from "@/components/minijob/ObjectDialog";
import { RetroImpactDialog } from "@/components/minijob/RetroImpactDialog";
import { needsRetroConfirmation, retroImpact, type RetroImpact } from "@/lib/minijob/retro-impact";
import { persistDialogShift, removeShift, getShift } from "@/lib/minijob/service";
import { getData, isPersistFailed } from "@/lib/minijob/store";
import { employmentTypeOf } from "@/lib/minijob/legal/employment";
import {
  type Customer,
  type Job,
  type Project,
  type Settings,
  type Shift,
  type ShiftKind,
  type WorkObject,
} from "@/lib/minijob/types";
import {
  applyObjectToFormFields,
  objectAddressPreview,
  resolveEntryDate,
  withEntryDate,
} from "@/lib/minijob/work-objects";
import {
  applyWorkCodeToFormFields,
  builtinWorkCodes,
  findPredefinedTaskValue,
  findWorkCodeDef,
  normalizeCatalogText,
  normalizeTaskCompare,
  normalizeWorkCode,
  snapshotWorkCodeLabel,
} from "@/lib/minijob/catalog";
import { hasGeoConsent, setGeoConsent } from "@/lib/minijob/geo-consent";
import { listenOnce, parseVoice, voiceSupported } from "@/lib/minijob/voice";
import {
  applyReverseOrKeep,
  formatGermanAddress,
  reverseGeocodeGerman,
} from "@/lib/minijob/geo-address";
import {
  CLEANING_TASKS,
  compressPhoto,
  currentPosition,
  formatGps,
  templateValue,
} from "@/lib/minijob/worklog";
import { cn } from "@/lib/utils";

interface ShiftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  shift?: Shift | null;
  /** Stable Shift.id when editing; empty/null means CREATE. */
  shiftId?: string | null;
  jobs: Job[];
  customers: Customer[];
  projects: Project[];
  settings: Settings;
  objects?: WorkObject[];
  /**
   * Alle bekannten Einträge für die Vorschau von Abwesenheiten (Krankheitsfall-Beginn, 13-Wochen-
   * Durchschnitt). Ohne Angabe wird der gespeicherte Gesamtstand gelesen. Die Vorschau muss dieselbe
   * Historie wie Liste und Monatsbetrag verwenden, sonst widersprechen sich die drei Anzeigen.
   */
  history?: Shift[];
  /** When set, choosing Urlaub/Krank closes this dialog and opens AbsenceDialog (From–To). */
  onRequestAbsence?: (kind: "urlaub" | "krank" | "frei" | "sonstige", date: string) => void;
}

/** Erste Reihe des Umschalters: Arbeit, Urlaub, Krank; darunter die selteneren Arten. */
const KINDS: ShiftKind[] = ["arbeit", "urlaub", "krank", "feiertag", "frei", "sonstige"];

function formatEntryDate(iso: string, locale: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

/** Fall-ID eines bearbeiteten Krankheitstags – nur solange Art und Job unverändert bleiben. */
function keptSickCaseId(
  source: Shift | undefined,
  kind: ShiftKind,
  jobId: string | undefined,
): string | undefined {
  if (!source?.sickCaseId || source.kind !== "krank" || kind !== "krank") return undefined;
  if (source.jobId && source.jobId !== jobId) return undefined;
  return source.sickCaseId;
}

function keepFieldVisible(event: { currentTarget: HTMLElement }) {
  event.currentTarget.scrollIntoView({ block: "center", inline: "nearest" });
}

export function ShiftDialog({
  open,
  onOpenChange,
  date,
  shift,
  shiftId,
  jobs,
  customers,
  projects,
  settings,
  objects = [],
  history,
  onRequestAbsence,
}: ShiftDialogProps) {
  const { t, locale } = useT();
  const [jobId, setJobId] = useState<string | undefined>(undefined);
  const [kind, setKind] = useState<ShiftKind>("arbeit");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [breakMinutes, setBreakMinutes] = useState("30");
  /** Vorbelegte Pause; solange sie unverändert ist, folgt sie einem Jobwechsel. */
  const [breakSeed, setBreakSeed] = useState("30");
  const [rate, setRate] = useState(String(settings.defaultRate));
  // K1: Das Feld zeigt den Satz auf zwei Stellen formatiert. Gespeichert wird aber der exakte
  // Ausgangswert (rateSource), solange die Nutzerin den Text nicht selbst geändert hat (rateDirty).
  const [rateSource, setRateSource] = useState<number | undefined>(settings.defaultRate);
  const [rateDirty, setRateDirty] = useState(false);
  // K1-M1: Anzeige beim Befüllen – gleiche Anzeige nach dem Bearbeiten heißt "nichts geändert".
  const [rateSeedText, setRateSeedText] = useState(String(settings.defaultRate));
  const [note, setNote] = useState("");
  // DECISIONS R3 Punkt 1: Zuordnung zu einem angrenzenden Krankheitsfall nur
  // nach ausdrücklicher Bestätigung (Standard: getrennt, nie automatisch).
  const [sickLink, setSickLink] = useState(false);
  const [overtime, setOvertime] = useState(false);
  const [customerId, setCustomerId] = useState<string | undefined>(undefined);
  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [workplace, setWorkplace] = useState("");
  const [tasks, setTasks] = useState<string[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [gps, setGps] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [customTask, setCustomTask] = useState("");
  const [street, setStreet] = useState("");
  const [houseNo, setHouseNo] = useState("");
  const [zip, setZip] = useState("");
  const [city, setCity] = useState("");
  const [gpsBusy, setGpsBusy] = useState(false);
  // Position waiting for the user's decision on the (third-party) address lookup.
  const [geoConsentOpen, setGeoConsentOpen] = useState(false);
  const [geoPrompt, setGeoPrompt] = useState<{ lat: number; lng: number } | null>(null);
  const geoPromptRef = useRef<{ lat: number; lng: number } | null>(null);
  const [floor, setFloor] = useState("");
  const [doorSide, setDoorSide] = useState("");
  const [workCode, setWorkCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newCodeLabel, setNewCodeLabel] = useState("");
  const [workCodeNote, setWorkCodeNote] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [objectDetailsOpen, setObjectDetailsOpen] = useState(false);
  const [newCodeOpen, setNewCodeOpen] = useState(false);
  const [fieldError, setFieldError] = useState<{
    start?: string;
    end?: string;
    break?: string;
  }>({});
  // A1: Zeiten, die die Nutzerin selbst gesetzt hat, werden nie von einem Vorschlag überschrieben.
  const [startTouched, setStartTouched] = useState(false);
  const [endTouched, setEndTouched] = useState(false);
  const [continuation, setContinuation] = useState<ContinuationSuggestion | null>(null);
  // Befunde, die nur nach ausdrücklicher Bestätigung gespeichert werden dürfen.
  const [confirmIssues, setConfirmIssues] = useState<EntryIssue[] | null>(null);
  // D3 (Owner R4): rückwirkende Auswirkung – erst nach Bestätigung speichern.
  const [retro, setRetro] = useState<{ impact: RetroImpact; apply: () => void } | null>(null);
  const [entryDate, setEntryDate] = useState(date);
  const [objectId, setObjectId] = useState<string | undefined>(undefined);
  const [objectDialogOpen, setObjectDialogOpen] = useState(false);
  // Gesetzt = gespeichertes Objekt bearbeiten, null = neues Objekt anlegen.
  const [objectDialogTarget, setObjectDialogTarget] = useState<WorkObject | null>(null);
  const editingIdRef = useRef<string | undefined>(undefined);
  // B5: Kontext (Tag und Job) für den nächsten Eintrag nach "Speichern & Neuer Eintrag". Alles
  // andere startet wie bei einem frisch geöffneten neuen Eintrag. `resetNonce` löst dafür genau
  // die bestehende Initialisierung (Effekt unten) erneut aus – es gibt keinen zweiten Reset-Pfad.
  const nextEntryRef = useRef<{ date: string; jobId: string | undefined } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const pendingSaveModeRef = useRef<"close" | "new">("close");
  // B6: Entwurf eines neuen Eintrags. `touchedRef` = die Nutzerin hat im Formular etwas getan
  // (nur dann wird geschrieben, nie beim bloßen Öffnen). `draftJobRef` = unter welchem Job der
  // Entwurf in dieser Sitzung liegt; `draftScopeKeyRef` = Namensraum beim Öffnen (Schutz vor
  // Kontowechsel bei offenem Dialog).
  const touchedRef = useRef(false);
  const draftJobRef = useRef<{ jobId: string | undefined } | null>(null);
  const draftScopeKeyRef = useRef("");
  const [draftActive, setDraftActive] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const submittingRef = useRef(false);
  const resolvedShiftId = (shiftId ?? shift?.id ?? "").trim() || undefined;
  const isEditing = Boolean(resolvedShiftId);
  const customCodes = settings.workCodes ?? [];
  const customTasksCatalog = settings.customTasks ?? [];
  const predefinedTaskLabels = CLEANING_TASKS.map((key) => ({
    key,
    label: t(`task.${key}`),
  }));

  const builtinCodes = builtinWorkCodes();
  const activeWorkCode = normalizeWorkCode(newCode || workCode);
  const selectedWork = findWorkCodeDef(customCodes, activeWorkCode);

  function applyWorkCodeSelection(code: string) {
    if (!code) {
      setWorkCode("");
      setNewCode("");
      setNewCodeLabel("");
      setWorkCodeNote("");
      return;
    }
    const item = findWorkCodeDef(customCodes, code);
    if (!item) {
      setWorkCode("");
      setNewCode("");
      setNewCodeLabel("");
      return;
    }
    const fields = applyWorkCodeToFormFields(item);
    setWorkCode(fields.workCode);
    setNewCode(fields.workCode);
    setNewCodeLabel(fields.workCodeLabel);
  }

  function applyTaskSelection(value: string) {
    if (!value) return;
    if (!tasks.includes(value)) setTasks([...tasks, value]);
  }

  function taskEntryLabel(value: string) {
    if (value.startsWith("#")) return t(`task.${value.slice(1)}`);
    return value;
  }

  function addTaskToEntry() {
    const raw = normalizeCatalogText(customTask);
    if (!raw) return;
    const predefined = findPredefinedTaskValue(raw, predefinedTaskLabels);
    const value = predefined ?? raw;
    if (!tasks.includes(value)) setTasks([...tasks, value]);
    setCustomTask("");
  }

  /**
   * K1: Feld beim Jobwechsel mit dem Vorschlag des Jobs befüllen. Die Anzeige wird formatiert, der
   * exakte Wert bleibt in rateSource – das ist KEINE Bearbeitung.
   */
  function seedRate(value: number | undefined) {
    setRate(formatRateInput(value));
    setRateSeedText(formatRateInput(value));
    setRateSource(value);
    setRateDirty(false);
  }

  /** K1: Nur eine echte Textänderung durch die Nutzerin gilt als Bearbeitung. */
  function editRate(raw: string) {
    const nextText = sanitizeRateInput(raw);
    if (nextText === rate) return;
    setRate(nextText);
    setRateDirty(true);
  }

  /**
   * K1: Ausdrückliche Entscheidung der Nutzerin, den ANGEZEIGTEN gerundeten Wert (z. B. 14,00 für
   * 13.999) als neuen Satz zu übernehmen. Nur dieser Weg ersetzt einen genaueren gespeicherten Satz
   * durch seine Anzeige. Die Quelle wird auf den angezeigten Zwei-Stellen-Wert gesetzt, danach gilt
   * der Satz als nicht mehr genauer als das Feld – der Hinweis entfällt. Wird nur vom Knopf
   * aufgerufen, nie beim Öffnen, Fokussieren, Verlassen oder Speichern.
   */
  function acceptDisplayedRate() {
    const accepted = parseEditedRateInput(rateSeedText);
    if (accepted === undefined) return;
    setRate(rateSeedText);
    setRateSource(accepted);
    setRateDirty(false);
  }

  /** K1: Beim Verlassen nur einen bearbeiteten Satz formatieren (gerundet wie beim Speichern). */
  function formatEditedRate() {
    if (!rateDirty) return;
    setRate(formatRateInput(parseEditedRateInput(rate)));
  }

  useEffect(() => {
    if (!open) return;
    const id = (shiftId ?? shift?.id ?? "").trim() || undefined;
    editingIdRef.current = id;
    touchedRef.current = false;
    draftJobRef.current = null;
    draftScopeKeyRef.current = entryDraftStorageKey();
    setDraftActive(false);
    const source = id ? (getShift(id) ?? shift ?? null) : null;
    const carry = id ? null : nextEntryRef.current;
    nextEntryRef.current = null;
    const carriedJob = carry?.jobId ? jobs.find((j) => j.id === carry.jobId) : undefined;
    const fallbackJob = carriedJob ?? jobs.find((j) => j.id === settings.activeJobId) ?? jobs[0];
    const initialDate = carry ? carry.date : resolveEntryDate(source ?? undefined, date);
    setEntryDate(initialDate);
    setObjectId(source?.objectId);
    setJobId(source?.jobId ?? fallbackJob?.id);
    // Existing entries keep their kind (incl. Feiertag). New entries on a
    // public holiday default to feiertag so the type matches the calendar day.
    const holidayDefault =
      !source && holidayName(initialDate, settings.bundesland) ? "feiertag" : "arbeit";
    const initialKind = source?.kind ?? holidayDefault;
    setKind(initialKind);
    // A1: Ein NEUER Arbeitseintrag schließt an das chronologisch letzte Ende desselben Jobs am
    // selben Tag an. Das Ende bleibt leer – es ist die einzige Angabe, die nur die Nutzerin kennt.
    const seedJobId = source?.jobId ?? fallbackJob?.id;
    const seedContinuation =
      !source && initialKind === "arbeit"
        ? continuationStart(getData().shifts, {
            ...(seedJobId !== undefined ? { jobId: seedJobId } : {}),
            date: initialDate,
          })
        : null;
    setContinuation(seedContinuation);
    setStartTouched(false);
    setEndTouched(false);
    setStart(source?.start ?? (seedContinuation?.sameDay ? seedContinuation.start : "09:00"));
    setEnd(source?.end ?? (seedContinuation?.sameDay ? "" : "17:00"));
    const initialBreak = String(
      source?.breakMinutes ?? defaultBreakMinutes(getData().shifts, seedJobId),
    );
    setBreakMinutes(initialBreak);
    setBreakSeed(initialBreak);
    // K1: exakten Satz merken, nur die Anzeige formatieren (Setter direkt: stabile Referenzen).
    const initialRate = source
      ? source.rate
      : suggestedRate({ jobId: fallbackJob?.id }, { jobs, settings });
    setRate(formatRateInput(initialRate));
    setRateSeedText(formatRateInput(initialRate));
    setRateSource(initialRate);
    setRateDirty(false);
    setNote(source?.note ?? "");
    setSickLink(false);
    setOvertime(source?.overtime ?? false);
    setCustomerId(source?.customerId);
    setProjectId(source?.projectId);
    setWorkplace(source?.workplace ?? "");
    setTasks(source?.tasks ?? []);
    setPhotos(source?.photos ?? []);
    setGps(source?.gps);
    setCustomTask("");
    setStreet(source?.street ?? "");
    setHouseNo(source?.houseNo ?? "");
    setZip(source?.zip ?? "");
    setCity(source?.city ?? "");
    setGpsBusy(false);
    setGeoPrompt(null);
    geoPromptRef.current = null;
    setFloor(source?.floor ?? "");
    setDoorSide(source?.doorSide ?? "");
    setWorkCode(source?.workCode ?? "");
    setNewCode(source?.workCode ?? "");
    setNewCodeLabel(source?.workCodeLabel ?? "");
    setWorkCodeNote(source?.workCodeNote ?? "");
    setAdvanced(
      Boolean(
        source &&
        (source.note ||
          source.overtime ||
          source.customerId ||
          source.projectId ||
          (source.photos?.length ?? 0) > 0 ||
          source.gps),
      ),
    );
    setObjectDetailsOpen(false);
    setObjectDialogTarget(null);
    setNewCodeOpen(false);
    setFieldError({});
    setConfirmIssues(null);
    // B6: Entwurf des neuen Eintrags (nur für dieses Konto und diesen Job) wiederherstellen.
    // Nie beim Bearbeiten und nie direkt nach "Speichern & Neuer Eintrag" / Verwerfen (`carry`).
    const draft = !id && !carry ? loadEntryDraft(fallbackJob?.id) : null;
    if (draft) {
      draftJobRef.current = { jobId: fallbackJob?.id };
      setDraftActive(true);
      setEntryDate(draft.date);
      setKind("arbeit");
      setStart(draft.start);
      setEnd(draft.end);
      setStartTouched(draft.startTouched);
      setEndTouched(draft.endTouched);
      setContinuation(
        continuationStart(getData().shifts, {
          ...(fallbackJob?.id !== undefined ? { jobId: fallbackJob.id } : {}),
          date: draft.date,
        }),
      );
      setBreakMinutes(draft.breakMinutes);
      if (draft.rate !== undefined) {
        setRate(draft.rate);
        setRateDirty(true);
      }
      setNote(draft.note ?? "");
      setOvertime(draft.overtime ?? false);
      setCustomerId(draft.customerId);
      setProjectId(draft.projectId);
      setObjectId(draft.objectId);
      setWorkplace(draft.workplace ?? "");
      setStreet(draft.street ?? "");
      setHouseNo(draft.houseNo ?? "");
      setZip(draft.zip ?? "");
      setCity(draft.city ?? "");
      setFloor(draft.floor ?? "");
      setDoorSide(draft.doorSide ?? "");
      setWorkCode(draft.workCode ?? "");
      setNewCode(draft.workCode ?? "");
      setNewCodeLabel(draft.workCodeLabel ?? "");
      setWorkCodeNote(draft.workCodeNote ?? "");
      setTasks([...draft.tasks]);
      setCustomTask(draft.customTask ?? "");
      setAdvanced(Boolean(draft.note || draft.overtime || draft.customerId || draft.projectId));
    }
  }, [
    open,
    shiftId,
    shift?.id,
    jobs,
    settings.activeJobId,
    settings.defaultRate,
    settings.bundesland,
    date,
    resetNonce,
  ]);

  const job = jobs.find((j) => j.id === jobId);
  const editSource = resolvedShiftId
    ? (getShift(resolvedShiftId) ?? shift ?? undefined)
    : undefined;
  const holiday = holidayName(entryDate, settings.bundesland);
  const selectedObject = objects.find((o) => o.id === objectId);
  // A1: Solange das Ende fehlt, gibt es keine Dauer – die Vorschau zeigt dann "–" statt einer
  // aus einem leeren Feld hergeleiteten Zahl.
  const timesComplete = isTimeValue(start) && isTimeValue(end);
  // Neue Abwesenheit (jede Art außer Arbeit): Zeiten wie im Zeitraum-Dialog
  // (Wochenplan oder 09:00–17:00 ohne Pause), nie die versteckten Editor-Zeiten.
  // Bestehende Einträge behalten ihre gespeicherten Zeiten.
  const newAbsenceTimes = !isEditing && kind !== "arbeit" ? absenceDayTimes(job, entryDate) : null;
  const draft: Shift = {
    id: shift?.id ?? "draft",
    kind,
    date: entryDate,
    start: newAbsenceTimes?.start ?? start,
    end: newAbsenceTimes?.end ?? (timesComplete ? end : start),
    breakMinutes: newAbsenceTimes?.breakMinutes ?? (Number(breakMinutes) || 0),
    overtime,
  };
  // K1: ein Wert für Vorschau, Prüfung und Speichern – unberührt exakt, bearbeitet gerundet.
  const rateValue = rateFieldValue({
    text: rate,
    dirty: rateDirty,
    source: rateSource,
    seedText: rateSeedText,
  });
  if (rateValue !== undefined) draft.rate = rateValue;
  if (jobId) draft.jobId = jobId;
  // Ein bearbeiteter Krankheitstag gehört weiter zu seinem Krankheitsfall: ohne die Fall-ID würde die
  // Vorschau ihn als eigenen Fall (Tag 1) bewerten.
  // Krankheitstage: Herkunft (DECISIONS R3 Punkt 1) und Fallzuordnung wie beim Speichern.
  const draftSickRule = sickRuleForSave(kind, editSource);
  if (draftSickRule) draft.sickRule = draftSickRule;
  const editedSickCaseId = keptSickCaseId(editSource, kind, jobId);
  const sickLinkCandidate =
    kind === "krank" && !editedSickCaseId
      ? adjacentExplicitSickCase(draft, job, history ?? [])
      : undefined;
  if (editedSickCaseId) draft.sickCaseId = editedSickCaseId;
  else if (sickLinkCandidate && sickLink) draft.sickCaseId = sickLinkCandidate.caseId;

  // Work on a public holiday must pay hours×rate (optional surcharge). Kind "feiertag"
  // is only for not working. Preview uses payroll for absences and breakdown for work.
  // K1: Zeigt das Feld weniger Stellen als der GESPEICHERTE Satz, der weiter gilt, steht der exakte
  // Wert daneben. Nach einer echten Änderung (anderer Wert) oder einem Jobwechsel entfällt er.
  const showExactRate =
    editSource !== undefined && rateValue === editSource.rate && hasHiddenRatePrecision(rateValue);
  const acceptedRate = showExactRate ? parseEditedRateInput(rateSeedText) : undefined;
  const rateExactHint = showExactRate ? (
    <div className="mt-1.5 px-1">
      <p
        id="lohn-exact"
        data-testid="entry-rate-exact"
        className="text-xs leading-snug text-muted-foreground break-words"
      >
        {t("entry.rateExact", { value: formatExactRate(rateValue as number) })}
      </p>
      {acceptedRate !== undefined ? (
        <Button
          type="button"
          variant="link"
          data-testid="entry-rate-accept"
          className="h-auto min-h-11 justify-start whitespace-normal px-0 py-1 text-left text-xs"
          onClick={acceptDisplayedRate}
        >
          {t("entry.rateAccept", { value: formatExactRate(acceptedRate) })}
        </Button>
      ) : null}
    </div>
  ) : null;

  const workPreview = shiftBreakdown(draft, {
    job,
    supplements: job?.supplements ?? settings.supplements,
    holiday: Boolean(holiday),
    defaultRate: settings.defaultRate,
  });
  const absencePreview = shiftPayroll(draft, {
    job,
    supplements: job?.supplements ?? settings.supplements,
    holiday: Boolean(holiday),
    defaultRate: settings.defaultRate,
    sickContinuousConfirmed: confirmedSickMonths(settings),
    // Dieselbe Historie wie Liste und Monatsbetrag (ohne die gerade bearbeitete Fassung selbst).
    history: (history ?? getData().shifts).filter((s) => s.id !== resolvedShiftId),
  });
  const preview =
    kind === "arbeit"
      ? {
          hours: workPreview.hours,
          bonus: workPreview.bonus,
          total: workPreview.total,
          labels: workPreview.labels,
        }
      : {
          hours: absencePreview.paidAbsenceHours,
          bonus: 0,
          total: absencePreview.earnings,
          labels: [] as string[],
        };

  /**
   * Paket A: Befunde zu den aktuellen Eingaben (reine Funktion, einmal pro Änderung).
   * Abwesenheiten werden nicht geprüft – ihre Zeiten stammen aus dem Wochenplan.
   */
  const storedEntry = resolvedShiftId ? getShift(resolvedShiftId) : undefined;
  const validation = useMemo(() => {
    if (kind !== "arbeit") return EMPTY_VALIDATION;
    return validateEntry(
      {
        ...(resolvedShiftId ? { id: resolvedShiftId } : {}),
        kind,
        ...(jobId !== undefined ? { jobId } : {}),
        date: entryDate,
        start,
        end,
        breakMinutes: Number(breakMinutes) || 0,
        ...(rateValue !== undefined ? { rate: rateValue } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
      {
        shifts: getData().shifts,
        // F1: gespeicherte Fassung des bearbeiteten Eintrags – nur sie darf eine schon so
        // gespeicherte Kombination aus Dauer und Pause unverändert behalten.
        ...(storedEntry ? { original: storedEntry } : {}),
      },
    );
  }, [
    kind,
    resolvedShiftId,
    jobId,
    entryDate,
    start,
    end,
    breakMinutes,
    rateValue,
    note,
    storedEntry,
  ]);

  // A3: Tätigkeits-Vorschläge aus der Historie DIESES Jobs. Nichts wird erzwungen, nichts gespeichert.
  const historyTasks = useMemo(
    () =>
      taskSuggestionsFromHistory({
        shifts: getData().shifts,
        ...(jobId !== undefined ? { jobId } : {}),
        exclude: tasks,
        ...(resolvedShiftId ? { excludeId: resolvedShiftId } : {}),
      }),
    [jobId, tasks, resolvedShiftId],
  );

  // B3: Letzter / häufig genutzter Einsatzort dieses Jobs – nur Anzeige im Picker.
  const objectUsage = useMemo(
    () =>
      objectUsageFromHistory({
        shifts: getData().shifts,
        objects,
        ...(jobId !== undefined ? { jobId } : {}),
        ...(resolvedShiftId ? { excludeId: resolvedShiftId } : {}),
      }),
    [jobId, objects, resolvedShiftId],
  );

  // B2: Pausen-Vorschlag aus der Historie dieses Jobs – nur Anzeige, gesetzt wird nur per Tipp.
  const pauseSuggestion = useMemo(
    () =>
      pauseSuggestionFromHistory({
        shifts: getData().shifts,
        ...(jobId !== undefined ? { jobId } : {}),
        ...(resolvedShiftId ? { excludeId: resolvedShiftId } : {}),
      }),
    [jobId, resolvedShiftId],
  );

  const recentTimes = useMemo(
    () => (isEditing ? [] : timeTemplates(getData().shifts, jobId)),
    [isEditing, jobId],
  );

  // A4: Werte des letzten Eintrags – nur für neue Einträge und nur auf ausdrückliches Tippen.
  const repeatValues = useMemo(
    () =>
      isEditing
        ? null
        : repeatPayload({
            shifts: getData().shifts,
            objects,
            ...(jobId !== undefined ? { jobId } : {}),
          }),
    [isEditing, jobId, objects],
  );

  /** Meldungstext eines Befundes; Minutenangaben werden als Dauer formatiert. */
  function issueText(issue: EntryIssue): string {
    const minutes = issue.vars?.["minutes"];
    const vars = {
      ...(issue.vars ?? {}),
      ...(typeof minutes === "number"
        ? {
            duration: formatWorkDuration(minutes / 60, {
              hour: t("entry.hoursShort"),
              minute: t("entry.minutesShort"),
            }),
          }
        : {}),
    };
    switch (issue.code) {
      case "start-missing":
        return t("entry.requiredStart");
      case "end-missing":
        return t("entry.requiredEnd");
      case "invalid-start":
      case "invalid-end":
        return t("entry.errInvalidTime");
      case "zero-duration":
        return t("entry.errZeroDuration");
      case "break-too-long":
        return t("entry.errBreakTooLong");
      case "overlap":
        return t("entry.warnOverlap", vars);
      case "duplicate":
        return t("entry.warnDuplicate");
      case "overnight-long":
        return t("entry.warnOvernightLong", vars);
      case "ends-next-day":
        return t("entry.endsNextDay", vars);
      case "dst-transition":
        return t("entry.dstHint");
      case "legacy-zero-duration":
        return t("entry.legacyZeroDuration");
      case "legacy-break-too-long":
        return t("entry.legacyBreakTooLong");
      default:
        return "";
    }
  }

  // Gemeldete Fehler verschwinden, sobald die Eingabe stimmt – auch wenn ein anderes Feld
  // (z. B. das Ende bei zu langer Pause) sie behoben hat.
  const liveIssues = fieldIssues(validation);
  const shownErrors = (["start", "end", "break"] as const).flatMap((field) => {
    const issue = fieldError[field] ? liveIssues[field] : undefined;
    return issue ? [issueText(issue)] : [];
  });

  /**
   * A1: Vorschlag neu bestimmen, wenn Job, Datum oder Art wechseln. Felder, die die Nutzerin
   * selbst gesetzt hat, bleiben unberührt.
   */
  function reseedTimes(nextJobId: string | undefined, nextDate: string, nextKind: ShiftKind) {
    if (isEditing || nextKind !== "arbeit") {
      setContinuation(null);
      return;
    }
    const next = continuationStart(getData().shifts, {
      ...(nextJobId !== undefined ? { jobId: nextJobId } : {}),
      date: nextDate,
    });
    setContinuation(next);
    // F4: Zu einem selbst gewählten Beginn wird nie still die Vorgabe 17:00 als Ende gesetzt.
    const patch = reseedTimeFields({ continuation: next, startTouched, endTouched });
    if (patch.start !== undefined) setStart(patch.start);
    if (patch.end !== undefined) setEnd(patch.end);
  }

  function reseedBreak(nextJobId: string) {
    if (isEditing || breakMinutes !== breakSeed) return;
    const next = String(defaultBreakMinutes(getData().shifts, nextJobId));
    setBreakMinutes(next);
    setBreakSeed(next);
  }

  /**
   * Vorschlag ausdrücklich übernehmen. Beim Folgetag (F3/F4) wechselt das Datum ausdrücklich,
   * das Ende wird geleert (keine stille 17:00, keine berechnete Dauer, bis es eingetragen ist)
   * und der Vorschlag wird für den neuen Tag neu berechnet – der alte Vorschlag verschwindet.
   */
  function applyContinuation(suggestion: ContinuationSuggestion) {
    const applied = applyContinuationTo(getData().shifts, {
      ...(jobId !== undefined ? { jobId } : {}),
      suggestion,
    });
    if (applied.date !== entryDate) setEntryDate(applied.date);
    setStart(applied.start);
    setStartTouched(true);
    if (applied.end !== null) {
      setEnd(applied.end);
      setEndTouched(false);
    }
    setContinuation(applied.continuation);
    setFieldError((prev) => {
      const next = { ...prev };
      delete next.start;
      if (applied.end !== null) delete next.end;
      return next;
    });
  }

  function applyTimes(template: TimeTemplate) {
    setFieldError({});
    setStartTouched(true);
    setEndTouched(true);
    onStartChange(template.start);
    onEndChange(template.end);
    setBreakMinutes(String(template.breakMinutes));
  }

  /**
   * A4 "Letzten Eintrag übernehmen": nur nicht-zeitliche Angaben. Datum, Zeiten, Lohn, Notiz,
   * Fotos, Standort, Überstunden-Schalter und die Id bleiben beim neuen Eintrag; Verdienst und
   * Summen entstehen wie immer erst aus der Berechnung.
   */
  function applyRepeat() {
    if (!repeatValues) return;
    setObjectId(repeatValues.objectId);
    setWorkplace(repeatValues.workplace ?? "");
    setStreet(repeatValues.street ?? "");
    setHouseNo(repeatValues.houseNo ?? "");
    setZip(repeatValues.zip ?? "");
    setCity(repeatValues.city ?? "");
    setFloor(repeatValues.floor ?? "");
    setDoorSide(repeatValues.doorSide ?? "");
    setWorkCode(repeatValues.workCode ?? "");
    setNewCode(repeatValues.workCode ?? "");
    setNewCodeLabel(repeatValues.workCodeLabel ?? "");
    setWorkCodeNote(repeatValues.workCodeNote ?? "");
    setTasks([...repeatValues.tasks]);
    setBreakMinutes(String(repeatValues.breakMinutes));
    setCustomerId(repeatValues.customerId);
    setProjectId(repeatValues.projectId);
    toast.success(t("entry.repeatApplied"));
  }

  // Die Art wird immer direkt im Editor gewählt – der Block ART mit allen
  // 6 Arten bleibt sichtbar. Mehrtägige Abwesenheiten bleiben über den
  // optionalen Zeitraum-Link erreichbar (kein automatischer Wechsel mehr).
  function selectKind(next: ShiftKind) {
    setKind(next);
    reseedTimes(jobId, entryDate, next);
  }

  const absenceRangeKind =
    kind === "urlaub" || kind === "krank" || kind === "frei" || kind === "sonstige" ? kind : null;

  function onStartChange(value: string) {
    setStart(value);
    // Entering/changing times on a holiday means the user worked → force "arbeit".
    if (holiday && kind === "feiertag") setKind("arbeit");
  }

  /**
   * B4: Ende aus Beginn + Dauer. Nur auf ausdrückliches Tippen und nie über ein selbst
   * eingetragenes Ende (die Chips sind dann gesperrt). Über Mitternacht entsteht ein Ende vor
   * dem Beginn – die bestehende Folgetag-Regel. Dauer und Verdienst rechnet weiter der Rechenkern.
   */
  function applyDuration(hours: number) {
    const next = endFromDuration(start, hours * 60);
    if (next === null) return;
    if (endTouched && end.trim() !== "") return;
    setFieldError((prev) => {
      const rest = { ...prev };
      delete rest.end;
      return rest;
    });
    onEndChange(next);
  }

  function onEndChange(value: string) {
    setEnd(value);
    if (holiday && kind === "feiertag") setKind("arbeit");
  }

  async function voice() {
    try {
      const text = await listenOnce();
      const parsed = parseVoice(text);
      if (parsed.type === "shift") {
        setStart(parsed.start);
        setEnd(parsed.end);
        setBreakMinutes(String(parsed.breakMinutes));
        toast.success(t("shift.recognized", { start: parsed.start, end: parsed.end }));
      } else {
        setNote(text);
        toast.message(t("shift.noteTaken"), { description: text });
      }
    } catch {
      toast.error(t("shift.voiceError"));
    }
  }

  /** Adresse dieses Eintrags leeren; das Katalogobjekt bleibt bestehen. */
  function clearObjectFields() {
    setObjectId(undefined);
    setWorkplace("");
    setStreet("");
    setHouseNo("");
    setFloor("");
    setDoorSide("");
    setZip("");
    setCity("");
  }

  function applyObjectSelection(id: string) {
    if (!id) {
      clearObjectFields();
      return;
    }
    const obj = objects.find((o) => o.id === id);
    if (!obj) {
      clearObjectFields();
      return;
    }
    const fields = applyObjectToFormFields(obj);
    setObjectId(fields.objectId);
    setWorkplace(fields.workplace);
    setStreet(fields.street);
    setHouseNo(fields.houseNo);
    setFloor(fields.floor);
    setDoorSide(fields.doorSide);
    setZip(fields.zip);
    setCity(fields.city);
  }

  function openObjectDialog(target: WorkObject | null) {
    setObjectDialogTarget(target);
    setObjectDialogOpen(true);
  }

  function onObjectSaved(obj: WorkObject) {
    const fields = applyObjectToFormFields(obj);
    setObjectId(fields.objectId);
    setWorkplace(fields.workplace);
    setStreet(fields.street);
    setHouseNo(fields.houseNo);
    setFloor(fields.floor);
    setDoorSide(fields.doorSide);
    setZip(fields.zip);
    setCity(fields.city);
    setObjectDetailsOpen(true);
  }

  /**
   * Paket A: Unmögliche Einträge werden am Feld gemeldet und nicht gespeichert; verdächtige
   * (Überschneidung, Dublette, Ende weit vor dem Beginn) erst nach ausdrücklicher Bestätigung.
   * Eine legitime Nachtschicht wird nie abgelehnt.
   */
  function save(mode: "close" | "new" = "close") {
    if (kind === "arbeit") {
      if (validation.errors.length > 0) {
        const byField = fieldIssues(validation);
        setFieldError({
          ...(byField.start ? { start: issueText(byField.start) } : {}),
          ...(byField.end ? { end: issueText(byField.end) } : {}),
          ...(byField.break ? { break: issueText(byField.break) } : {}),
        });
        return;
      }
      if (validation.warnings.length > 0) {
        setFieldError({});
        pendingSaveModeRef.current = mode;
        setConfirmIssues(validation.warnings);
        return;
      }
    }
    setFieldError({});
    commit(mode);
  }

  function commit(mode: "close" | "new" = "close") {
    // B5: kein zweiter Speichervorgang, solange einer läuft (Doppeltippen).
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
      commitEntry(mode);
    } finally {
      submittingRef.current = false;
    }
  }

  function deleteEntry(id: string) {
    const apply = () => {
      removeShift(id);
      toast.success(t("shift.deleted"));
      onOpenChange(false);
    };
    const data = getData();
    const after = data.shifts.filter((s) => s.id !== id);
    const impact = retroImpact(data.shifts, after, data.jobs, data.settings, [id]);
    if (needsRetroConfirmation(impact)) {
      setRetro({ impact, apply });
      return;
    }
    apply();
  }

  function commitEntry(mode: "close" | "new") {
    setConfirmIssues(null);
    const editingId = editingIdRef.current;
    const existing = editingId ? getShift(editingId) : undefined;
    const saveAbsenceTimes =
      !editingId && kind !== "arbeit"
        ? absenceDayTimes(
            jobs.find((j) => j.id === jobId),
            entryDate,
          )
        : null;
    const next: Shift = withEntryDate(
      {
        id: editingId || existing?.id || "new",
        kind,
        date: entryDate,
        start: saveAbsenceTimes?.start ?? start,
        end: saveAbsenceTimes?.end ?? end,
        breakMinutes: saveAbsenceTimes?.breakMinutes ?? (Number(breakMinutes) || 0),
      },
      entryDate,
    );
    if (rateValue !== undefined) next.rate = rateValue;
    if (jobId) next.jobId = jobId;
    // Krankheitstage: Herkunftsmerkmal (DECISIONS R3 Punkt 1). Eine bestehende
    // Fallzuordnung bleibt beim Bearbeiten erhalten (vorher ging sie verloren);
    // eine neue Zuordnung nur nach ausdrücklicher Bestätigung.
    const nextSickRule = sickRuleForSave(kind, existing ?? undefined);
    if (nextSickRule) next.sickRule = nextSickRule;
    if (kind === "krank") {
      if (existing?.sickCaseId) next.sickCaseId = existing.sickCaseId;
      else if (sickLink && sickLinkCandidate) next.sickCaseId = sickLinkCandidate.caseId;
    }
    if (note.trim()) next.note = note.trim();
    if (overtime) next.overtime = true;
    if (customerId) next.customerId = customerId;
    if (projectId) next.projectId = projectId;
    if (objectId) next.objectId = objectId;
    if (workplace.trim()) next.workplace = workplace.trim();
    const pendingTask = normalizeCatalogText(customTask);
    const entryTasks = [...tasks];
    if (pendingTask) {
      const predefined = findPredefinedTaskValue(pendingTask, predefinedTaskLabels);
      const value = predefined ?? pendingTask;
      if (!entryTasks.includes(value)) entryTasks.push(value);
    }
    if (entryTasks.length > 0) next.tasks = entryTasks;
    if (photos.length > 0) next.photos = photos;
    if (gps) next.gps = gps;
    if (street.trim()) next.street = street.trim();
    if (houseNo.trim()) next.houseNo = houseNo.trim();
    if (zip.trim()) next.zip = zip.trim();
    if (city.trim()) next.city = city.trim();
    if (floor.trim()) next.floor = floor.trim();
    if (doorSide.trim()) next.doorSide = doorSide.trim();
    const code = normalizeWorkCode(newCode || workCode);
    const label = normalizeCatalogText(newCodeLabel);
    if (code) {
      next.workCode = code;
      if (label) {
        next.workCodeLabel = label;
      } else {
        const snapshot = snapshotWorkCodeLabel({
          selectedCode: code,
          catalog: customCodes,
          previousCode: existing?.workCode ?? shift?.workCode,
          previousLabel: existing?.workCodeLabel ?? shift?.workCodeLabel,
        });
        if (snapshot) next.workCodeLabel = snapshot;
      }
    }
    // Ohne Leistungsart keine Leistungsart-Notiz: der sichtbare Feldwert ist
    // maßgeblich, ein alter (unsichtbarer) Wert wird nie übernommen.
    if (code && workCodeNote.trim()) next.workCodeNote = workCodeNote.trim();
    const noteSource = existing ?? shift;
    next.createdAt = noteSource?.createdAt ?? isoDate(new Date());
    // Der Editor baut den Eintrag neu auf; die Fall-ID eines Krankheitstags darf dabei nicht verloren gehen
    // (sonst würde der Tag zu einem eigenen Fall und die 42-Tage-Frist begänne neu).
    const caseId = keptSickCaseId(existing ?? shift ?? undefined, kind, jobId);
    if (caseId) next.sickCaseId = caseId;
    const doSave = () => {
      let saved: Shift;
      try {
        saved = persistDialogShift(next, editingId);
      } catch (error) {
        if (mode === "close") throw error;
        // B5: nichts wurde gespeichert – das Formular bleibt unverändert offen.
        toast.error(t("entry.saveFailed"));
        return;
      }
      if (mode === "new") {
        if (isPersistFailed()) {
          // Der Speicher des Geräts hat abgelehnt (der Hinweis erscheint global). Der Eintrag liegt
          // im Arbeitsspeicher: Das Formular bleibt offen und wird an DIESE Id gebunden, damit ein
          // erneutes Speichern ihn aktualisiert statt zu verdoppeln.
          editingIdRef.current = saved.id;
          toast.error(t("entry.saveNotPersisted"));
          return;
        }
        toast.success(t("entry.savedNew"));
        clearDraftAfterSave();
        nextEntryRef.current = { date: entryDate, jobId };
        setResetNonce((n) => n + 1);
        return;
      }
      toast.success(editingId ? t("shift.updated") : t("shift.saved"));
      // B6: Hat der Gerätespeicher abgelehnt, bleibt der Entwurf als Sicherung erhalten.
      if (!isPersistFailed()) clearDraftAfterSave();
      onOpenChange(false);
    };
    // D3: Ändert das Speichern die Bewertung ANDERER Einträge (anderer Monate)
    // oder hebt es eine O-2-Bestätigung auf → erst Vorher/Nachher zeigen.
    const data = getData();
    const pendingId = editingId || "__retro-pending__";
    const candidate = { ...next, id: pendingId };
    const after = editingId
      ? data.shifts.map((s) => (s.id === editingId ? candidate : s))
      : [...data.shifts, candidate];
    const impact = retroImpact(data.shifts, after, data.jobs, data.settings, [pendingId]);
    if (needsRetroConfirmation(impact)) {
      setRetro({ impact, apply: doSave });
      return;
    }
    doSave();
  }

  const selfEmployed = employmentTypeOf(job) === "selbststaendig";
  const isWork = kind === "arbeit";
  const hourlyPay = isWork && job?.payType !== "monthly" && !selfEmployed;
  const longDate = formatEntryDate(entryDate, locale);
  const placeLine = [street, houseNo]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
  const cityLine = [zip, city]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
  const extraLine = [floor.trim(), doorSide.trim()].filter(Boolean).join(" · ");
  // Der Eintrag zählt als "Objekt vergeben", sobald er eine Adresse trägt – auch
  // bei Altdaten ohne objectId. Danach richtet sich, welche Aktionen sichtbar sind.
  const hasObjectData = Boolean(selectedObject || workplace.trim() || placeLine || cityLine);
  const objectTitle =
    selectedObject?.name || workplace.trim() || placeLine || t("entry.chooseObject");
  // Angezeigt werden die Werte DIESES Eintrags, nicht die des Katalogobjekts:
  // ein alter Eintrag behält seine gespeicherte Adresse, auch wenn das Objekt
  // später umgezogen ist.
  const objectAddressLines = [
    placeLine === objectTitle ? "" : placeLine,
    cityLine,
    extraLine,
  ].filter(Boolean);
  const durationText = formatWorkDuration(preview.hours, {
    hour: t("entry.hoursShort"),
    minute: t("entry.minutesShort"),
  });
  const breakValue = Math.max(0, Number(breakMinutes) || 0);
  const saveAmount =
    isWork && timesComplete && validation.errors.length === 0 && preview.total > 0
      ? ` · +${formatEuro(preview.total, locale)}`
      : "";
  const limitCheckKey =
    kind !== "krank" &&
    preview.total > 0 &&
    (!isWork || (timesComplete && validation.errors.length === 0))
      ? JSON.stringify({ ...draft, id: resolvedShiftId ?? draft.id })
      : "";
  const limitWarning = useMemo(
    () => (limitCheckKey ? entryLimitWarning(JSON.parse(limitCheckKey) as Shift, getData()) : null),
    [limitCheckKey],
  );
  const extrasSummary = extrasSummaryParts(
    {
      photos: photos.length,
      gps: Boolean(gps),
      note: Boolean(note.trim()),
      overtime: isWork && overtime,
    },
    {
      photos: (count) => t("entry.photoCount", { count }),
      gps: t("entry.gpsSaved"),
      note: t("entry.noteSaved"),
      overtime: t("entry.overtimeSummary"),
    },
  );

  // A3: Reihenfolge der Vorschläge – Zuletzt, Häufig, Eigene. Jede Tätigkeit erscheint nur einmal.
  const suggestedFromHistory = new Set(
    [...historyTasks.last, ...historyTasks.frequent].map((value) => normalizeTaskCompare(value)),
  );
  const ownCatalogTasks = customTasksCatalog.filter((label) => !tasks.includes(label));
  const ownTaskSuggestions = ownCatalogTasks.filter(
    (label) => !suggestedFromHistory.has(normalizeTaskCompare(label)),
  );
  const taskGroups = [
    { key: "last", label: t("entry.taskLast"), values: historyTasks.last },
    { key: "frequent", label: t("entry.taskFrequent"), values: historyTasks.frequent },
    { key: "own", label: t("entry.taskOwn"), values: ownTaskSuggestions },
  ].filter((group) => group.values.length > 0);

  /**
   * B6: Entwurf der Eingaben (ohne Fotos, GPS, Id, Verdienst oder andere berechnete Werte).
   * Nur für neue Arbeitseinträge; der Lohn nur, wenn er ausdrücklich getippt wurde.
   */
  const draftFields: EntryDraftFields | null =
    isWork && !isEditing
      ? {
          date: entryDate,
          start,
          end,
          startTouched,
          endTouched,
          breakMinutes,
          tasks,
          ...(rateDirty && rate.trim() ? { rate: rate.trim() } : {}),
          ...(note.trim() ? { note } : {}),
          ...(overtime ? { overtime: true } : {}),
          ...(customerId ? { customerId } : {}),
          ...(projectId ? { projectId } : {}),
          ...(objectId ? { objectId } : {}),
          ...(workplace ? { workplace } : {}),
          ...(street ? { street } : {}),
          ...(houseNo ? { houseNo } : {}),
          ...(zip ? { zip } : {}),
          ...(city ? { city } : {}),
          ...(floor ? { floor } : {}),
          ...(doorSide ? { doorSide } : {}),
          ...(activeWorkCode ? { workCode: activeWorkCode } : {}),
          ...(newCodeLabel.trim() ? { workCodeLabel: newCodeLabel.trim() } : {}),
          ...(activeWorkCode && workCodeNote.trim() ? { workCodeNote } : {}),
          ...(customTask.trim() ? { customTask } : {}),
        }
      : null;
  const draftSnapshot = draftFields ? JSON.stringify(draftFields) : "";

  // Schreibt nur nach einer Eingabe der Nutzerin (nie beim bloßen Öffnen) und nur im Namensraum,
  // in dem der Dialog geöffnet wurde.
  useEffect(() => {
    if (!open || !draftSnapshot || !touchedRef.current) return;
    if (draftScopeKeyRef.current !== entryDraftStorageKey()) return;
    const fields = JSON.parse(draftSnapshot) as EntryDraftFields;
    // Der Entwurf bleibt unter dem Job, unter dem er begonnen wurde. Ein Jobwechsel im offenen
    // Dialog verschiebt ihn nicht und überschreibt nie den Entwurf eines anderen Jobs.
    const anchor = draftJobRef.current ?? { jobId };
    if (saveEntryDraft(anchor.jobId, fields)) {
      draftJobRef.current = anchor;
      setDraftActive(true);
    }
  }, [open, draftSnapshot, jobId]);

  function markTouched(event: { target: EventTarget }) {
    const target = event.target as HTMLElement | null;
    if (target?.closest?.("[data-draft-ignore]")) return;
    touchedRef.current = true;
  }

  /** Nach erfolgreichem Speichern eines NEUEN Eintrags: dessen Entwurf entfernen. */
  function clearDraftAfterSave() {
    touchedRef.current = false;
    if (isEditing) return;
    const stored = draftJobRef.current;
    if (stored) clearEntryDraft(stored.jobId);
    draftJobRef.current = null;
    setDraftActive(false);
  }

  /** Ausdrückliches Verwerfen: nur der Entwurf dieses Kontos und Jobs, danach ein leerer Eintrag. */
  function discardDraft() {
    const stored = draftJobRef.current;
    if (stored) clearEntryDraft(stored.jobId);
    touchedRef.current = false;
    draftJobRef.current = null;
    setDraftActive(false);
    setDiscardOpen(false);
    nextEntryRef.current = { date: entryDate, jobId };
    setResetNonce((n) => n + 1);
  }

  const sheetRef = useRef<HTMLDivElement>(null);
  const dragHandlers = useSheetDrag(sheetRef, () => onOpenChange(false));

  function bumpBreak(delta: number) {
    setBreakMinutes(String(Math.max(0, breakValue + delta)));
  }

  const noteField = (
    <div className="grid gap-1">
      <div className="flex items-center justify-between">
        <Label htmlFor="notiz">{t("label.note")}</Label>
        {voiceSupported() ? (
          <Button type="button" variant="ghost" className="h-11" onClick={voice}>
            <Mic className="size-4" /> {t("shift.voice")}
          </Button>
        ) : null}
      </div>
      <Textarea
        id="notiz"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onFocus={keepFieldVisible}
        placeholder={t("shift.notePlaceholder")}
      />
    </div>
  );

  async function captureGps() {
    setGpsBusy(true);
    try {
      const pos = await currentPosition();
      setGps(pos);
      // The address lookup sends the coordinates to a third party
      // (Nominatim): ask the user first; declining keeps the GPS only.
      promptGeoLookup(pos);
    } catch {
      toast.error(t("worklog.gpsError"));
    } finally {
      setGpsBusy(false);
    }
  }

  function promptGeoLookup(pos: { lat: number; lng: number }) {
    geoPromptRef.current = pos;
    setGeoPrompt(pos);
  }

  function declineGeoLookup() {
    if (!geoPromptRef.current) return;
    geoPromptRef.current = null;
    setGeoPrompt(null);
    toast.message(t("worklog.geoNotice.skipped"));
  }

  async function confirmGeoLookup() {
    const pos = geoPromptRef.current;
    geoPromptRef.current = null;
    setGeoPrompt(null);
    if (!pos) return;
    setGpsBusy(true);
    try {
      const previous = { street, houseNo, zip, city };
      const reverse = await reverseGeocodeGerman(pos.lat, pos.lng);
      if (reverse) {
        const next = applyReverseOrKeep(previous, reverse);
        setStreet(next.street ?? "");
        setHouseNo(next.houseNo ?? "");
        setZip(next.zip ?? "");
        setCity(next.city ?? "");
        toast.success(t("worklog.gpsAddressOk"));
      } else {
        toast.message(t("worklog.gpsAddressFail"));
      }
    } catch {
      toast.error(t("worklog.gpsError"));
    } finally {
      setGpsBusy(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          ref={sheetRef}
          data-sheet
          className="bottom-0 left-0 top-auto flex max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top))] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-3xl border-x-0 border-b-0 p-0 data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:max-h-[min(92dvh,840px)] sm:max-w-md sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-2xl sm:border [&>button]:hidden"
          data-testid="shift-dialog"
          data-mode={isEditing ? "edit" : "new"}
          data-shift-id={resolvedShiftId || undefined}
          data-work={isWork ? "1" : "0"}
        >
          <div
            aria-hidden
            data-draft-ignore
            data-testid="sheet-handle"
            className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5 sm:hidden"
            {...dragHandlers}
          >
            <span className="h-1.5 w-11 rounded-full bg-muted-foreground/40" />
          </div>
          <header
            data-draft-ignore
            data-testid="entry-header"
            className="flex shrink-0 items-center gap-1 border-b px-1 pb-1.5 sm:pt-1.5"
          >
            <button
              type="button"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground"
              aria-label={t("action.back")}
              onClick={() => onOpenChange(false)}
            >
              <ChevronLeft className="size-6" aria-hidden />
              <span className="sr-only">{t("action.back")}</span>
            </button>
            <DialogHeader className="min-w-0 flex-1 space-y-0 text-left">
              <DialogTitle className="truncate text-left text-base font-semibold leading-tight">
                {isEditing ? t("shift.editTitle") : t("shift.newTitle")}
              </DialogTitle>
              <DialogDescription className="truncate text-left text-xs text-muted-foreground">
                {longDate}
                {holiday ? ` · ${holiday}` : ""}
              </DialogDescription>
            </DialogHeader>
          </header>

          <div
            data-testid="entry-editor-scroll"
            className="min-h-0 flex-auto space-y-5 overflow-y-auto overscroll-contain px-4 pb-4 pt-3"
            onInputCapture={markTouched}
            onChangeCapture={markTouched}
            onClickCapture={markTouched}
          >
            {draftActive && !isEditing ? (
              <div
                data-draft-ignore
                data-testid="entry-draft-banner"
                className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-1.5 text-sm"
              >
                <span className="text-muted-foreground">{t("entry.draftSaved")}</span>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 shrink-0 px-3 text-primary"
                  data-testid="entry-draft-discard"
                  onClick={() => setDiscardOpen(true)}
                >
                  {t("entry.draftDiscard")}
                </Button>
              </div>
            ) : null}
            <section>
              <div
                className="large-pairs grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1"
                role="group"
                aria-label={t("label.kind")}
              >
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    data-kind={k}
                    aria-pressed={kind === k}
                    onClick={() => selectKind(k)}
                    className={cn(
                      "h-11 min-w-0 rounded-xl px-1 text-sm",
                      kind === k
                        ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                        : "font-medium text-foreground",
                    )}
                  >
                    {t("kind." + k)}
                  </button>
                ))}
              </div>
              {absenceRangeKind && onRequestAbsence && !isEditing ? (
                <Button
                  type="button"
                  variant="ghost"
                  data-testid="entry-absence-range"
                  className="mt-1 h-11 px-3 text-primary"
                  onClick={() => {
                    onRequestAbsence(absenceRangeKind, entryDate);
                    onOpenChange(false);
                  }}
                >
                  <CalendarDays className="size-4" aria-hidden /> {t("absence.newTitle")}
                </Button>
              ) : null}
            </section>

            <div className="space-y-3">
              <label className="relative flex min-h-11 items-center gap-3 rounded-xl bg-card px-3 py-2">
                <CalendarDays className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted-foreground">{t("label.date")}</span>
                  <span className="block truncate text-[15px] font-semibold">{longDate}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <input
                  id="eintrag-datum"
                  data-testid="entry-date"
                  type="date"
                  aria-label={t("label.date")}
                  value={entryDate}
                  onChange={(e) => {
                    setEntryDate(e.target.value);
                    reseedTimes(jobId, e.target.value, kind);
                  }}
                  onFocus={keepFieldVisible}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>

              {jobs.length > 1 ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label={t("label.job")}>
                  {jobs.map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      data-draft-ignore
                      aria-pressed={jobId === j.id}
                      onClick={() => {
                        setJobId(j.id);
                        seedRate(suggestedRate({ jobId: j.id }, { jobs, settings }));
                        reseedTimes(j.id, entryDate, kind);
                        reseedBreak(j.id);
                      }}
                      className={cn(
                        "inline-flex h-11 max-w-full items-center gap-2 rounded-full px-3.5 text-sm font-medium",
                        jobId === j.id
                          ? "bg-primary/20 text-foreground ring-1 ring-primary"
                          : "bg-card text-muted-foreground",
                      )}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: j.color }}
                        aria-hidden
                      />
                      <span className="truncate">{j.name}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="px-1 text-sm text-muted-foreground">
                  {t("label.job")}:{" "}
                  <span className="font-medium text-foreground">
                    {job?.name ?? t("timer.noJob")}
                  </span>
                </p>
              )}

              {/* A4: Einsatzort, Leistungsart und Tätigkeiten des letzten Eintrags dieses Jobs
                  übernehmen. Datum und Zeiten gelten für DIESEN Eintrag, der Lohn ergibt sich
                  wie immer aus den Einstellungen zum Eintragsdatum. */}
              {!isEditing && isWork && repeatValues ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 w-full justify-start bg-card px-3.5 text-primary"
                  data-testid="entry-repeat-last"
                  onClick={applyRepeat}
                >
                  <Copy className="size-4" aria-hidden /> {t("entry.repeatLast")}
                </Button>
              ) : null}
            </div>

            {holiday ? (
              <div
                className="rounded-2xl border border-violet-500/30 bg-violet-500/10 p-3 text-sm text-violet-950 dark:text-violet-100"
                data-testid="holiday-pay-hint"
              >
                <p className="font-medium">{t("shift.holidayBannerTitle", { name: holiday })}</p>
                <p className="mt-1 text-xs text-muted-foreground dark:text-violet-200/80">
                  {kind === "arbeit"
                    ? t(
                        (job?.supplements ?? settings.supplements).holiday.enabled
                          ? "shift.holidayWorkWithBonus"
                          : "shift.holidayWorkNoBonus",
                      )
                    : t("shift.holidayNoWork")}
                </p>
                {kind === "feiertag" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-2 h-11"
                    onClick={() => selectKind("arbeit")}
                  >
                    {t("shift.markAsWorked")}
                  </Button>
                ) : null}
              </div>
            ) : null}

            {isWork ? (
              <>
                <section>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("entry.workTime")}
                  </p>
                  <TimeTemplateChips
                    templates={recentTimes}
                    start={start}
                    end={end}
                    breakMinutes={breakValue}
                    onSelect={applyTimes}
                    t={t}
                  />
                  <div className="overflow-hidden rounded-2xl bg-card">
                    <div className="grid grid-cols-2 divide-x divide-border/70">
                      <div className="px-3 pb-1.5 pt-2">
                        <Label htmlFor="von" className="text-xs text-muted-foreground">
                          {t("label.start")}
                        </Label>
                        <Input
                          id="von"
                          type="time"
                          value={start}
                          onChange={(e) => {
                            setStartTouched(true);
                            setFieldError((prev) => {
                              const next = { ...prev };
                              delete next.start;
                              return next;
                            });
                            onStartChange(e.target.value);
                          }}
                          onFocus={keepFieldVisible}
                          className="h-11 border-0 bg-transparent px-0 text-lg font-semibold tabular-nums shadow-none focus-visible:ring-0"
                        />
                      </div>
                      <div className="px-3 pb-1.5 pt-2">
                        <Label htmlFor="bis" className="text-xs text-muted-foreground">
                          {t("label.end")}
                        </Label>
                        <Input
                          id="bis"
                          type="time"
                          value={end}
                          onChange={(e) => {
                            setEndTouched(true);
                            setFieldError((prev) => {
                              const next = { ...prev };
                              delete next.end;
                              return next;
                            });
                            onEndChange(e.target.value);
                          }}
                          onFocus={keepFieldVisible}
                          className="h-11 border-0 bg-transparent px-0 text-lg font-semibold tabular-nums shadow-none focus-visible:ring-0"
                        />
                      </div>
                    </div>

                    <DurationChips
                      start={start}
                      end={end}
                      endLocked={endTouched && end.trim() !== ""}
                      onSelect={applyDuration}
                      t={t}
                    />

                    <div className="flex items-center gap-2 border-t border-border/70 px-3 py-2">
                      <Label htmlFor="pause" className="flex-1 text-sm">
                        {t("entry.break")}
                      </Label>
                      <Button
                        type="button"
                        variant="ghost"
                        className="size-11 shrink-0 rounded-full bg-muted/60"
                        aria-label={`${t("entry.break")} −15 ${t("entry.minutesShort")}`}
                        onClick={() => bumpBreak(-15)}
                      >
                        <Minus className="size-4" />
                      </Button>
                      <Input
                        id="pause"
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={breakMinutes}
                        onChange={(e) => setBreakMinutes(e.target.value)}
                        onFocus={keepFieldVisible}
                        aria-label={t("label.breakMinutes")}
                        className="h-11 w-14 shrink-0 border-0 bg-transparent px-0 text-center text-base font-semibold tabular-nums shadow-none focus-visible:ring-0"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        className="size-11 shrink-0 rounded-full bg-muted/60"
                        aria-label={`${t("entry.break")} +15 ${t("entry.minutesShort")}`}
                        onClick={() => bumpBreak(15)}
                      >
                        <Plus className="size-4" />
                      </Button>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {t("entry.minutesShort")}
                      </span>
                    </div>

                    <PauseChips
                      value={breakMinutes}
                      onSelect={(minutes) => setBreakMinutes(String(minutes))}
                      suggestion={pauseSuggestion}
                      t={t}
                    />

                    <div className="flex items-baseline justify-between gap-2 border-t border-border/70 bg-primary/5 px-3 py-2.5">
                      <span className="text-sm text-muted-foreground">{t("entry.workTime")}</span>
                      <span className="text-right">
                        <span
                          className="block text-base font-semibold tabular-nums"
                          data-testid="entry-duration"
                        >
                          {timesComplete || !isWork ? durationText : "–"}
                        </span>
                        {breakValue > 0 ? (
                          <span className="block text-xs text-muted-foreground">
                            {t("entry.afterBreak", { minutes: breakValue })}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  {/* A1: Der Anschluss an den vorigen Eintrag – als Hinweis, solange er gilt,
                      sonst als antippbarer Vorschlag (beim Folgetag wandert das Datum mit). */}
                  {continuation ? (
                    <div className="mt-1.5">
                      {/* F3: Sobald der Beginn dem Vorschlag entspricht, ist der Vorschlag
                          erledigt – dann nur noch der Hinweis, kein Knopf mit demselben Wert. */}
                      {continuation.sameDay && start === continuation.start ? (
                        <p
                          className="text-xs text-muted-foreground"
                          data-testid="entry-continuation-hint"
                        >
                          {t("entry.continuationHint", {
                            start: continuation.sourceStart,
                            end: continuation.sourceEnd,
                          })}
                        </p>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-11 bg-card px-3.5 text-primary"
                          data-testid="entry-continuation-apply"
                          onClick={() => applyContinuation(continuation)}
                        >
                          {t(
                            continuation.sameDay
                              ? "entry.continuationApply"
                              : "entry.continuationNextDay",
                            { time: continuation.start },
                          )}
                        </Button>
                      )}
                    </div>
                  ) : null}
                  {shownErrors.length > 0 ? (
                    <p className="mt-1.5 text-sm text-destructive" data-testid="entry-field-error">
                      {shownErrors.join(" · ")}
                    </p>
                  ) : null}
                  {validation.infos.length > 0 ? (
                    <p
                      className="mt-1.5 text-xs text-muted-foreground"
                      data-testid="entry-time-info"
                    >
                      {validation.infos.map((issue) => issueText(issue)).join(" · ")}
                    </p>
                  ) : null}
                  {preview.bonus > 0 ? (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {t("shift.bonusLabel", { labels: preview.labels.join(", ") })} ·{" "}
                      {formatEuro(preview.bonus, locale)}
                    </p>
                  ) : null}
                  {hourlyPay ? (
                    <div className="mt-3 flex items-center gap-3 rounded-xl bg-card px-3 py-2">
                      <Label htmlFor="lohn" className="flex-1 text-sm">
                        {t("label.rate")}
                      </Label>
                      <Input
                        id="lohn"
                        type="text"
                        inputMode="decimal"
                        value={rate}
                        onChange={(e) => editRate(e.target.value)}
                        onBlur={formatEditedRate}
                        onFocus={keepFieldVisible}
                        aria-describedby={showExactRate ? "lohn-exact" : undefined}
                        className="h-11 w-24 border-0 bg-transparent px-0 text-right text-base font-semibold tabular-nums shadow-none focus-visible:ring-0"
                      />
                      <span className="text-base font-semibold text-muted-foreground">€</span>
                    </div>
                  ) : null}
                  {hourlyPay ? rateExactHint : null}
                  {rateValue !== undefined && preview.total > 0 ? (
                    <p className="mt-1.5 px-1 text-xs text-muted-foreground">
                      {t("label.earnings")}: {formatEuro(preview.total, locale)}
                    </p>
                  ) : null}
                  {!isEditing ? (
                    <p className="mt-2 px-1 text-xs text-muted-foreground">
                      {t("shift.multiSameDayHint")}
                    </p>
                  ) : null}
                </section>

                <section data-testid="entry-object" data-object={hasObjectData ? "set" : "empty"}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("worklog.workplace")}
                  </p>
                  <ObjectPicker
                    objects={objects}
                    usage={objectUsage}
                    selectedId={objectId}
                    onSelect={applyObjectSelection}
                    t={t}
                  >
                    <span
                      className={cn(
                        "block pr-6 text-[15px] font-semibold",
                        hasObjectData ? "" : "text-muted-foreground",
                      )}
                    >
                      {objectTitle}
                    </span>
                    {objectAddressLines.map((line) => (
                      <span key={line} className="mt-0.5 block pr-6 text-sm text-muted-foreground">
                        {line}
                      </span>
                    ))}
                  </ObjectPicker>
                  {objectId && !selectedObject ? (
                    <p
                      className="mt-1 px-1 text-xs text-muted-foreground"
                      data-testid="object-unavailable"
                    >
                      {t("object.unavailable")}
                    </p>
                  ) : null}
                  {/* Nur die Aktionen des aktuellen Zustands: ohne Objekt anlegen/wählen,
                      mit Objekt bearbeiten/entfernen. */}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selectedObject ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11 px-3 text-primary"
                        data-testid="object-edit"
                        onClick={() => openObjectDialog(selectedObject)}
                      >
                        {t("object.edit")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11 px-3 text-primary"
                        data-testid="object-create"
                        onClick={() => openObjectDialog(null)}
                      >
                        <Plus className="size-4" aria-hidden /> {t("object.new")}
                      </Button>
                    )}
                    {hasObjectData ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11 px-3 text-muted-foreground"
                        data-testid="object-address-toggle"
                        aria-expanded={objectDetailsOpen}
                        onClick={() => setObjectDetailsOpen((v) => !v)}
                      >
                        {t("entry.entryAddress")}
                      </Button>
                    ) : null}
                  </div>
                  {objectDetailsOpen ? (
                    <div className="mt-3 space-y-3">
                      <div className="grid gap-1">
                        <Label htmlFor="einsatzort" className="text-xs">
                          {t("worklog.workplace")}
                        </Label>
                        <Input
                          id="einsatzort"
                          value={workplace}
                          placeholder={t("worklog.workplacePlaceholder")}
                          onChange={(e) => setWorkplace(e.target.value)}
                          onFocus={keepFieldVisible}
                          className="h-11"
                        />
                      </div>
                      <div className="grid grid-cols-[2fr_1fr] gap-2">
                        <div className="grid gap-1">
                          <Label htmlFor="strasse" className="text-xs">
                            {t("worklog.street")}
                          </Label>
                          <Input
                            id="strasse"
                            value={street}
                            placeholder={t("worklog.streetPlaceholder")}
                            onChange={(e) => setStreet(e.target.value)}
                            onFocus={keepFieldVisible}
                            className="h-11"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="hausnr" className="text-xs">
                            {t("worklog.houseNo")}
                          </Label>
                          <Input
                            id="hausnr"
                            value={houseNo}
                            placeholder="15"
                            onChange={(e) => setHouseNo(e.target.value)}
                            onFocus={keepFieldVisible}
                            className="h-11"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-[1fr_2fr] gap-2">
                        <div className="grid gap-1">
                          <Label htmlFor="plz" className="text-xs">
                            {t("worklog.zip")}
                          </Label>
                          <Input
                            id="plz"
                            value={zip}
                            inputMode="numeric"
                            placeholder={t("worklog.zipPlaceholder")}
                            onChange={(e) => setZip(e.target.value)}
                            onFocus={keepFieldVisible}
                            className="h-11"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="ort" className="text-xs">
                            {t("worklog.city")}
                          </Label>
                          <Input
                            id="ort"
                            value={city}
                            placeholder={t("worklog.cityPlaceholder")}
                            onChange={(e) => setCity(e.target.value)}
                            onFocus={keepFieldVisible}
                            className="h-11"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="grid gap-1">
                          <Label htmlFor="etage" className="text-xs">
                            {t("worklog.floor")}
                          </Label>
                          <Input
                            id="etage"
                            value={floor}
                            placeholder={t("worklog.floorPlaceholder")}
                            onChange={(e) => setFloor(e.target.value)}
                            onFocus={keepFieldVisible}
                            className="h-11"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="tuerseite" className="text-xs">
                            {t("worklog.doorSide")}
                          </Label>
                          <Input
                            id="tuerseite"
                            value={doorSide}
                            placeholder={t("worklog.doorSidePlaceholder")}
                            onChange={(e) => setDoorSide(e.target.value)}
                            onFocus={keepFieldVisible}
                            className="h-11"
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>

                <section data-testid="entry-work-code" data-code={selectedWork ? "set" : "empty"}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("worklog.workCode")}
                  </p>
                  <div className="relative rounded-2xl bg-card px-3 py-3">
                    {selectedWork ? (
                      <p className="pr-6 text-[15px] font-semibold">
                        <span className="text-primary">{selectedWork.code}</span>
                        <span className="text-muted-foreground"> · </span>
                        {selectedWork.label}
                      </p>
                    ) : (
                      <p className="pr-6 text-[15px] font-semibold text-muted-foreground">
                        {t("entry.chooseWorkCode")}
                      </p>
                    )}
                    <ChevronRight
                      className="absolute right-3 top-4 size-4 text-muted-foreground"
                      aria-hidden
                    />
                    <Label htmlFor="leistungsart-auswahl" className="sr-only">
                      {t("worklog.workCode")}
                    </Label>
                    <select
                      id="leistungsart-auswahl"
                      data-testid="work-code-select"
                      value={selectedWork?.code ?? ""}
                      onChange={(e) => applyWorkCodeSelection(e.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    >
                      <option value="">
                        {selectedWork ? t("worklog.none") : t("entry.chooseWorkCode")}
                      </option>
                      <optgroup label={t("worklog.standard")}>
                        {builtinCodes.map(({ code, label }) => (
                          <option key={code} value={code}>
                            {code} · {label}
                          </option>
                        ))}
                      </optgroup>
                      {customCodes.length > 0 ? (
                        <optgroup label={t("worklog.saved")}>
                          {customCodes.map(({ code, label }) => (
                            <option key={`saved-${code}`} value={code}>
                              {code} · {label}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                    </select>
                  </div>
                  {activeWorkCode ? (
                    <div className="mt-2 grid gap-1">
                      <Label htmlFor="leistungsart-notiz" className="text-xs">
                        {t("entry.workCodeNote")}
                      </Label>
                      <Input
                        id="leistungsart-notiz"
                        data-testid="work-code-note-input"
                        value={workCodeNote}
                        placeholder={t("worklog.workCodeNotePlaceholder")}
                        onChange={(e) => setWorkCodeNote(e.target.value)}
                        onFocus={keepFieldVisible}
                        className="h-11"
                      />
                    </div>
                  ) : null}
                  {customCodes.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {customCodes.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          aria-pressed={normalizeWorkCode(item.code) === activeWorkCode}
                          onClick={() => applyWorkCodeSelection(item.code)}
                          className={cn(
                            "h-11 max-w-full truncate rounded-full px-3.5 text-sm",
                            normalizeWorkCode(item.code) === activeWorkCode
                              ? "bg-primary/20 text-foreground ring-1 ring-primary"
                              : "bg-card text-muted-foreground",
                          )}
                        >
                          {item.code} · {item.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-1 h-11 px-3 text-primary"
                    aria-expanded={newCodeOpen}
                    onClick={() => setNewCodeOpen((v) => !v)}
                  >
                    <Plus className="size-4" /> {t("worklog.newWorkCode")}
                  </Button>
                  <div
                    className={cn(
                      "mt-2 grid grid-cols-[5.5rem_1fr] gap-2",
                      !newCodeOpen && "hidden",
                    )}
                  >
                    <div className="grid gap-1">
                      <Label htmlFor="leistungsart-code" className="text-xs">
                        {t("worklog.codeShort")}
                      </Label>
                      <Input
                        id="leistungsart-code"
                        data-testid="work-code-input"
                        value={newCode}
                        maxLength={4}
                        placeholder={t("worklog.codeShort")}
                        onChange={(e) => {
                          const v = e.target.value.toUpperCase();
                          setNewCode(v);
                          setWorkCode(normalizeWorkCode(v));
                        }}
                        onFocus={keepFieldVisible}
                        className="h-11"
                      />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="leistungsart-label" className="text-xs">
                        {t("worklog.codeLabel")}
                      </Label>
                      <Input
                        id="leistungsart-label"
                        data-testid="work-code-label-input"
                        value={newCodeLabel}
                        placeholder={t("worklog.codeLabel")}
                        onChange={(e) => setNewCodeLabel(e.target.value)}
                        onFocus={keepFieldVisible}
                        className="h-11"
                      />
                    </div>
                  </div>
                </section>

                <section data-testid="entry-tasks" data-task-count={tasks.length}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("worklog.tasks")}
                  </p>
                  {tasks.length > 0 ? (
                    <div className="mb-2 flex flex-wrap gap-2">
                      {tasks.map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setTasks(tasks.filter((x) => x !== value))}
                          aria-label={`${taskEntryLabel(value)} – ${t("worklog.removeFromEntry")}`}
                          className="inline-flex h-11 max-w-full items-center gap-1.5 rounded-full bg-primary/20 px-3.5 text-sm font-medium ring-1 ring-primary"
                        >
                          <span className="truncate">{taskEntryLabel(value)}</span>
                          <X className="size-3.5 shrink-0" aria-hidden />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="relative flex min-h-11 items-center rounded-2xl bg-card px-3 py-3">
                    <p className="flex-1 pr-6 text-[15px] font-semibold text-muted-foreground">
                      {t("entry.addTask")}
                    </p>
                    <ChevronRight
                      className="absolute right-3 size-4 text-muted-foreground"
                      aria-hidden
                    />
                    <Label htmlFor="taetigkeit-auswahl" className="sr-only">
                      {t("worklog.tasks")}
                    </Label>
                    <select
                      id="taetigkeit-auswahl"
                      data-testid="task-select"
                      value=""
                      onChange={(e) => applyTaskSelection(e.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    >
                      <option value="">{t("worklog.chooseTask")}</option>
                      <optgroup label={t("worklog.standard")}>
                        {CLEANING_TASKS.map((key) => (
                          <option key={key} value={templateValue(key)}>
                            {t(`task.${key}`)}
                          </option>
                        ))}
                      </optgroup>
                      {customTasksCatalog.length > 0 ? (
                        <optgroup label={t("worklog.saved")}>
                          {customTasksCatalog.map((label) => (
                            <option key={label} value={label}>
                              {label}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                    </select>
                  </div>
                  {/* A2 Manuell (Standard, ohne KI): Die Tätigkeit wird direkt eingegeben –
                      kein zusätzlicher Schritt, keine Umschaltung, keine Anfrage nach außen. */}
                  <div className="mt-2 flex gap-2">
                    <Input
                      id="eigene-taetigkeit"
                      data-testid="custom-task-input"
                      value={customTask}
                      placeholder={t("entry.taskManual")}
                      onChange={(e) => setCustomTask(e.target.value)}
                      onFocus={keepFieldVisible}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addTaskToEntry();
                        }
                      }}
                      className="h-11"
                      aria-label={t("worklog.customTask")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 shrink-0"
                      onClick={addTaskToEntry}
                    >
                      {t("worklog.addTask")}
                    </Button>
                  </div>
                  {/* A3: Vorschläge dieses Jobs (Zuletzt, Häufig) und der eigene Katalog.
                      Nur Angebote – nichts wird erzwungen und nichts dadurch gespeichert. */}
                  {taskGroups.map((group) => (
                    <div key={group.key} className="mt-2" data-testid={`task-group-${group.key}`}>
                      <p className="mb-1 text-xs text-muted-foreground">{group.label}</p>
                      <div className="flex flex-wrap gap-2">
                        {group.values.map((value) => (
                          <button
                            key={`${group.key}-${value}`}
                            type="button"
                            onClick={() => applyTaskSelection(value)}
                            className="h-11 max-w-full truncate rounded-full bg-card px-3.5 text-sm text-muted-foreground"
                          >
                            {taskEntryLabel(value)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              </>
            ) : null}

            {!isWork ? (
              <div
                className="rounded-xl bg-card p-3 text-sm"
                data-testid="entry-absence-preview"
                data-hours={preview.hours}
                data-pay-reason={absencePreview.reason}
              >
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("shift.duration")}</span>
                  <span className="font-semibold tabular-nums">{durationText}</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-muted-foreground">{t("label.earnings")}</span>
                  <span className="font-semibold tabular-nums" data-testid="entry-absence-earnings">
                    {formatEuro(preview.total, locale)}
                  </span>
                </div>
                {kind === "krank" && !isSickPayEstimateEnabled() ? (
                  <p
                    className="mt-1 text-xs text-muted-foreground"
                    data-testid="entry-sick-no-estimate"
                  >
                    {t("sick.noEstimate")}
                  </p>
                ) : null}
                {absencePreview.notice ? (
                  <p
                    className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400"
                    data-testid="entry-absence-notice"
                    data-notice={absencePreview.notice}
                  >
                    {t(`pay.notice.${absencePreview.notice}`)}
                  </p>
                ) : null}
                {sickLinkCandidate ? (
                  <label
                    className="mt-2 flex items-start gap-2 text-xs"
                    data-testid="entry-sick-link"
                    data-case-start={sickLinkCandidate.start}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4"
                      checked={sickLink}
                      onChange={(e) => setSickLink(e.target.checked)}
                    />
                    <span>
                      {t("sick.linkCase", {
                        date: formatDate(sickLinkCandidate.start, locale),
                      })}
                    </span>
                  </label>
                ) : kind === "krank" && absencePreview.notice === "sick-case-ambiguous" ? (
                  <p className="mt-1 text-xs" data-testid="entry-sick-ambiguous-help">
                    {t("sick.ambiguousHelp")}
                  </p>
                ) : null}
              </div>
            ) : null}

            {!isWork ? <section>{noteField}</section> : null}

            <section>
              <button
                type="button"
                data-testid="entry-more-toggle"
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl text-left"
                aria-expanded={advanced}
                onClick={() => setAdvanced((v) => !v)}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {advanced ? t("entry.less") : t("entry.more")}
                  </span>
                  <span
                    className="block truncate text-xs text-muted-foreground"
                    data-testid="entry-more-summary"
                  >
                    {extrasSummary.length > 0 ? extrasSummary.join(" · ") : t("entry.extrasEmpty")}
                  </span>
                </span>
                <ChevronDown
                  className={cn("size-5 shrink-0 transition-transform", advanced && "rotate-180")}
                  aria-hidden
                />
              </button>
              {advanced ? (
                <div className="space-y-4 pt-1">
                  {selfEmployed ? (
                    <div className="grid gap-3">
                      <div className="grid gap-1">
                        <Label className="text-xs">{t("label.customer")}</Label>
                        <select
                          value={customerId ?? ""}
                          onChange={(e) => setCustomerId(e.target.value || undefined)}
                          className="h-11 rounded-xl border bg-card px-3 text-sm"
                        >
                          <option value="">{t("shift.noCustomer")}</option>
                          {customers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid gap-1">
                        <Label className="text-xs">{t("label.project")}</Label>
                        <select
                          value={projectId ?? ""}
                          onChange={(e) => setProjectId(e.target.value || undefined)}
                          className="h-11 rounded-xl border bg-card px-3 text-sm"
                        >
                          <option value="">{t("shift.noProject")}</option>
                          {projects
                            .filter((p) => !customerId || p.customerId === customerId)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  ) : null}

                  {isWork && !hourlyPay ? (
                    <div className="flex items-center gap-3 rounded-xl bg-card px-3 py-2">
                      <Label htmlFor="lohn" className="flex-1 text-sm">
                        {t("label.rate")}
                      </Label>
                      <Input
                        id="lohn"
                        type="text"
                        inputMode="decimal"
                        value={rate}
                        onChange={(e) => editRate(e.target.value)}
                        onBlur={formatEditedRate}
                        onFocus={keepFieldVisible}
                        aria-describedby={showExactRate ? "lohn-exact" : undefined}
                        className="h-11 w-24 border-0 bg-transparent px-0 text-right text-base font-semibold tabular-nums shadow-none focus-visible:ring-0"
                      />
                      <span className="text-base font-semibold text-muted-foreground">€</span>
                    </div>
                  ) : null}
                  {isWork && !hourlyPay ? rateExactHint : null}

                  {isWork ? (
                    <div className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border bg-card px-3 py-2">
                      <div>
                        <p className="text-sm font-medium">{t("shift.overtimeTitle")}</p>
                        <p className="text-xs text-muted-foreground">{t("shift.overtimeDesc")}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={overtime}
                        aria-label={t("shift.overtimeAria")}
                        onClick={() => setOvertime((value) => !value)}
                        className={cn(
                          "relative h-11 w-16 shrink-0 rounded-full border transition-colors",
                          overtime ? "border-primary bg-primary" : "border-border bg-muted",
                        )}
                      >
                        <span
                          className={cn(
                            "absolute top-1 size-8 rounded-full bg-background shadow",
                            overtime ? "right-1" : "left-1",
                          )}
                        />
                      </button>
                    </div>
                  ) : null}

                  {isWork ? (
                    <div className="grid gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">{t("worklog.photos")}</p>
                        {photos.length > 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {t("entry.photoCount", { count: photos.length })}
                          </p>
                        ) : null}
                      </div>
                      {photos.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {photos.map((src, i) => (
                            <div key={src.slice(-24) + i} className="relative">
                              <img src={src} alt="" className="size-16 rounded-lg object-cover" />
                              <button
                                type="button"
                                aria-label={t("worklog.remove")}
                                onClick={() => setPhotos(photos.filter((_, idx) => idx !== i))}
                                className="absolute -right-2 -top-2 flex size-7 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
                              >
                                <X className="size-3.5" aria-hidden />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      <label className="inline-flex h-11 w-fit cursor-pointer items-center gap-2 rounded-xl bg-card px-3.5 text-sm font-medium">
                        <Camera className="size-4" aria-hidden />
                        {t("worklog.addPhoto")}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          aria-label={t("worklog.addPhoto")}
                          onChange={async (e) => {
                            const files = [...(e.target.files ?? [])];
                            e.target.value = "";
                            try {
                              const next = await Promise.all(files.map((f) => compressPhoto(f)));
                              setPhotos((prev) => [...prev, ...next]);
                            } catch {
                              toast.error(t("worklog.photoError"));
                            }
                          }}
                        />
                      </label>
                    </div>
                  ) : null}

                  {isWork ? (
                    <div className="grid gap-2" data-testid="worklog-geo-controls">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">{t("worklog.gps")}</p>
                        {gps ? (
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {formatGps(gps)}
                          </p>
                        ) : null}
                      </div>
                      {gps && (street || zip || city) ? (
                        <p
                          className="text-xs text-muted-foreground"
                          data-testid="worklog-geo-address"
                        >
                          {formatGermanAddress({ street, houseNo, zip, city })}
                        </p>
                      ) : null}
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-11 bg-card px-3.5"
                          disabled={gpsBusy}
                          onClick={() => {
                            // D-31: erst eigene Einwilligung, dann die Standortabfrage.
                            if (!hasGeoConsent()) {
                              setGeoConsentOpen(true);
                              return;
                            }
                            void captureGps();
                          }}
                        >
                          <MapPin className="size-4" />
                          {gpsBusy ? t("worklog.gpsLookingUp") : t("worklog.gpsAdd")}
                        </Button>
                        {gps ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="h-11 px-3.5"
                            aria-label={t("worklog.remove")}
                            onClick={() => setGps(undefined)}
                          >
                            <X className="size-4" aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {isWork ? noteField : null}
                </div>
              ) : null}
            </section>

            {isEditing ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-full text-destructive"
                data-testid="entry-delete"
                onClick={() => {
                  const id = editingIdRef.current ?? resolvedShiftId;
                  if (id) {
                    deleteEntry(id);
                  } else {
                    toast.success(t("shift.deleted"));
                    onOpenChange(false);
                  }
                }}
              >
                <Trash2 className="size-4" /> {t("entry.deleteEntry")}
              </Button>
            ) : null}
          </div>

          <div
            data-draft-ignore
            className="grid shrink-0 gap-2 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            {limitWarning ? (
              <p
                role="status"
                data-testid="entry-limit-warning"
                className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-900 dark:text-amber-200"
              >
                {t("entry.limitWarning", {
                  month: monthNames()[Number(entryDate.slice(5, 7)) - 1] ?? "",
                  total: formatEuro(limitWarning.total, locale),
                  limit: formatEuro(limitWarning.limit, locale),
                })}
              </p>
            ) : null}
            {/* B5: nur für neue Arbeitseinträge; Bearbeiten und Abwesenheiten behalten den
                bisherigen Ablauf. */}
            {!isEditing && isWork ? (
              <Button
                type="button"
                variant="secondary"
                data-testid="entry-save-new"
                className="h-11 w-full"
                onClick={() => save("new")}
              >
                {t("entry.saveAndNew")}
              </Button>
            ) : null}
            <div className="large-stack grid grid-cols-[auto_minmax(0,1fr)] gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-12"
                onClick={() => onOpenChange(false)}
              >
                {t("action.cancel")}
              </Button>
              <Button
                type="button"
                data-testid="entry-save"
                className="h-12 text-base font-semibold tabular-nums"
                onClick={() => save()}
              >
                {t("action.save")}
                {saveAmount}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={geoConsentOpen} onOpenChange={setGeoConsentOpen}>
        <AlertDialogContent data-testid="geo-consent-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("geoConsent.title")}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>{t("geoConsent.why")}</p>
                <p>{t("geoConsent.stored")}</p>
                <p>{t("geoConsent.address")}</p>
                <p>{t("geoConsent.revoke")}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              data-testid="geo-consent-deny"
              onClick={() => {
                setGeoConsent(false);
                toast.message(t("geoConsent.denied"));
              }}
            >
              {t("geoConsent.deny")}
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="geo-consent-allow"
              onClick={() => {
                setGeoConsent(true);
                void captureGps();
              }}
            >
              {t("geoConsent.allow")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={geoPrompt !== null}
        onOpenChange={(next) => {
          if (!next) declineGeoLookup();
        }}
      >
        <AlertDialogContent data-testid="geo-notice-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("worklog.geoNotice.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("worklog.geoNotice.body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("worklog.geoNotice.decline")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmGeoLookup()}>
              {t("worklog.geoNotice.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Paket A: Verdächtige, aber mögliche Einträge (Überschneidung, Dublette, Ende weit vor
          dem Beginn) werden nur nach ausdrücklicher Bestätigung gespeichert. */}
      <AlertDialog
        open={confirmIssues !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmIssues(null);
        }}
      >
        <AlertDialogContent data-testid="entry-confirm-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("entry.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {(confirmIssues ?? []).map((issue) => issueText(issue)).join(" ")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("entry.confirmBack")}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="entry-confirm-save"
              onClick={() => commit(pendingSaveModeRef.current)}
            >
              {t("entry.confirmSave")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* B6: Verwerfen löscht den Entwurf dieses Kontos und Jobs – nach ausdrücklicher Bestätigung.
          Schließen des Editors verwirft nie. */}
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent data-testid="entry-draft-discard-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("entry.draftDiscardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("entry.draftDiscardDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">{t("entry.confirmBack")}</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              data-testid="entry-draft-discard-confirm"
              onClick={discardDraft}
            >
              {t("entry.draftDiscardConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <RetroImpactDialog
        impact={retro?.impact ?? null}
        onCancel={() => setRetro(null)}
        onConfirm={() => {
          const pending = retro;
          setRetro(null);
          pending?.apply();
        }}
      />

      <ObjectDialog
        open={objectDialogOpen}
        onOpenChange={setObjectDialogOpen}
        object={objectDialogTarget}
        onSaved={onObjectSaved}
      />
    </>
  );
}
