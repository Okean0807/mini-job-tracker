import type { Lang } from "@/lib/i18n/core";

export type { Lang };

export type WorkMode = "flex" | "fest" | "selbststaendig";

/**
 * Rechtliche Beschäftigungsart.
 *
 * `mode` bleibt als UI-/Kompatibilitätsfeld bestehen. Die gesetzliche
 * Minijob-Prüfung darf nicht mehr aus dem UI-Modus allein abgeleitet werden.
 */
export type EmploymentType =
  | "minijob"
  | "hauptbeschaeftigung"
  | "kurzfristig"
  | "selbststaendig";

/**
 * Aufgelöster Status für die Rechtslogik: gespeicherte Beschäftigungsart oder
 * `"unknown"` (Altbestand `mode: "fest"` ohne `employmentType` – muss von der
 * Nutzerin bestätigt werden). `"unknown"` wird nie gespeichert.
 */
export type ResolvedEmploymentType = EmploymentType | "unknown";

/** Auswahl im Job-Dialog (Reihenfolge = Anzeige). */
export const EMPLOYMENT_TYPES: readonly EmploymentType[] = [
  "minijob",
  "hauptbeschaeftigung",
  "kurzfristig",
  "selbststaendig",
];

export type ShiftKind = "arbeit" | "urlaub" | "krank" | "feiertag" | "frei" | "sonstige";

export type SupplementMode = "prozent" | "fest";

export interface Supplement {
  enabled: boolean;
  mode: SupplementMode;
  /** Prozentwert (z. B. 25) oder fester Zuschlag pro Stunde in EUR */
  value: number;
}

export interface Supplements {
  saturday: Supplement;
  sunday: Supplement;
  holiday: Supplement;
  night: Supplement;
  overtime: Supplement;
  /** Nachtzuschlag ab (HH:mm) */
  nightStart: string;
  /** Nachtzuschlag bis (HH:mm) */
  nightEnd: string;
}

export const DEFAULT_SUPPLEMENTS: Supplements = {
  saturday: { enabled: false, mode: "prozent", value: 20 },
  sunday: { enabled: false, mode: "prozent", value: 50 },
  holiday: { enabled: false, mode: "prozent", value: 100 },
  night: { enabled: false, mode: "prozent", value: 25 },
  overtime: { enabled: false, mode: "prozent", value: 25 },
  nightStart: "23:00",
  nightEnd: "06:00",
};

/** Wochenplan für Festanstellung: Index 0 = Montag */
export interface FixedDay {
  active: boolean;
  start: string;
  end: string;
  breakMinutes: number;
}

export const EMPTY_WEEK: FixedDay[] = Array.from({ length: 7 }, (_, i) => ({
  active: i < 5,
  start: "09:00",
  end: "17:00",
  breakMinutes: 30,
}));

export interface Job {
  id: string;
  name: string;
  color: string;
  /** Stundenlohn in EUR; undefined = nicht gesetzt (Fallback auf Standardsatz), 0 = bewusst 0 EUR/h */
  rate?: number;
  /** Optional branchenspezifische Mindestlohn-Zuordnung. */
  industrySectorId?: string;
  industryGroupId?: string;
  mode: WorkMode;
  /**
   * Rechtliche Beschäftigungsart. Optional für Altbestände; fehlt sie, gilt
   * die Fallback-Regel aus `employmentTypeOf` (flex → minijob,
   * selbststaendig → selbststaendig, fest → "unknown" = Prüfung nötig).
   */
  employmentType?: EmploymentType;
  /** Beschäftigungsende (ISO yyyy-MM-dd), inklusive. */
  endDate?: string;
  /** Beschäftigungsbeginn (ISO yyyy-MM-dd) – Basis der 4-Wochen-Wartezeit (§ 3 Abs. 3 EntgFG) */
  startDate?: string;
  employer?: string;
  contact?: string;
  phone?: string;
  email?: string;
  address?: string;
  /** Nur bei Festanstellung */
  week?: FixedDay[];
  /**
   * Historische Wochenpläne (Phase A). Bei Planwechsel wird der bisherige Plan
   * mit effectiveFrom=heute abgelegt; weekForDate nutzt ihn für Vergangenheits-Soll.
   */
  weekHistory?: { effectiveFrom: string; week: FixedDay[]; weeklyTarget?: number }[];
  /** Soll-Stunden pro Woche (Überstunden-Berechnung) */
  weeklyTarget?: number;
  /**
   * Vergütungsart (Festanstellung). Fehlt payType und rate ist gesetzt → hourly (Migration).
   * monthlyGross nur relevant wenn payType === "monthly".
   */
  payType?: "monthly" | "hourly";
  /** Monatliches Bruttogehalt (€) – nur bei payType === "monthly" */
  monthlyGross?: number;
  supplements?: Supplements;
  notes?: string;
  /** Zahltag: Tag im Monat (1-31) */
  payday?: number;
  /** Abrechnungszeitraum: Auszahlung im selben Monat (0) oder im Folgemonat (1) */
  payrollDelay?: number;
  archived?: boolean;
}

