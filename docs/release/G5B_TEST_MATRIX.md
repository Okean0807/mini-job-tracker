# G5b: матрица тестов абсентов (variant-c → base)

Шаги T-15a («test-first») и T-15b (решение D-13: в v1.0 только G5(1)). Ветка `claude/mjc-t15a-g5b-tests` (от `claude/mjc-t14-port-r5`, `d4efc97`). Продакшн-код **не менялся**; добавлены только тесты:
`src/components/minijob/AbsenceDialog.range-replace.g5b.test.ts`, `src/components/minijob/AbsenceDialog.lateblock-case.g5b.test.ts` и этот документ.

Источник: итоговый вид тестов коммитов G5b на `1441601` (variant-c): 070a5ba, 3ebd240, 4c76a20, 0d76159, 1441601. Ожидания (суммы, `sickCaseId`, число записей, показ RetroImpactDialog, `data-testid` элементов) **как в variant-c**, под base не подгонялись.

Классы: **PASS** — на base работает как в variant-c (обычный `it`); **FAIL** — на base иначе (`it.fails` + комментарий `G5b-FAIL: …`); **N/A** — сценарий/проверка невоспроизводима на base (нет API `planAbsence`/`absenceRangeChange`/`sickSplitImpact`/`shiftsAfterPlan`, объект `plan.sickCase`), не оформлена тестом; сценарий при возможности покрыт диалоговым кейсом (блок `[data]`).

Метод: каждый пользовательский сценарий исполняется через рендер `AbsenceDialog` и настоящий store (`replaceAll`, `applyShiftChanges`, `payrollTotals`, без шпионов). Кейсы variant-c на уровне dialog перенесены дословно (в них проверяются и `data-testid` интерфейса variant-c). Lib-кейсы variant-c (`planAbsence → shiftsAfterPlan → payroll`) перестроены как диалоговые сценарии «[data]» с той же ожидаемой четвёркой «случаи / дни Krank / оплачено / последний оплаченный / €». «С галочкой» = клик по `absence-sick-link` (элемент интерфейса variant-c; его на base нет, тест падает на «element missing»).

## Итоги (после T-15b)

| коммит | PASS | FAIL (`it.fails`) | N/A (API/объекты плана) |
|---|---|---|---|
| 070a5ba | 13 | 9 | 7 (4 lib-теста нового файла + 3 правки существующих тестов: 2 × `planAbsence` и мок-проверка) |
| 3ebd240 | 10 | 20 | 13 |
| 4c76a20 | 1 | 7 | 4 |
| 0d76159 | 0 | 7 | 5 |
| 1441601 | 2 | 8 | 9 |
| **итого** | **26** | **51** | **38** |

Оформлено 77 тестов (26 обычных `it`, 51 expected fail); 38 N/A без теста. Было после T-15a: 72 теста (20 / 52). Изменение T-15b: 1 кейс переведён из `it.fails` в `it` (070-8 «Krank 07.–13.09. → 07.–09.09.») и добавлено 5 новых `it` для G5(1); expected fail 52 → 51.

**Про «51 против 52»:** в исходниках 51 вхождение `it.fails(` при 52 expected fail — параметризованный кейс `for (const [name, job] of [A ohne Plan-Historie, B mit unvollständiger Plan-Historie])` в `lateblock-case.g5b.test.ts` один раз пишет `it.fails(\`${name}…\`)`, а исполняется два раза. Теперь: 50 вхождений = 51 тест; в таблице ниже этот кейс одной строкой (№ 3eb-1). `grep -c` по слову `it.fails` даёт на 2 больше из-за упоминания в заголовках файлов.

