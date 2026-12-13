# v1.1 Cloud Sync: E2E-шифрование и Art. 9 DSGVO — техническая спецификация

Статус: **черновик спецификации (T-43)** — реализация E2E/Art. 9 и миграции запланированы на T-44/T-45.  
В v1.0 и на текущей ветке `CLOUD_FEATURES_ENABLED = false`; `src/lib/minijob/cloud-cas.ts` не изменяется (SHA-256 `eac8a1c745271e633fd9888b8ca97e15a75befc37e7014f1a22f6dd275e8c681`).

---

## 0. Результаты технического аудита текущей базы

| Область | Текущее состояние (проверено в коде) | Вывод для v1.1 |
|---|---|---|
| `src/lib/minijob/cloud-cas.ts` | `casWrite` принимает `payload: unknown`, не инспектирует структуру. `classify`: `23505 → stale`, `23503 → account-gone`, `42501/401/403/PGRST301 → forbidden`, без кода → `ambiguous`, иной SQLSTATE → `error`. | Контракт CAS полностью совместим с JSON-конвертом `v: 1` и серверными проверками без единой правки `cloud-cas.ts`. |
| `src/lib/minijob/cloud.ts` | `payloadOf()` очищает device-auth; `fetchRemote()` проверяет `isValidPayload` и вызывает `settlePendingWrite` (T-28); `push()` обрабатывает `account-gone` → `AccountGoneError` (T-20) и `ambiguous` → `pendingWrite`. | Точки интеграции E2E: шифрование на выходе `payloadOf()` перед `casWrite`, расшифровка на входе `fetchRemote()` до `isValidPayload`/`workFingerprint`/`settlePendingWrite`. |
| `supabase/migrations/` | `public.backups(user_id uuid PK REFERENCES auth.users ON DELETE CASCADE, payload jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now())`. RLS: `USING/WITH CHECK ((select auth.uid()) = user_id)`. Все 11 миграций запинены в `supabase-migrations-guard.test.ts` (автодеплой на push в `main`). | Колонка `payload jsonb` принимает JSON-конверт `v: 1` без смены типа. Новые миграции сначала готовятся в `supabase/pending/`, тестируются на изолированной PG и переносятся в `supabase/migrations/` только на этапе релиза T-44/T-45. |
| `storage-no-direct-client-write.test.ts` | AST-сканер (`findStorageEscapes`) запрещает любое обращение `.storage` вне цепочки `.storage.from(<b>).<read/remove>(...)` по всему репозиторию. Сейчас `persist-storage.ts` обходит это через `Reflect.get(navigator, "storage")`. | `indexedDB` не затрагивает `.storage`; для `keyStore` и `navigator.storage.*` нужен узкий явный allowlist в тесте вместо `Reflect.get`-обходов. |
| CSP / заголовки / XSS | В репозитории **нет** `vercel.json` и **не настроены** заголовки `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`. В `src/` один `dangerouslySetInnerHTML`: `src/components/ui/chart.tsx:73` (`ChartStyle`, только статическая конфигурация тем). `eval`/`innerHTML` отсутствуют. | Перед включением E2E-облака (T-44/T-45) обязательно ввести строгий CSP + security headers и убрать `dangerouslySetInnerHTML` из `chart.tsx`. |

---

## 1. Криптография (Key Wrapping, только Web Crypto API)

Никаких сторонних криптобиблиотек — используется исключительно стандартный `crypto.subtle` + `crypto.getRandomValues`.

### 1.1 Иерархия ключей

1. **DEK (Data Encryption Key):**
   - Случайный симметричный ключ `AES-GCM` 256 бит (`crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])` только в момент создания/переобёртывания, затем повторно импортируется как `extractable: false` для хранения в `keyStore`).
   - Генерируется один раз при инициализации сейфа (`vault_id = crypto.randomUUID()`) и используется для шифрования `payload` бэкапа.
   - При каждом `push()` генерируется новый случайный **12-байтный (96-битный) IV** (`crypto.getRandomValues(new Uint8Array(12))`). Повторное использование `(DEK, IV)` исключено.
   - **AAD (Additional Authenticated Data):** каноническая UTF-8 строка:
     ```text
     mjt-backup-v1|user_id=<uuid>|vault_id=<uuid>|v=1|rev=<int>
     ```
     (связывает шифротекст с конкретным `user_id`, `vault_id`, версией формата `v` и монотонной ревизией `rev`, предотвращая подмену конверта между пользователями, сейфами и версиями).

