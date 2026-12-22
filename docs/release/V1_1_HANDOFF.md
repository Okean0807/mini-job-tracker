# v1.1 Cloud Sync (E2E + Art. 9 DSGVO) — Журнал передачи дел (Handoff)

Дата: 2026-12-14  
Активная ветка: `claude/mjc-t46-cloud-v11-enable` (PR в `main` **не открыт**, `merge`/`deploy` **не выполнялись**).  
Инвариант `cloud-cas.ts`: файл `src/lib/minijob/cloud-cas.ts` **не изменялся** на всём протяжении цепочки (`sha256`: `eac8a1c745271e633fd9888b8ca97e15a75befc37e7014f1a22f6dd275e8c681`).

---

## 1. Цепочка коммитов v1.1

| Задача | Ветка | Коммит (SHA) | Содержание |
|---|---|---|---|
| **T-43** | `claude/mjc-t43-cloud-v11-prep` | `6a6dbf1` (поверх `506ddb9` T-20 и `ddf1f88` T-28) | Cherry-pick T-20 (`AccountGoneError`) и T-28 (`settlePendingWrite` / R6) на `main`; техспецификация `docs/security/V1_1_CLOUD_E2E_SPEC.md`. |
| **T-44** | `claude/mjc-t44-cloud-e2e-core` | `3ceb722` | Ядро E2E (Web Crypto `envelope.ts`), IndexedDB `key-store.ts` (non-extractable DEK + opt-in + TTL), узкий AST-allowlist `navigator.storage` и запрет секретов в Web Storage, удаление `dangerouslySetInnerHTML` из `chart.tsx`, security headers + CSP, черновик SQL в `supabase/pending/`. |
| **T-45** | `claude/mjc-t45-cloud-e2e-ui` | `6f3c879` | `".vercel"` в `eslint.config.js`, per-request CSP `nonce` в `src/lib/security/csp.ts` + `src/server.ts` (проверено на production-сборке), интеграция E2E и Art. 9 DSGVO в `cloud.ts`, словарь `cloud-e2e.ts` (5 языков), `CloudVaultControls.tsx` + `einstellungen.tsx`, интеграционные тесты `cloud.e2e.test.ts`. |
| **T-46a** | `claude/mjc-t46-cloud-v11-enable` | *(см. HEAD ветки `claude/mjc-t46-cloud-v11-enable`)* | Живой прогон SQL на изолированном PostgreSQL 17, перенос миграции в `supabase/migrations/` + пин SHA-256, синхронное обновление `DATENSCHUTZ.md` и `/datenschutz` под v1.1 (включая Art. 9, E2E и «Konto löschen»), включение `CLOUD_FEATURES_ENABLED = true` (при `SICK_PAY_ESTIMATE_ENABLED = false`, `VOICE_INPUT_ENABLED = false`), этот журнал передачи дел. |

---

## 2. Статус проверки SQL-миграции (`20261214000000_v11_cloud_consent_and_e2e_guard.sql`)

**Прогнано вживую на изолированном контейнере PostgreSQL 17 (`postgres:17-alpine`) в T-46a — все 7 сценариев + идемпотентность PASS:**
- Forward-миграция выполнена **дважды подряд** (идемпотентность подтверждена).
- `PASS 1`: `INSERT` в `public.backups` без согласия отклонён триггером `enforce_backups_consent()` с `SQLSTATE 42501` (`cloud-cas.ts` → `forbidden`).
- `PASS 2`: RPC `grant_cloud_consent('v1.1-art9-2026-12', <sha256>, 'de')` вернула `consent_epoch = 1`.
- `PASS 3`: `INSERT` plaintext `{ "shifts": [], "consent_epoch": 1 }` отклонён `CHECK`-ограничением `backups_payload_e2e_v1_check` с `SQLSTATE 23514`.
- `PASS 4`: `INSERT` конверта с `kdf.iter = 1000 < 600000` отклонён с `SQLSTATE 23514`.
- `PASS 5`: `INSERT` валидного E2E-конверта `v: 1` с `consent_epoch = 1` успешен.
- `PASS 6`: RPC `withdraw_cloud_consent()` атомарно увеличила `consent_epoch = 2` и удалила строку из `public.backups` (`backups_deleted = 1`, `COUNT = 0`).
- `PASS 7`: повторная запись от офлайн-устройства со старой эпохой `consent_epoch = 1` отклонена с `SQLSTATE 42501`.
- Rollback-скрипт (`supabase/pending/rollback/20261214000000_v11_cloud_consent_and_e2e_guard.rollback.sql`) выполнен **дважды подряд** без ошибок (идемпотентность подтверждена).
- Миграция перенесена в `supabase/migrations/20261214000000_v11_cloud_consent_and_e2e_guard.sql` (SHA-256 `5c43d2cdcafebd19afca2678ff86b83dc81f8e154605e4518e1bdca1ad28f180`) и запинена в `src/lib/security/supabase-migrations-guard.test.ts` (12 миграций).

---

## 3. Состояние флагов и проверок на T-46a