## Решение D-13
- **v1.0:** только G5(1) — `absenceRangeChange` (`retro-impact.ts`) + строка собственного диапазона в `RetroImpactDialog` (`retro-impact-range-row`, `retro-impact-range-lost`) + подключение в `AbsenceDialog`. Условие вопроса: влияние на другие записи **или** `absenceRangeChange ≠ null` (изменились число дней или сумма записей диапазона, либо запись внутри нового диапазона удалена без замены). Создание нового отсутствия — всегда `null` (инвариант T-13a).
- **deferred:** G1–G4, G5(2) (удаление Sa/So внутри диапазона — против #158), G6 (потеря записей при смене вида), G7. Rejected: нет. В колонке «решение D-13» для каждого кейса: `v1.0 …` или `deferred (Gx)`.
- Поведение base не менялось: записи внутри нового диапазона (включая Sa/So) сохраняются, смена вида при неизвестном плане — на месте, `sickCaseId` пользователя не переписывается, создание только в плановые дни.

## Что на base уже работает (PASS)
- Сохранение без изменений (Urlaub/Krank/неизвестный план) — данные не меняются, диалога нет.
- Продление при неизвестном плане ничего не угадывает; продление и сокращение позднего блока Krank (один случай `old`, 2250 €); новый период рядом со случаем не присоединяется молча (2 / 50 / 35 / 2625 €).
- **D-13:** при правке собственного диапазона (сокращение, продление, смена вида, продление Kalendertage-блока, смена задания с вытеснением записи) показывается строка «bisher n Tage, € → neu m Tage, €»; «Abbrechen» ничего не сохраняет (в т. ч. после перезагрузки), «Bestätigen» — один шаг `applyShiftChanges` (проверка: ровно одно событие изменения данных).

## Таблица кейсов

### 070a5ba — замена диапазона не теряет записи (V10-ABS-PLAN-P2-1)

| № | кейс (сценарий и ожидание variant-c) | факт на base | класс | решение D-13 |
|---|---|---|---|---|
| 070-1 | Urlaub: 7 Einträge / 525 € (Sa/So laut gültigem Plan frei) bleiben 7 / 525 €, ohne Rückfrage | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-2 | Krank: 7 Einträge bleiben unverändert (gleiche IDs, gleicher Fall, gleicher Betrag) | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-3 | historischer Plan unbekannt: 7 / 525 € bleiben 7 / 525 € (nicht 0 / 0 €) | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-4 | Verlängern auf 07.–14.09.: Einträge an unbekannten Tagen bleiben, nichts geraten, nichts genullt | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-5 | Art ändern (Urlaub → Krank) bei unbekanntem Plan: Rückfrage zeigt Verlust; Abbrechen ändert nichts | Basis wandelt die 7 Einträge in Krank um (planAbsenceEdit: updated), nichts geht verloren; die Rückfrage mit Verlust-Zeile (retro-impact-range-row/-range-lost) existiert nicht. | FAIL | deferred (G6) |
| 070-6 | Urlaub 07.–13.09. → 07.–20.09. (Plan Mo–Fr): 7 / 525 € → 10 / 750 €, Sa/So entfallen; Abbrechen ändert nichts, Bestätigen speichert | keine Rückfrage mit Vorher/Nachher des eigenen Zeitraums (retro-impact-range-row fehlt); Basis behält Sa/So-Einträge im Zeitraum (siehe [data]). | FAIL | deferred (G5(2)) |
| 070-7 | gleiche Anzahl und gleicher Betrag, aber Sa/So entfallen (07.–13.09. → 07.–15.09.) → trotzdem Rückfrage | keine Rückfrage (Basis: Einträge im Zeitraum bleiben, kein retroImpact.range). | FAIL | deferred (G5(2)) |
| 070-8 | Krank verkürzen 07.–13.09. → 07.–09.09.: Rückfrage 7 / 375 € → 3 / 225 €; Bestätigen speichert 3 Tage | как ожидалось | PASS | v1.0 (G5(1), переведён из it.fails) |
| 070-9 | Kontrolle: verschieben bei gleicher Anzahl und gleichem Betrag (Mo–Fr) → ohne Rückfrage | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-10 | Dialog (Kalendertage, wie früher nach Plan „alle Tage“ angelegt): Bestätigen speichert EINEN Fall, 30 bezahlte Tage / 2250 € (= 78ef353) | keine Rückfrage zum eigenen Zeitraum (retro-impact-range-row fehlt); Wochenend-Einträge ab 17.08. bleiben (siehe [data]); Fall/Beträge stimmen (siehe [data]). | FAIL | deferred (G5(2)) |
| 070-11 | [data] Urlaub 07.–13.09. → 07.–20.09.: Sa/So entfallen, 10 Werktage / 750 € | Basis behält die Sa/So-Einträge im neuen Zeitraum (12 statt 10 Einträge); variant-c entfernt sie (laut gültigem Plan frei). | FAIL | deferred (G5(2)) |
| 070-12 | [data] Urlaub 07.–13.09. → 07.–15.09.: Sa/So entfallen, 7 Werktage / 525 € | Basis behält Sa/So und legt 14./15.09. an (9 statt 7 Einträge). | FAIL | deferred (G5(2)) |
| 070-13 | [data] Krank 07.–13.09. → 07.–09.09.: 3 Tage / 225 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-14 | [data] Art ändern Urlaub → Krank bei unbekanntem Plan: Einträge gehen verloren (7 → 0 Tage / 0 €) | Basis wandelt in place um (7 Krank-Einträge statt 0); variant-c lässt sie entfallen und fragt vorher. | FAIL | deferred (G6) |
| 070-15 | [data] Krank 03.08.–30.09. (Kalendertage, Fall old) → 02.10.: EIN Fall, 30 bezahlte Tage / 2250 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 070-16 | [data] Krank 03.08.–30.09. → 02.10.: Wochenend-Einträge ab 17.08. entfallen, 49 Krank-Tage (wie variant-c) | Basis behält Sa/So-Krank-Einträge im Zeitraum (61 statt 49 Einträge); Fall/Zahlung bleiben gleich. | FAIL | deferred (G5(2)) |
| 070-17 | [data] behaltene Einträge mit abweichender sickCaseId werden in denselben Fall übernommen | Basis behält einen Eintrag mit eigener sickCaseId "x" unverändert (planAbsenceEdit setzt die Fall-ID nur an geänderten/neuen Einträgen); variant-c vereinheitlicht auf "old". | FAIL | deferred (G7) |
| 070-18 | Urlaub 07.–13.09. → 07.–20.09.: Zeile bisher 7 / 525 €; Abbrechen ändert nichts; Bestätigen speichert in einem Schritt, Einträge im Zeitraum bleiben | как ожидалось | PASS | v1.0 (G5(1), новый тест) |
| 070-19 | Urlaub 07.–13.09. → 07.–15.09.: Rückfrage (Tage ändern sich), Abbrechen ändert nichts | как ожидалось | PASS | v1.0 (G5(1), новый тест) |
| 070-20 | Art ändern Urlaub → Krank bei unbekanntem Plan: Rückfrage (Entgelt ändert sich), Einträge bleiben in place; Abbrechen ändert nichts | как ожидалось | PASS | v1.0 (G5(1), новый тест) |
| 070-21 | Krank 03.08.–30.09. (Kalendertage, Fall old) → 02.10.: Rückfrage 59 Tage; Bestätigen: EIN Fall, 30 bezahlte Tage / 2250 € | как ожидалось | PASS | v1.0 (G5(1), новый тест) |
| 070-22 | Jobwechsel mit belegtem Tag: entfallender Eintrag wird als verloren markiert (retro-impact-range-lost) | как ожидалось | PASS | v1.0 (G5(1), новый тест) |

### 3ebd240 — правка позднего блока Krank сохраняет случай, соседний новый период требует решения (V10-LATEBLOCK-CASE)

| № | кейс (сценарий и ожидание variant-c) | факт на base | класс | решение D-13 |
|---|---|---|---|---|
| 3eb-1 | ${name}: zeigt „gehört zum Fall ab 03.08.“; Abbrechen ändert nichts; Bestätigen → 1 / 46 / 30 / 2250 €; erneut speichern verlustfrei | Fallanzeige (absence-sick-case data-mode=continued) und Rückfrage mit eigenem Zeitraum (retro-impact-range-row) fehlen auf Basis; Speicherergebnis 1 Fall / 46 / 30 / 2250 € stimmt (siehe [data] A/B). | FAIL | deferred (G2) |
| 3eb-2 | H neuer Zeitraum 05.–09.10.: Hinweis + Haken (aus) vor dem Speichern; ohne Haken Rückfrage „1 → 2 Fälle, neuer Fall ab 05.10.“; Abbrechen ändert nichts | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G2) |
| 3eb-3 | H ohne Haken bestätigt: getrennter Fall 2 / 50 / 35 / 09.10. / 2625 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G2) |
| 3eb-4 | H mit Haken: Anzeige „zugeordnet ab 03.08.“, gespeichert 1 / 50 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-5 | A3 Verkürzen auf 01.10. im Dialog: Gesamt bleibt 2250 € (1 / 44 / 30 / 11.09.), Rückfrage zeigt 5 → 4 Tage | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G2) |
| 3eb-6 | A2 unklar: Warnung + Haken (aus) VOR dem Speichern; ohne Haken neuer Fall (2 / 46 / 36 / 2700 €), Abbrechen ändert nichts | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G1) |
| 3eb-7 | A2 mit Haken: Anzeige „zugeordnet“, gespeichert 1 / 46 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-8 | F (Plan an der Grenze unbekannt) mit Haken: 1 / 46 / 15 / 21.08. / 1125 € | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G1) |
| 3eb-9 | G (Arbeit 25.09.): kein Haken, Anzeige „neuer Fall ab 28.09.“ | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G2) |
| 3eb-10 | Ausgangslage: 1 Fall / 44 / 29 / 10.09. / 2175 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-11 | A 28.09.–02.10. → 05.10.: ein Fall, 46 / 30 / 11.09. / 2250 € (JOB_PLAIN) | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-12 | B Plan vor 17.08. unbekannt: wie A | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-13 | A3 Verkürzen → 01.10.: 1 / 44 / 30 / 11.09. / 2250 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-14 | H neuer Zeitraum 05.–09.10. ohne Haken: getrennter Fall 2 / 50 / 35 / 09.10. / 2625 €, nichts still dem Fall old zugeordnet | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-15 | H mit Haken: 1 / 50 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-16 | C Kalendertage (Block = ganzer Zeitraum) → 05.10.: 1 / 46 / 30 / 11.09. / 2250 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 62 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G5(2)) |
| 3eb-17 | A2 Verschieben 29.09.–06.10. (Mo 28.09. leer) ohne Haken: 2 / 46 / 36 / 06.10. / 2700 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 46 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G1) |
| 3eb-18 | A2 mit Haken: 1 / 46 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-19 | E 25.09. leer, Block 28.09. → 05.10. ohne Haken: 2 / 45 / 36 / 05.10. / 2700 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 45 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G1) |
| 3eb-20 | E mit Haken: 1 / 45 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-21 | F Plan an der Grenze unbekannt ohne Haken: 2 / 46 / 21 / 05.10. / 1575 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 46 Krank-Tage / 15 bezahlt / 2026-08-21 / 1125 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G1) |
| 3eb-22 | F mit Haken: 1 / 46 / 15 / 21.08. / 1125 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-23 | G Arbeit 25.09., eigener Fall c2: kein Zusammenführen: 2 / 45 / 36 / 05.10. / 2700 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-24 | (a) Nachfolger: neuer Zeitraum 03.–07.08. vor Fall ab 10.08. ohne Haken: 2 Fälle, nicht still zugeordnet | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-25 | (a) Nachfolger mit Haken: derselbe Fall ab 03.08.: 1 / 45 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 3eb-26 | Lücke IM Fall durch Verkürzen eines mittleren Blocks (14.–18.09. → 14.–16.09.): nicht automatisch dem Fall old zugeordnet | Daten weichen ab: Basis liefert 1 Fall/Fälle / 43 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G1) |
| 3eb-27 | (c) ≥ 6 leere Tage nie automatisch (Plan nur montags): neuer Fall, nicht old | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-28 | (c) Gegenprobe: 12.–16.10. nach Fall bis 02.10. (9 leere Tage): 2 / 50 / 35 / 16.10. / 2625 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 3eb-29 | (d) Nachbar ohne sickCaseId (Bestand/D1) wird nicht angefasst | как ожидалось | PASS | v1.0 (уже работает на base) |