2. **KEK из парольной фразы (`wrappedDek`):**
   - Парольная фраза шифрования: минимум **12 символов** (проверка на клиенте; запрещено совпадение с e-mail; без искусственного обрезания Unicode, нормализация NFKC).
   - Выработка KEK: `PBKDF2` с `HMAC-SHA256`, **≥ 600 000 итераций** (по умолчанию `600_000`, минимум при валидации конверта — `600_000`), случайная соль **16–32 байта** (рекомендуется 32B) → 256-битный ключ `AES-KW` (или `AES-256-GCM` с отдельным 12B IV и AAD `mjt-wrap-v1|user_id=<uuid>|vault_id=<uuid>|slot=passphrase`).
   - Результат: `wrappedDek` (зашифрованный DEK). Смена парольной фразы переобёртывает только DEK без перешифровки всей истории и без смены `vault_id`.

3. **Независимый Recovery Key (`wrappedDekRecovery`):**
   - Генерируется на клиенте при создании сейфа: **128–256 бит** энтропии (рекомендуется **256 бит** = 32 байта из `crypto.getRandomValues`).
   - Представление для пользователя: **Base32 (RFC 4648 без padding, Crockford/uppercase, группами по 4–5 символов)** с **контрольной суммой** (например, 16-битный префикс SHA-256 от сырых байтов, добавленный в конец перед Base32-кодированием — мгновенно ловит опечатки при вводе до вызова KDF).
   - Выработка Recovery KEK: `HKDF-SHA256` (с отдельной случайной солью 32B и `info = "mjt-recovery-wrap-v1"`) → 256-битный ключ `AES-256-GCM` (12B IV, AAD `mjt-wrap-v1|user_id=<uuid>|vault_id=<uuid>|slot=recovery`) → `wrappedDekRecovery`.
   - Позволяет полностью восстановить DEK и задать новую парольную фразу без потери данных.

### 1.2 Формат JSON-конверта (`v: 1`) и совместимость с `backups.payload`

Колонка `public.backups.payload` имеет тип `JSONB NOT NULL`. Конверт хранится непосредственно в `payload`:

```json
{
  "v": 1,
  "alg": "AES-256-GCM",
  "vault_id": "550e8400-e29b-41d4-a716-446655440000",
  "rev": 42,
  "consent_epoch": 1,
  "iv": "<base64, 12B>",
  "ct": "<base64, ciphertext + 16B GCM tag>",
  "kdf": {
    "alg": "PBKDF2-HMAC-SHA256",
    "iter": 600000,
    "salt": "<base64, 16-32B>"
  },
  "wrappedDek": {
    "alg": "AES-256-GCM",
    "iv": "<base64, 12B>",
    "ct": "<base64>"
  },
  "wrappedDekRecovery": {
    "alg": "AES-256-GCM",
    "kdf": "HKDF-SHA256",
    "salt": "<base64, 32B>",
    "iv": "<base64, 12B>",
    "ct": "<base64>"
  }
}
```

**Проверка совместимости без изменения `cloud-cas.ts`:**
- `casWrite` передаёт `payload` как непрозрачное значение `unknown` в `.insert({ user_id, payload, updated_at })` и `.update({ payload, updated_at }).eq("user_id", ...).eq("updated_at", ...)`.
- `payload` остаётся валидным JSON-объектом → полностью совместимо с `JSONB` и PostgREST.
- В `backups.payload` **нет** открытых полей `shifts`, `jobs`, `customers`, `payments`, `settings` (проверяется серверным CHECK-constraint / триггером, см. § 3.3).
- `settlePendingWrite` (T-28): `pendingWrite.fingerprint` вычисляется по расшифрованному `payloadOf(data)` (как и сейчас), а `fetchRemote()` расшифровывает `data.payload` до вызова `settlePendingWrite(remote)` — контракт `resolvePendingWrite` в `cloud-cas.ts` не меняется.

---

## 2. Хранение ключа и UX

### 2.1 Модуль `keyStore` (IndexedDB, opt-in, TTL) и `storage-no-direct-client-write`

