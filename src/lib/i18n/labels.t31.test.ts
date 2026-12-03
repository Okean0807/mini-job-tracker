/**
 * Q4 (T-31): präzisere Beschriftungen aus dem UI-Audit.
 * - "Ø Stundenlohn": Untertitel nennt Anzahl der Einträge im Monat (nicht nur "Einträge").
 * - "Noch offen" → nennt, was offen ist (nicht ausgezahlter Lohn).
 * - "+ Neues Objekt": kein "+" im Text (Button hat bereits ein Plus-Icon).
 */
import { describe, expect, it } from "vitest";

import { tl, type Lang } from "./index";

const LANGS: Lang[] = ["de", "en", "ru", "tr", "pl"];
const OLD_OPEN: Record<Lang, string> = {
  de: "Noch offen",
  en: "Still outstanding",
  ru: "Ещё не выплачено",
  tr: "Hâlâ açık",
  pl: "Nadal otwarte",
};

describe("T-31 Q4 Beschriftungen", () => {
  for (const lang of LANGS) {
    it(`${lang}: Ø-Stundenlohn-Untertitel enthält die Anzahl`, () => {
      expect(tl(lang, "dash.avgRateHint", { count: 35 })).toContain("35");
      expect(tl(lang, "dash.avgRateHint", { count: 35 })).not.toBe(tl(lang, "label.entries"));
    });
    it(`${lang}: "Noch offen" ist präzisiert`, () => {
      expect(tl(lang, "dash.todayOpen")).not.toBe(OLD_OPEN[lang]);
      expect(tl(lang, "dash.todayOpen").length).toBeGreaterThan(OLD_OPEN[lang].length);
    });
    it(`${lang}: object.new ohne führendes Plus`, () => {
      expect(tl(lang, "object.new")).not.toMatch(/^\s*\+/);
    });
  }
});