### 4c76a20 — разрыв ≥ 6 дней делит случай

| № | кейс (сценарий и ожидание variant-c) | факт на base | класс | решение D-13 |
|---|---|---|---|---|
| 4c7-1 | Dialog M5: Hinweis vor dem Speichern, Rückfrage „1 → 2 Fälle, neuer Fall ab 21.09.“ mit Tagen/€; Abbrechen + Neuladen ändern nichts; Bestätigen → 2 / 41 / 40 / 3000 € | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G4) |
| 4c7-2 | Dialog: auch MIT Haken bleibt es bei 6-Tage-Lücke kein Fall (11.09. leer, 14.–18.09. → 14.09.): Rückfrage 1 → 2, 2 / 40 / 39 / 2925 € | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G4) |
| 4c7-3 | M5 14.–18.09. → 14.09. (Lücke 15.–20.09. = 6 Tage): getrennt: 2 / 41 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 41 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 4c7-4 | M5 mit Haken: Haken ändert nichts: 2 / 41 / 40 / 02.10. / 3000 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 4c7-5 | M6 14.–18.09. → 18.09. (Lücke 12.–17.09. = 6 Tage): 2 / 41 / 41 / 02.10. / 3075 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 41 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 4c7-6 | Regelgrenze 5 Tage (→ 14.–15.09.) ohne Haken: 2 / 42 / 32 / 15.09. / 2400 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 42 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G1) |
| 4c7-7 | Regelgrenze 5 Tage mit Haken: 1 / 42 / 30 / 11.09. / 2250 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 4c7-8 | Lücke, die schon VORHER bestand, wird nicht angefasst: 1 / 41 / 30 / 11.09. / 2250 € | как ожидалось | PASS | v1.0 (уже работает на base) |