- Выделенный модуль `src/lib/minijob/crypto/key-store.ts`:
  - Хранит **только** `CryptoKey` (DEK) с `extractable: false` (объект Web Crypto structured-clone в IndexedDB, база `mjt-keystore-v1`, store `keys`, ключ записи — `userId:vaultId`) + метаданные `{ expiresAt: number, lastActiveAt: number }`.
  - **По умолчанию выключено (opt-in):** без явного согласия пользователя («Auf diesem Gerät entsperrt bleiben») DEK живёт только в оперативной памяти вкладки и очищается при перезагрузке/выходе.
  - **TTL автоблокировки:** настраиваемый таймаут (например, 15 мин / 1 ч / 24 ч / 7 дн бездействия; по умолчанию при opt-in — 24 ч). При чтении ключа проверяется `Date.now() < expiresAt`; просроченная запись немедленно удаляется из IndexedDB, пользователь переводится на экран разблокировки.
  - Парольная фраза, KEK и Recovery Key **никогда** не сохраняются в `localStorage`, `sessionStorage` или IndexedDB.
  - При `SIGNED_OUT`, смене аккаунта (`switchLocalScope`), отзыве согласия Art. 9 или ручной блокировке («Tresor sperren») запись в IndexedDB и ссылка в памяти немедленно удаляются.
- **Совместимость с `storage-no-direct-client-write.test.ts`:**
  - `keyStore` использует `indexedDB` (не обращается к `.storage`), поэтому не конфликтует с `findStorageEscapes`.
  - Для легитимных обращений к Browser `StorageManager` (`navigator.storage.persist()` в `persist-storage.ts`, при необходимости `estimate()`) вместо обхода `Reflect.get(navigator, "storage")` добавляется **узкий AST-allowlist** в `storage-no-direct-client-write.test.ts`: разрешать `navigator.storage.persist()` / `navigator.storage.estimate()` только при явном receiver `navigator` и методах из белого списка, без ослабления проверок Supabase Storage.
  - Дополнительно в T-44 добавляется охранный тест: запрет сохранения `wrappedDek`/сырого DEK/passphrase в `localStorage`/`sessionStorage` и проверка, что `keyStore` принимает только `extractable === false`.

### 2.2 UX-сценарии

1. **Явное разделение паролей в UI:**
   - Вход в аккаунт (Google OAuth / Supabase Auth) и **пароль шифрования облачного сейфа (Verschlüsselungs-Passwort)** разведены на два отдельных шага с разными заголовками, иконками и пояснением: *«Dies ist nicht dein Google- oder Konto-Passwort. Nur du kennst es — wir können es nicht zurücksetzen.»*
   - Для поля пароля шифрования используется `autocomplete="new-password"` (при создании) / `autocomplete="current-password"` (при разблокировке) и отдельный `name="vault-passphrase"`, чтобы менеджеры паролей не перезаписывали учётные данные аккаунта.
2. **Флоу второго устройства:**
   - Пользователь входит в аккаунт → клиент видит существующий конверт `v: 1` в `backups` → синхронизация **приостановлена** (режим `locked`, никаких `push`/`applyRemote`) → UI запрашивает пароль шифрования (или Recovery Key) → KDF + unwrap DEK → расшифровка `remote.payload` → переход к стандартному `decideSync` (первое устройство / восстановление / конфликт).
3. **Утеря обоих секретов (парольная фраза + Recovery Key):**
   - Расшифровка невозможна (честное предупреждение до сброса).
   - Доступен явный деструктивный сценарий **«Cloud-Tresor zurücksetzen»** (с двойным подтверждением): удаляет старую зашифрованную строку `backups` на сервере (или перезаписывает новым `vault_id` после подтверждения), создаёт новый DEK + новую парольную фразу + новый Recovery Key и загружает **текущие локальные данные устройства**.
4. **Очистка IndexedDB на iOS PWA (Safari / WebKit ITP / 7-day eviction):**
   - Если iOS/WebKit очистил IndexedDB (или пользователь очистил данные сайта), локальный `CryptoKey` пропадает.
   - Приложение не считает это ошибкой и не ломает локальные данные: переходит в состояние `locked` с понятным сообщением (*«Bitte gib dein Verschlüsselungs-Passwort ein, um die Cloud-Synchronisierung fortzusetzen»*). После ввода пароля DEK заново разворачивается из `wrappedDek` и сохраняется в `keyStore` (если opt-in включён).

### 2.3 Защита от rollback и разрешение CAS-конфликтов

