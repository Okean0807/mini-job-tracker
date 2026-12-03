# v1.1 – Entwurf der Notizen (Arbeitsstand)

Dokument für die Abnahme; kein Code. Stand: 2026-12-03. Alle Aussagen stammen aus den Commits und Tests der Kette, nicht aus einem Browser-Durchlauf oder einem Lauf gegen Preview.

## 1. Basis

- v1.1 baut auf **v1.0.1** auf (Kette `next/t19` … `next/t25`, siehe `V1_0_1_NOTES.md`), diese wiederum auf v1.0 (RC2: Code `6dbb531`, Dokumente `65b549d`; Zweig `release/v1.0-rc2`, PR #175 – wird durch diese Kette **nicht** verändert).
- Stand dieses Entwurfs: Code `4fa4e0b` (Zweig `next/t28-d5-r6`).

| Aufgabe | Zweig / Commit | Thema |
|---|---|---|
| T-26 | `next/t26-analysis` · `49f5f9c` | Analyse D-5 (Web Locks) und H4 (autoSync gegen Preview) – nur Dokument |
| T-27 | `next/t27-d5-repro` · `1ec8eda` | Test, der die D-5-Race reproduziert (`it.fails`), kein Fix; Abschnitt S in der RC2-Abnahme (`ae8977d`, nur Dokument) |
| T-28 | `next/t28-d5-r6` · `13ca347` (Wächter D-5), `4fa4e0b` (R6) | Wächter gegen verlorene Schreibung; kein Konflikt mit der eigenen unklaren Schreibung |
| T-29 | Repository `mjc-preview-runner`, Zweig `claude/mjc-t29-h4-cloudts` (PR #2) | Harness H4: echter `cloud.ts` gegen Preview (Build + Trockenlauf); **kein App-Code** |

## 2. Je Aufgabe

### T-26 – Analyse D-5 und H4
- **Nutzer:** keine Wirkung (Dokument). Begründet die Wahl «Wächter» statt Web Locks und den Plan für H4.
- **Technik:** `docs/design/WEB_LOCKS_D5.md`, `docs/design/H4_AUTOSYNC_PREVIEW.md` (neu), Messungen zur Sichtbarkeit von Schreibungen zwischen Tabs (0,3–4 ms in Chromium).
- **Tests:** –
- **Risiko:** Messung nur Chromium.
- **Manuell prüfen:** –

### T-27 – Test D-5, Abschnitt S der Abnahme
- **Nutzer:** keine Wirkung auf die App.
- **Technik:** `store.d5-race.test.ts` (neu): zwei Store-Instanzen über gemeinsamem `localStorage`, ein einziges veraltetes `getItem`. Abschnitt S (S1–S3) in `V1_0_RC2_STATUS.md` (nur Dokument, Zweig `release/v1.0-rc2`).
- **Tests:** zwei Szenarien erst als `it.fails`, mit Kontrolllauf (Fehler = fehlende Änderung von Tab A).
- **Risiko:** Modell der Race per Ersatz von `getItem`; zeigt nicht, wie oft das Fenster in echten Browsern offen ist.
- **Manuell prüfen:** S1–S3 (siehe Abschnitt 3).

### T-28 (a) – «Wächter» gegen D-5 (D-17, D-19)
- **Nutzer:** Bearbeitet man in zwei Tabs fast gleichzeitig, geht die Änderung des ersten Tabs nicht mehr still verloren.
- **Technik:** `store.ts`: `lastOwnWrite` (nur im Speicher), `rescueOwnWrite` im storage-Ereignis; greift nur, wenn `event.oldValue` die letzte eigene Schreibung ist, ≤ `OWN_WRITE_GUARD_MS` (200) vergangen sind und der fremde Stand die eigene Schreibung nicht enthält; dann `mergeAppData` (bestehende reine Funktion) und genau eine Schreibung. Datenformat, Schlüssel, `cross-tab-merge.ts` unverändert.
- **Tests:** `store.d5-race.test.ts` (8): beide T-27-Szenarien grün, außerhalb des Fensters altes Verhalten, bewusstes Löschen > 200 ms nicht rückgängig, `oldValue` fremd → kein Eingriff, kein Ping-Pong (eine Schreibung, beide Tabs gleich); drei Mutationen rot.
- **Risiko:** 200 ms nach Chromium-Messung gewählt; Firefox/Safari nicht gemessen. Bewusstes Löschen durch Tab B innerhalb von 200 ms nach Schreibung von A kann die Zeile zurückbringen.
- **Manuell prüfen:** zwei Tabs, in beiden schnell nacheinander (< 1 s) verschiedene Schichten anlegen → beide sind danach in beiden Tabs; danach Schicht löschen → bleibt gelöscht.

### T-28 (b) – R6: unklarer Schreibversuch
- **Nutzer:** Reißt die Verbindung ab, nachdem die Schreibung den Server erreicht hat, erscheint beim nächsten Abgleich kein falscher «Konflikt» mit der eigenen Sicherung mehr.
- **Technik:** `cloud.ts`: bei `ambiguous` wird ein `PendingWrite` (nur im Speicher: erwarteter Token, Versuchs-Token, Fingerabdruck) abgelegt; `settlePendingWrite` in `fetchRemote()` klärt es mit der bestehenden `resolvePendingWrite` (`adopt` / `not-landed` / `conflict`); Zurücksetzen bei Scope-Wechsel. `cloud-cas.ts` unverändert, Fehlertexte unverändert.
- **Tests:** `cloud.ambiguous.test.ts` (5): angekommen (+ weitere Änderung) → kein Konflikt, nächste Schreibung per `update`; angekommen ohne Änderung → `synced`, keine zweite Schreibung; nicht angekommen → erneut CAS; fremde Schreibung → normaler Konflikt; Scope-Wechsel verwirft. Mutation (`settlePendingWrite` entfernt) → (a), (a2) rot.
- **Risiko:** Der Fingerabdruck vergleicht das lokale Payload (JSON-Rundlauf) mit der Serverantwort; normalisiert der Server anders, greift `adopt` nicht und der alte Pfad (möglicher Konflikt, kein Datenverlust) bleibt.
- **Manuell prüfen:** S2 (offline unmittelbar nach «Sichern», ≥ 20 s, dann online): kein oder nur dokumentierter Konflikt, «Gerät behalten» sichert die Änderung.

### T-29 – Harness H4 (nur Prüfwerkzeug)
- **Nutzer:** keine Wirkung auf die App; `src/` unverändert.
- **Technik:** Workflow `mjc-preview-h4` im Runner-Repository: Bundle von `cloud.ts` + Abhängigkeiten aus genau `app_commit` (`bun install --frozen-lockfile --ignore-scripts`, Hash geprüft), Lauf im Sandbox-Netz nur über das Gateway zum Preview-Host; Routen: Auth (token/user/logout), `rest/v1/backups`, `functions/v1/delete-account`. Szenarien H4-1…H4-4 (Abgleich, zwei Geräte, verlorene Antwort, Konto gelöscht). Lauf nur nach Bestätigung `RUN-PREVIEW-ONLY` und Environment `mjc-preview`.
- **Tests:** Runner-Tests ohne Netz (Gateway, Bundle-Hash, Stub), Trockenlauf gegen eine Attrappe: auf `4fa4e0b` H4-1…H4-4 PASS, auf RC2 `6dbb531` H4-3/H4-4 FAIL (erwartet).
- **Risiko:** Attrappe ≠ echter Server; erst der Lauf mit Secrets beweist das Serververhalten.
- **Manuell prüfen:** Ablauf in `OWNER-RUN-H4.md` des Runner-Repositorys (Besitzer-Schritt).

## 3. Pflichtbedingungen für die Freigabe von v1.1

1. **Echter Lauf H4-1…H4-4** auf dem Release-Commit (`app_commit` = Release-Commit, volle SHA), alle vier PASS (H4-4 nicht SKIP: Edge Function `delete-account` in Preview vorhanden).
2. **Abnahme S1–S3** aus der RC2-Checkliste (`V1_0_RC2_STATUS.md`, Abschnitt S) am v1.1-Build, jeweils mit Ergebnis eingetragen.
3. **Wiederholte D-5-Prüfung in zwei Browsern** (mindestens Chromium und Firefox; Safari, falls verfügbar) – schnelle Bearbeitung in zwei Tabs, keine verlorene Änderung.

## 4. Restrisiken

- **200-ms-Fenster** des Wächters: aus Chromium-Messungen abgeleitet; auf langsamen Geräten kann das Fenster zu klein sein (altes Verhalten), bewusstes Löschen im Fenster kann zurückkommen.
- **Firefox/Safari** nicht gemessen (Sichtbarkeit von `localStorage`-Schreibungen, Reihenfolge der storage-Ereignisse).
- **Normalisierung durch den Server:** weicht das gelesene Payload/`updated_at` vom Gesendeten ab, greift R6-`adopt` nicht; Folge ist der bisherige Konflikt, ohne Datenverlust.
- `cloud.ts` ist insgesamt nicht prettier-formatiert (95 bestehende Lint-Hinweise); bewusst nicht angefasst.