### 0d76159 — разрыв ≥ 6 дней делит поздние блоки и при неясной границе (t653u)

| № | кейс (сценарий и ожидание variant-c) | факт на base | класс | решение D-13 |
|---|---|---|---|---|
| 0d7-1 | Dialog OHNE Haken: Hinweis vor dem Speichern; Rückfrage 1 → 3 mit Vorher/Nachher (Fälle/Tage/bezahlt/€) und Block → Fall; Abbrechen + Neuladen ändern nichts; Bestätigen → 3 / 40 / 40 / 3000 € | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G4) |
| 0d7-2 | Dialog MIT Haken: Rückfrage 1 → 2, Vorher/Nachher 1/44/29/2175 → 2/40/39/2925, nur 21.09.–02.10. wechselt; Abbrechen ändert nichts; Bestätigen → 2 / 40 / 39 / 2925 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G4) |
| 0d7-3 | Dialog M5 (11.09. belegt): Rückfrage zeigt jetzt auch Vorher/Nachher 1/45/30/2250 → 2/41/40/3000 und 21.09.–02.10. → neuer Fall | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G4) |
| 0d7-4 | Ohne Trennung (A, H) keine Trennungs-Box in der Rückfrage | Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*). | FAIL | deferred (G4) |
| 0d7-5 | t653u OHNE Haken: 3 / 40 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 0d7-6 | t653u MIT Haken: 2 / 40 / 39 / 02.10. / 2925 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 0d7-7 | Arbeit am 17.09. in der Lücke: keine Trennung: 2 / 40 / 30 / 14.09. / 2250 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |

### 1441601 — любая запись лишь заканчивает пустой промежуток (QA R3)

| № | кейс (сценарий и ожидание variant-c) | факт на base | класс | решение D-13 |
|---|---|---|---|---|
| 144-1 | N12 Dialog: kein „lückenlos“-Text bei 6-Tage-Lücke; Anzeige „neuer Fall ab 18.09.“; Rückfrage 1 → 2; Abbrechen ändert nichts; Bestätigen → 2 / 40 / 40 / 3000 € | Anzeige-Elemente fehlen auf Basis (absence-sick-case data-mode, absence-sick-split, retro-impact-cases-row/-split-totals); Datenergebnis: Basis behält EINEN Fall (1 / 40 / 29 / 10.09. / 2175 €), variant-c trennt (2 / 40 / 40 / 3000 €). | FAIL | deferred (G4) |
| 144-2 | Krank-Tag eines ANDEREN Falls (x) am 21.09. beendet die Lücke nur: 3 / 41 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 2 Fall/Fälle / 41 Krank-Tage / 31 bezahlt / 2026-09-21 / 2325 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 144-3 | N9 Krank-Tag eines anderen Falls (c3) am 12.09.: 4 / 41 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 2 Fall/Fälle / 41 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 144-4 | N9 mit Haken (zu c3): 3 / 41 / 40 / 02.10. / 3000 € | Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*). | FAIL | deferred (G1) |
| 144-5 | N10 Arbeit am 12.09.: 3 / 40 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 144-6 | N11 Arbeit am 11.09.: 3 / 40 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 144-7 | N12 Arbeit am 11.09., 14.–18.09. → 18.09.: 2 / 40 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 144-8 | U6 früherer Falltag = erster Tag des neuen 6-Tage-Laufs: 2 / 41 / 40 / 02.10. / 3000 € | Daten weichen ab: Basis liefert 1 Fall/Fälle / 41 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel). | FAIL | deferred (G3) |
| 144-9 | Kurzer neuer Lauf (17.–20.09.), Arbeit 21.09., dahinter bestehende 6-Tage-Lücke: keine Trennung: 1 / 38 / 30 / 11.09. / 2250 € | как ожидалось | PASS | v1.0 (уже работает на base) |
| 144-10 | Regression: neuer Fall MITTEN im Fall ohne leere 6 Tage (14.–18.09. → 14.–16.09.): 21.09. bleibt im Fall old | как ожидалось | PASS | v1.0 (уже работает на base) |