- **Монотонность ревизии (anti-rollback):**
  - Конверт несёт целочисленное поле `rev` (начинается с `1`, инкрементируется на `+1` при каждом успешном `push`, защищено через AAD — сервер не может незаметно изменить `rev` без нарушения GCM-тега).
  - Клиент хранит локально в `SyncMeta` (per-scope) пару `{ vaultId, lastKnownRev }`.
  - При `fetchRemote()`:
    - Если `remote.vault_id === meta.vaultId` и `remote.rev < meta.lastKnownRev` → **rollback detected**: автоматический `applyRemote` и `push` блокируются, выставляется явная ошибка безопасности с предложением проверить конфликт вручную.
    - Если `remote.vault_id !== meta.vaultId` (например, сейф был сброшен с другого устройства) → автоматический `applyRemote` блокируется, требуется явное подтверждение пользователя (ввод пароля нового сейфа + выбор локальных или облачных данных).
- **Разрешение CAS-конфликтов после расшифровки:**
  - При `CasStaleError` или `decideSync === "conflict"` клиент **сначала расшифровывает** `remote.payload` текущим DEK, затем вычисляет `workFingerprint` на расшифрованных `AppData` (локальной и облачной).
  - Если `workEqual === true` → тихий `quietRebaseline` (как в текущем `cloud.ts`).
  - Если `workEqual === false` → пользователю показывается диалог конфликта с реальными сводками (число смен, даты, суммы — уже расшифрованные), после чего `resolveConflict("local" | "cloud")` либо применяет расшифрованный `remote`, либо шифрует локальный `AppData` с `rev = Math.max(meta.lastKnownRev, remote.rev) + 1` и новым IV и пишет через `casWrite` с `observedToken = remote.token`.

---

## 3. Art. 9 DSGVO, отзыв и серверные инварианты (план для T-44/T-45)

Поскольку `AppData` содержит дни болезни (`kind: "sick"`), облачное хранение даже в зашифрованном виде требует явного согласия по **Art. 9 Abs. 2 lit. a DSGVO** (особые категории данных — данные о здоровье).

### 3.1 Машина состояний согласия и доказательство (Art. 7 Abs. 1 DSGVO)

```text
not_asked ──► declined
    │
    ▼
 granted ──► withdrawing ──► withdrawn
                  │
                  └────────► deletion_failed (retryable → withdrawing)
```

- **`not_asked`:** облачная синхронизация не запущена, сетевых записей в `backups` нет.
- **`declined`:** пользователь отказался; приложение работает полностью локально, повторный показ диалога только по явному действию пользователя в настройках.
- **`granted`:** пользователь явно согласился (отдельный чекбокс без предвыбора, не объединён с входом в аккаунт).
- **`withdrawing`:** запущена процедура отзыва (переходный статус, персистируется локально до подтверждения удаления, чтобы пережить перезагрузку вкладки).
- **`withdrawn`:** облачная копия удалена и подтверждена контрольным чтением; облачная синхронизация остановлена.
- **`deletion_failed`:** удаление на сервере не удалось (сеть/5xx); синхронизация остаётся заблокированной, UI показывает кнопку повтора удаления.

**Фиксация доказательства согласия (audit record):**
- Хранится в отдельной таблице `public.user_cloud_consent` (и кэшируется локально в `SyncMeta`):
  - `user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE`
  - `status text NOT NULL CHECK (status IN ('granted', 'withdrawn'))`
  - `consent_epoch integer NOT NULL DEFAULT 1 CHECK (consent_epoch >= 1)`
  - `policy_version text NOT NULL` (например, `"v1.1-art9-2026-12"`)
  - `policy_text_sha256 text NOT NULL` (SHA-256 точного текста согласия на языке пользователя)
  - `locale text NOT NULL` (`de` | `en` | `ru` | `tr` | `pl`)
  - `granted_at timestamptz` / `withdrawn_at timestamptz` / `updated_at timestamptz NOT NULL DEFAULT now()`
- Изменение статуса — только через RPC (`grant_cloud_consent`, `withdraw_cloud_consent`) или RLS-защищённые операции с серверным `now()`.

### 3.2 Строгий порядок отзыва согласия