- `CLOUD_FEATURES_ENABLED = true`
- `SICK_PAY_ESTIMATE_ENABLED = false`
- `VOICE_INPUT_ENABLED = false`
- `AI_FEATURES_ENABLED` — без изменений (выключен)
- Автоматические проверки (выполнены на вершине `claude/mjc-t46-cloud-v11-enable`):
  - `npm test`: все 247 файлов зелёные, **`skipped = 0`** (3 теста по «Konto löschen» в `legal-readiness.test.ts` снова активны).
  - `npx tsc --noEmit`: 0 ошибок.
  - `npm run build` + `assert:xlsx-boundary` + `assert:pwa-precache`: PASS (66 precache entries).
  - `npm run lint`: ≤ 682 (при наличии `.vercel/`).
  - `supabase-migrations-guard.test.ts`, `legal-readiness.test.ts`, `xss-csp-guard.test.ts`, `dictionary-parity.test.ts`, `storage-no-direct-client-write.test.ts`: PASS.
  - Per-request CSP nonce проверен на собранном `.vercel/output/functions/__server.func/index.mjs`: все 3 `<script>` тега несут уникальный `nonce`, `'unsafe-inline'` в `script-src` отсутствует.

---

## 4. Открытые шаги для T-46b и релиза v1.1 (перед PR в `main`)

1. **Обновление `mjc-preview-runner` (отдельный PR в репозиторий раннера):**
   - Расширить allowlist шлюза на `/rest/v1/rpc/grant_cloud_consent` и `/rest/v1/rpc/withdraw_cloud_consent`.
   - В setup синтетических пользователей A и B вызывать `grant_cloud_consent`, в `casWrite` передавать валидный по схеме тестовый конверт `v: 1` (`consent_epoch: 1`, `kdf.iter >= 600000`, без plaintext-ключей).
   - Добавить сценарии **C9** (отказ `42501` / `forbidden` при отозванном согласии или устаревшем `consent_epoch`) и **C10** (отказ `23514` при попытке записать plaintext).
   - Подготовить **H4 (C6-L2)** — прогон реального `cloud.ts` (с тестовым E2E-сейфом) против Preview.
2. **Применение миграции на Preview и живой прогон C1–C10 + H4:**
   - Применить `20261214000000_v11_cloud_consent_and_e2e_guard.sql` на Preview-проекте Supabase (инвентаризация существующих строк `backups` перед `VALIDATE CONSTRAINT` — если 0 plaintext-строк, можно валидировать сразу).
   - Выполнить прогон `mjc-preview-runner` (C1–C10 + H4) на Preview и сохранить отчёт без реальных URL/ref/ключей.
3. **Ручная проверка перед релизом v1.1:**
   - Проверить Google OAuth scopes (минимальные: `openid email profile`) и redirect URL на Preview.
   - Проверить PWA и CSP в реальных браузерах: **Safari iOS PWA** (включая сценарий очистки IndexedDB → экран `locked` → разблокировка паролем и Recovery Key) и **Chrome Android PWA** (отсутствие блокировок CSP в консоли при гидрации).
   - Проверить отзыв согласия Art. 9 в один клик в `Einstellungen → Konto` (проверка удаления строки `backups` в активной БД и сохранения локальных данных) и «Konto löschen».
4. **Релизный PR в `main`:**
   - Открыть PR из `claude/mjc-t46-cloud-v11-enable` в `main` только после закрытия пп. 1–3 и явного одобрения владельца (помнить: push/merge в `main` автоматически применяет `supabase/migrations/` в Production через интеграцию Supabase GitHub).

---

## 5. Итоги T-46b / T-46c — живой Preview-прогон (2026-12-21)

Прогон выполнен строго в Supabase Preview `minijob-preview-test`; Production не затрагивалась. Секреты, реальные ref и URL в этот журнал не включены. PR в `main` основного репозитория не открывался.

- Runner `mjc-preview-runner`, `main` после мержа PR #5 (`fix/leak-scan-password-like`): `51456930f742ccb16753412ad80052c8b9276654`.
- **Part 1 (T-46b):** run #5, ID `50858635135`. Job `checks` — `H1 PASS`; job `run` — exit 0, leak-scan CLEAN, total 41, failed 0, **C1–C10 PASS** (включая C9 `42501` и C10 `23514`), cleanup чистый.
- Fingerprint после cleanup Part 1: 100% совпадение с baseline — `users_total=5`, `backups_total=2`, `other_users_fingerprint=217d69ba6800e203dfb8b257c321676b`, `other_backups_fingerprint=7612d91b1ca9dbfc3ff04bb3927751d7`. Свежие пользователи A/B для H4 созданы с 0 строк в `backups` и `user_cloud_consent`.
- **H4 (T-46c):** run #5, ID `50859724108`. В `checks`: `settlePendingWrite=true`, `AccountGoneError=true`, пометок `EXPECTED FAIL` нет. В `run`: **H4-1…H4-4 PASS (4/4)**, exit 0, leak-scan CLEAN, хэш бандла совпал.
- Финальная очистка: пользователи A/B удалены (B — сценарием H4-4); повторный fingerprint — 100% совпадение с baseline (счётчики и оба хэша как выше).
