import type { Bundle } from "../core";

/** v1.2.1: Rückfragen zu lokalen Daten und Empfang per Web Share Target. */
export const shareConfirmDict: Bundle = {
  de: {
    "local.section.discardTitle": "Alte lokale Daten löschen?",
    "local.import.demo.emptyTitle": "Mit leerem Konto starten?",
    "local.import.demo.emptyBody":
      "Die im Lokalmodus auf diesem Gerät erfassten Daten werden nicht in dein Konto übernommen und danach nicht erneut angeboten.",
    "share.title": "Geteiltes Backup importieren?",
    "share.body": "Alle aktuellen Daten in der App werden durch den Inhalt der Datei ersetzt.",
    "share.import": "Importieren",
    "share.missing":
      "Es wurde keine geteilte Datei empfangen. Bitte teile das JSON-Backup erneut oder lade es in den Einstellungen.",
    "share.tooLarge": "Die Datei ist zu groß (max. {mb} MB).",
  },
  en: {
    "local.section.discardTitle": "Delete old local data?",
    "local.import.demo.emptyTitle": "Start with an empty account?",
    "local.import.demo.emptyBody":
      "Data recorded in local mode on this device will not be imported into your account and will not be offered again.",
    "share.title": "Import shared backup?",
    "share.body": "All current data in the app will be replaced with the contents of the file.",
    "share.import": "Import",
    "share.missing":
      "No shared file was received. Please share the JSON backup again or load it in the settings.",
    "share.tooLarge": "The file is too large (max. {mb} MB).",
  },
  ru: {
    "local.section.discardTitle": "Удалить старые локальные данные?",
    "local.import.demo.emptyTitle": "Начать с пустого аккаунта?",
    "local.import.demo.emptyBody":
      "Данные, введённые в локальном режиме на этом устройстве, не будут перенесены в аккаунт и больше не будут предлагаться.",
    "share.title": "Импортировать полученную копию?",
    "share.body": "Все текущие данные в приложении будут заменены содержимым файла.",
    "share.import": "Импортировать",
    "share.missing": "Файл не получен. Отправьте JSON-копию ещё раз или загрузите её в настройках.",
    "share.tooLarge": "Файл слишком большой (макс. {mb} МБ).",
  },
  tr: {
    "local.section.discardTitle": "Eski yerel veriler silinsin mi?",
    "local.import.demo.emptyTitle": "Boş hesapla başlansın mı?",
    "local.import.demo.emptyBody":
      "Bu cihazda yerel modda girilen veriler hesabına aktarılmaz ve bir daha önerilmez.",
    "share.title": "Paylaşılan yedek içe aktarılsın mı?",
    "share.body": "Uygulamadaki tüm mevcut veriler dosyanın içeriğiyle değiştirilir.",
    "share.import": "İçe aktar",
    "share.missing":
      "Paylaşılan dosya alınamadı. JSON yedeğini yeniden paylaş veya ayarlardan yükle.",
    "share.tooLarge": "Dosya çok büyük (en fazla {mb} MB).",
  },
  pl: {
    "local.section.discardTitle": "Usunąć stare dane lokalne?",
    "local.import.demo.emptyTitle": "Zacząć z pustym kontem?",
    "local.import.demo.emptyBody":
      "Dane wprowadzone w trybie lokalnym na tym urządzeniu nie zostaną przeniesione na konto i nie będą ponownie proponowane.",
    "share.title": "Zaimportować udostępnioną kopię?",
    "share.body": "Wszystkie obecne dane w aplikacji zostaną zastąpione zawartością pliku.",
    "share.import": "Importuj",
    "share.missing":
      "Nie otrzymano udostępnionego pliku. Udostępnij kopię JSON ponownie lub wczytaj ją w ustawieniach.",
    "share.tooLarge": "Plik jest za duży (maks. {mb} MB).",
  },
};