1. **Блокировка и отмена локальной очереди:**
   - Перевести локальное состояние в `withdrawing` (до любых сетевых вызовов).
   - Вызвать `cancelPendingSync()` (сброс таймеров debounce, инкремент `syncEpoch`), очистить `pendingWrite`, отменить in-flight HTTP-запросы (`AbortController` для `fetchRemote`/`push`).
2. **Серверный отзыв и удаление:**
   - Увеличить `consent_epoch` и выставить `status = 'withdrawn'` в `user_cloud_consent` (через атомарную RPC `withdraw_cloud_consent()`), которая в той же транзакции выполняет `DELETE FROM public.backups WHERE user_id = auth.uid()`.
3. **Контрольное чтение (verification read):**
   - Выполнить `SELECT updated_at FROM public.backups WHERE user_id = auth.uid()` (`maybeSingle()`).
   - Успех (`withdrawn`) фиксируется **только** если сервер подтвердил отсутствие строки (`data === null`, без ошибки; либо HTTP 404/пустой массив).
   - Удалить DEK из `keyStore` (IndexedDB + память). Локальные данные на устройстве сохраняются.
   - При ошибке на шагах 2–3 → статус `deletion_failed`, синхронизация остаётся выключенной, доступен повтор шагов 2–3.

### 3.3 План двух аддитивных изменений в `supabase/` (без правки `cloud-cas.ts`)

Миграции **не применяются в T-43**. В T-44/T-45 они сначала создаются в `supabase/pending/` с rollback-скриптами и проверяются на изолированном PostgreSQL, затем переносятся в `supabase/migrations/` с обновлением `supabase-migrations-guard.test.ts`.

#### Изменение 1: `consent_epoch` — блокировка записи с офлайн-устройств после отзыва
- **Проблема:** устройство B было офлайн в момент, когда устройство A отозвало согласие (и, возможно, позже снова включило облако). Вернувшись онлайн, устройство B не должно записать старый бэкап поверх отозванного состояния.
- **Решение без правки `cloud-cas.ts`:**
  - Новая таблица `public.user_cloud_consent` (RLS: `auth.uid() = user_id`, `SELECT` для клиента, мутации через `SECURITY DEFINER` RPC `grant_cloud_consent` / `withdraw_cloud_consent` с `SET search_path = public, pg_temp` и проверкой `auth.uid()`).
  - На `public.backups` добавляется `BEFORE INSERT OR UPDATE` триггер `enforce_backups_consent()`:
    - Проверяет существование строки `user_cloud_consent` для `NEW.user_id` со `status = 'granted'`.
    - Проверяет, что `(NEW.payload->>'consent_epoch')::int = c.consent_epoch`.
    - При нарушении (согласие отозвано или устаревшая эпоха офлайн-устройства) триггер вызывает `RAISE EXCEPTION 'cloud consent revoked or stale epoch' USING ERRCODE = '42501';`.
  - **Как реагирует неизменённый `cloud-cas.ts`:** SQLSTATE `42501` классифицируется как `{ kind: "forbidden" }` — запись отклонена, ничего не перезаписано, клиент в `cloud.ts` перечитывает статус согласия и останавливает синхронизацию.

#### Изменение 2: Запрет plaintext-записей на `public.backups` + миграция старых бэкапов
- **Серверный инвариант:** `CHECK`-ограничение (или валидация в `BEFORE INSERT OR UPDATE` триггере) на `public.backups.payload`:
  - `jsonb_typeof(payload) = 'object'`
  - `(payload->>'v')::int = 1`
  - `payload->>'alg' = 'AES-256-GCM'`
  - Обязательные непустые строковые поля: `vault_id`, `iv`, `ct`; числовые `rev >= 1`, `consent_epoch >= 1`; объекты `kdf` (`alg = 'PBKDF2-HMAC-SHA256'`, `(kdf->>'iter')::int >= 600000`, `salt`), `wrappedDek`, `wrappedDekRecovery`.
  - **Явный запрет plaintext-ключей:** `NOT (payload ?| array['shifts', 'jobs', 'customers', 'projects', 'payments', 'goals', 'orders', 'settings', 'timer'])`.
  - При нарушении `CHECK` (`23514`) `cloud-cas.ts` возвращает `{ kind: "error", code: "23514" }` (однозначный отказ сервера без записи и без ретрая).