/** Erfasste bzw. erwartete Lohnzahlung je Job und Abrechnungsmonat. */
export interface Payment {
  id: string;
  jobId: string;
  /** Abrechnungsjahr */
  year: number;
  /** Abrechnungsmonat (0-11) */
  month: number;
  /** Tatsächlich erhaltener Betrag */
  actual: number;
  /** Zahlung ist bestätigt und zählt zu "Ausgezahlt". Legacy-Einträge ohne Feld gelten als bestätigt. */
  confirmed?: boolean;
  /** Zahlungsdatum ISO */
  paidOn?: string;
  note?: string;
}

export interface Customer {
  id: string;
  name: string;
  contact?: string;
  phone?: string;
  email?: string;
  address?: string;
  rate?: number;
}

export interface Project {
  id: string;
  customerId: string;
  name: string;
  rate?: number;
}

export interface Shift {
  id: string;
  jobId?: string;
  kind: ShiftKind;
  /** ISO date yyyy-MM-dd */
  date: string;
  /** HH:mm */
  start: string;
  /** HH:mm */
  end: string;
  breakMinutes: number;
  /** Stundenlohn in EUR; undefined = nicht gesetzt (Fallback Job > Standard), 0 = bewusst 0 EUR/h */
  rate?: number;
  customerId?: string;
  projectId?: string;
  note?: string | undefined;
  /** Als Überstunden werten */
  overtime?: boolean;
  /** Explizite Zuordnung zu einem Krankheitsfall (§ 3 EntgFG). */
  sickCaseId?: string;
  /**
   * Herkunft eines Krankheitstags (Owner DECISIONS R3 Punkt 1): "continuous" =
   * in dieser App-Version über den Eintragsdialog NEU als Krankheitstag erfasst.
   * Nur vollständig so markierte, zusammenhängende Zeiträume werden automatisch
   * nach der Fortsetzungsregel bewertet. Fehlt bei bestehenden, importierten
   * oder älteren Einträgen → diese gelten als vergangene Zeiträume (keine
   * automatische Neuberechnung, nur Hinweis + Bestätigung je Monat).
   */
  sickRule?: "continuous";
  /** Optionaler Link auf gespeichertes WorkObject */
  objectId?: string;
  /** Leistungsnachweis: Einsatzort / Objekt */
  workplace?: string;
  /** Arbeitsnachweis: Straße */
  street?: string;
  /** Arbeitsnachweis: Hausnummer */
  houseNo?: string;
  /** Arbeitsnachweis: PLZ */
  zip?: string;
  /** Arbeitsnachweis: Ort */
  city?: string;
  /** Leistungsnachweis: Tätigkeiten ("#key" = Vorlage, sonst freier Text) */
  tasks?: string[];
  /** Leistungsnachweis: Fotos als komprimierte Data-URLs */
  photos?: string[];
  /** Leistungsnachweis: GPS-Standort */
  gps?: { lat: number; lng: number };
  /** Arbeitsnachweis: Etage (z. B. "3. OG") */
  floor?: string;
  /** Arbeitsnachweis: Türseite / Eingang (z. B. "linke Tür") */
  doorSide?: string;
  /** Arbeitsnachweis: Leistungsart (UR, FR, ER, BR, SR oder Custom-Code) */
  workCode?: string;
  /**
   * Snapshot der Leistungsart-Bezeichnung zum Zeitpunkt des Speicherns.
   * Historische Einträge behalten diesen Text, auch wenn der Katalog später ändert.
   */
  workCodeLabel?: string;
  /** Arbeitsnachweis: Freitext bei SR */
  workCodeNote?: string;
  /** Erfasst am (ISO date yyyy-MM-dd) */
  createdAt?: string;
}

