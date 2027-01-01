import type { Bundle, Lang } from "../core";

/** Texte für die Trennung von Konto und Lokalmodus und den expliziten Import lokaler Daten. */
const de = {
  "error.accountMismatch":
    "Die geladenen lokalen Daten gehören nicht zum angemeldeten Konto – Abgleich gestoppt.",
  "set.account.cloud.signOutFailed":
    "Abmelden fehlgeschlagen. Du bist weiterhin angemeldet – bitte erneut versuchen.",
  "local.import.legacy.title": "Lokale Daten von diesem Gerät gefunden",
  "local.import.legacy.body":
    "Auf diesem Gerät liegen Daten aus einer früheren App-Version ({shifts} Schichten, {jobs} Jobs, {docs} Dokumente). Sie werden keinem Konto automatisch zugeordnet.",
  "local.import.legacy.sameAccount": "Diese Daten wurden zuletzt mit diesem Konto synchronisiert.",
  "local.import.legacy.import": "In dieses Konto übernehmen",
  "local.import.legacy.importLocal": "Auf diesem Gerät übernehmen",
  "local.import.demo.title": "Lokale Daten übernehmen?",
  "local.import.demo.body":
    "Du hast im Lokalmodus Daten erfasst ({shifts} Schichten, {jobs} Jobs, {docs} Dokumente). Sie werden nicht automatisch in dein Konto übernommen.",
  "local.import.demo.import": "Lokale Daten übernehmen",
  "local.import.demo.empty": "Mit leerem Konto starten",
  "local.import.later": "Später",
  "local.import.ignore": "Ignorieren",
  "local.import.cloudHint":
    "Existiert bereits ein Cloud-Backup, wirst du anschließend gefragt, welcher Stand gelten soll – nichts wird still überschrieben.",
  "local.import.done": "Daten übernommen.",
  "local.import.refusedUnsynced":
    "Dein Konto hat noch nicht gesicherte Änderungen. Bitte zuerst sichern, dann übernehmen.",
  "local.import.refusedNotEmpty":
    "Hier sind bereits Daten vorhanden – Übernahme abgebrochen, nichts wurde überschrieben.",
  "local.import.notEligible": "Übernahme hier nicht möglich.",
  "local.section.title": "Lokale Daten auf diesem Gerät",
  "local.section.desc":
    "Daten aus einer früheren App-Version oder aus dem Lokalmodus werden nie automatisch einem Konto zugeordnet.",
  "local.section.legacy": "Daten aus früherer App-Version",
  "local.section.demo": "Daten aus dem Lokalmodus",
  "local.section.discard": "Endgültig löschen",
  "local.section.legacyImported":
    "Bereits übernommen. Die alten Daten bleiben als Sicherung auf dem Gerät, bis du sie löschst.",
  "local.section.discardConfirm":
    "Die alten lokalen Daten (frühere App-Version) wirklich endgültig von diesem Gerät löschen? Dies kann nicht rückgängig gemacht werden.",
  "local.section.discarded": "Alte lokale Daten gelöscht.",
  "local.section.counts": "{shifts} Schichten · {jobs} Jobs · {docs} Dokumente",
  "local.section.demoNone": "Keine Daten aus dem Lokalmodus auf diesem Gerät gefunden.",
  "local.section.demoDecided":
    "Bereits entschieden: Daten aus dem Lokalmodus werden nicht in dieses Konto übernommen.",
};

const en: typeof de = {
  "error.accountMismatch":
    "The loaded local data does not belong to the signed-in account – sync stopped.",
  "set.account.cloud.signOutFailed": "Sign-out failed. You are still signed in – please try again.",
  "local.import.legacy.title": "Local data found on this device",
  "local.import.legacy.body":
    "This device holds data from an earlier app version ({shifts} shifts, {jobs} jobs, {docs} documents). It is never assigned to an account automatically.",
  "local.import.legacy.sameAccount": "This data was last synced with this account.",
  "local.import.legacy.import": "Import into this account",
  "local.import.legacy.importLocal": "Use on this device",
  "local.import.demo.title": "Import local data?",
  "local.import.demo.body":
    "You recorded data in local mode ({shifts} shifts, {jobs} jobs, {docs} documents). It is not imported into your account automatically.",
  "local.import.demo.import": "Import local data",
  "local.import.demo.empty": "Start with an empty account",
  "local.import.later": "Later",
  "local.import.ignore": "Ignore",
  "local.import.cloudHint":
    "If a cloud backup already exists you will be asked which version to keep – nothing is overwritten silently.",
  "local.import.done": "Data imported.",
  "local.import.refusedUnsynced":
    "Your account has unsynced changes. Please back up first, then import.",
  "local.import.refusedNotEmpty":
    "Data already exists here – import cancelled, nothing was overwritten.",
  "local.import.notEligible": "Import is not possible here.",
  "local.section.title": "Local data on this device",
  "local.section.desc":
    "Data from an earlier app version or from local mode is never assigned to an account automatically.",
  "local.section.legacy": "Data from earlier app version",
  "local.section.demo": "Local mode data",
  "local.section.discard": "Delete permanently",
  "local.section.legacyImported":
    "Already imported. The old data stays on this device as a backup until you delete it.",
  "local.section.discardConfirm":
    "Really delete the old local data (earlier app version) from this device? This cannot be undone.",
  "local.section.discarded": "Old local data deleted.",
  "local.section.counts": "{shifts} shifts · {jobs} jobs · {docs} documents",
  "local.section.demoNone": "No local mode data found on this device.",
  "local.section.demoDecided":
    "Already decided: local mode data will not be imported into this account.",
};

