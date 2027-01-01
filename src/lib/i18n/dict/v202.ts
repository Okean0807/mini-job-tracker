import type { Bundle } from "../core";

/** v2.0.2 (T-63): Tresor einrichten oder entsperren, konkrete Fehlerursachen. */
export const v202Dict: Bundle = {
  de: {
    "island.setup": "Tresor einrichten",
    "island.setupHint": "jetzt einrichten",
    "cloud.vault.statusSetup": "Noch kein Cloud-Tresor eingerichtet",
    "cloud.vault.statusPlaintext":
      "Ältere Cloud-Kopie ohne Ende-zu-Ende-Verschlüsselung – Tresor einrichten",
    "cloud.vault.plaintextNotice":
      "Deine vorhandene Cloud-Kopie stammt aus einer älteren Version und ist noch nicht Ende-zu-Ende-verschlüsselt. Lege jetzt ein Tresor-Passwort fest: Die Kopie wird damit verschlüsselt und ersetzt. Ein früher gewähltes Passwort ist dafür nicht nötig.",
    "cloud.vault.copyPlaintext": "Vorhanden, noch nicht verschlüsselt",
    "cloud.vault.missingError":
      "In der Cloud gibt es noch keinen verschlüsselten Tresor. Richte ihn zuerst ein.",
    "cloud.vault.existsError":
      "In der Cloud gibt es bereits einen Tresor. Entsperre ihn mit deinem Tresor-Passwort.",
    "cloud.vault.sessionError": "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.",
    "cloud.vault.networkError":
      "Keine Verbindung zur Cloud. Prüfe dein Internet und versuche es erneut.",
  },
  en: {
    "island.setup": "Set up vault",
    "island.setupHint": "set up now",
    "cloud.vault.statusSetup": "No cloud vault set up yet",
    "cloud.vault.statusPlaintext":
      "Older cloud copy without end-to-end encryption – set up the vault",
    "cloud.vault.plaintextNotice":
      "Your existing cloud copy comes from an older version and is not end-to-end encrypted yet. Choose a vault passphrase now: the copy will be encrypted with it and replaced. You do not need any passphrase you chose earlier.",
    "cloud.vault.copyPlaintext": "Available, not encrypted yet",
    "cloud.vault.missingError": "There is no encrypted vault in the cloud yet. Set it up first.",
    "cloud.vault.existsError":
      "There is already a vault in the cloud. Unlock it with your vault passphrase.",
    "cloud.vault.sessionError": "Your sign-in has expired. Please sign in again.",
    "cloud.vault.networkError":
      "No connection to the cloud. Check your internet connection and try again.",
  },
  ru: {
    "island.setup": "Настроить сейф",
    "island.setupHint": "настроить сейчас",
    "cloud.vault.statusSetup": "Облачный сейф ещё не настроен",
    "cloud.vault.statusPlaintext":
      "Старая облачная копия без сквозного шифрования – настройте сейф",
    "cloud.vault.plaintextNotice":
      "Ваша облачная копия создана в старой версии и ещё не защищена сквозным шифрованием. Задайте пароль сейфа: копия будет зашифрована и заменена. Пароль, выбранный раньше, для этого не нужен.",
    "cloud.vault.copyPlaintext": "Есть, ещё не зашифрована",
    "cloud.vault.missingError": "В облаке ещё нет зашифрованного сейфа. Сначала настройте его.",
    "cloud.vault.existsError": "В облаке уже есть сейф. Разблокируйте его паролем сейфа.",
    "cloud.vault.sessionError": "Срок входа истёк. Войдите в аккаунт снова.",
    "cloud.vault.networkError": "Нет связи с облаком. Проверьте интернет и попробуйте снова.",
  },
  tr: {
    "island.setup": "Kasayı kur",
    "island.setupHint": "şimdi kur",
    "cloud.vault.statusSetup": "Henüz bulut kasası kurulmadı",
    "cloud.vault.statusPlaintext": "Uçtan uca şifrelenmemiş eski bulut kopyası – kasayı kur",
    "cloud.vault.plaintextNotice":
      "Mevcut bulut kopyan eski bir sürümden kalma ve henüz uçtan uca şifreli değil. Şimdi bir kasa parolası belirle: kopya bu parolayla şifrelenip değiştirilir. Daha önce seçtiğin bir parola gerekmez.",
    "cloud.vault.copyPlaintext": "Mevcut, henüz şifreli değil",
    "cloud.vault.missingError": "Bulutta henüz şifreli bir kasa yok. Önce kasayı kur.",
    "cloud.vault.existsError": "Bulutta zaten bir kasa var. Kasa parolanla kilidini aç.",
    "cloud.vault.sessionError": "Oturumunun süresi doldu. Lütfen yeniden giriş yap.",
    "cloud.vault.networkError":
      "Buluta bağlanılamıyor. İnternet bağlantını kontrol edip tekrar dene.",
  },
  pl: {
    "island.setup": "Skonfiguruj sejf",
    "island.setupHint": "skonfiguruj teraz",
    "cloud.vault.statusSetup": "Sejf w chmurze nie jest jeszcze skonfigurowany",
    "cloud.vault.statusPlaintext":
      "Starsza kopia w chmurze bez szyfrowania end-to-end – skonfiguruj sejf",
    "cloud.vault.plaintextNotice":
      "Twoja kopia w chmurze pochodzi ze starszej wersji i nie jest jeszcze szyfrowana end-to-end. Ustaw teraz hasło sejfu: kopia zostanie nim zaszyfrowana i zastąpiona. Wcześniej wybrane hasło nie jest potrzebne.",
    "cloud.vault.copyPlaintext": "Dostępna, jeszcze niezaszyfrowana",
    "cloud.vault.missingError":
      "W chmurze nie ma jeszcze zaszyfrowanego sejfu. Najpierw go skonfiguruj.",
    "cloud.vault.existsError": "W chmurze jest już sejf. Odblokuj go hasłem sejfu.",
    "cloud.vault.sessionError": "Sesja wygasła. Zaloguj się ponownie.",
    "cloud.vault.networkError": "Brak połączenia z chmurą. Sprawdź internet i spróbuj ponownie.",
  },
};
