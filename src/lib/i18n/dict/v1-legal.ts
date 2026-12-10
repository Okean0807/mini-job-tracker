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
    "geoConsent.title": "Standort verwenden?",
    "geoConsent.why":
      "Mit deinem Standort kann der Eintrag den Arbeitsort (Adresse bzw. Ort) erhalten.",
    "geoConsent.stored":
      "Gespeichert werden nur die Koordinaten im jeweiligen Eintrag – ausschließlich auf diesem Gerät.",
    "geoConsent.address":
      "Eine Adresse wird nur nach einer eigenen, separaten Bestätigung über OpenStreetMap Nominatim ermittelt.",
    "geoConsent.revoke":
      "Du kannst deine Einwilligung jederzeit in den Einstellungen unter Datenschutz widerrufen.",
    "geoConsent.allow": "Erlauben",
    "geoConsent.deny": "Nicht erlauben",
    "geoConsent.denied": "Standort wird nicht abgefragt. Alles andere funktioniert weiter.",
    "set.privacy.title": "Datenschutz · Standort",
    "set.privacy.geoDesc":
      "Die Standortabfrage für Einträge ist nur mit deiner Einwilligung möglich. Bereits gespeicherte Koordinaten bleiben bei einem Widerruf erhalten.",
    "set.privacy.geoOn": "Standortabfrage: erlaubt",
    "set.privacy.geoOff": "Standortabfrage: nicht erlaubt",
    "set.privacy.geoRevoke": "Einwilligung widerrufen",
    "set.privacy.geoRevoked": "Einwilligung widerrufen. Es wird kein Standort mehr abgefragt.",
    "set.privacy.geoAskLater": "Beim nächsten Standort-Knopf im Eintrag wirst du erneut gefragt.",
    "set.localData.hint":
      "Deine Daten liegen nur auf diesem Gerät. Exportiere regelmäßig eine Sicherung.",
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
    "geoConsent.title": "Use your location?",
    "geoConsent.why": "Your location lets an entry record the place of work (address or place).",
    "geoConsent.stored": "Only the coordinates are stored in the entry – on this device only.",
    "geoConsent.address":
      "An address is looked up via OpenStreetMap Nominatim only after a separate confirmation of its own.",
    "geoConsent.revoke": "You can withdraw your consent at any time in Settings under Privacy.",
    "geoConsent.allow": "Allow",
    "geoConsent.deny": "Don't allow",
    "geoConsent.denied": "Your location will not be requested. Everything else keeps working.",
    "set.privacy.title": "Privacy · Location",
    "set.privacy.geoDesc":
      "Location lookup for entries is only possible with your consent. Coordinates already saved stay when you withdraw consent.",
    "set.privacy.geoOn": "Location lookup: allowed",
    "set.privacy.geoOff": "Location lookup: not allowed",
    "set.privacy.geoRevoke": "Withdraw consent",
    "set.privacy.geoRevoked": "Consent withdrawn. Your location will no longer be requested.",
    "set.privacy.geoAskLater":
      "You will be asked again the next time you tap the location button in an entry.",
    "set.localData.hint": "Your data is stored only on this device. Export a backup regularly.",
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
    "geoConsent.title": "Использовать геолокацию?",
    "geoConsent.why": "По твоей геолокации запись может получить место работы (адрес или место).",
    "geoConsent.stored":
      "В записи сохраняются только координаты – исключительно на этом устройстве.",
    "geoConsent.address":
      "Адрес определяется через OpenStreetMap Nominatim только после отдельного подтверждения.",
    "geoConsent.revoke":
      "Согласие можно отозвать в любой момент в Настройках, раздел «Конфиденциальность».",
    "geoConsent.allow": "Разрешить",
    "geoConsent.deny": "Не разрешать",
    "geoConsent.denied": "Геолокация запрашиваться не будет. Всё остальное работает.",
    "set.privacy.title": "Конфиденциальность · Геолокация",
    "set.privacy.geoDesc":
      "Запрос геолокации для записей возможен только с твоего согласия. Уже сохранённые координаты остаются после отзыва согласия.",
    "set.privacy.geoOn": "Запрос геолокации: разрешён",
    "set.privacy.geoOff": "Запрос геолокации: не разрешён",
    "set.privacy.geoRevoke": "Отозвать согласие",
    "set.privacy.geoRevoked": "Согласие отозвано. Геолокация больше не запрашивается.",
    "set.privacy.geoAskLater":
      "При следующем нажатии кнопки геолокации в записи тебя спросят снова.",
    "set.localData.hint":
      "Твои данные хранятся только на этом устройстве. Регулярно экспортируй резервную копию.",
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
    "geoConsent.title": "Konum kullanılsın mı?",
    "geoConsent.why": "Konumun sayesinde kayda çalışma yeri (adres veya yer) eklenebilir.",
    "geoConsent.stored": "Kayıtta yalnızca koordinatlar saklanır – sadece bu cihazda.",
    "geoConsent.address":
      "Adres, yalnızca ayrı bir onaydan sonra OpenStreetMap Nominatim üzerinden bulunur.",
    "geoConsent.revoke":
      "Onayını istediğin zaman Ayarlar'daki Gizlilik bölümünden geri çekebilirsin.",
    "geoConsent.allow": "İzin ver",
    "geoConsent.deny": "İzin verme",
    "geoConsent.denied": "Konum istenmeyecek. Diğer her şey çalışmaya devam eder.",
    "set.privacy.title": "Gizlilik · Konum",
    "set.privacy.geoDesc":
      "Kayıtlar için konum sorgusu yalnızca onayınla mümkündür. Daha önce kaydedilen koordinatlar onayı geri çekince de kalır.",
    "set.privacy.geoOn": "Konum sorgusu: izinli",
    "set.privacy.geoOff": "Konum sorgusu: izinli değil",
    "set.privacy.geoRevoke": "Onayı geri çek",
    "set.privacy.geoRevoked": "Onay geri çekildi. Artık konum istenmeyecek.",
    "set.privacy.geoAskLater": "Kayıttaki konum düğmesine bir sonraki dokunuşta tekrar sorulur.",
    "set.localData.hint": "Verilerin yalnızca bu cihazda tutulur. Düzenli olarak yedek dışa aktar.",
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
    "geoConsent.title": "Użyć lokalizacji?",
    "geoConsent.why": "Dzięki lokalizacji wpis może otrzymać miejsce pracy (adres lub miejsce).",
    "geoConsent.stored": "W wpisie zapisywane są tylko współrzędne – wyłącznie na tym urządzeniu.",
    "geoConsent.address":
      "Adres jest ustalany przez OpenStreetMap Nominatim dopiero po osobnym potwierdzeniu.",
    "geoConsent.revoke": "Zgodę możesz w każdej chwili cofnąć w Ustawieniach, w sekcji Prywatność.",
    "geoConsent.allow": "Zezwól",
    "geoConsent.deny": "Nie zezwalaj",
    "geoConsent.denied": "Lokalizacja nie będzie pobierana. Reszta działa dalej.",
    "set.privacy.title": "Prywatność · Lokalizacja",
    "set.privacy.geoDesc":
      "Pobieranie lokalizacji dla wpisów jest możliwe tylko za Twoją zgodą. Zapisane już współrzędne pozostają po cofnięciu zgody.",
    "set.privacy.geoOn": "Pobieranie lokalizacji: dozwolone",
    "set.privacy.geoOff": "Pobieranie lokalizacji: niedozwolone",
    "set.privacy.geoRevoke": "Cofnij zgodę",
    "set.privacy.geoRevoked": "Zgoda cofnięta. Lokalizacja nie będzie już pobierana.",
    "set.privacy.geoAskLater":
      "Przy następnym użyciu przycisku lokalizacji we wpisie zapytamy ponownie.",
    "set.localData.hint":
      "Twoje dane są tylko na tym urządzeniu. Regularnie eksportuj kopię zapasową.",
  },
};