const ru: typeof de = {
  "error.accountMismatch":
    "Загруженные локальные данные не относятся к текущему аккаунту — синхронизация остановлена.",
  "set.account.cloud.signOutFailed":
    "Не удалось выйти. Вы всё ещё в аккаунте — попробуйте ещё раз.",
  "local.import.legacy.title": "На этом устройстве найдены локальные данные",
  "local.import.legacy.body":
    "На этом устройстве есть данные из более ранней версии приложения (смены: {shifts}, работы: {jobs}, документы: {docs}). Они не привязываются к аккаунту автоматически.",
  "local.import.legacy.sameAccount":
    "Эти данные в последний раз синхронизировались с этим аккаунтом.",
  "local.import.legacy.import": "Перенести в этот аккаунт",
  "local.import.legacy.importLocal": "Использовать на этом устройстве",
  "local.import.demo.title": "Перенести локальные данные?",
  "local.import.demo.body":
    "В локальном режиме вы ввели данные (смены: {shifts}, работы: {jobs}, документы: {docs}). Они не переносятся в аккаунт автоматически.",
  "local.import.demo.import": "Перенести локальные данные",
  "local.import.demo.empty": "Начать с пустого аккаунта",
  "local.import.later": "Позже",
  "local.import.ignore": "Игнорировать",
  "local.import.cloudHint":
    "Если облачная копия уже есть, приложение спросит, какую версию оставить. Ничего не перезаписывается незаметно.",
  "local.import.done": "Данные перенесены.",
  "local.import.refusedUnsynced":
    "В аккаунте есть несохранённые изменения. Сначала сделайте резервную копию, затем перенесите данные.",
  "local.import.refusedNotEmpty":
    "Здесь уже есть данные — перенос отменён, ничего не перезаписано.",
  "local.import.notEligible": "Здесь перенос невозможен.",
  "local.section.title": "Локальные данные на этом устройстве",
  "local.section.desc":
    "Данные из более ранней версии приложения или из локального режима никогда не привязываются к аккаунту автоматически.",
  "local.section.legacy": "Данные из более ранней версии приложения",
  "local.section.demo": "Данные локального режима",
  "local.section.discard": "Удалить навсегда",
  "local.section.legacyImported":
    "Уже перенесено. Старые данные остаются на устройстве как копия, пока вы их не удалите.",
  "local.section.discardConfirm":
    "Удалить старые локальные данные (более ранняя версия приложения) с этого устройства навсегда? Отменить это действие нельзя.",
  "local.section.discarded": "Старые локальные данные удалены.",
  "local.section.counts": "Смены: {shifts} · Работы: {jobs} · Документы: {docs}",
  "local.section.demoNone": "Данных локального режима на этом устройстве нет.",
  "local.section.demoDecided":
    "Уже решено: данные локального режима не переносятся в этот аккаунт.",
};

