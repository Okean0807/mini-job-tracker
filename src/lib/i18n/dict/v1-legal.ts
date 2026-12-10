import type { Bundle } from "../core";

/**
 * v1.0 (Entscheidungen D-29, D-30, D-31): nur auf dem Gerät, keine EntgFG-Beträge,
 * keine Spracheingabe, Einwilligung zur Standortabfrage, Schutz vor Datenverlust.
 */
export const v1LegalDict: Bundle = {
  de: {
    "wiz.step.local": "Speicherort",
    "wiz.local.title": "Deine Daten bleiben auf diesem Gerät",
    "wiz.local.hint":
      "MiniJob Tracker speichert alles lokal auf deinem Gerät – ohne Konto und ohne Anmeldung.",
    "wiz.local.backupHint":
      "Exportiere regelmäßig eine Sicherung (Einstellungen → Lokales Backup), damit nichts verloren geht.",
    "doc.localOnly":
      "Eine Dateiablage gibt es in dieser Version nicht. Deine App-Exporte bleiben hier lokal sichtbar.",
    "sick.noEstimate":
      "Entgeltfortzahlung wird in dieser Version nicht berechnet. Tatsächlich erhaltene Zahlungen kannst du unter Zahlungen erfassen.",
    "sick.noEstimate.short": "Krank · Entgeltfortzahlung nicht berechnet",
  },
  en: {
    "wiz.step.local": "Storage",
    "wiz.local.title": "Your data stays on this device",
    "wiz.local.hint":
      "MiniJob Tracker stores everything locally on your device – no account and no sign-in.",
    "wiz.local.backupHint":
      "Export a backup regularly (Settings → Local backup) so nothing gets lost.",
    "doc.localOnly":
      "This version has no file storage. Your app exports stay visible here, on this device.",
    "sick.noEstimate":
      "Sick pay is not calculated in this version. You can record payments you actually received under Payments.",
    "sick.noEstimate.short": "Sick · sick pay not calculated",
  },
  ru: {
    "wiz.step.local": "Хранение",
    "wiz.local.title": "Твои данные остаются на этом устройстве",
    "wiz.local.hint":
      "MiniJob Tracker хранит всё локально на твоём устройстве – без аккаунта и без входа.",
    "wiz.local.backupHint":
      "Регулярно экспортируй резервную копию (Настройки → Локальная резервная копия), чтобы ничего не потерять.",
    "doc.localOnly":
      "В этой версии нет хранилища файлов. Экспорты приложения остаются видны здесь, на этом устройстве.",
    "sick.noEstimate":
      "Оплата больничных (Entgeltfortzahlung) в этой версии не рассчитывается. Фактически полученные выплаты можно внести в разделе «Выплаты».",
    "sick.noEstimate.short": "Больничный · оплата не рассчитывается",
  },
  tr: {
    "wiz.step.local": "Depolama",
    "wiz.local.title": "Verilerin bu cihazda kalır",
    "wiz.local.hint":
      "MiniJob Tracker her şeyi cihazında yerel olarak saklar – hesap ve oturum açma olmadan.",
    "wiz.local.backupHint":
      "Hiçbir şey kaybolmasın diye düzenli olarak yedek dışa aktar (Ayarlar → Yerel yedekleme).",
    "doc.localOnly":
      "Bu sürümde dosya depolama yok. Uygulama dışa aktarımların burada, bu cihazda görünür kalır.",
    "sick.noEstimate":
      "Hastalık ücreti (Entgeltfortzahlung) bu sürümde hesaplanmaz. Fiilen aldığın ödemeleri Ödemeler bölümünde kaydedebilirsin.",
    "sick.noEstimate.short": "Hastalık · ücret hesaplanmıyor",
  },
  pl: {
    "wiz.step.local": "Miejsce zapisu",
    "wiz.local.title": "Twoje dane zostają na tym urządzeniu",
    "wiz.local.hint":
      "MiniJob Tracker zapisuje wszystko lokalnie na Twoim urządzeniu – bez konta i bez logowania.",
    "wiz.local.backupHint":
      "Regularnie eksportuj kopię zapasową (Ustawienia → Lokalna kopia zapasowa), aby nic nie zginęło.",
    "doc.localOnly":
      "W tej wersji nie ma przechowywania plików. Eksporty aplikacji pozostają widoczne tutaj, na tym urządzeniu.",
    "sick.noEstimate":
      "Wynagrodzenie za czas choroby (Entgeltfortzahlung) nie jest w tej wersji obliczane. Faktycznie otrzymane płatności możesz zapisać w sekcji Płatności.",
    "sick.noEstimate.short": "Choroba · wynagrodzenie nie jest obliczane",
  },
};
