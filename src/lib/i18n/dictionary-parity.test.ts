/**
 * Q2/T1 (T-31): Wörterbuch-Parität.
 * 1. Jeder de-Schlüssel existiert in en/ru/tr/pl.
 * 2. In ru/tr/pl steht nicht der unveränderte de-Text (sonst erscheint die UI
 *    in diesen Sprachen deutsch). Ausnahmen (Eigennamen, Einheiten, Lehnwörter,
 *    die in der Zielsprache identisch geschrieben werden) stehen explizit unten.
 */
import { describe, expect, it } from "vitest";

import { mergeBundles, type Lang } from "./core";
import { a11y } from "./dict/a11y";
import { annual } from "./dict/annual";
import { assistant } from "./dict/assistant";
import { common } from "./dict/common";
import { dashboard } from "./dict/dashboard";
import { docsDict } from "./dict/docs";
import { entry } from "./dict/entry";
import { goalsDict } from "./dict/goals";
import { hoursDict } from "./dict/hours";
import { v1LegalDict } from "./dict/v1-legal";
import { cloudHistoryDict } from "./dict/cloud-history";
import { designStyleDict } from "./dict/design-style";
import { shareConfirmDict } from "./dict/share-confirm";
import { screensDict } from "./dict/screens";
import { shellDict } from "./dict/shell";
import { cloudE2eDict } from "./dict/cloud-e2e";
import { v201Dict } from "./dict/v201";
import { v202Dict } from "./dict/v202";
import { v210Dict } from "./dict/v210";
import { jobsDict } from "./dict/jobs";
import { localDataDict } from "./dict/local-data";
import { objectsDict } from "./dict/objects";
import { ordersDict } from "./dict/orders";
import { reports } from "./dict/reports";
import { settingsDict } from "./dict/settings";
import { v2 } from "./dict/v2";
import { widgets } from "./dict/widgets";
import { wizard } from "./dict/wizard";
import { worklog } from "./dict/worklog";

const merged = mergeBundles([
  common,
  dashboard,
  jobsDict,
  reports,
  settingsDict,
  wizard,
  assistant,
  v2,
  a11y,
  widgets,
  annual,
  goalsDict,
  ordersDict,
  objectsDict,
  docsDict,
  worklog,
  entry,
  localDataDict,
  hoursDict,
  v1LegalDict,
  cloudHistoryDict,
  shareConfirmDict,
  cloudE2eDict,
  v201Dict,
  v202Dict,
  v210Dict,
  designStyleDict,
  shellDict,
  screensDict,
]);

const LANGS: Lang[] = ["en", "ru", "tr", "pl"];

/** Erlaubt identisch zu de – je Sprache, mit Grund. */
const SAME_AS_DE: Record<"ru" | "tr" | "pl", Record<string, string>> = {
  ru: {
    "app.name": "Eigenname",
    "exports.excel": "Produktname + Dateiendung",
    "label.none": "Gedankenstrich",
    "job.percent": "Symbol %",
    "stats.week.compare.percentValue": "Zahl + %",
    "stats.axis.earnings": "Symbol €",
  },
  tr: {
    "app.name": "Eigenname",
    "exports.excel": "Produktname + Dateiendung",
    "label.none": "Gedankenstrich",
    "job.percent": "Symbol %",
    "stats.axis.earnings": "Symbol €",
    "a11y.size.m": "tr: „Normal“ gleich geschrieben",
    "a11y.touch.normal": "tr: „Normal“ gleich geschrieben",
    "label.phone": "tr: „Telefon“ gleich geschrieben",
    "employment.minijob": "Fachbegriff Minijob",
    "dash.layout.compact": "tr: „Kompakt“ als Lehnwort üblich",
  },
  pl: {
    "app.name": "Eigenname",
    "exports.excel": "Produktname + Dateiendung",
    "label.none": "Gedankenstrich",
    "job.percent": "Symbol %",
    "stats.axis.earnings": "Symbol €",
    "stats.axis.hours": "Einheit h",
    "set.limits.hoursForJob": "Platzhalter + Einheit /h",
    "action.start": "pl: „Start“ gleich geschrieben",
    "timer.start": "pl: „Start“ gleich geschrieben",
    "label.phone": "pl: „Telefon“ gleich geschrieben",
    "label.project": "pl: „Projekt“ gleich geschrieben",
    "legalForecast.statusLabel": "pl: „Status“ gleich geschrieben",
    "order.status": "pl: „Status“ gleich geschrieben",
    "job.tabContact": "pl: „Kontakt“ gleich geschrieben",
    "employment.minijob": "Fachbegriff Minijob",
    "set.tabs.account": "pl: „Konto“ gleich geschrieben",
    "worklog.standard": "pl: „Standard“ gleich geschrieben",
  },
};

describe("Wörterbuch-Parität", () => {
  const deKeys = Object.keys(merged.de);

  it("de hat Schlüssel", () => {
    expect(deKeys.length).toBeGreaterThan(1000);
  });

  for (const lang of LANGS) {
    it(`${lang}: kein de-Schlüssel fehlt`, () => {
      const missing = deKeys.filter((k) => !(k in merged[lang]));
      expect(missing).toEqual([]);
    });
  }

  for (const lang of ["ru", "tr", "pl"] as const) {
    it(`${lang}: kein Text ist unverändert der deutsche, außer explizit erlaubt`, () => {
      const allowed = SAME_AS_DE[lang];
      const same = deKeys.filter((k) => merged[lang][k] === merged.de[k] && !(k in allowed));
      expect(same).toEqual([]);
    });
    it(`${lang}: Ausnahmeliste enthält keine überflüssigen Einträge`, () => {
      const stale = Object.keys(SAME_AS_DE[lang]).filter((k) => merged[lang][k] !== merged.de[k]);
      expect(stale).toEqual([]);
    });
  }
});