const tr: typeof de = {
  "error.accountMismatch":
    "Yüklenen yerel veriler oturum açılan hesaba ait değil – eşitleme durduruldu.",
  "set.account.cloud.signOutFailed": "Çıkış yapılamadı. Oturumun hâlâ açık – lütfen tekrar dene.",
  "local.import.legacy.title": "Bu cihazda yerel veriler bulundu",
  "local.import.legacy.body":
    "Bu cihazda önceki bir uygulama sürümünden veriler var ({shifts} vardiya, {jobs} iş, {docs} belge). Hiçbir hesaba otomatik olarak atanmazlar.",
  "local.import.legacy.sameAccount": "Bu veriler en son bu hesapla eşitlendi.",
  "local.import.legacy.import": "Bu hesaba aktar",
  "local.import.legacy.importLocal": "Bu cihazda kullan",
  "local.import.demo.title": "Yerel veriler aktarılsın mı?",
  "local.import.demo.body":
    "Yerel modda veri girdin ({shifts} vardiya, {jobs} iş, {docs} belge). Bunlar hesabına otomatik olarak aktarılmaz.",
  "local.import.demo.import": "Yerel verileri aktar",
  "local.import.demo.empty": "Boş hesapla başla",
  "local.import.later": "Daha sonra",
  "local.import.ignore": "Yok say",
  "local.import.cloudHint":
    "Zaten bir bulut yedeği varsa hangi sürümün geçerli olacağı sorulur – hiçbir şey sessizce üzerine yazılmaz.",
  "local.import.done": "Veriler aktarıldı.",
  "local.import.refusedUnsynced":
    "Hesabında henüz yedeklenmemiş değişiklikler var. Lütfen önce yedekle, sonra aktar.",
  "local.import.refusedNotEmpty":
    "Burada zaten veri var – aktarma iptal edildi, hiçbir şeyin üzerine yazılmadı.",
  "local.import.notEligible": "Burada aktarma mümkün değil.",
  "local.section.title": "Bu cihazdaki yerel veriler",
  "local.section.desc":
    "Önceki bir uygulama sürümünden veya yerel moddan gelen veriler hiçbir zaman otomatik olarak bir hesaba atanmaz.",
  "local.section.legacy": "Önceki uygulama sürümünden veriler",
  "local.section.demo": "Yerel mod verileri",
  "local.section.discard": "Kalıcı olarak sil",
  "local.section.legacyImported":
    "Zaten aktarıldı. Eski veriler, sen silene kadar yedek olarak bu cihazda kalır.",
  "local.section.discardConfirm":
    "Eski yerel veriler (önceki uygulama sürümü) bu cihazdan kalıcı olarak silinsin mi? Bu işlem geri alınamaz.",
  "local.section.discarded": "Eski yerel veriler silindi.",
  "local.section.counts": "{shifts} vardiya · {jobs} iş · {docs} belge",
  "local.section.demoNone": "Bu cihazda yerel mod verisi bulunamadı.",
  "local.section.demoDecided": "Zaten karar verildi: yerel mod verileri bu hesaba aktarılmayacak.",
};

const pl: typeof de = {
  "error.accountMismatch":
    "Wczytane dane lokalne nie należą do zalogowanego konta – synchronizacja zatrzymana.",
  "set.account.cloud.signOutFailed":
    "Nie udało się wylogować. Nadal jesteś na swoim koncie – spróbuj ponownie.",
  "local.import.legacy.title": "Na tym urządzeniu znaleziono dane lokalne",
  "local.import.legacy.body":
    "Na tym urządzeniu są dane z wcześniejszej wersji aplikacji (zmiany: {shifts}, prace: {jobs}, dokumenty: {docs}). Nie są automatycznie przypisywane do żadnego konta.",
  "local.import.legacy.sameAccount": "Te dane były ostatnio synchronizowane z tym kontem.",
  "local.import.legacy.import": "Przenieś na to konto",
  "local.import.legacy.importLocal": "Użyj na tym urządzeniu",
  "local.import.demo.title": "Przenieść dane lokalne?",
  "local.import.demo.body":
    "W trybie lokalnym wprowadzono dane (zmiany: {shifts}, prace: {jobs}, dokumenty: {docs}). Nie są one automatycznie przenoszone na konto.",
  "local.import.demo.import": "Przenieś dane lokalne",
  "local.import.demo.empty": "Zacznij z pustym kontem",
  "local.import.later": "Później",
  "local.import.ignore": "Ignoruj",
  "local.import.cloudHint":
    "Jeśli istnieje już kopia w chmurze, aplikacja zapyta, którą wersję zachować – nic nie zostanie nadpisane po cichu.",
  "local.import.done": "Dane przeniesione.",
  "local.import.refusedUnsynced":
    "Na koncie są niezapisane zmiany. Najpierw wykonaj kopię zapasową, potem przenieś dane.",
  "local.import.refusedNotEmpty": "Są tu już dane – przenoszenie przerwano, nic nie nadpisano.",
  "local.import.notEligible": "Przeniesienie nie jest tu możliwe.",
  "local.section.title": "Dane lokalne na tym urządzeniu",
  "local.section.desc":
    "Dane z wcześniejszej wersji aplikacji lub z trybu lokalnego nigdy nie są automatycznie przypisywane do konta.",
  "local.section.legacy": "Dane z wcześniejszej wersji aplikacji",
  "local.section.demo": "Dane trybu lokalnego",
  "local.section.discard": "Usuń trwale",
  "local.section.legacyImported":
    "Już przeniesiono. Stare dane pozostają na urządzeniu jako kopia, dopóki ich nie usuniesz.",
  "local.section.discardConfirm":
    "Czy na pewno trwale usunąć stare dane lokalne (wcześniejsza wersja aplikacji) z tego urządzenia? Tej operacji nie można cofnąć.",
  "local.section.discarded": "Stare dane lokalne usunięte.",
  "local.section.counts": "Zmiany: {shifts} · Prace: {jobs} · Dokumenty: {docs}",
  "local.section.demoNone": "Na tym urządzeniu nie znaleziono danych trybu lokalnego.",
  "local.section.demoDecided":
    "Już zdecydowano: dane trybu lokalnego nie zostaną przeniesione na to konto.",
};

const langs: Record<Lang, typeof de> = { de, en, ru, tr, pl };
export const localDataDict: Bundle = langs;