/** Sparziel: automatisch aus Verdienst oder manuell gepflegt. */
export interface Goal {
  id: string;
  name: string;
  /** Zielbetrag in EUR */
  target: number;
  kind: "auto" | "manual";
  /** Nur bei kind = "manual": bereits angespart */
  manualSaved?: number;
  /** Nur bei kind = "auto": Anteil des Verdienstes in Prozent (Standard 100) */
  share?: number;
  /** Nur Verdienst dieses Jobs zählen */
  jobId?: string;
  /** Zählt ab diesem Datum (ISO) */
  from?: string;
  /** Frist (ISO) */
  deadline?: string;
  note?: string;
  icon?: string;
}

/** Selbstständig: vereinbarter Auftrag (Preis ≠ Stundenlohn). */
export type OrderStatus = "open" | "in_progress" | "done" | "cancelled";

export interface Order {
  id: string;
  /** Auftragsbezeichnung */
  title: string;
  /** Kunde/Auftraggeber (Freitext) */
  customerName: string;
  /** Optionaler Link auf Customer */
  customerId?: string;
  /** Leistung */
  service: string;
  /** Objekt/Einsatzort */
  location: string;
  /** ISO date yyyy-MM-dd */
  dateFrom: string;
  /** ISO date yyyy-MM-dd */
  dateTo?: string;
  /** Vereinbarter Preis in EUR */
  amount: number;
  status: OrderStatus;
  /** Tatsächliche Arbeitszeit in Stunden */
  hoursWorked?: number;
  /** Optional: Beginn HH:mm — Stunden können daraus abgeleitet werden */
  start?: string;
  /** Optional: Ende HH:mm — Stunden können daraus abgeleitet werden */
  end?: string;
  notes?: string;
  /** Optionaler Hook auf bestehende Einnahme/Payment */
  paymentId?: string;
  /** Optionaler Link auf Selbstständig-Job */
  jobId?: string;
  createdAt?: string;
}


/** Gespeichertes Einsatzobjekt / Adresse (wiederverwendbar in Schichten). */
export interface WorkObject {
  id: string;
  name: string;
  street?: string;
  houseNo?: string;
  floor?: string;
  doorSide?: string;
  zip?: string;
  city?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ThemeMode = "system" | "light" | "dark";
/** Oberflächen-Modus: Einfach, Standard, Profi */
export type UiMode = "simple" | "standard" | "pro";
/** Schriftgröße */
/** v1.4: Oberflächenstil, siehe src/design-styles.css. */
export type DesignStyle = "fintech" | "journal" | "bento";

export type TextSize = "s" | "m" | "l" | "xl";
/** Bedienelement-Größe (Handschuh-Modus = extra groß) */
export type TouchSize = "normal" | "large" | "glove";
export type Accent = "teal" | "blue" | "green" | "orange" | "red" | "purple";

/** Dashboard-Widgets */
export type WidgetId =
  | "timer"
  | "stats"
  | "limitMonth"
  | "limitYear"
  | "legalForecast"
  | "payday"
  | "insights"
  | "calendar"
  | "goals"
  | "shifts";
export type WidgetSize = "small" | "medium" | "large";
export type DashboardLayout = "work" | "stats" | "compact";

export interface DashboardConfig {
  layout: DashboardLayout;
  order: WidgetId[];
  hidden: WidgetId[];
  pinned: WidgetId[];
  sizes: Partial<Record<WidgetId, WidgetSize>>;
}

export interface NotificationSettings {
  enabled: boolean;
  startReminder: boolean;
  startTime: string;
  endReminder: boolean;
  endTime: string;
  missingShift: boolean;
  backupReminder: boolean;
  limitAlerts: boolean;
  payday?: boolean;
}

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  enabled: false,
  startReminder: true,
  startTime: "08:00",
  endReminder: true,
  endTime: "17:00",
  missingShift: true,
  backupReminder: true,
  limitAlerts: true,
  payday: true,
};