- **План миграции существующих plaintext-бэкапов (если таковые остались из pre-v1.0 тестов/раннего доступа):**
  - В v1.0 облако выключено (`CLOUD_FEATURES_ENABLED = false`), поэтому новых plaintext-строк в Production не появляется.
  - Перед наложением `CHECK` в Production:
    1. Read-only инвентаризация: `SELECT count(*) FROM public.backups WHERE (payload->>'v') IS DISTINCT FROM '1';`.
    2. Если строк `> 0`:
       - Вариант A (предпочтительный для zero-knowledge и Art. 9): для старых тестовых/неперешедших строк — добавление `CHECK (...) NOT VALID` (блокирует **все новые** plaintext-записи сразу, не падая на исторических строках), плюс клиентский одноразовый migration-flow при первом входе в v1.1 (после согласия Art. 9 и создания пароля шифрования клиент читает старый plaintext, шифрует в `v: 1` и перезаписывает через `casWrite`), с последующим `ALTER TABLE public.backups VALIDATE CONSTRAINT ...` после истечения окна миграции и удаления невостребованных plaintext-строк.
       - Вариант B (если в Production 0 реальных пользовательских строк — подтвердить инвентаризацией): немедленный `CHECK` (валидный сразу) без `NOT VALID`.

---

## 4. Безопасность и совместимость

### 4.1 Аудит рисков XSS / CSP и логов Vercel / Supabase

#### XSS и CSP (выявленные пробелы и план закрытия в T-44)
- **Пробел 1 (критично для E2E):** В репозитории отсутствует `vercel.json` и HTTP-заголовки безопасности. При E2E-шифровании любой XSS в origin получает доступ к расшифрованному `AppData` в памяти и может использовать `CryptoKey` из IndexedDB (даже non-extractable ключ позволяет вызывать `crypto.subtle.decrypt`).
  - **Мера (T-44):** добавить `vercel.json` (или middleware заголовков в `src/server.ts`) с:
    - `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'` (после устранения inline styles — без `'unsafe-inline'`); `connect-src 'self' https://<supabase-host> https://nominatim.openstreetmap.org`; `img-src 'self' data: blob:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`.
    - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (отключить неиспользуемые API, оставить `geolocation=(self)`).
- **Пробел 2:** `src/components/ui/chart.tsx:73` использует `dangerouslySetInnerHTML` для `<style>`.
  - **Мера (T-44):** заменить на CSS custom properties через React `style` prop на контейнере диаграммы, полностью убрав `dangerouslySetInnerHTML` из `src/` и добавив запрет в lint/security-тест.
- **Пробел 3 (PWA Service Worker):** `vite-plugin-pwa` кэширует только `sameOrigin` ассеты и навигацию (`vite.config.ts`); запросы к Supabase API не кэшируются Service Worker'ом — сохранить это правило неизменным.

#### Проверка логов Vercel и Supabase (отсутствие утечки payload и секретов)
- **Vercel (SSR / server functions):**
  - `src/server.ts`, `src/start.ts`, `src/lib/error-capture.ts` логируют необработанные серверные исключения (`console.error` + `describeError` с `stack`/`cause` до 8 KB).
  - Облачная синхронизация и криптография выполняются **исключительно в браузере**; ни `AppData`, ни парольная фраза, ни Recovery Key, ни DEK никогда не отправляются на Vercel.
- **Клиентские логи и телеметрия (`src/lib/lovable-error-reporting.ts`, `src/routes/__root.tsx`):**
  - `ErrorComponent` передаёт `error.message` и `error.stack` в `console.error` и `reportLovableError`.
  - **Инвариант для T-44:** все ошибки криптомодуля (`VaultLockedError`, `InvalidPassphraseError`, `EnvelopeCorruptError`, `RollbackDetectedError`) обязаны нести только код/локализованное сообщение без фрагментов ключа, пароля, IV, ciphertext или `AppData` в `message`/`cause`.
  - В `src/lib/minijob/cloud.ts` существующие `console.debug`/`console.error` логируют только метаданные (`explainSyncDecision` в `DEV`) и ошибки `getSession`; `payload` не логируется.
- **Supabase (PostgREST / Postgres / Edge Functions):**
  - `supabase/functions/upload-document` и `delete-account` логируют только коды событий и ошибок.
  - Триггер `enforce_backups_consent()` и `CHECK`-ограничение **не должны** включать содержимое `NEW.payload` в текст `RAISE EXCEPTION`.
  - При корректной работе `backups` база и логи PostgREST видят только непрозрачный конверт `v: 1` (ciphertext).