## N/A (без теста) и причина по коду
Все N/A — проверки на уровне lib-API variant-c, которого в пути диалога base нет: `planAbsence`, `applyAbsencePlan`, `planAbsenceRemoval`, `shiftsAfterPlan`, `sickSplitImpact` (`service.ts`), `absenceRangeChange` (`retro-impact.ts`) и поле плана `plan.sickCase` (`mode` continued/new/linked, `linkCandidate`, `split`). На base: `AbsenceDialog.tsx` вызывает `planAbsenceEdit` (`absence-plan.ts`, возвращает только `created/updated/deleteIds`) и `store.applyShiftChanges` с `retroImpact(before, after, …, changedIds)` для **других** записей. Сами пользовательские сценарии перекрыты диалоговыми кейсами выше; объектные утверждения (`p.sickCase.mode`, `split.start`, `linkCandidate.boundary`) в тесте на уровне данных выразимы только через сохранённый результат.

| коммит | N/A | что именно |
|---|---|---|
| 070a5ba | 7 | Lib: `planAbsence` unverändert/unbekannte Tage; `absenceRangeChange`; P2-1b Lib «eine sickCaseId, 30/2250» (покрыт `[data]`) и «abweichende sickCaseId» (покрыт `[data]`, FAIL); правки существующих `RetroImpact.write-paths` (2 теста `planAbsence`, мок-проверка «Anlegen ohne Entfernen ⇒ keine Auswirkung» — на base это инвариант T-13a, уже зелёный) и `schedule.historical-plan` |
| 3ebd240 | 13 | Lib-Orakel A, A3, B, H, C, A2, E, F, G, (a), «Lücke im Fall», (c), (d): оценка `p.sickCase`/`p.removeIds`/`p.created` (результаты по данным перенесены в `[data]`) |
| 4c76a20 | 4 | Lib M5, M6, «Regelgrenze 5 Tage», «Lücke bestand schon» (`p.sickCase.split`; по данным — `[data]`) |
| 0d76159 | 5 | Lib t653u OFF/ON, `sickSplitImpact` (Vorher/Nachher-Структура), «Arbeit 17.09.», «Krank-Tag anderen Falls» (по данным — `[data]`) |
| 1441601 | 9 | Lib N9, N9+Haken, N10, N11, N12, U6, «kurzer neuer Lauf», «Grenze 5 Tage», «Regression» (по данным — `[data]`) |

