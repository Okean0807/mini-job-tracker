# UI/UX-аудит RC2 (v1.0): экраны, доступность, производительность

Статус: только анализ (решение D-20), код приложения не менялся. Объект аудита — **код RC2 `6dbb531`** (то, что увидят пользователи v1.0). Любые изменения интерфейса — после выпуска, ориентир v1.2. Документ даёт список проблем и предложений с приоритетами, чтобы составить план и макеты. Всё, что не проверено кодом или измерением, помечено «гипотеза».

Ссылки вида `index.tsx:425` — файл `src/routes/index.tsx` (или компонент в `src/components/minijob/`) на коммите `6dbb531`. Скриншоты — в каталоге `ui-audit/` рядом с документом; имя файла = `<№ экрана>-<экран>-<ширина>-<тема>-<язык>[-tall].png`; суффикс `-tall` — вся прокручиваемая высота (экран растянут до высоты содержимого, фиксированные панели стоят там, где реально находятся).

## 0. Коротко

- Главное по пользовательскому эффекту: **(1)** диалог «Job bearbeiten» шире экрана на 360/390 px (обрезаны вкладки и кнопки), **(2)** на дашборде главная для минижоба цифра (лимит) на первом экране видна наполовину и закрыта плавающей кнопкой, а на 360×740 не видна вообще, **(3)** цифры «Verdienst» и «Minijob-Grenze» на одном экране считаются по-разному без пояснения, **(4)** в ru/tr/pl 29 строк Статистики остаются по-немецки (в т. ч. кнопки экспорта), **(5)** ShiftDialog — самый длинный экран (≈2 экрана на 390 px) и показывает поля уборки всем.
- Доступность (axe 4.14.1): на экранах нет нарушений уровня «critical» в основных потоках, кроме двух (кнопка без имени в «Dokumente», невалидный `aria-controls` у вкладок Статистики); системные: контраст основной кнопки 4,43 : 1 (порог 4,5), красный текст предупреждения 3,95 : 1, `progressbar` без имени. Полный дословный дамп — Приложение A.
- Lighthouse (mobile, 13.7.0): Performance 91/85, Accessibility 96/92, Best Practices 100, SEO 100 (холодный/тёплый старт). Категории PWA в Lighthouse 13 больше нет — PWA проверен вручную (раздел 5).
- Хорошо и менять не нужно: раздел 8.

## 1. Как запускалось и что это значит для достоверности

| Пункт | Что сделано |
|---|---|
| Код | `git worktree` коммита `6dbb531` во временном каталоге вне репозитория; зависимости `bun install --frozen-lockfile --ignore-scripts` |
| Сборка | `npm run build` (требует Supabase env) с **фиктивными** значениями: `VITE_SUPABASE_URL=http://127.0.0.1:9` (закрытый локальный порт), `VITE_SUPABASE_PUBLISHABLE_KEY=fake-audit-key`, `VITE_SUPABASE_PROJECT_ID=fakeaudit`. Настоящих ключей и адресов не было; запросов к Supabase Preview/Production — ноль, входа в аккаунт — нет. |
| Запуск | `vite preview` для Nitro-пресета `vercel` не работает (нет `dist/server`); собранный вывод `.vercel/output` отдавался маленьким собственным Node-скриптом (статика + `fetch`-обработчик функции), порт 4173. Скрипт лежит вне репозитория. |
| Режим | гостевой/демо: мастер онбординга пройден «Ohne Registrierung testen» (scope `demo`, данные только в `localStorage`). |
| Демо-данные | заполнялись записью JSON в `localStorage` до загрузки страницы: 3 job (Café Nord 13,90 €/ч; «Lager Süd – Kommissionierung (Wochenend- und Feiertagsschichten)» 14,50 €/ч — длинное имя намеренно; «Nachhilfe» 20 €/ч), смены ноября/декабря и предыдущих месяцев, больничные 4–5.12 (один случай), отпуск 21.12, праздники (из календаря), цель накопления, одна частичная выплата. Варианты: «пустой» (1 job, без смен), «около границы» (97 %, 1 job), «выше границы» (112 %), «несколько минижобов» (rich). Дата в песочнице — 3.12.2026. |
| Инструменты | Playwright 1.63.0 (Chrome for Testing 153.0.8010.12, headless), axe-core 4.14.1, Lighthouse 13.7.0 + chrome-launcher — установлены во временный каталог **вне** репозитория; `package.json` и `bun.lock` не менялись. |
| Ширины / темы / языки | 360×740, 390×844 (основная), 768×1024, 1280×800; светлая и тёмная; de везде, ru и tr — дашборд, ShiftDialog, Статистика (и часть экранов). |

**Ограничения достоверности (важно для макетов):**
1. Это headless Chromium с эмулированным touch и viewport, не реальное устройство; нет iOS Safari/Firefox, нет реального шрифта/рендера системы.
2. Нативные поля времени/даты в headless показывают американский формат («03:30 PM», «12/03/2026»). На немецком устройстве формат будет 24-часовой — **эти пункты проблемами не считаются** и в список не включены.
3. Состояния с входом (синхронизация, конфликт, баннер «Grabstein», `account-gone`, офлайн-статус облака) не проверялись: вход в аккаунт запрещён. Офлайн проверен только в гостевом режиме.
4. Premium-ограничения: демо-данные с 3 job записаны напрямую; в живом гостевом режиме добавить второй job нельзя («Premium-Funktion», скриншот `56-…`).
5. Скриншот страницы Impressum (в нём персональные данные оператора) в репозиторий **не** включён; результаты axe по ней — Приложение A.

## 2. Дашборд (отдельно)

Скриншоты: [390 light](ui-audit/21-dash-rich-390-light-de.png) · [tall](ui-audit/21-dash-rich-390-light-de-tall.png) · [dark](ui-audit/22-dash-rich-390-dark-de-tall.png) · [360](ui-audit/23-dash-rich-360-light-de.png) · [768](ui-audit/24-dash-rich-768-light-de.png) · [1280](ui-audit/25-dash-rich-1280-light-de.png) · [пустой](ui-audit/20-dash-empty-390-light-de-tall.png) · [около границы 97 %](ui-audit/2a-dash-nearlimit-390-light-de-tall.png) · [выше границы](ui-audit/2b-dash-overlimit-390-light-de-tall.png) · [ru](ui-audit/28-dash-rich-390-light-ru-tall.png) · [tr](ui-audit/29-dash-rich-390-light-tr-tall.png) · [настройка](ui-audit/2i-dash-customizer-390-light-de-tall.png) · [simple-режим](ui-audit/2g-dash-uimode-simple-390-light-de-tall.png).

### 2.1 Сколько карточек видно одновременно (худший случай)

Состав из кода (`index.tsx:236–420`, `dashboard.ts`): вне сетки виджетов — баннер лимита (`LimitBanner`, 1), `SickConfirmationLapsedNotice` (1), `SickRecalcNotice` (1), `TimeAccountCard` (режим fest) **или** `OrdersCard` (selbstständig) (1), «Heute wichtig» (1); виджеты (`WIDGET_IDS`): timer, stats, limitMonth, limitYear, legalForecast, payday, insights, goals, calendar, shifts = 10. Плюс плавающая кнопка «Eintrag».

- **Худший случай по коду: 15 блоков верхнего уровня + FAB** (баннер + 2 уведомления про больничные + TimeAccount/Orders + «Heute wichtig» + 10 виджетов). Внутри блоков: stats = 4 плитки, limit = 2 индикатора в каждой из двух карточек, payday = по карточке на каждый job, goals = по карточке на цель. Это расчёт по коду; все 15 одновременно я не воспроизвёл (нужны fest/selbstständig, обновлённые больничные).
- **Измерено (rich-данные, 3 job): 11 блоков + FAB; высота страницы 4456 px = 5,3 экрана 390×844** (пустой профиль: те же 11 блоков, 2845 px = 3,4 экрана). Самый тяжёлый блок — «Zahltag» (по карточке на job): **901 px = 20 % страницы**. «Einträge im Dezember» — 889 px (35 записей, список без сворачивания).

### 2.2 Что помещается на первом экране

