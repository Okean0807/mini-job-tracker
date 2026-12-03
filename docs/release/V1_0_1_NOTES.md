# v1.0.1 – Entwurf der Release-Notizen (Arbeitsstand)

Dokument für die Abnahme; kein Code. Stand: 2026-12-03. Alle Aussagen stammen aus den Commits und Tests der Kette, nicht aus einem Browser-Durchlauf.

## 1. Basis

- v1.0.1 baut auf **v1.0 (RC2)** auf: Code `6dbb531`, Dokumente `65b549d` (Zweig `release/v1.0-rc2`, PR #175, wird durch diese Kette **nicht** verändert).
- Enthalten ist die Kette `next/t19` … `next/t25`, jeweils auf dem Vorgänger aufgebaut:

| Aufgabe | Zweig / Commit | Thema |
|---|---|---|
| T-19 | `next/t19-tombstone-notice` · `c2a6c76` | BL-4 / D-4: sichtbarer Hinweis unter dem «Grabstein» |
| T-20 | `next/t20-account-gone` · `045732d` | BL-5: eigene Meldung bei `account-gone` |
| T-21 | `next/t21-uncertain-filter-note` · `71da12c` | BL-11: Hinweis bei Job-Filter und «unbestimmt» |
| T-22 | `next/t22-merge-orphans` · `aa31b32` | BL-1 / D-15: Job nach Tab-Zusammenführung wiederherstellen |
| T-23 | `next/t23-merge-orphan-customers` · `b0321b1` | BL-1 / D-15: Kunde wiederherstellen |
| T-24 | `next/t24-appearance-activejob` · `4d42ce3` | BL-2 (kein Defekt), BL-16 (`activeJobId`) |
| T-25 | `next/t25-batch` · `bc8f1bf` (BL-17), `c447016` (BL-9), dieser Commit (Notizen) | `<html lang>`, DB-Test-Skript, dieses Dokument |

## 2. Je Aufgabe

### T-19 – Hinweis unter dem «Grabstein» (BL-4)
- **Nutzer:** Wurde das Konto in einem anderen Tab abgemeldet oder gelöscht, zeigt dieser Tab oben einen nicht schließbaren Hinweis mit «Seite neu laden». Vorher wurden Änderungen still nicht gespeichert.
- **Technik:** `ScopeTombstoneBanner.tsx` (neu), `__root.tsx` (+2), `store.ts` (+5, Export `isScopeTombstoned()`), `v2.ts`. Tombstone-Logik, `persist`, Datenformat unverändert.
- **Tests:** Store-Tests (a)–(d) in `store.multi-tab.test.ts`, Banner-Test (Render, Reload-Klick, Abonnenten); Mutation (`emit(false)` entfernt) → rot.
- **Risiko:** Banner nur in `RootComponent`; Tab, der über `persist()` ohne storage-Ereignis ausscheidet, merkt es erst beim Speichern.
- **Manuell prüfen:** zwei Tabs, im zweiten Tab abmelden/Konto löschen → erster Tab zeigt Banner, Button lädt neu, Banner verschwindet nach Wechsel; Gast/Demo: kein Banner. Optik (über BottomNav/Dialogen, dunkles Thema) ansehen.

### T-20 – `account-gone` (BL-5)
- **Nutzer:** Existiert das Konto in der Cloud nicht mehr (FK 23503), erscheint eine eigene Meldung statt «Fehler beim Sichern»; automatische Wiederholungen ruhen bis Kontowechsel oder Neuladen. Lokale Daten bleiben unberührt.
- **Technik:** `cloud.ts` (`AccountGoneError`, Latch `accountGoneScope`, Prüfung in `autoSync`), `einstellungen.tsx` (nur `export` von `SyncStatusRow`), `v2.ts`. `cloud-cas.ts` unverändert.
- **Tests:** `cloud.account-gone.test.ts` (6): Fehlertext + UI, kein weiterer `casWrite` bis Scope-Wechsel, `forbidden`/`ambiguous` bleiben `error.sync`, lokale Daten unverändert; zwei Mutationen rot.
- **Risiko:** «Erneut versuchen» schreibt nach `account-gone` nicht, bis Scope wechselt/Neuladen; jede 23503-Ursache zeigt diese Meldung.
- **Manuell prüfen:** nur gegen Preview mit absichtlich entferntem Konto möglich (oder per Test-Double); Text in Einstellungen und als Toast sehen.

### T-21 – Hinweis bei Filter und «unbestimmt» (BL-11)
- **Nutzer:** Im Jahresbericht mit aktivem Job-Filter und «unbestimmt» (ohne O4) steht ein kurzer Hinweis, dass alle Minijobs geprüft werden. O4 hat Vorrang.
- **Technik:** `annual.ts` (Flag `o4UncertainFromAllJobs`, nur wenn wahr), `AnnualReportCard.tsx`, `annual-export.ts` (PDF/XLSX-Zeile), `v2.ts`.
- **Tests:** `AnnualReportCard.o4-uncertain-filter.test.ts` (5, inkl. Export); Mutation → rot.
- **Risiko:** nur Jahresbericht/Export; Flag gilt für das Jahr, nicht für den gewählten Monat.
- **Manuell prüfen:** Statistik → Jahr → Job-Filter setzen bei Daten mit «unbestimmt»; PDF/XLSX-Export enthält die Zeile.

### T-22 – Job nach Tab-Zusammenführung (BL-1 / D-15)
- **Nutzer:** Löscht ein Tab ein Job, während der andere gleichzeitig eine Schicht dafür speichert, bleibt das Job (mit der Schicht) erhalten statt eine Schicht ohne Job zu hinterlassen.
- **Technik:** `cross-tab-merge.ts` (Wiederherstellung aus `ours`, sonst `base`, vor D-9). `store.ts`/`deleteJob` unverändert.
- **Tests:** `cross-tab-merge.test.ts` (a)–(e), `store.multi-tab.test.ts` (f); Mutation → rot.
- **Risiko:** ein bewusst gelöschtes Job kann zurückkehren; Änderungen am Job im anderen Tab gehen dabei verloren.
- **Manuell prüfen:** zwei Tabs, Tab A löscht Job, Tab B (ohne Neuladen) speichert Schicht für dieses Job → Job und Schicht vorhanden.

### T-23 – Kunde nach Tab-Zusammenführung (BL-1 / D-15)
- **Nutzer:** wie T-22 für Kunde/Projekt.
- **Technik:** gemeinsame Funktion `restoreMissingParents` in `cross-tab-merge.ts` (Schicht→Job, Projekt→Kunde).
- **Tests:** (a)–(f) analog T-22; beide Mutationen rot.
- **Risiko:** wie T-22; weitere Verweise (`Shift.customerId/projectId/objectId`, `Order.*`, `Goal.jobId`) nicht behandelt.
- **Manuell prüfen:** wie T-22 mit Kunde und Projekt.

### T-24 – BL-2 und BL-16
- **BL-2 (kein Defekt):** Theme, Akzent, Größen, Sprache aus einem anderen Tab wirken ohne Neuladen; Abhängigkeiten des Effekts decken alle 7 Felder ab. Nur Tests (`root.cross-tab-appearance.test.ts`).
- **BL-16 (behoben):** zeigt `activeJobId` nach der Zusammenführung auf ein entferntes Job, wird der Schlüssel gelöscht (Verbraucher nutzen das erste Job). `cross-tab-merge.ts` (+11), `store.active-job-merge.test.ts`.
- **Risiko:** ein später zurückkehrendes Job wird nicht automatisch wieder aktiv; Mini-Baum statt vollem Root im BL-2-Test.
- **Manuell prüfen:** Tab A ändert Thema/Sprache → Tab B sofort; Tab A löscht aktives Job → in Tab B ist ein Job (das erste) vorgewählt, keine Fehler auf Dashboard/Timer/Schichtdialog.

### T-25 – Paket
- **BL-17 (`<html lang>`):** `lang` folgt der Oberflächensprache (Start, Wechsel, anderer Tab); unbekannter Wert → `de`; SSR liefert weiterhin `lang="de"`, gesetzt wird erst nach der Hydration im Effekt (kein Hydration-Mismatch). `theme.ts` (`applyDocumentLang`), `__root.tsx`, `root.html-lang.test.ts`; Mutation → rot. Nutzer: korrekte Sprache für Screenreader/Browser-Übersetzung. **Manuell:** Sprache wechseln, `document.documentElement.lang` prüfen.
- **BL-9 (`pr140_run.sh`):** Skript verweigert (Exit 3) jeden Lauf außerhalb des Wegwerf-Clusters von `f1_isolated_run.sh`. Entwicklungswerkzeug, kein Nutzereffekt; Test `pr140-run-guard.test.ts`; `f1_isolated_run.sh` weiterhin vollständig grün (`pr140=0`, lokal mit PostgreSQL 16.15). **Manuell:** nicht nötig.
- **Dieses Dokument:** nur Text.

## 3. Neue i18n-Texte (für Prüfung durch Muttersprachler, BL-13)

Nur de ist von der Produktführung vorgegeben; en/ru/tr/pl sind Arbeitsübersetzungen.

**`tombstone.notice`**
- de: Dieses Konto wurde in einem anderen Tab abgemeldet oder gelöscht. Änderungen in diesem Tab werden nicht gespeichert.
- en: This account was signed out or deleted in another tab. Changes in this tab are not saved.
- ru: Этот аккаунт вышел или удалён в другой вкладке. Изменения в этой вкладке не сохраняются.
- tr: Bu hesap başka bir sekmede çıkış yaptı veya silindi. Bu sekmedeki değişiklikler kaydedilmez.
- pl: To konto zostało wylogowane lub usunięte w innej karcie. Zmiany w tej karcie nie są zapisywane.

**`tombstone.reload`**: de Seite neu laden · en Reload page · ru Перезагрузить страницу · tr Sayfayı yenile · pl Odśwież stronę

**`error.accountGone`**
- de: Dieses Konto existiert in der Cloud nicht mehr. Die Cloud-Sicherung ist für dieses Konto nicht möglich. Deine Daten auf diesem Gerät bleiben erhalten.
- en: This account no longer exists in the cloud. Cloud backup is not possible for this account. Your data on this device is kept.
- ru: Этот аккаунт больше не существует в облаке. Облачная копия для него невозможна. Ваши данные на этом устройстве сохранены.
- tr: Bu hesap artık bulutta yok. Bu hesap için bulut yedeği mümkün değil. Bu cihazdaki verileriniz korunur.
- pl: To konto już nie istnieje w chmurze. Kopia w chmurze nie jest dla niego możliwa. Twoje dane na tym urządzeniu zostają zachowane.

**`limit.o4UncertainFilterNote`**
- de: Hinweis trotz Filter: Ob die Minijob-Grenze gilt, ist nicht bestimmbar – geprüft werden alle Minijobs, nicht nur der gewählte Job.
- en: Notice despite the filter: whether the Minijob limit applies cannot be determined – all Minijobs are checked, not only the selected job.
- ru: Предупреждение несмотря на фильтр: применяется ли лимит Minijob, определить нельзя – проверяются все Minijob, а не только выбранная работа.
- tr: Filtreye rağmen uyarı: Minijob sınırının geçerli olup olmadığı belirlenemiyor – yalnızca seçili iş değil, tüm Minijob'lar kontrol edilir.
- pl: Uwaga mimo filtra: nie można ustalić, czy obowiązuje limit Minijob – sprawdzane są wszystkie Minijoby, nie tylko wybrana praca.

## 4. Checkliste manuelle Abnahme v1.0.1

- [ ] **Grabstein-Banner:** zwei Tabs (angemeldet); in Tab 2 abmelden → Tab 1 zeigt Banner (nicht schließbar, «Seite neu laden» lädt neu); Gast/Demo ohne Banner.
- [ ] **account-gone:** Meldung statt Standardfehler; keine ständigen Wiederholungen; lokale Daten vorhanden (nur Preview/Test-Konto).
- [ ] **Filter-Hinweis:** Statistik → Jahr, Job-Filter aktiv, «unbestimmt» ohne O4 → neuer Hinweis; mit O4 nur der O4-Hinweis; PDF/XLSX identisch.
- [ ] **Job wiederherstellen:** Tab A löscht Job, Tab B speichert Schicht dafür → beides vorhanden.
- [ ] **Kunde wiederherstellen:** Tab A löscht Kunde, Tab B speichert Projekt dafür → beides vorhanden.
- [ ] **Aktives Job:** Tab A löscht aktives Job; Tab B wählt dasselbe → nach Speichern kein «ins Leere» zeigendes aktives Job, Timer/Schichtdialog wählen das erste Job.
- [ ] **Erscheinungsbild/Sprache:** Änderung in Tab A wirkt in Tab B ohne Neuladen.
- [ ] **`<html lang>`:** entspricht der gewählten Sprache (de/en/ru/tr/pl) nach Start und nach Wechsel.
- [ ] **Texte:** die vier neuen Schlüssel in en/ru/tr/pl durch Muttersprachler prüfen lassen (BL-13).

## 5. Migrationen und Datenformat

- **Keine Migrationen** (`supabase/migrations/` unverändert), kein Eingriff in Supabase/Production/Vercel durch die Kette.
- **Datenformat und localStorage-Schlüssel unverändert:** keine neuen Felder in `AppData`; das neue Flag `o4UncertainFromAllJobs` lebt nur im berechneten Jahresbericht, `accountGoneScope` nur im Arbeitsspeicher. Einzige Änderung am Dateninhalt: `settings.activeJobId` kann beim Zusammenführen entfernt werden (T-24), das Format bleibt gültig (optionales Feld).