Сценарии, которые на base **принципиально неприменимы** из-за модели #158: нет (все воспроизводятся через диалог). Наиболее близкое к N/A: «Sa/So-Альтбестанд вне плана» — на base такие записи сохраняются (в #158 «Einträge im neuen Zeitraum bleiben»), поэтому кейсы «Sa/So entfallen» — FAIL (поведение иное, не невозможное).

## FAIL: чем отличается и что менять (оценка, без реализации)

**T-15b:** часть группы G5 — подтверждение собственного диапазона (G5(1)) — реализована в v1.0 (D-13); ниже в строке G5 остаётся только G5(2) (удаление Sa/So внутри диапазона). Остальные группы отложены (deferred D-13).

Причины FAIL повторяются; ниже — группы с местом изменения.

| группа | кейсы | отличие на base | где менять | объём |
|---|---|---|---|---|
| G1. Нет решения пользователя при правке/сдвиге позднего блока | A2 (без галочки), E, F (без галочки), «Lücke im Fall» (14.–16.09.) | `planAbsenceEdit` берёт `keptCaseId` предыдущих записей и **молча** оставляет блок в случае (1 случай вместо 2; суммы 2250 вместо 2700/1575) | `absence-plan.ts`: расчёт `sickCase` (continued / new / linked, граница continuous / ambiguous: пустой рабочий день, неизвестный план) и параметр `linkCaseId`; `AbsenceDialog.tsx`: чекбокс `absence-sick-link` | ~150–200 строк плана + ~80 UI + 8–10 ключей v2 × 5 языков |
| G2. Нет индикатора случая и Rückfrage по случаям | A/B, H, A3, G, N12 dialog, «Dialog OHNE/MIT Haken», «Ohne Trennung»; все «mit Haken» (H, A2, E, F, (a), M5, t653u, N9, 5 Tage) | отсутствуют `absence-sick-case`, `absence-sick-ambiguous`, `absence-sick-link`, `retro-impact-cases-row`, `retro-impact-new-case` | `AbsenceDialog.tsx` (инфо о случае вычисляется из плана), `RetroImpactDialog.tsx`, `retro-impact.ts` (число случаев до/после) | ~120 UI + ~60 lib + ключи |
| G3. Разрыв ≥ 6 дней не делит случай | M5, M6, 5 Tage (без галочки), t653u OFF, Arbeit 17.09., x-Fall, N9, N10, N11, N12, U6 | на base после правки остаётся один `sickCaseId`, поздние блоки не получают новый (результат BEFORE-кортеж, не 3000 €) | `absence-plan.ts`: `split` (поиск нового пустого промежутка ≥ 6 календарных дней, «любая запись лишь заканчивает пустой промежуток», W-1/K-05), перезапись `sickCaseId` у поздних блоков (дополнительные `updated`) | ~150–250 строк; затрагивает **чужие** записи |
| G4. Нет Vorher/Nachher по случаям и Block→Fall | «Dialog OHNE/MIT Haken», M5 dialog, 11.09. belegt | `sickSplitImpact` (итоги случаи/дни/оплата/€ и `moves`) и `retro-impact-split-*` отсутствуют | `retro-impact.ts` (+`sickSplitImpact`), `RetroImpactDialog.tsx` | ~100 строк lib + ~80 UI |
| G5. Замена диапазона: собственный диапазон и Sa/So | Urlaub 07.–13.09. → 07.–20.09., → 07.–15.09., Krank 07.–13.→07.–09. (диалог), «Dialog Kalendertage» + `[data]`-варианты | (1) нет `retroImpact.range`/`absenceRangeChange` (`retro-impact-range-row`, `-range-lost`) — **диалог не показывается**, если другие записи не затронуты; (2) base сохраняет Sa/So-записи внутри нового диапазона (12 вместо 10 записей; 9 вместо 7), variant-c их удаляет (по плану свободны) | `retro-impact.ts` (+`absenceRangeChange`), `RetroImpactDialog.tsx`, `AbsenceDialog.tsx`; для (2) `absence-plan.ts`: удалять записи вне плана — **противоречит дизайну #158** («Einträge im Zeitraum bleiben»), нужно решение | ~80 lib + ~60 UI; (2) решение владельца |
| G6. Смена вида при неизвестном плане | Art ändern Urlaub → Krank (диалог и `[data]`) | base конвертирует 7 записей на месте (нет потери); variant-c: 7 → 0 с предупреждением | `absence-plan.ts` (ветка `updated`) — **вариант base лучше** по сохранности данных, нужно решение, менять ли | 0–30 строк |
| G7. Разные `sickCaseId` у сохранённых записей | «abweichende sickCaseId» (`[data]`) | запись с `sickCaseId` «x» остаётся «x» | `absence-plan.ts`, ветка `entry.kind===kind` (`continue`): переписать `sickCaseId` на общий | ~10 строк |