| Вьюпорт | Нижняя панель сверху | Что видно (px высоты блока / видно) |
|---|---|---|
| 390×844 | y = 791 | «Heute wichtig» 232/232 → «Zeiterfassung» 106/106 → плитки Verdienst/Stunden/Ø Lohn/Minijob-Grenze 232/232 → карточка «Minijob-Grenze · Monat» 186/**85 (46 %)**, поверх неё плавающая кнопка |
| 390×844, пустой профиль | y = 791 | то же, карточка лимита видна на 133/186 |
| 360×740 | y = 687 | «Heute wichtig» 232 → «Zeiterfassung» 106 → плитки 225/232; **карточка лимита не видна вообще**, а FAB перекрывает плитку «Minijob-Grenze 68 %» |

Первый экран — три блока «действий» (кнопка «Eintrag», таймер, плитки), а то, ради чего приложение существует (**сколько осталось до границы 603 €**), — на изломе.

### 2.3 Порядок карточек и их важность для пользователя

Порядок по умолчанию (rich): Heute wichtig → Zeiterfassung → плитки (Verdienst, Stunden, Ø Stundenlohn, Minijob-Grenze) → Limit Monat → Limit Jahr → Zahltag → Auswertung → Sparziele → Kalender → Einträge → Prognose (legalForecast — в конец, т. к. нет в сохранённом `order`).

| Блок | Важность для типичного пользователя минижоба | Комментарий |
|---|---|---|
| Limit Monat / Jahr (+ плитка «Minijob-Grenze») | **высшая** — юридическое ограничение, штраф за незнание | на изломе первого экрана; та же информация повторена в плитке и в карточке |
| Verdienst / Stunden за месяц | высокая | плитки ок; подписи неясны («Einträge» под Ø Stundenlohn) |
| Кнопка добавления записи | высокая (частое действие) | три входа: кнопка в «Heute wichtig», FAB, тап по дню календаря |
| Heute wichtig | средняя | дублирует кнопку «Eintrag» и FAB; при пустом дне — 184 px почти без смысла |
| Zeiterfassung (таймер) | средняя, зависит от пользователя | занимает 106 px всегда |
| Zahltag | средняя/низкая до дня выплаты | 901 px при 3 job |
| Kalender | высокая для планирования | ниже 2400 px — далеко; ячейки перегружены |
| Einträge (список) | средняя | 889 px, нет «показать ещё» |
| Auswertung, Sparziele, Prognose | низкая/средняя | вторичные; Prognose — в самом конце (415 px) |

Вывод: структура «одна колонка из 11 равноправных карточек» — главное ограничение. Быстро (без смены структуры): поднять карточку лимита выше таймера/«Heute wichtig» или убрать плитку-дубль; убрать FAB-перекрытие. Системно (v1.2): иерархия «сводка → действие → детали», сворачиваемые вторичные карточки (раздел 7).

### 2.4 Проблемы дашборда

| № | Серьёзность | Проблема | Скриншот / файл | Предложение |
|---|---|---|---|---|
| D1 | высокая | Карточка лимита на 390×844 видна на 46 %, на 360×740 — нет; FAB перекрывает плитку «Minijob-Grenze» на 360 | [21](ui-audit/21-dash-rich-390-light-de.png), [23](ui-audit/23-dash-rich-360-light-de.png); `index.tsx:425`, порядок `dashboard.ts` | Поднять лимит над таймером; отступ под FAB в списке и/или сделать FAB компактным (иконка) |
| D2 | высокая | Цифры «Verdienst 485,13 €» и «Minijob-Grenze 68 % (407,08 €)» — разные суммы за один месяц без пояснения. Расхождение 78,05 € = сумма записи «Urlaub 21.12» (будущая) — по арифметике плитка включает запланированное, лимит — только прошедшее (механизм — вывод из арифметики, в коде не прослежен). Гипотеза: при плане выше 603 € отдельного предупреждения нет (на одном минижобе не проверялось: при нескольких минижобах статус подавляется по O4) | [21-tall](ui-audit/21-dash-rich-390-light-de-tall.png); `index.tsx` (монтаж `monthLimit`), `LimitCard.tsx` | Подписать «inkl. geplant» / «bis heute» или показывать обе цифры в одной карточке; предупреждать о превышении планом |
| D3 | высокая | Три входа «Eintrag» одновременно (кнопка в «Heute wichtig», FAB, тап по календарю); в «Heute wichtig» кнопка не отличается по весу от FAB | [20](ui-audit/20-dash-empty-390-light-de.png); `TodayImportantCard.tsx`, `index.tsx:425` | Оставить один основной вход (FAB), в карточке — ссылка/вторичная кнопка |
| D4 | средняя | Плитка «Minijob-Grenze 68 %» дублирует карточку «Limit Monat» (тот же процент) прямо под ней | [21](ui-audit/21-dash-rich-390-light-de.png) | Убрать плитку или превратить карточку в раскрывающуюся деталь плитки |
| D5 | средняя | Подпись «Einträge» под «Ø Stundenlohn» — не объясняет значение; «Noch offen 585,00 €» двусмысленно (выплата? задача?) | [2a](ui-audit/2a-dash-nearlimit-390-light-de.png); `dict/dashboard.ts` | Переименовать: «pro Eintrag», «Noch nicht ausgezahlt» |
| D6 | средняя | «Zahltag» по карточке на job; при 3 job — 901 px, 8 мини-блоков «Verdient/Ausgezahlt/Offen/Überzahlt» на job | [21-tall](ui-audit/21-dash-rich-390-light-de-tall.png); `PaydayCard.tsx` | Одна строка на job + раскрытие; показывать ближайший срок |
| D7 | средняя | Календарь: в ячейках 43×43 помещаются иконка + число + часы шрифтом ≈10 px, подписи обрезаны («5,6 h»); легенда 7 пунктов; цветовые кружки красный/оранжевый/розовый различаются слабо | [21-tall](ui-audit/21-dash-rich-390-light-de-tall.png); `MonthCalendar.tsx` | Крупнее и проще: цветная точка вместо иконки; часы — в детали дня |
| D8 | средняя | Баннер «выше границы» — красный блок ≈190 px с тремя абзацами и красным текстом на розовом (контраст 3,95 : 1); то же предупреждение повторяется в «Heute wichtig» и в плитках | [2b](ui-audit/2b-dash-overlimit-390-light-de-tall.png); `LimitBanner` в `index.tsx` | Короткий заголовок + «Подробнее», юридический текст — в раскрывающемся блоке; одно место для предупреждения |
| D9 | средняя | Крупный шрифт (textSize XL): цифры таймера «00:00:00» налезают на кнопку «Start»; подпись «Ø STUNDENLOHN» налезает на иконку | [2d](ui-audit/2d-dash-textsize-xl-390-light-de.png); `WorkTimer.tsx` | Таймер — в две строки (цифры / кнопка) при XL; `min-w-0` + перенос подписи |
| D10 | средняя | Широкие экраны: контент — одна колонка 512 px (`max-w-lg`) в пустом холсте; нижняя панель растянута на всю ширину, FAB — у правого края окна, оторван от контента | [24](ui-audit/24-dash-rich-768-light-de.png), [25](ui-audit/25-dash-rich-1280-light-de.png), [26](ui-audit/26-dash-rich-1280-dark-de.png); `index.tsx` (`<main className="mx-auto max-w-lg …">`), `__root.tsx:186` | Ограничить ширину панели/FAB колонкой или сделать 2 колонки на ≥768 |
| D11 | низкая | Подпись «Einstellungen» в нижней панели обрезается на 360 («Einstellung…») | [23](ui-audit/23-dash-rich-360-light-de.png); `__root.tsx:186` | Короче подпись («Mehr»/«Einst.») или перенос; иконки без подписи в simple-режиме не нужны |
| D12 | низкая | «Heute wichtig» показывается всегда, даже когда «важного» нет (пустой день: 184 px с «0,00 h» и кнопкой) | [20](ui-audit/20-dash-empty-390-light-de.png); `TodayImportantCard.tsx` | Скрывать, когда нет предупреждений и записей |
| D13 | низкая | В гостевом режиме офлайн нет никакого признака офлайна (ожидаемо, всё локально), но пользователь не узнает, что облако отложено; состояние с входом не проверялось | [2c](ui-audit/2c-dash-offline-390-light-de.png) | Проверить на входе (гипотеза) |
| D14 | низкая | Тёмная тема: контраст зелёного `text-emerald-600` на тёмной карточке 4,28 : 1 (axe) | [22](ui-audit/22-dash-rich-390-dark-de.png) | Светлее оттенок в тёмной теме |

## 3. Остальные экраны

Нумерация: O — онбординг, S — ShiftDialog, A — AbsenceDialog, J — Jobs/JobDialog, T — Статистика, E — Einstellungen, K — Dokumente, L — правовые страницы, G — глобально (язык/доступность/навигация).

### 3.1 Онбординг (7 шагов, 390 light; также [ru](ui-audit/11-onboarding-390-light-ru.png), [dark](ui-audit/12-onboarding-390-dark-de.png))
Шаги: [1](ui-audit/13-onboarding-step1-390-light-de.png) · [2](ui-audit/13-onboarding-step2-390-light-de.png) · [3](ui-audit/13-onboarding-step3-390-light-de.png) · [4](ui-audit/13-onboarding-step4-390-light-de.png) · [5](ui-audit/13-onboarding-step5-390-light-de.png) · [6](ui-audit/13-onboarding-step6-390-light-de.png) · [7](ui-audit/13-onboarding-step7-390-light-de.png).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| O1 | средняя | 7 шагов до первой записи; шаг 6 «Zuschläge & Grenze» — 4 переключателя и пояснения, тот же текст про Minijob-Limit повторяется на шагах 5 и 6 | `OnboardingWizard.tsx:70,390,488`; скриншоты 5–6 | Объединить шаги 4–6 («Land/Lohn/Zuschläge») или сделать необязательными; убрать дубль текста |
| O2 | средняя | На шаге 2 основная кнопка — «Mit Google anmelden», а путь «ohne Registrierung» — вторичная кнопка; внизу «Weiter» отключён до выбора. Для нового пользователя непонятно, что можно начать без аккаунта и почему «Weiter» неактивна | [шаг 2](ui-audit/13-onboarding-step2-390-light-de.png); `OnboardingWizard.tsx:302` | Сделать равнозначными или добавить подсказку; текст под кнопками короче |
| O3 | низкая | Шаг 1: кнопка «Weiter» справа без «Zurück» — остальные шаги с парой кнопок (прыгает раскладка); подзаголовки 12 px серым (контраст ниже порога) | [шаг 1](ui-audit/13-onboarding-step1-390-light-de.png) | Единая нижняя панель; текст ≥14 px |
| O4 | низкая | Аксессуары: axe — «region» (контент вне landmarks) и контраст ссылок «Impressum/Datenschutz/KI-Hinweise» | [10](ui-audit/10-onboarding-390-light-de.png) | Оболочка `main` |
| O5 | низкая | Шаг 7: «Fertig» неактивна (светло-зелёная) без указания, что нужно имя job; плейсхолдер «z. B. Café Nord» похож на значение | [шаг 7](ui-audit/13-onboarding-step7-390-light-de.png) | Подсказка «Name erforderlich» / фокус на поле |

### 3.2 ShiftDialog («Neuer Eintrag»)
Скриншоты: [390 light](ui-audit/30-shift-390-light-de.png) · [tall](ui-audit/30-shift-390-light-de-tall.png) · [dark](ui-audit/31-shift-390-dark-de.png) · [360](ui-audit/32-shift-360-light-de.png) · [768](ui-audit/33-shift-768-light-de.png) · [1280](ui-audit/34-shift-1280-light-de.png) · [ru](ui-audit/35-shift-390-light-ru-tall.png) · [tr](ui-audit/36-shift-390-light-tr-tall.png) · [XL](ui-audit/37-shift-textsize-xl-390-light-de-tall.png) · [проверка](ui-audit/38-shift-validation-390-light-de.png) · [Krank](ui-audit/39-shift-krank-390-light-de-tall.png).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| S1 | высокая | Самый длинный экран: 1808 px (≈2,1 экрана 390×844). На первом экране — дата, чипы job, «Art»; «Beginn/Ende» уже под нижней панелью; нижняя панель из трёх кнопок («Speichern & Neuer Eintrag», «Abbrechen», «Speichern») занимает ≈150 px (18 % экрана) на всех высотах | `ShiftDialog.tsx` (2556 строк); [30](ui-audit/30-shift-390-light-de.png), [32](ui-audit/32-shift-360-light-de.png) | Время вверх; одна основная кнопка + «Speichern & Neuer» как вторичная; «Abbrechen» = крестик/«Zurück» (уже есть) |
| S2 | средняя | Блоки уборки («Einsatzort / Objekt», «Leistungsart», «Tätigkeiten») показаны для любого job, включая кафе/репетитора; ≈35 % высоты формы | `ShiftDialog.tsx`; [30-tall](ui-audit/30-shift-390-light-de-tall.png) | Показывать по отрасли job или под «Weitere Angaben» |
| S3 | средняя | Выбор job: чипы вертикально на всю ширину; длинное имя обрезается («Lager Süd – Kommissionierung (Wochenend-…»), полного имени не увидеть | [30](ui-audit/30-shift-390-light-de.png) | Горизонтальная прокрутка/выпадающий список при >2 job; `title`/перенос на 2 строки |
| S4 | средняя | «Ende» пустое без подсказки значения по умолчанию; «Speichern» нажимается — **видимого сообщения об ошибке в кадре через 600 мс не зафиксировано** (гипотеза: ошибка внизу/в toast — проверить вручную) | [38](ui-audit/38-shift-validation-390-light-de.png) | Inline-ошибка у поля «Ende» + прокрутка к нему |
| S5 | средняя | «Pause»: степпер −/+ и ряд чипов 0/15/30/45/60 управляют одним значением; «Schnelldauer» чипы переносятся на 2-ю строку с одиноким «10 Std.» | [30-tall](ui-audit/30-shift-390-light-de-tall.png) | Один способ ввода; 4 чипа в один ряд |
| S6 | низкая | Нативные поля даты/времени дают по 4 остановки Tab на поле (сегменты) — стандартное поведение браузера; порядок остальных элементов логичен (раздел 4.3) | `ShiftDialog.tsx` | не править |
| S7 | средняя | На ≥768 диалог — узкое окно ≈310 px по центру тёмного фона; на 1280 содержимое тесное, длинная форма прокручивается внутри маленького окна | [33](ui-audit/33-shift-768-light-de.png), [34](ui-audit/34-shift-1280-light-de.png) | Широкий диалог/боковая панель на ≥768 |
| S8 | низкая | Ru/tr: подписи помещаются, но «Скопировать последнюю запись», «Быстрая длительность» мелкие (12 px), пауза «30 мин» ок | [35](ui-audit/35-shift-390-light-ru-tall.png), [36](ui-audit/36-shift-390-light-tr-tall.png) | — |
| S9 | низкая | XL: форма вырастает до 2258 px; чипы крупные, но переносятся нормально — переполнения не найдено | [37](ui-audit/37-shift-textsize-xl-390-light-de-tall.png) | — |

### 3.3 AbsenceDialog («Abwesenheit (Zeitraum)»)
Открывается из ShiftDialog: «Urlaub» → ссылка «Abwesenheit (Zeitraum)». Скриншоты: [390](ui-audit/40-absence-390-light-de.png) · [dark](ui-audit/41-absence-390-dark-de.png) · [1280](ui-audit/42-absence-1280-light-de.png) · [ru](ui-audit/43-absence-390-light-ru.png).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| A1 | средняя | Путь к диалогу скрыт: нужно открыть «Neuer Eintrag», выбрать «Urlaub» и найти небольшую зелёную ссылку; отдельного входа «Urlaub/Krank eintragen» нет ни на дашборде, ни в календаре | `ShiftDialog.tsx` (`onRequestAbsence`), `AbsenceDialog.tsx`; [40](ui-audit/40-absence-390-light-de.png) | Явная кнопка «Abwesenheit» рядом с «Eintrag» |
| A2 | низкая | Диалог поверх тёмной подложки закрывает только часть экрана, заголовок и «×» (16×16 px) далеко от пальца | [40](ui-audit/40-absence-390-light-de.png) | Крупная область закрытия (≥44 px) |
| A3 | низкая | Чипы job/Art высотой 30 px; одна кнопка «Speichern» без предпросмотра суммы/дней | [40](ui-audit/40-absence-390-light-de.png) | Показать «N Tage, X €» до сохранения |

### 3.4 Jobs и JobDialog
Скриншоты: [390](ui-audit/50-jobs-390-light-de-tall.png) · [dark](ui-audit/51-jobs-390-dark-de.png) · [360](ui-audit/52-jobs-360-light-de.png) · [768](ui-audit/53-jobs-768-light-de.png) · [1280](ui-audit/54-jobs-1280-light-de.png) · [JobDialog](ui-audit/55-jobdialog-390-light-de-tall.png) · [новый job (Premium)](ui-audit/56-jobdialog-new-390-light-de-tall.png).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| J1 | высокая | **JobDialog шире экрана:** содержимое 426 px в диалоге 390 (и 360) — вкладки «Basis/Kontakt/Zuschläge/**Lohn**», поля и кнопка «Speichern» обрезаны справа (`scrollWidth` 426 против 390/360, элементы до x = 403) | `JobDialog.tsx:242–255` (TabsList `w-full`, вероятная причина — гипотеза), [55](ui-audit/55-jobdialog-390-light-de.png) | Починить ширину (`min-w-0`, `grid-cols-4` для вкладок); добавить тест на отсутствие горизонтального переполнения |
| J2 | средняя | Порядок Tab не совпадает с визуальным: «Löschen» (y 733) получает фокус раньше «Speichern» (y 689) — Tab → Enter по привычке удаляет job (подтверждение при удалении не проверялось) | `JobDialog.tsx` (кнопки внизу формы), Приложение C | Поменять порядок в DOM или добавить подтверждение |
| J3 | средняя | Список job — под тремя пустыми карточками «Objekte», «Meine Leistungsarten», «Meine Tätigkeiten» (≈430 px), которые нужны только уборке; главное действие «Job hinzufügen» (Premium) в самом низу | `jobs.tsx`, [50-tall](ui-audit/50-jobs-390-light-de-tall.png) | Список job — первым; блоки уборки — свёрнуты/в настройках |
| J4 | низкая | Двойной плюс в кнопке: «+ +Neues Objekt» (иконка и «+» в тексте) | `ObjectsCard.tsx:59`, словарь `object.new` | Убрать «+» из строки |
| J5 | средняя | Карточка job — `button` с вложенным `span role="button"` («Aktiv»): вложенные интерактивные элементы (axe `nested-interactive`, 3 узла) | `jobs.tsx:134` | Отдельная кнопка статуса вне карточки |
| J6 | низкая | «Job hinzufügen — Premium» зелёная основная кнопка для недоступного действия; после нажатия — toast «Premium-Funktion» сверху (виден только на миг) | [56](ui-audit/56-jobdialog-new-390-light-de-tall.png) | Серая/вторичная кнопка с замком, пояснение под кнопкой |
| J7 | низкая | Закрыть диалог — «×» 16×16 px; поля 36 px высотой; выбор цвета — кружки 32×32 | `JobDialog.tsx` | Целевые зоны ≥44 px |

### 3.5 Статистика (неделя, месяц, год, годовой отчёт)
Скриншоты: [неделя](ui-audit/60-stats-woche-390-light-de-tall.png) · [месяц](ui-audit/61-stats-monat-390-light-de-tall.png) · [год](ui-audit/62-stats-jahr-390-light-de-tall.png) · [dark](ui-audit/63-stats-monat-390-dark-de-tall.png) · [360](ui-audit/64-stats-monat-360-light-de-tall.png) · [768](ui-audit/65-stats-monat-768-light-de-tall.png) · [1280](ui-audit/66-stats-jahr-1280-light-de-tall.png) · [ru месяц](ui-audit/67-stats-monat-390-light-ru-tall.png) · [tr месяц](ui-audit/68-stats-monat-390-light-tr-tall.png) · [ru год](ui-audit/69-stats-jahr-390-light-ru-tall.png). Годовой отчёт — кнопки «Jahresbericht Excel/PDF» внизу вкладки «Jahr» (экспорт; отдельного экрана нет).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| T1 | высокая | **ru/tr/pl: 29 строк по-немецки.** Из словаря отсутствуют ключи (en полон: 0 пропусков из 1240; ru/tr/pl — 1211 из 1240): `stats.period.prev/next/today`, `stats.chart.mode.hours/earnings`, `stats.chart.perDay/perMonth`, `stats.breakdown.title/empty`, `stats.details.*`, `stats.kpi.paidOut/paidOutOf/sollIst/…`, `stats.export.*` (все кнопки экспорта), `stats.table.*`, `job.planExceedsLimit`, `job.modeSwitchKeepData`. На экране: «Heute», «Aufteilung», «Pro Tag — …», «Stunden/Verdienst», «AUSGEZAHLT», «Einträge Excel/PDF», «Jahresbericht» | `src/lib/i18n/dict/reports.ts:34,39,58`, `v2.ts`, `jobs.ts`; [67](ui-audit/67-stats-monat-390-light-ru-tall.png), [68](ui-audit/68-stats-monat-390-light-tr-tall.png), [69](ui-audit/69-stats-jahr-390-light-ru-tall.png) | Перевести 29 ключей; добавить тест паритета ключей (в en он уже эквивалентен) |
| T2 | средняя | Ряд экспорта «Leistungsnachweis (PDF)» / «Arbeitsnachweis (PDF)» — текст впритык к границам кнопок 173×36 px, перенос не предусмотрен; 4 + 2 кнопки экспорта подряд без группировки | `statistik.tsx:948`, [61-tall](ui-audit/61-stats-monat-390-light-de-tall.png) | Меню «Exportieren» (ключ `stats.export.menu` уже есть) вместо россыпи |
| T3 | средняя | «Aufteilung»: длинное имя job переносится на 4 строки («Lager Süd – Kommissionierung (Wochenend- und Feiertagsschichten)»), карточка в 2–3 раза выше соседних | [61-tall](ui-audit/61-stats-monat-390-light-de-tall.png) | Обрезка с многоточием + полное имя в детали |
| T4 | средняя | Плитки KPI с длинными подписями («GEARBEITETE STUNDEN») переносятся — плитки разной высоты в одном ряду | [61](ui-audit/61-stats-monat-390-light-de.png) | Короче подписи («Stunden») или фиксированная высота подписи |
| T5 | средняя | График «Pro Monat»: ось X показывает не все месяцы (Feb, Apr, Jun, Jul, Aug, Okt, Dez), «Jan» отсутствует; подписи месяцев не равномерны | [62](ui-audit/62-stats-jahr-390-light-de.png) | Первые буквы месяцев/все 12 подписей; цвет тек. месяца уже выделен — оставить |
| T6 | низкая | Вкладки периода — 28 px высотой (axe-критическое `aria-controls` на несуществующий контент: `#radix-…-content-woche`) | `statistik.tsx:383–395` | Тап-зона ≥44; убрать `aria-controls` или рендерить панель |
| T7 | низкая | Фильтр job — чипы 26 px, «Alle Jobs» выбранный чип выделен слабо (бледно-зелёный на зелёном фоне) | [61](ui-audit/61-stats-monat-390-light-de.png) | Выше контраст выбранного |
| T8 | низкая | На ≥768 статистика — та же узкая колонка (см. D10) | [65](ui-audit/65-stats-monat-768-light-de-tall.png), [66](ui-audit/66-stats-jahr-1280-light-de-tall.png) | — |

### 3.6 Einstellungen
Скриншоты: [390](ui-audit/70-settings-390-light-de-tall.png) · [dark](ui-audit/71-settings-390-dark-de-tall.png) · [768](ui-audit/72-settings-768-light-de.png) · [1280](ui-audit/73-settings-1280-light-de.png) · [ru](ui-audit/74-settings-390-light-ru-tall.png) · [Konto](ui-audit/2c2-settings-konto-offline-390-light-de.png).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| E1 | средняя | Вкладка «Allgemein» — 2596 px (≈3 экрана): значения по умолчанию, праздники (список из 8 дат), язык, безопасность, уведомления в одной ленте | `einstellungen.tsx` (1412 строк) | Группировать/сворачивать; праздники — в деталь |
| E2 | средняя | Оранжевое предупреждение о минимальной зарплате — длинный абзац 12 px по контрасту «оранжевое на оранжевом» | [70](ui-audit/70-settings-390-light-de-tall.png) | Короче и выше контраст |
| E3 | низкая | Поле «Stundengrenze pro Monat» = «0» — непонятно, что 0 значит; рядом переключатель «automatisch» (по умолчанию off) | [70](ui-audit/70-settings-390-light-de-tall.png) | Пояснение «0 = aus» |
| E4 | низкая | Переключатели 36×20 px; список праздников — прокручиваемая область `max-h-40` без фокуса (axe `scrollable-region-focusable`) | `einstellungen.tsx:317` | Тап-зона ≥44; `tabIndex=0` у списка |
| E5 | низкая | Выбор языка — маленький `select` 93×40 px, в одном ряду с пояснением | [70](ui-audit/70-settings-390-light-de-tall.png) | Крупнее |

### 3.7 Dokumente
Скриншоты: [390](ui-audit/80-docs-390-light-de.png) · [dark](ui-audit/81-docs-390-dark-de.png) · [1280](ui-audit/82-docs-1280-light-de.png).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| K1 | средняя | В гостевом режиме страница почти пуста: «Für Cloud-Uploads bitte anmelden…», пустое состояние; поиск и фильтр показаны без данных | `dokumente.tsx`, [80](ui-audit/80-docs-390-light-de.png) | Скрывать фильтры в пустом состоянии, ведущая CTA |
| K2 | средняя | axe `button-name` (critical): в странице есть кнопка без текста/aria-label (селектор в Приложении A) | `dokumente.tsx` (кнопки `:390–490`) | Добавить `aria-label` |

### 3.8 Правовые страницы
Скриншоты: [Rechtliches](ui-audit/90-legal-rechtliches-390-light-de-tall.png) · [Datenschutz](ui-audit/92-legal-datenschutz-390-light-de-tall.png) · [KI-Hinweise](ui-audit/93-legal-kihinweise-390-light-de-tall.png) · [Datenschutz 1280](ui-audit/94-legal-datenschutz-1280-light-de.png) · [KI-Assistent](ui-audit/95-assistent-390-light-de-tall.png). Impressum — без скриншота (персональные данные).

| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| L1 | высокая | Страница «Datenschutz» показывает пользователям внутренний статус: «**Status vor dem öffentlichen Release** … Diese Seite ist noch keine endgültige rechtliche Datenschutzerklärung» и текст «Aufbewahrungs- und Löschfristen … müssen vor dem Release festgelegt werden». Для v1.0 это видимый черновик (юридический вопрос, не дизайн) | `src/routes/datenschutz.tsx:21`, [92](ui-audit/92-legal-datenschutz-390-light-de-tall.png) | Решение владельца до релиза: окончательный текст или оформление как «Entwurf» |
| L2 | низкая | «Rechtliches» — три ссылки подчёркнутым текстом в большой карточке; зоны тапа 24–40 px | [90](ui-audit/90-legal-rechtliches-390-light-de.png) | Список-строки 48 px |
| L3 | низкая | KI-Assistent — «Vorübergehend nicht verfügbar», но пункт остаётся в навигации по ссылкам и в настройках | `assistent.tsx` | Скрыть вход, пока выключен |

### 3.9 Навигация и сквозное
| № | Серьёзность | Проблема | Файл | Предложение |
|---|---|---|---|---|
| G1 | средняя | Нижняя панель — 5 пунктов, подписи 11–12 px; в simple-режиме остаётся 3 пункта — хорошо, но «Einstellungen» обрезается на 360 | `__root.tsx:186`, [2g](ui-audit/2g-dash-uimode-simple-390-light-de.png) | См. D11 |
| G2 | средняя | Основная кнопка (`--primary` ≈ `oklch(0.55 0.11 172)`, `#00866a`) с светлым текстом даёт контраст **4,43 : 1** (порог 4,5) на всех основных кнопках; на мелком тексте (12–14 px) это нарушение AA | `styles.css:94`, `button.tsx`; Приложение A | Затемнить `--primary` на 3–5 % яркости: вся серия кнопок исправится одной правкой |
| G3 | низкая | `highContrast` меняет ≈13 % пикселей экрана (измерено разницей кадров), но контраст основной кнопки тот же (axe — те же 4 узла) | [2e](ui-audit/2e-dash-highcontrast-390-light-de.png) | Для режима — отдельные более тёмные токены |
| G4 | низкая | Режим «Glove» (крупные зоны) увеличивает нижнюю панель и кнопки; плавающая кнопка там перекрывает больше контента | [2h](ui-audit/2h-dash-glove-390-light-de.png) | Проверить отступ под FAB в glove |

## 4. Доступность

### 4.1 axe-core 4.14.1 (по экранам)
Нарушения по экранам, дословно — Приложение A (правило, влияние, описание axe, число узлов, селекторы и `failureSummary`). Сводка по правилам:

| Правило | Влияние | Где | Что |
|---|---|---|---|
| `color-contrast` | serious | дашборд (все ширины/темы), онбординг, ShiftDialog, «выше границы» | 4,43 : 1 на основной кнопке (`#f6fefb` на `#00866a`); 3,95 : 1 красный на розовом (баннер); 4,28 : 1 `text-emerald-600` на тёмном; 3,5 : 1 в Lighthouse (зелёная сумма `#009966`) |
| `aria-progressbar-name` | serious | дашборд (цель «Neues Fahrrad» 70 %) | `div[aria-valuetext="70%"]` без имени (`GoalsCard.tsx:65`) |
| `label-content-name-mismatch` | serious | дашборд | `button[aria-label="Neues Fahrrad"]` — видимый текст не входит в имя (`GoalsCard.tsx:47`) |
| `nested-interactive` | serious | Jobs | карточка job с вложенной «Aktiv» (3 узла) |
| `aria-valid-attr-value` | critical | Статистика (вкладки) | `aria-controls` на несуществующий элемент |
| `button-name` | critical | Dokumente | кнопка без имени |
| `scrollable-region-focusable` | serious | Einstellungen | `.max-h-40` |
| `region` | moderate | онбординг | контент вне landmarks |

В диалогах (ShiftDialog, AbsenceDialog, JobDialog, настройка дашборда) отдельных нарушений, кроме контраста, не найдено; правовые страницы и «KI-Assistent» — 0 нарушений.

### 4.2 Зоны нажатия < 44×44 px
Полные списки по экранам — Приложение B. Сводка (390×844):
- **Дашборд:** «Dashboard anpassen» 36×36; «Start» 121×40; «Zahlung bearbeiten/löschen» 32×32; «Zahlung hinzufügen» 298×32; «Neues Sparziel» 324×32; «Vorheriger/Nächster Monat» 36×36; дни календаря **43×43** (31 кнопка; 1 px до порога).
- **Диалоги:** закрыть «×» 16×16 (AbsenceDialog, JobDialog, настройка дашборда); чипы job/Art (AbsenceDialog) 30 px высотой; цвета job 32×32; поля 36 px; вкладки 28 px; в настройке дашборда: «Nach oben/unten», «Anpinnen», «Ausblenden» 36×36, «Klein/Mittel/Groß» 44×28 / 48×28 / 43×28.
- **Статистика:** вкладки 117×28; «Heute» 58×32; чипы job 26 px; «Stunden/Verdienst» 68×24 / 73×24; кнопки экспорта 173×36.
- **Einstellungen:** вкладки 28 px; переключатели 36×20; кнопки экспорта/«Assistent starten» 36 px; `select` 40.
- **ShiftDialog:** целевых зон < 44 не найдено (кнопки 44–48 px) — лучшая форма в приложении.

### 4.3 Порядок фокуса и подписи на ключевых формах (Приложение C)
- **ShiftDialog:** порядок логичный сверху вниз (Datum → job → «Letzten Eintrag» → Art → Beginn → Ende → Schnelldauer → Pause → Pausenchips…); подписи у полей есть («Datum», «Beginn», «Ende», «Pause (Min.)», «Pause −15 Min.»). Нативные поля даты/времени дают по 4 остановки (сегменты) — норма.
- **AbsenceDialog:** при открытии фокус уже на первом чипе job; далее Art → «Von» → «Bis» → «Speichern» → «Close» — порядок логичен, кнопка закрытия последняя в цикле (так устроен Radix-диалог).
- **JobDialog:** при открытии фокус на вкладке «Basis», затем прокручиваемая область формы → Name → цвета → модель → «Beschäftigungsart» → «Branche» → «Stundenlohn» → «Löschen»/«Speichern» → «Close» — логично. Подписи полей есть. Внимание: в цикле «Löschen» стоит раньше «Speichern» (риск случайного удаления при Tab → Enter).
- Фокус-стиль виден на кнопках; не проверено на всех кастомных чипах.

### 4.4 Крупный текст и высокая контрастность
- `textSize: xl`: дашборд 5605 px высотой (+26 %); таймер налезает на «Start» (D9); подпись плитки «Ø STUNDENLOHN» налезает на иконку; ShiftDialog без переполнений (S9).
- `highContrast`: визуальный эффект есть, но не устраняет нарушений контраста основной кнопки (G3).
- `touchSize: glove`: нижняя панель и кнопки крупнее (G4).

## 5. Lighthouse (mobile, 13.7.0) и размер JS/CSS

Профиль Lighthouse по умолчанию: форм-фактор mobile, симулированный троттлинг (simulate). Хост — локальный сервер без сжатия и HTTP-кэша, поэтому «Total size» отражает необжатые байты; TBT/TTI чувствительны к машине сессии. Исходные отчёты в репозиторий не включены (JSON ≈ 0,8 МБ каждый); цифры — из запусков.

| Запуск | Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|---|
| Холодный старт (пустой профиль, виден онбординг; `/`) | **91** | **96** | **100** | **100** |
| Дашборд с демо-данными (тёплый кэш SW, `disableStorageReset`) | **85** | **92** | **100** | **100** |

Метрики (холодный старт): FCP 1,4 s · LCP 1,4 s · TBT 370 ms · CLS 0 · Speed Index 1,4 s · TTI 10,8 s · Total size 1 877 KiB · «Reduce unused JavaScript — Est savings of 832 KiB» · «Render-blocking requests — Est savings of 720 ms». Метрики (дашборд с данными): FCP 0,7 s · LCP 0,7 s · TBT 580 ms · CLS 0,001 · Speed Index 1,2 s · TTI 1,7 s · «Est savings of 805 KiB» неиспользованного JS (Total size 0 KiB — запросы шли из service worker).

Нарушения Accessibility в Lighthouse: `color-contrast` (4 узла), `aria-progressbar-name`, `label-content-name-mismatch` (совпадает с axe).

**PWA.** В Lighthouse 13.x категории PWA нет; проверено вручную: `manifest.webmanifest` (name «MiniJob Tracker», short_name «MiniJob», display `standalone`, start_url `/`, иконки 192 и 512 `any` + 512 `maskable`), service worker зарегистрирован и `activated`, `theme-color` `#0f766e`, `apple-touch-icon` есть. Офлайн-старт страницы без сети не проверял (SW кэширует `assets/*`, навигации — `NetworkFirst`, `navigateFallback: null` — при офлайн-запуске приложения «с нуля» страница может не открыться: гипотеза, на устройстве не проверено).

**Размер начального JS/CSS (первый заход, без SW, сжатие измерено gzip на файлах):** JS — **40 файлов, 1 682 KiB raw / 513 KiB gzip**; CSS — **1 файл, 105 KiB raw / 20 KiB gzip**; всего 44 запроса, 1 831 KiB raw. Самые большие: `jspdf.plugin.autotable` 419/135 KiB, `dist` (графики) 398/115 KiB, `index` 305/95 KiB, `skeleton` 208/54 KiB, `routes` 133/36 KiB. **Находка (средняя):** библиотека PDF (jsPDF + autotable ≈135 KiB gzip) и библиотека графиков загружаются при первом заходе на дашборд, хотя нужны только в Статистике/экспорте — кандидаты на динамический импорт.

## 6. Сводка

### 6.1 Быстрые правки (≤ 0,5 дня каждая, без смены структуры)

| № | Правка | Эффект | Проблемы | Объём |
|---|---|---|---|---|
| Q1 | Починить ширину JobDialog (вкладки `grid-cols-4`, `min-w-0`) + тест на горизонтальное переполнение | высокий | J1 | 0,5 д |
| Q2 | Перевести 29 ключей ru/tr/pl + тест паритета ключей | высокий | T1 | 0,5 д (перевод — внешний) |
| Q3 | Затемнить `--primary` до контраста ≥ 4,5; светлее `emerald-600` в тёмной теме; контраст красного баннера | средний | G2, D14, D8 (текст) | 0,25 д |
| Q4 | Подписи: «Einträge» → «pro Eintrag», «Noch offen» → точнее; убрать «+ +» в «Neues Objekt» | средний | D5, J4 | 0,25 д |
| Q5 | Отступ под FAB и/или компактный FAB; перекрытие на 360 | высокий | D1 (частично), G4 | 0,25 д |
| Q6 | `aria-label` у кнопки в «Dokumente», имя у `progressbar` цели, текст-в-имени у кнопки цели, `aria-controls` вкладок Статистики, `tabIndex` у списка праздников | средний | K2, 4.1 | 0,5 д |
| Q7 | Закрытие диалогов ≥44 px; порядок «Speichern» перед «Löschen» в JobDialog | средний | A2, J7, 4.3 | 0,5 д |
| Q8 | Динамический импорт jsPDF/autotable и графиков | средний | раздел 5 | 0,5 д |
| Q9 | Таймер при XL: перенос; подпись плитки без наложения | средний | D9 | 0,5 д |
| Q10 | Нижняя панель: подпись «Einstellungen» без обрезки на 360 | низкий | D11, G1 | 0,25 д |
| Q11 | Нативный текст Datenschutz: решение владельца (юридический текст) | высокий | L1 | вне разработки |

### 6.2 Крупные изменения

| № | Изменение | Что входит | Проблемы | Объём (оценка) |
|---|---|---|---|---|
| B1 | Новая структура дашборда | иерархия «сводка (лимит + заработок) → действие → детали»; сворачиваемые вторичные карточки; один вход «Eintrag»; адаптивные 2 колонки ≥768 | D1–D4, D6, D8, D10, D12 | 5–8 дней + макеты |
| B2 | Новая форма ввода записи | ShiftDialog: время сверху, отраслевые поля по контексту, один способ ввода паузы, широкий диалог ≥768, явный вход «Abwesenheit» | S1–S7, A1 | 4–6 дней |
| B3 | Навигация и «Einstellungen» | группировка настроек, «Dokumente»/«Jobs» без блоков уборки по умолчанию, меню экспорта | J3, E1, T2, K1 | 3–5 дней |
| B4 | Визуальная система | цвета (контраст, `highContrast`-токены), типографика (минимум 14 px для текста), отступы/тап-зоны ≥44 px, иконки календаря, единый чип/кнопка | D7, G2, G3, 4.2 | 5–8 дней |
| B5 | Календарь | упрощённые ячейки (точка вместо иконки), детали дня, легенда | D7 | 2–3 дня |
| B6 | Мастер онбординга | сокращение шагов, равноценные «Google/без регистрации» | O1–O3 | 2–3 дня |

Оценки — порядок величины для планирования, не обязательство.

### 6.3 Топ-10 проблем по влиянию на пользователя

1. **J1 — JobDialog шире экрана на 360/390:** обрезаны вкладки и «Speichern» в ключевом диалоге настройки job.
2. **D1 — лимит на первом экране виден наполовину / не виден и закрыт FAB** (главная ценность приложения).
3. **D2 — «Verdienst» и «Minijob-Grenze» считаются по-разному без пояснения; план выше 603 € не вызывает предупреждения.**
4. **T1 — 29 строк Статистики по-немецки в ru/tr/pl** (кнопки экспорта, «Heute», «Aufteilung»…).
5. **S1/S2 — ShiftDialog: 1808 px, нижняя панель 150 px, поля уборки у всех.**
6. **G2 — контраст основной кнопки 4,43 : 1 (и красного 3,95 : 1) на всём приложении.**
7. **L1 — страница «Datenschutz» со статусом «vor dem öffentlichen Release» у пользователей v1.0.**
8. **D9 — крупный текст: таймер налезает на «Start».**
9. **D3/D4 — три входа «Eintrag», дубль лимита; 11 блоков, 5,3 экрана, «Zahltag» 901 px.**
10. **J3/J5 — Jobs: три пустых карточки уборки выше списка job; вложенные интерактивные элементы.**

## 7. Предлагаемый порядок работ (для плана и макетов)
1. До релиза v1.0 (решения владельца, не UI): L1; при желании — Q1, Q2 как исправления дефектов (J1, T1 — это дефекты вёрстки/перевода, не редизайн). **Решение за тимлидом** (D-20: UI — после выпуска).
2. v1.1–v1.2: быстрые правки Q3–Q10 одной серией.
3. v1.2: макеты B1 (дашборд) и B2 (форма записи), затем B4 (визуальная система) — иначе придётся переделывать.

## 8. Что уже хорошо и менять не нужно
- Единый визуальный язык: скругления, карточки, зелёный акцент; тёмная тема целостна и без «провалов» (скриншоты 22, 31, 63, 71).
- ShiftDialog: зоны нажатия 44–48 px, подписи полей и порядок Tab корректны, быстрые чипы длительности/паузы, предпросмотр «Dauer/Verdienst» для отсутствий.
- Текст ошибок/статусов по лимиту на немецком чёткий и юридически осторожный; три уровня (баннер, «Heute wichtig», плитки) — содержательно правильные, лишь избыточные.
- Simple-режим: нижняя панель из 3 пунктов и укороченный дашборд (2914 px против 4456) — удачный механизм упрощения, его стоит сделать заметнее.
- Календарь: цветовая логика видов дня (Arbeit/Krank/Urlaub/Feiertag) читается, праздники подставляются автоматически.
- Правовые и KI-страницы: 0 нарушений axe, читаемая типографика; «Zurück» и ссылки на соседние разделы.
- Производительность: FCP/LCP 0,7–1,4 s, CLS ≈ 0, Best Practices 100, SEO 100; manifest/SW/иконки на месте.
- Тёмная/светлая темы, 5 языков, режимы текста/касания (textSize, touchSize, highContrast) — редкий для минижоба набор доступности.

## Приложение A. axe-core 4.14.1 — нарушения по экранам (дословно)

Формат: экран → правило (`id`), влияние, `help`, число узлов; затем первые селекторы и `failureSummary` (до 220 символов, как отдаёт axe). Экраны без нарушений в списке не повторяются. Страница Impressum (`91-legal-impressum-390-light-de`) — нарушений нет; скриншот не включён.


### `10-onboarding-390-light-de` (390 px, light, de) — 2 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `.p-5 > a` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-8.px-3.shadow` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-10` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `footer > .py-2.shadow.hover\:bg-primary\/90` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
- **region** · moderate · All page content should be contained by landmarks · узлов: 3
  - `.space-y-3 > div` — Fix any of the following:   Some page content is not contained by landmarks
  - `.space-y-3 > .font-semibold` — Fix any of the following:   Some page content is not contained by landmarks
  - `.leading-snug` — Fix any of the following:   Some page content is not contained by landmarks

### `20-dash-empty-390-light-de` (390 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 3
  - `.h-8.shadow.hover\:bg-primary\/90` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-10` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1

### `21-dash-rich-390-light-de` (390 px, light, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `22-dash-rich-390-dark-de` (390 px, dark, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 4.28 (foreground color: #009966, background color: #182625, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `23-dash-rich-360-light-de` (360 px, light, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `24-dash-rich-768-light-de` (768 px, light, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `25-dash-rich-1280-light-de` (1280 px, light, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `2b-dash-overlimit-390-light-de` (390 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 7
  - `.space-y-1\.5 > .font-medium` — Fix any of the following:   Element has insufficient color contrast of 3.95 (foreground color: #d73337, background color: #f3e8e4, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.leading-relaxed.opacity-90.text-xs` — Fix any of the following:   Element has insufficient color contrast of 3.54 (foreground color: #da4549, background color: #f3e8e4, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.opacity-80.leading-relaxed.text-xs` — Fix any of the following:   Element has insufficient color contrast of 3.11 (foreground color: #dd585a, background color: #f3e8e4, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.shadow.hover\:bg-primary\/90.h-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-destructive.leading-relaxed.text-xs` — Fix any of the following:   Element has insufficient color contrast of 4.42 (foreground color: #d73337, background color: #fdf5f5, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### `2d-dash-textsize-xl-390-light-de` (390 px, light, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 13.1pt (17.5px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 13.1pt (17.5px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `2e-dash-highcontrast-390-light-de` (390 px, light, de) — 3 правил(а)

- **aria-progressbar-name** · serious · ARIA progressbar nodes must have an accessible name · узлов: 1
  - `div[aria-valuetext="70%"]` — Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #fafafa, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.h-14` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
- **label-content-name-mismatch** · serious · Elements must have their visible text as part of their accessible name · узлов: 1
  - `button[aria-label="Neues Fahrrad"]` — Fix any of the following:   Text inside the element is not included in the accessible name

### `2i-dash-customizer-390-light-de` (390 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.flex-wrap.gap-2.flex > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### `30-shift-390-light-de` (390 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `.shadow.hover\:bg-primary\/90.h-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `button[data-testid="entry-save"]` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1

### `34-shift-1280-light-de` (1280 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `.shadow.hover\:bg-primary\/90.h-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `button[data-testid="entry-save"]` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1

### `40-absence-390-light-de` (390 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 4
  - `section[aria-labelledby="today-important-title"] > .shadow.hover\:bg-primary\/90.text-primary-foreground` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.px-8` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.text-emerald-600` — Fix any of the following:   Element has insufficient color contrast of 3.5 (foreground color: #009966, background color: #f8fbf9, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
  - `button[data-testid="absence-save"]` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1

### `50-jobs-390-light-de` (390 px, light, de) — 2 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 2
  - `.bg-primary` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.rounded-full` — Fix any of the following:   Element has insufficient color contrast of 3.21 (foreground color: #f6fefb, background color: #319e87, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- **nested-interactive** · serious · Interactive controls must not be nested · узлов: 3
  - `.gap-3.text-left.rounded-2xl:nth-child(1)` — Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.
  - `.gap-3.text-left.rounded-2xl:nth-child(2)` — Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.
  - `.gap-3.text-left.rounded-2xl:nth-child(3)` — Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.

### `54-jobs-1280-light-de` (1280 px, light, de) — 2 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 2
  - `.bg-primary` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.rounded-full` — Fix any of the following:   Element has insufficient color contrast of 3.21 (foreground color: #f6fefb, background color: #319e87, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- **nested-interactive** · serious · Interactive controls must not be nested · узлов: 3
  - `.gap-3.text-left.rounded-2xl:nth-child(1)` — Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.
  - `.gap-3.text-left.rounded-2xl:nth-child(2)` — Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.
  - `.gap-3.text-left.rounded-2xl:nth-child(3)` — Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.

### `55-jobdialog-390-light-de` (390 px, light, de) — 1 правил(а)

- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 3
  - `#radix-_r_9_-content-jobs > .bg-primary.text-primary-foreground.shadow` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1
  - `.bg-primary-foreground\/20` — Fix any of the following:   Element has insufficient color contrast of 3.21 (foreground color: #f6fefb, background color: #319e87, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
  - `button[data-testid="job-save"]` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1

### `60-stats-woche-390-light-de` (390 px, light, de) — 2 правил(а)

- **aria-valid-attr-value** · critical · ARIA attributes must conform to valid values · узлов: 1
  - `#radix-_r_0_-trigger-woche` — Fix all of the following:   Invalid ARIA attribute value: aria-controls="radix-_r_0_-content-woche"
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 1
  - `.bg-primary` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### `61-stats-monat-390-light-de` (390 px, light, de) — 2 правил(а)

- **aria-valid-attr-value** · critical · ARIA attributes must conform to valid values · узлов: 1
  - `#radix-_r_0_-trigger-monat` — Fix all of the following:   Invalid ARIA attribute value: aria-controls="radix-_r_0_-content-monat"
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 1
  - `.px-2\.5.text-primary-foreground.bg-primary` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### `62-stats-jahr-390-light-de` (390 px, light, de) — 2 правил(а)

- **aria-valid-attr-value** · critical · ARIA attributes must conform to valid values · узлов: 1
  - `#radix-_r_0_-trigger-jahr` — Fix all of the following:   Invalid ARIA attribute value: aria-controls="radix-_r_0_-content-jahr"
- **color-contrast** · serious · Elements must meet minimum color contrast ratio thresholds · узлов: 1
  - `.px-2\.5.text-primary-foreground.bg-primary` — Fix any of the following:   Element has insufficient color contrast of 4.43 (foreground color: #f6fefb, background color: #00866a, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### `70-settings-390-light-de` (390 px, light, de) — 1 правил(а)

- **scrollable-region-focusable** · serious · Scrollable region must have keyboard access · узлов: 1
  - `.max-h-40` — Fix any of the following:   Element should have focusable content   Element should be focusable

### `71-settings-390-dark-de` (390 px, dark, de) — 1 правил(а)

- **scrollable-region-focusable** · serious · Scrollable region must have keyboard access · узлов: 1
  - `.max-h-40` — Fix any of the following:   Element should have focusable content   Element should be focusable

### `80-docs-390-light-de` (390 px, light, de) — 1 правил(а)

- **button-name** · critical · Buttons must have discernible text · узлов: 1
  - `button` — Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty

### `90-legal-rechtliches-390-light-de` — нарушений нет


### `91-legal-impressum-390-light-de` — нарушений нет


### `92-legal-datenschutz-390-light-de` — нарушений нет


### `93-legal-kihinweise-390-light-de` — нарушений нет


### `95-assistent-390-light-de` — нарушений нет


## Приложение B. Зоны нажатия < 44×44 px (390 px, если не указано иное)

Элементы с шириной или высотой < 44 px (w×h, px). Дубликаты (одинаковые имя и размер) свёрнуты.


### `10-onboarding-390-light-de` — 37 элементов

- button «Dashboard anpassen» — 36×36
- a «Job anlegen» — 111×36
- button «Start» — 121×40
- button «Neues Sparziel» — 324×32
- button «Vorheriger Monat» — 36×36
- button «Nächster Monat» — 36×36
- button «1» — 43×43
- button «2» — 43×43
- button «3» — 43×43
- button «4» — 43×43
- button «5» — 43×43
- button «6» — 43×43
- button «7» — 43×43
- button «8» — 43×43
- button «9» — 43×43
- button «10» — 43×43
- button «11» — 43×43
- button «12» — 43×43
- button «13» — 43×43
- button «14» — 43×43
- button «15» — 43×43
- button «16» — 43×43
- button «17» — 43×43
- button «18» — 43×43
- button «19» — 43×43
- button «20» — 43×43
- button «21» — 43×43
- button «22» — 43×43
- button «23» — 43×43
- button «24» — 43×43
- button «25 1. Weihnachtstag» — 43×43
- button «26 2. Weihnachtstag» — 43×43
- button «27» — 43×43
- button «28» — 43×43
- button «29» — 43×43
- button «30» — 43×43
- button «31» — 43×43

### `20-dash-empty-390-light-de` — 36 элементов

- button «Dashboard anpassen» — 36×36
- button «Start» — 121×40
- button «Neues Sparziel» — 324×32
- button «Vorheriger Monat» — 36×36
- button «Nächster Monat» — 36×36
- button «1» — 43×43
- button «2» — 43×43
- button «3» — 43×43
- button «4» — 43×43
- button «5» — 43×43
- button «6» — 43×43
- button «7» — 43×43
- button «8» — 43×43
- button «9» — 43×43
- button «10» — 43×43
- button «11» — 43×43
- button «12» — 43×43
- button «13» — 43×43
- button «14» — 43×43
- button «15» — 43×43
- button «16» — 43×43
- button «17» — 43×43
- button «18» — 43×43
- button «19» — 43×43
- button «20» — 43×43
- button «21» — 43×43
- button «22» — 43×43
- button «23» — 43×43
- button «24» — 43×43
- button «25 1. Weihnachtstag» — 43×43
- button «26 2. Weihnachtstag» — 43×43
- button «27» — 43×43
- button «28» — 43×43
- button «29» — 43×43
- button «30» — 43×43
- button «31» — 43×43

### `21-dash-rich-390-light-de` — 39 элементов

- button «Dashboard anpassen» — 36×36
- button «Start» — 121×40
- button «Zahlung bearbeiten» — 32×32
- button «Zahlung löschen» — 32×32
- button «Zahlung hinzufügen» — 298×32
- button «Neues Sparziel» — 324×32
- button «Vorheriger Monat» — 36×36
- button «Nächster Monat» — 36×36
- button «1 10,0 h» — 43×43
- button «2 12,3 h» — 43×43
- button «3 6,0 h» — 43×43
- button «4» — 43×43
- button «5» — 43×43
- button «6» — 43×43
- button «7» — 43×43
- button «8» — 43×43
- button «9» — 43×43
- button «10» — 43×43
- button «11» — 43×43
- button «12» — 43×43
- button «13» — 43×43
- button «14» — 43×43
- button «15» — 43×43
- button «16» — 43×43
- button «17» — 43×43
- button «18» — 43×43
- button «19» — 43×43
- button «20» — 43×43
- button «21 5,6 h» — 43×43
- button «22» — 43×43
- button «23» — 43×43
- button «24» — 43×43
- button «25 1. Weihnachtstag» — 43×43
- button «26 2. Weihnachtstag» — 43×43
- button «27» — 43×43
- button «28» — 43×43
- button «29» — 43×43
- button «30» — 43×43
- button «31» — 43×43

### `23-dash-rich-360-light-de` — 39 элементов

- button «Dashboard anpassen» — 36×36
- button «Start» — 121×40
- button «Zahlung bearbeiten» — 32×32
- button «Zahlung löschen» — 32×32
- button «Zahlung hinzufügen» — 268×32
- button «Neues Sparziel» — 294×32
- button «Vorheriger Monat» — 36×36
- button «Nächster Monat» — 36×36
- button «1 10,0 h» — 39×39
- button «2 12,3 h» — 39×39
- button «3 6,0 h» — 39×39
- button «4» — 39×39
- button «5» — 39×39
- button «6» — 39×39
- button «7» — 39×39
- button «8» — 39×39
- button «9» — 39×39
- button «10» — 39×39
- button «11» — 39×39
- button «12» — 39×39
- button «13» — 39×39
- button «14» — 39×39
- button «15» — 39×39
- button «16» — 39×39
- button «17» — 39×39
- button «18» — 39×39
- button «19» — 39×39
- button «20» — 39×39
- button «21 5,6 h» — 39×39
- button «22» — 39×39
- button «23» — 39×39
- button «24» — 39×39
- button «25 1. Weihnachtstag» — 39×39
- button «26 2. Weihnachtstag» — 39×39
- button «27» — 39×39
- button «28» — 39×39
- button «29» — 39×39
- button «30» — 39×39
- button «31» — 39×39

### `2d-dash-textsize-xl-390-light-de` — 35 элементов

- button «Zahlung bearbeiten» — 40×40
- button «Zahlung löschen» — 40×40
- button «Zahlung hinzufügen» — 276×40
- button «Neues Sparziel» — 308×40
- button «1 10,0 h» — 40×41
- button «2 12,3 h» — 40×41
- button «3 6,0 h» — 40×41
- button «4» — 40×40
- button «5» — 40×40
- button «6» — 40×40
- button «7» — 40×40
- button «8» — 40×40
- button «9» — 40×40
- button «10» — 40×40
- button «11» — 40×40
- button «12» — 40×40
- button «13» — 40×40
- button «14» — 40×40
- button «15» — 40×40
- button «16» — 40×40
- button «17» — 40×40
- button «18» — 40×40
- button «19» — 40×40
- button «20» — 40×40
- button «21 5,6 h» — 40×41
- button «22» — 40×40
- button «23» — 40×40
- button «24» — 40×40
- button «25 1. Weihnachtstag» — 40×40
- button «26 2. Weihnachtstag» — 40×40
- button «27» — 40×40
- button «28» — 40×40
- button «29» — 40×40
- button «30» — 40×40
- button «31» — 40×40

### `2i-dash-customizer-390-light-de` — 13 элементов

- button «Arbeiten» — 72×32
- button «Statistik» — 74×32
- button «Kompakt» — 75×32
- button «Nach oben» — 36×36
- button «Nach unten» — 36×36
- button «Anpinnen» — 36×36
- button «Ausblenden» — 36×36
- button «Klein» — 44×28
- button «Mittel» — 48×28
- button «Groß» — 43×28
- button «Zurücksetzen» — 167×36
- button «Fertig» — 165×36
- button «Close» — 16×16

### `30-shift-390-light-de` — 0 элементов


### `32-shift-360-light-de` — 0 элементов


### `37-shift-textsize-xl-390-light-de` — 0 элементов


### `40-absence-390-light-de` — 9 элементов

- button «Café Nord» — 100×30
- button «Nachhilfe» — 98×30
- button «Urlaub» — 167×30
- button «Krank» — 167×30
- button «Frei» — 167×30
- button «Sonstige» — 167×30
- input[date] «2026-12-03» — 165×36
- button «Speichern» — 340×36
- button «Close» — 16×16

### `50-jobs-390-light-de` — 7 элементов

- button «+ Neues Objekt» — 324×32
- button «Neue Leistungsart» — 324×32
- button «Neue Tätigkeit» — 324×32
- button[tab] «Jobs» — 175×28
- button[tab] «Kunden & Projekte» — 175×28
- span[button] «Aktiv» — 45×26
- button «Job hinzufügen Premium» — 358×36

### `55-jobdialog-390-light-de` — 22 элементов

- button[tab] «Basis» — 92×28
- button[tab] «Kontakt» — 92×28
- button[tab] «Zuschläge» — 93×28
- button[tab] «Lohn» — 92×28
- input[text] «Café Nord» — 378×36
- button «Farbe #0d9488» — 32×32
- button «Farbe #2563eb» — 32×32
- button «Farbe #16a34a» — 32×32
- button «Farbe #ea580c» — 32×32
- button «Farbe #dc2626» — 32×32
- button «Farbe #7c3aed» — 32×32
- button «Farbe #db2777» — 32×32
- button «Farbe #0891b2» — 32×32
- button «Flexibler Zeitplan» — 378×38
- button «Fester Arbeitsplan» — 378×38
- button «Selbstständig» — 378×38
- select «Minijob Hauptbeschäftigung (sozialversic» — 378×40
- select «Keine branchenspezifische Zuordnung Gebä» — 352×40
- input[number] «13.9» — 378×36
- button «Löschen» — 378×36
- button «Speichern» — 378×36
- button «Close» — 16×16

### `60-stats-woche-390-light-de` — 12 элементов

- button[tab] «Woche» — 117×28
- button[tab] «Monat» — 117×28
- button[tab] «Jahr» — 117×28
- button «Vorherige Periode» — 36×36
- button «Nächste Periode» — 36×36
- button «Heute» — 58×32
- button «Alle Jobs» — 76×26
- button «Café Nord» — 96×26
- button «Lager Süd – Kommissionierung (Wochenend-» — 358×42
- button «Nachhilfe» — 94×26
- button «Stunden» — 68×24
- button «Verdienst» — 73×24

### `61-stats-monat-390-light-de` — 16 элементов

- button[tab] «Woche» — 117×28
- button[tab] «Monat» — 117×28
- button[tab] «Jahr» — 117×28
- button «Vorherige Periode» — 36×36
- button «Nächste Periode» — 36×36
- button «Heute» — 58×32
- button «Alle Jobs» — 76×26
- button «Café Nord» — 96×26
- button «Lager Süd – Kommissionierung (Wochenend-» — 358×42
- button «Nachhilfe» — 94×26
- button «Stunden» — 68×24
- button «Verdienst» — 73×24
- button «Einträge Excel» — 173×36
- button «Einträge PDF» — 173×36
- button «Leistungsnachweis (PDF)» — 173×36
- button «Arbeitsnachweis (PDF)» — 173×36

### `62-stats-jahr-390-light-de` — 16 элементов

- button[tab] «Woche» — 117×28
- button[tab] «Monat» — 117×28
- button[tab] «Jahr» — 117×28
- button «Vorherige Periode» — 36×36
- button «Nächste Periode» — 36×36
- button «Heute» — 58×32
- button «Alle Jobs» — 76×26
- button «Café Nord» — 96×26
- button «Lager Süd – Kommissionierung (Wochenend-» — 358×42
- button «Nachhilfe» — 94×26
- button «Stunden» — 68×24
- button «Verdienst» — 73×24
- button «Einträge Excel» — 173×36
- button «Einträge PDF» — 173×36
- button «Jahresbericht Excel» — 173×36
- button «Jahresbericht PDF» — 173×36

### `70-settings-390-light-de` — 18 элементов

- button[tab] «Allgemein» — 89×28
- button[tab] «Design» — 87×28
- button[tab] «Lohn» — 87×28
- button[tab] «Konto» — 87×28
- input[text] «z. B. Max Mustermann» — 324×36
- input[number] «13.9» — 324×36
- button[switch] «on» — 36×20
- input[number] «0» — 324×36
- select «Deutschland Österreich Schweiz» — 324×40
- select «Baden-Württemberg Bayern Berlin Brandenb» — 324×40
- select «Sprache» — 93×40
- button[switch] «PIN-Schutz» — 36×20
- button[switch] «Geräte-Entsperrung / Passkey» — 36×20
- button[switch] «Push-Nachrichten» — 36×20
- button «CSV export» — 156×36
- button «Excel export» — 156×36
- button «Exportieren» — 156×36
- button «Assistent starten» — 148×36

### `80-docs-390-light-de` — 2 элементов

- input[text] «Suchen» — 358×36
- button[combobox] «Alle Kategorien» — 358×36

### `90-legal-rechtliches-390-light-de` — 0 элементов


### `91-legal-impressum-390-light-de` — 5 элементов

- a «jurivollmer84@gmail.com» — 162×19
- a «@Juri_Vollmer» — 93×19
- a «Datenschutz» — 84×20
- a «KI-Hinweise» — 76×20
- a «Einstellungen» — 88×20

### `92-legal-datenschutz-390-light-de` — 3 элементов

- a «Impressum» — 71×20
- a «KI-Hinweise» — 76×20
- a «Einstellungen» — 88×20

### `93-legal-kihinweise-390-light-de` — 3 элементов

- a «Impressum» — 71×20
- a «Datenschutz» — 84×20
- a «Einstellungen» — 88×20

### `95-assistent-390-light-de` — 2 элементов

- a «Zur Übersicht» — 88×40
- a «KI-Hinweise» — 76×40

## Приложение C. Порядок фокуса (Tab) на ключевых формах

Последовательность элементов, получавших фокус при нажатии Tab (после автофокуса диалога); `@y` — вертикальная позиция в окне.


### `30-shift-390-light-de`

0. input[date] "Datum" @y65
1. input[date] "Datum" @y65
2. input[date] "Datum" @y65
3. input[date] "Datum" @y65
4. button[button] "Café Nord" @y132
5. button[button] "Lager Süd – Kommissionierung (Wochenend-" @y184
6. button[button] "Nachhilfe" @y236
7. button[button] "Letzten Eintrag übernehmen" @y292
8. button[button] "Arbeit" @y384
9. button[button] "Urlaub" @y384
10. button[button] "Krank" @y436
11. button[button] "Feiertag" @y436
12. button[button] "Frei" @y488
13. button[button] "Sonstige" @y488
14. input[time] "Beginn" @y366
15. input[time] "Beginn" @y366
16. input[time] "Beginn" @y366
17. input[time] "Beginn" @y366
18. input[time] "Ende" @y366
19. input[time] "Ende" @y366
20. input[time] "Ende" @y366
21. input[time] "Ende" @y366
22. button[button] "2 Std." @y447
23. button[button] "4 Std." @y447
24. button[button] "6 Std." @y447
25. button[button] "8 Std." @y447
26. button[button] "10 Std." @y497
27. button[button] "Pause −15 Min." @y558
28. input[number] "Pause (Min.)" @y366
29. button[button] "Pause +15 Min." @y366
30. button[button] "Keine" @y427
31. button[button] "15 Min." @y427
32. button[button] "30 Min." @y427
33. button[button] "45 Min." @y427
34. button[button] "60 Min." @y477

### `40-absence-390-light-de`

0. button[button] "Lager Süd – Kommissionierung (Wochenend-" @y303
1. button[button] "Nachhilfe" @y357
2. button[button] "Urlaub" @y425
3. button[button] "Krank" @y425
4. button[button] "Frei" @y461
5. button[button] "Sonstige" @y461
6. input[date] "Von" @y529
7. input[date] "Von" @y529
8. input[date] "Von" @y529
9. input[date] "Von" @y529
10. input[date] "Bis" @y529
11. input[date] "Bis" @y529
12. input[date] "Bis" @y529
13. input[date] "Bis" @y529
14. button[submit] "Speichern" @y637
15. button[button] "Close" @y155
16. button[button] "Café Nord" @y265
17. button[button] "Lager Süd – Kommissionierung (Wochenend-" @y303
18. button[button] "Nachhilfe" @y357
19. button[button] "Urlaub" @y425
20. button[button] "Krank" @y425
21. button[button] "Frei" @y461
22. button[button] "Sonstige" @y461
23. input[date] "Von" @y529
24. input[date] "Von" @y529

### `55-jobdialog-390-light-de`

0. div "Name Farbe Arbeitsmodell Flexibler Zeitp" @y162
1. input[text] "Name" @y184
2. button[button] "Farbe #0d9488" @y258
3. button[button] "Farbe #2563eb" @y258
4. button[button] "Farbe #16a34a" @y258
5. button[button] "Farbe #ea580c" @y258
6. button[button] "Farbe #dc2626" @y258
7. button[button] "Farbe #7c3aed" @y258
8. button[button] "Farbe #db2777" @y258
9. button[button] "Farbe #0891b2" @y258
10. button[button] "Flexibler Zeitplan" @y328
11. button[button] "Fester Arbeitsplan" @y374
12. button[button] "Selbstständig" @y420
13. select[select-one] "Beschäftigungsart" @y496
14. select[select-one] "Branche Keine branchenspezifische Zuordn" @y615
15. input[number] "Stundenlohn (€)" @y706
16. button[submit] "Löschen" @y733
17. button[submit] "Speichern" @y689
18. button[button] "Close" @y68
19. button[button] "Basis" @y114
20. div "Name Farbe Arbeitsmodell Flexibler Zeitp" @y162
21. input[text] "Name" @y184
22. button[button] "Farbe #0d9488" @y258
23. button[button] "Farbe #2563eb" @y258
24. button[button] "Farbe #16a34a" @y258