/** Frei definierbare Leistungsart. */
export interface WorkCodeDef {
  code: string;
  label: string;
}

/** Bestätigung der Krankheitsfall-Neuberechnung eines Monats (O-2, DECISIONS R3 Punkt 4). */
export interface SickConfirmation {
  /** "YYYY-MM" */
  month: string;
  /** Signatur der beim Bestätigen gezeigten Änderung (betroffene Tage). */
  signature: string;
}

export interface Settings {
  defaultRate: number;
  monthlyLimit: number;
  /**
   * Monatsgrenze automatisch aus der gesetzlichen Geringfügigkeitsgrenze
   * zum jeweiligen Stichtag ableiten (Standard). false = eigener Wert.
   */
  limitAuto: boolean;
  yearlyLimit: number;
  /** Stundengrenze pro Monat (manuell) */
  hoursLimitMonthly: number;
  /** Stundengrenze automatisch aus Monatsgrenze ÷ Stundenlohn berechnen */
  hoursLimitAuto: boolean;
  themeMode: ThemeMode;
  accent: Accent;
  /** Fehlt in Backups vor v1.4; `normalize` setzt dann "fintech". */
  designStyle?: DesignStyle;
  uiMode: UiMode;
  textSize: TextSize;
  /** v1.3: Großschrift-Modus – hebt auch feste Kleinstschrift an (Details: `.large-text`). */
  largeText: boolean;
  touchSize: TouchSize;
  highContrast: boolean;
  reduceMotion: boolean;
  country: string;
  bundesland: string;
  activeJobId?: string;
  supplements: Supplements;
  pinEnabled: boolean;
  pin?: string;
  biometric: boolean;
  /** base64url WebAuthn credential id for platform unlock; absent = not enrolled */
  biometricCredentialId?: string;
  autoBackup: boolean;
  language: Lang;
  /** @deprecated D-23, ignoriert. Premium ist entfernt; alte Daten mit diesem Feld werden ohne Migration geladen. */
  premium?: boolean;
  onboarded: boolean;
  /**
   * Epoch ms when the onboarding wizard finish() completed.
   * Distinguishes Skip-era / incomplete `onboarded:true` (no jobs, no stamp)
   * from a real finish — used by isWizardComplete.
   */
  wizardCompletedAt?: number;
  /**
   * Local demo/test mode: onboarding and Dashboard without Google.
   * Data stays on-device only; not a real cloud account.
   * Cleared when the user signs in with Google (exits demo).
   */
  localDemoMode?: boolean;

  /** Name für Arbeitsnachweis / Berichte */
  employeeName?: string;
  /** Eigene Leistungsarten (Code + Bezeichnung) — wiederverwendbarer Katalog */
  workCodes?: WorkCodeDef[];
  /**
   * O-2: vom Nutzer bestätigte Neuberechnungen nach der Krankheitsfall-
   * Fortsetzungsregel, je Monat mit Signatur der bestätigten Änderung
   * (DECISIONS R3 Punkt 4). Nur über den Bestätigungsdialog gesetzt; nie
   * automatisch. Ändert sich die bestätigte Änderung (Eingabe, Import, Sync),
   * verliert die Bestätigung ihre Gültigkeit und der Monat wird erneut angeboten.
   */
  sickContinuousConfirmations?: SickConfirmation[];
  /**
   * D-31: Einwilligung zur Standortabfrage (eigener Hinweisdialog vor dem ersten
   * `navigator.geolocation`-Aufruf). Fehlt das Feld (Altbestand, Backup), gilt
   * keine Einwilligung. `at` = Zeitpunkt der Entscheidung (ISO).
   */
  geoConsent?: { granted: boolean; at: string };
  /**
   * D5 (Owner R4): Monate ("YYYY-MM"), deren O-2-Bestätigung wegen geänderter
   * Daten aufgehoben wurde. Wird angezeigt, bis der Nutzer den Hinweis schließt
   * oder den Monat erneut bestätigt – nie still verworfen.
   */
  sickConfirmationsLapsed?: string[];
  /** Eigene Tätigkeiten — wiederverwendbarer Katalog (nicht Eintragsauswahl) */
  customTasks?: string[];
  notifications: NotificationSettings;
  dashboard: DashboardConfig;
}

