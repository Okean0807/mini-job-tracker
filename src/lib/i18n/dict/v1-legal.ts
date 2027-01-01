import type { Bundle } from "../core";

/**
 * v1.0 (Entscheidungen D-29, D-30, D-31): nur auf dem Gerät, keine EntgFG-Beträge,
 * keine Spracheingabe, Einwilligung zur Standortabfrage, Schutz vor Datenverlust.
 */
export const v1LegalDict: Bundle = {
  de: {
    "wiz.step.local": "Speicherort",
    "wiz.local.backupHint":
      "Exportiere regelmäßig eine Sicherung (Einstellungen → Lokales Backup), damit nichts verloren geht.",
    "sick.noEstimate": "Entgeltfortzahlung wird in dieser Version nicht berechnet.",
    "sick.noEstimate.short": "Krank · Entgeltfortzahlung nicht berechnet",
    "set.localData.hint":
      "Deine Daten liegen nur auf diesem Gerät. Exportiere regelmäßig eine Sicherung.",
  },
  en: {
    "wiz.step.local": "Storage",
    "wiz.local.backupHint":
      "Export a backup regularly (Settings → Local backup) so nothing gets lost.",
    "sick.noEstimate": "Sick pay is not calculated in this version.",
    "sick.noEstimate.short": "Sick · sick pay not calculated",
    "set.localData.hint": "Your data is stored only on this device. Export a backup regularly.",
  },
  ru: {
    "wiz.step.local": "Хранение",
    "wiz.local.backupHint":
      "Регулярно экспортируй резервную копию (Настройки → Локальная резервная копия), чтобы ничего не потерять.",
    "sick.noEstimate": "Оплата больничных (Entgeltfortzahlung) в этой версии не рассчитывается.",
    "sick.noEstimate.short": "Больничный · оплата не рассчитывается",
    "set.localData.hint":
      "Твои данные хранятся только на этом устройстве. Регулярно экспортируй резервную копию.",
  },
  tr: {
    "wiz.step.local": "Depolama",
    "wiz.local.backupHint":
      "Hiçbir şey kaybolmasın diye düzenli olarak yedek dışa aktar (Ayarlar → Yerel yedekleme).",
    "sick.noEstimate": "Hastalık ücreti (Entgeltfortzahlung) bu sürümde hesaplanmaz.",
    "sick.noEstimate.short": "Hastalık · ücret hesaplanmıyor",
    "set.localData.hint": "Verilerin yalnızca bu cihazda tutulur. Düzenli olarak yedek dışa aktar.",
  },
  pl: {
    "wiz.step.local": "Miejsce zapisu",
    "wiz.local.backupHint":
      "Regularnie eksportuj kopię zapasową (Ustawienia → Lokalna kopia zapasowa), aby nic nie zginęło.",
    "sick.noEstimate": "Wynagrodzenie za czas choroby (Entgeltfortzahlung) nie jest w tej wersji obliczane.",
    "sick.noEstimate.short": "Choroba · wynagrodzenie nie jest obliczane",
    "set.localData.hint":
      "Twoje dane są tylko na tym urządzeniu. Regularnie eksportuj kopię zapasową.",
  },
};