### 4.2 Влияние на прогоны `mjc-preview-runner` (C1–C8, H4)

По данным аудита `docs/release/B2_HARNESS_REVIEW.md`:
- `mjc-preview-runner` запускает C1–C8 напрямую через копию `cloud-cas.ts` (`casWrite`, `nextToken`) с синтетическими пользователями `mjc-cas-a-*` / `mjc-cas-b-*` и собственным тестовым JSON-payload (маркер запуска `mjc-cas-run-...`), **не** вызывая `cloud.ts`.
- **Критическое влияние двух новых серверных инвариантов на C1–C8:**
  1. **Триггер `consent_epoch`:** если на Preview-проекте применить миграцию `user_cloud_consent` + триггер `enforce_backups_consent()`, текущие прогоны C1–C6/C8 получат `42501` (`forbidden`), потому что у синтетических пользователей A и B нет строки `granted` в `user_cloud_consent`, а тестовый payload не содержит `consent_epoch`.
  2. **`CHECK`-constraint на конверт `v: 1`:** текущий payload харнесса (`{ runId, ... }`, без `v: 1`, `alg`, `kdf`, `wrappedDek`, `wrappedDekRecovery`) будет отклонён с `23514` (`error`), и C1–C6 упадут.
- **План совместимости для T-45 (без изменения `mjc-preview-runner` в T-43):**
  - Пока миграции v1.1 **не применены** на Preview, существующий `mjc-preview-runner` (C1–C8) работает без изменений.
  - При переходе Preview на схему v1.1 потребуется отдельный PR в `mjc-preview-runner`:
    - в `arrange`/setup синтетических пользователей A и B вызывать `grant_cloud_consent` (через шлюз, расширив allowlist маршрутов на `/rest/v1/rpc/grant_cloud_consent` и `/rest/v1/rpc/withdraw_cloud_consent`);
    - передавать в `casWrite` валидный по схеме тестовый конверт `v: 1` (фиктивный base64-шифротекст + `consent_epoch: 1` + `rev`, с маркером запуска в `vault_id` или отдельном безопасном тестовом метаполе);
    - добавить сценарии C9 (отказ `42501` при отозванном согласии / устаревшем `consent_epoch`) и C10 (отказ `23514` при попытке записать plaintext `{ shifts: [] }`);
    - для **H4** (C6-L2: интеграционный прогон реального `cloud.ts` против Preview) — инициализировать тестовый сейф с известной парольной фразой в памяти раннера.

### 4.3 Честная формулировка для UI и `DATENSCHUTZ.md` (v1.1)

Не использовать абсолютные обещания («100 % unknackbar», «sofort überall spurlos gelöscht»). Зафиксировать точную и юридически честную формулировку для диалога согласия, настроек и обновления `docs/legal/DATENSCHUTZ.md` / `src/routes/datenschutz.tsx` в v1.1:

- **UI (короткая формулировка при включении облака и в настройках):**
  > *„Deine Cloud-Sicherung ist Ende-zu-Ende-verschlüsselt — wir können deine Daten nicht lesen. Dein Verschlüsselungs-Passwort und dein Wiederherstellungsschlüssel verlassen dein Gerät nicht. Wenn du beide verlierst, können wir deine Cloud-Daten nicht wiederherstellen.“*
- **`DATENSCHUTZ.md` (раздел о Cloud-Sicherung и Löschung / Backup-Retention):**
  > *„Die Cloud-Sicherung wird vor dem Versand auf deinem Gerät Ende-zu-Ende-verschlüsselt (AES-256-GCM); wir haben keinen Zugriff auf dein Verschlüsselungs-Passwort, deinen Wiederherstellungsschlüssel oder die unverschlüsselten Inhalte — wir können deine Daten nicht lesen. Bei Widerruf der Einwilligung oder Löschung deines Kontos wird der verschlüsselte Datensatz in der aktiven Datenbank unverzüglich gelöscht. Aus technischen Gründen können verschlüsselte Kopien in automatischen Datenbank-Sicherungen unseres Hosting-Partners (Supabase) noch bis zum Ablauf der jeweiligen Backup-Aufbewahrungsfrist verbleiben und werden danach automatisch überschrieben; ohne deinen Schlüssel sind diese Sicherungen nicht lesbar.“*