export interface RunningTimer {
  jobId?: string;
  startedAt: number;
  /** Abgeschlossene Pausen; Bruchteile möglich, gerundet wird erst beim Speichern. */
  breakMinutes: number;
  /** Beginn der laufenden Pause. */
  pausedAt?: number;
}

export interface AppData {
  shifts: Shift[];
  jobs: Job[];
  customers: Customer[];
  projects: Project[];
  payments: Payment[];
  goals: Goal[];
  /** Selbstständig-Aufträge (nicht FLEX/FEST) */
  orders: Order[];
  /** Gespeicherte Einsatzobjekte / Adressen */
  objects: WorkObject[];
  settings: Settings;
  timer?: RunningTimer | null;
}

export const DEFAULT_SETTINGS: Settings = {
  defaultRate: 13.9,
  monthlyLimit: 603,
  limitAuto: true,
  yearlyLimit: 7236,
  hoursLimitMonthly: 0,
  hoursLimitAuto: false,
  themeMode: "system",
  accent: "teal",
  designStyle: "fintech",
  uiMode: "standard",
  textSize: "m",
  largeText: false,
  touchSize: "normal",
  highContrast: false,
  reduceMotion: false,
  country: "DE",
  bundesland: "NI",
  supplements: DEFAULT_SUPPLEMENTS,
  pinEnabled: false,
  biometric: false,
  autoBackup: true,
  language: "de",
  onboarded: false,
  localDemoMode: false,
  notifications: DEFAULT_NOTIFICATIONS,
  dashboard: {
    layout: "work",
    order: [
      "timer",
      "stats",
      "limitMonth",
      "limitYear",
      "payday",
      "insights",
      "goals",
      "calendar",
      "shifts",
    ],
    hidden: [],
    pinned: [],
    sizes: {},
  },
};

export const COUNTRIES: { code: string; name: string }[] = [
  { code: "DE", name: "Deutschland" },
  { code: "AT", name: "Österreich" },
  { code: "CH", name: "Schweiz" },
];

/** Ländername in der App-Sprache; Bundesländer sind Eigennamen und bleiben deutsch. */
export function countryName(country: { code: string; name: string }, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(country.code) ?? country.name;
  } catch {
    return country.name;
  }
}

export const JOB_COLORS = [
  "#0d9488",
  "#2563eb",
  "#16a34a",
  "#ea580c",
  "#dc2626",
  "#7c3aed",
  "#db2777",
  "#0891b2",
];

export const BUNDESLAENDER: { code: string; name: string }[] = [
  { code: "BW", name: "Baden-Württemberg" },
  { code: "BY", name: "Bayern" },
  { code: "BE", name: "Berlin" },
  { code: "BB", name: "Brandenburg" },
  { code: "HB", name: "Bremen" },
  { code: "HH", name: "Hamburg" },
  { code: "HE", name: "Hessen" },
  { code: "MV", name: "Mecklenburg-Vorpommern" },
  { code: "NI", name: "Niedersachsen" },
  { code: "NW", name: "Nordrhein-Westfalen" },
  { code: "RP", name: "Rheinland-Pfalz" },
  { code: "SL", name: "Saarland" },
  { code: "SN", name: "Sachsen" },
  { code: "ST", name: "Sachsen-Anhalt" },
  { code: "SH", name: "Schleswig-Holstein" },
  { code: "TH", name: "Thüringen" },
];

/** In der Oberfläche wählbar; `selbststaendig` gibt es nur noch in alten Daten (siehe `migrateLegacyWorkMode`). */
export const SELECTABLE_WORK_MODES = ["flex", "fest"] as const satisfies readonly WorkMode[];

export const WORK_MODE_LABEL: Record<WorkMode, string> = {
  flex: "Flexibler Zeitplan",
  fest: "Fester Arbeitsplan",
  selbststaendig: "Selbstständig",
};

export const SHIFT_KIND_LABEL: Record<ShiftKind, string> = {
  arbeit: "Arbeit",
  urlaub: "Urlaub",
  krank: "Krank",
  feiertag: "Feiertag",
  frei: "Frei",
  sonstige: "Sonstige",
};