Суммарная грубая оценка полного G5b: `absence-plan.ts` +300–450 строк, `AbsenceDialog.tsx` +150–200, `retro-impact.ts` +150–200, `RetroImpactDialog.tsx` +150, `v2.ts` ≈ 25 ключей × 5 языков; плюс переносимые из variant-c lib-тесты (после появления API).

## Влияние G5b на инвариант T-13a (оценка по коду, без изменений)
Инвариант T-13a: создание отсутствия через диалог не меняет оценку других записей (retroImpact пуст), так как base создаёт только в плановые дни и новый Krank получает новый `sickCaseId`.
- Реализация **G3 (split)** и **G5 (перезапись Sa/So)** относится к **правке** диапазона, не к созданию; создание не может открыть разрыв, поэтому инвариант для чистого создания остаётся. Правка же начнёт менять **чужие** записи (перезапись `sickCaseId` поздних блоков: 2250 € → 3000 €) — это ровно тот случай, ради которого нужен `sickSplitImpact`/Rückfrage; guard при правке уже включён (T-13).
- Реализация **G1 (галочка «dem Fall zuordnen»)**: при создании с галочкой новый период получает `sickCaseId` существующего случая. Если он стоит **до** начала случая ((a) «Nachfolger»: 03.–07.08. перед случаем с 10.08.), начало случая сдвигается назад → у **других** записей случая меняются оплаченные дни (в variant-c 2625 → 2250 €). Тогда создание с галочкой **перестанет** быть безвоздействующим, и инвариант T-13a (он проверяет создание без привязки) надо расширить: с привязкой `retroImpact` будет непустым, guard при создании (D-11) тогда реально сработает.
- Без привязки (поведение по умолчанию variant-c) инвариант не меняется.
Вывод: после G5b инвариант T-13a для создания без привязки остаётся, для создания **с привязкой** — нет; тест инварианта нужно дополнить кейсом с привязкой, а `RetroImpact.absence-create.wiring.test.ts` перестанет быть единственным доказательством проводки.

## Риски и ограничения
- `it.fails` проходит, если тест падает по любой причине: падение в «неправильном» месте (опечатка в фикстуре) тоже считается успехом. Смягчение: контрольный прогон и причина в комментарии; при реализации G5b каждый `it.fails` заменяется на `it` по группам.
- Часть FAIL-ожиданий variant-c опирается на `data-testid` интерфейса variant-c; тексты проверялись только там, где они в ожиданиях (ключей v2 для них на base нет — это тоже часть FAIL, не проверка перевода).
- Кейсы `[data]` для lib-сценариев — моя реконструкция в диалоге (ожидаемые кортежи взяты из тестов variant-c без изменений, но путь «seed блока → диалог» на base может открыть другой блок, чем `replace` в lib-тесте variant-c).
