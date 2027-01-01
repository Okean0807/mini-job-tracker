# Datenschutzerklärung – MiniJob Tracker

**Stand: 01.01.2027 (Version 2.0.1)**

Der Schutz Ihrer personenbezogenen Daten ist uns wichtig. Nachfolgend informieren wir Sie darüber, welche Daten bei der Nutzung der Web-App **„MiniJob Tracker“** verarbeitet werden.

---

## 1. Verantwortlicher

Verantwortlich für die Datenverarbeitung im Sinne der Datenschutz-Grundverordnung (DSGVO) ist:

**Juri Vollmer**  
Blumhardtstr. 23  
30625 Hannover, Deutschland  
E-Mail: jurivollmer84@gmail.com

Ein Datenschutzbeauftragter ist nicht benannt, da die gesetzlichen Voraussetzungen für eine Benennungspflicht nicht vorliegen.

---

## 2. Überblick über die Datenverarbeitung

Die App **MiniJob Tracker** speichert Ihre Arbeits- und Verdienstdaten standardmäßig lokal auf Ihrem Gerät. In Version 2.0.1 können Sie zusätzlich optional ein Benutzerkonto (Anmeldung per Google über Supabase Auth) und eine Ende-zu-Ende-verschlüsselte Cloud-Synchronisierung aktivieren.

Eine Datenübermittlung an externe Server findet nur technisch bedingt beim Abruf der App (Hosting/Server-Protokolle), bei optional aktivierter Konto- und Cloud-Funktion (nach ausdrücklicher Einwilligung) sowie dann statt, wenn Sie die optionale Adressabfrage aus dem Standort ausdrücklich aktivieren.

| Verarbeitung | Speicherort / Empfänger | Zeitpunkt | Anbieter |
|---|---|---|---|
| Arbeitszeiten, Verdienst, Jobs, Abwesenheiten, Einstellungen | Lokaler Browser-Speicher Ihres Geräts | Immer | Kein externer Anbieter |
| Benutzerkonto (Google-Anmeldung, Sitzung, Einwilligungsnachweis) | Datenbank & Auth in Frankfurt (EU, `eu-central-1`) | Nur bei optionaler Anmeldung | Supabase Inc. / Google Ireland Ltd. |
| Ende-zu-Ende-verschlüsselte Cloud-Sicherung & Dokumente | Datenbank & Storage in Frankfurt (EU, `eu-central-1`) | Nur nach ausdrücklicher Art.-9-Einwilligung | Supabase Inc. |
| Adresse aus Standort (Reverse Geocoding) | Server von OpenStreetMap | Nur nach ausdrücklicher Einwilligung und Bestätigung | OpenStreetMap Foundation (Nominatim) |
| Auslieferung der App, Server-Protokolle | Server von Vercel (Funktionen: Frankfurt, EU) | Bei jedem Aufruf | Vercel Inc. |

---

## 3. Lokale Datenspeicherung auf Ihrem Gerät

Alle Eingaben werden im lokalen Speicher Ihres Browsers (`localStorage`) auf Ihrem Endgerät gespeichert. Dazu gehören Arbeitszeiten, Pausen, Verdienst, Jobs und Arbeitgeberangaben, Abwesenheiten (Urlaub, Krankheit), Zahlungen, Ziele, Notizen und Einstellungen. Wenn Sie die optionale Cloud-Sicherung mit automatischer Entsperrung nutzen, wird ein nicht-exportierbarer Schlüssel (`CryptoKey`) lokal in IndexedDB Ihres Geräts mit konfigurierbarem Ablaufzeitraum gespeichert.

Beim Start fragt die App Ihren Browser nach persistentem Speicher (`navigator.storage.persist()`), um einem automatischen Löschen lokaler Websitedaten durch den Browser vorzubeugen. Eine eigene Sicherungskopie können Sie jederzeit lokal als JSON-Datei in den Einstellungen erstellen. Exporte (PDF, Excel, JSON) werden ausschließlich lokal auf Ihrem Gerät erzeugt.

Die lokalen Daten verbleiben auf Ihrem Gerät, bis Sie sie in der App löschen oder die Websitedaten Ihres Browsers entfernen.

**Rechtsgrundlage:** Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der von Ihnen gewünschten App-Funktionen). Der Zugriff auf den lokalen Speicher Ihres Endgeräts ist für die Bereitstellung des von Ihnen ausdrücklich gewünschten Dienstes unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).

---

## 4. Krankheitstage (Angaben mit Gesundheitsbezug) und Art. 9 DSGVO

Wenn Sie Abwesenheiten der Art „krank“ eintragen, erfassen Sie Angaben mit Gesundheitsbezug (Datum sowie Anzahl der Krankheitstage bzw. Abwesenheitsstunden). Eine Berechnung oder Schätzung von Entgeltfortzahlung in Euro findet in Version 2.0.1 nicht statt.

Die App enthält kein Feld für Diagnosen. Bitte tragen Sie keine Diagnosen oder medizinischen Details in Notizen oder sonstige Freitextfelder ein. Ohne aktivierte Cloud-Sicherung verbleiben diese Angaben ausschließlich lokal auf Ihrem Gerät.

Wenn Sie die optionale Cloud-Sicherung aktivieren, werden Ihre App-Daten — einschließlich eingetragener Krankheitstage — verschlüsselt an Supabase (Region Frankfurt, `eu-central-1`) übertragen. Hierfür holen wir vorab Ihre gesonderte, ausdrückliche Einwilligung gemäß **Art. 9 Abs. 2 lit. a DSGVO** ein (mit Protokollierung von Textversion, Zeitstempel und Prüfsumme des Einwilligungstextes).

**Widerruf in einem Klick:** Sie können diese Einwilligung jederzeit mit Wirkung für die Zukunft unter **„Einstellungen → Konto“** mit einem Klick widerrufen. Die Synchronisierung wird sofort gestoppt, die verschlüsselte Cloud-Kopie samt Backup-Verlauf in der aktiven Datenbank wird gelöscht und der lokale Schlüssel entfernt; Ihre lokalen Daten auf dem Gerät bleiben erhalten.

---

## 5. Optionale Funktionen: Benutzerkonto, Cloud-Sicherung (E2E) und weitere Dienste

Diese Funktionen sind standardmäßig deaktiviert und werden erst ausgeführt, wenn Sie sie selbst aktivieren:

* **Benutzerkonto (Anmeldung per Google / Supabase Auth):** Für die optionale Anmeldung nutzen wir Supabase Auth (Region Frankfurt, `eu-central-1`) mit Google OAuth. Dabei werden Konto-Kennung, E-Mail-Adresse und technisch erforderliche Sitzungstoken verarbeitet. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
* **Ende-zu-Ende-verschlüsselte Cloud-Sicherung:** Die Cloud-Sicherung wird vor dem Versand auf deinem Gerät Ende-zu-Ende-verschlüsselt (AES-256-GCM); wir haben keinen Zugriff auf dein Verschlüsselungs-Passwort, deinen Wiederherstellungsschlüssel oder die unverschlüsselten Inhalte — wir können deine Daten nicht lesen. Zusätzlich werden bis zu 10 der letzten Ende-zu-Ende-verschlüsselten Backup-Versionen (Verlauf) gespeichert, um dich vor versehentlichem Überschreiben zu schützen; ältere Versionen werden automatisch gelöscht. Bei Widerruf der Einwilligung („Einwilligung widerrufen & Cloud löschen“) oder Löschung deines Kontos („Konto löschen“) wird der verschlüsselte Datensatz zusammen mit dem gesamten Verlauf in der aktiven Datenbank unverzüglich gelöscht. Aus technischen Gründen können verschlüsselte Kopien in automatischen Datenbank-Sicherungen unseres Hosting-Partners (Supabase) noch bis zum Ablauf der jeweiligen Backup-Aufbewahrungsfrist verbleiben und werden danach automatisch überschrieben; ohne deinen Schlüssel sind diese Sicherungen nicht lesbar.
* **Standort und Adresse:** Vor dem ersten Zugriff auf Ihren Gerätestandort zeigt die App einen eigenen Einwilligungsdialog an. Ohne Ihre ausdrückliche Zustimmung fragt die App den Standort Ihres Geräts nicht ab. Nach Ihrer Zustimmung werden die Koordinaten ermittelt und lokal beim jeweiligen Eintrag gespeichert. Nur wenn Sie zusätzlich bestätigen, werden die Koordinaten an den Dienst **Nominatim** der OpenStreetMap Foundation (Vereinigtes Königreich) übermittelt, um daraus eine Adresse zu ermitteln. Dabei erhält Nominatim technisch bedingt auch Ihre IP-Adresse. Lehnen Sie die Adressabfrage ab, bleiben lediglich die Koordinaten lokal gespeichert.  
  **Widerruf:** Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft in der App unter **„Einstellungen → Datenschutz · Standort“** widerrufen.  
  **Rechtsgrundlage:** Ihre Einwilligung gemäß Art. 6 Abs. 1 lit. a DSGVO. Die Übermittlung an das Vereinigte Königreich erfolgt auf Grundlage des Angemessenheitsbeschlusses der Europäischen Kommission gemäß Art. 45 DSGVO.
* **PIN und Passkey:** PIN-Schutz und Geräte-Entsperrung (Passkey/WebAuthn) wirken ausschließlich lokal auf Ihrem Gerät. Biometrische Merkmale werden nicht an uns übermittelt.
* **Benachrichtigungen:** Erinnerungen werden ausschließlich lokal durch Ihr Gerät angezeigt, sofern Sie dies im Browser erlauben. Es wird kein Push-Dienst eines Drittanbieters genutzt.

---

## 6. Hosting, PWA und Server-Protokolle

Die App wird über **Vercel Inc.** (USA) ausgeliefert. Die Serverfunktionen laufen in der Region Frankfurt am Main (EU, `fra1`); statische App-Dateien werden über das weltweite Auslieferungsnetz (CDN) von Vercel bereitgestellt.

Bei jedem Aufruf verarbeitet Vercel technisch notwendige Verbindungsdaten (Server-Logfiles): IP-Adresse, Zeitpunkt des Abrufs, aufgerufene Adresse, Browser-Kennung (User-Agent) und HTTP-Statuscodes. Diese Daten dienen der sicheren und stabilen Auslieferung der App. Die Server-Protokolle stehen uns eine Stunde lang zur Verfügung und werden danach automatisch gelöscht.

Die App wird als Progressive Web App (PWA) mit einem Service Worker betrieben, der statische App-Dateien lokal auf Ihrem Gerät zwischenspeichert, damit die App auch offline funktioniert.

**Rechtsgrundlage:** Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der technischen Sicherheit und stabilen Bereitstellung der App). Mit Vercel besteht ein Auftragsverarbeitungsvertrag (Art. 28 DSGVO); die Datenübermittlung in die USA stützt sich auf das EU-US Data Privacy Framework bzw. EU-Standardvertragsklauseln.

---

## 7. Deaktivierte Funktionen in Version 2.0.1

Die Berechnung bzw. Schätzung von Entgeltfortzahlung im Krankheitsfall in Euro, die Spracheingabe (Web Speech API) sowie der KI-Assistent sind in Version 2.0.1 deaktiviert. Es werden keine Daten an Spracherkennungs- oder KI-Dienste übermittelt. Sollten solche Funktionen in einer späteren Version eingeführt werden, wird diese Datenschutzerklärung vorab entsprechend aktualisiert.

---

## 8. Empfänger und Datenübermittlung

| Empfänger | Rolle | Daten | Sitz / Server | Grundlage der Übermittlung |
|---|---|---|---|---|
| **Vercel Inc.** | Auftragsverarbeiter | Verbindungsdaten, Auslieferung | USA / Funktionen Frankfurt (EU), weltweites CDN | Art. 28 DSGVO; EU-US Data Privacy Framework / SCC |
| **Supabase Inc.** | Auftragsverarbeiter | Konto-Daten, Einwilligungsnachweis, Ende-zu-Ende-verschlüsselte Cloud-Sicherung, hochgeladene Dokumente (nur bei Nutzung) | USA / Datenbank & Storage Frankfurt (EU, `eu-central-1`) | Art. 28 DSGVO; EU-US Data Privacy Framework / SCC |
| **Google Ireland Ltd.** | Eigener Verantwortlicher (OAuth-Anbieter) | Anmelde- und Profildaten für Google OAuth (nur bei Google-Anmeldung) | Irland / EU (ggf. USA) | Art. 6 Abs. 1 lit. b DSGVO; EU-US Data Privacy Framework / SCC |
| **OpenStreetMap Foundation** | Eigener Verantwortlicher | Koordinaten, IP-Adresse (nur nach Einwilligung und Bestätigung) | Vereinigtes Königreich | Angemessenheitsbeschluss (Art. 45 DSGVO) |

Eine Weitergabe an sonstige Dritte, ein Verkauf von Daten oder die Einbindung von Werbung findet nicht statt.

---

## 9. Speicherdauer und Löschung

* **Lokale App-Daten:** bleiben auf Ihrem Gerät gespeichert, bis Sie sie in der App oder über die Browser-Einstellungen löschen.
* **Backup-Verlauf (Cloud):** höchstens die 10 letzten verschlüsselten Versionen; ältere werden automatisch gelöscht, alle übrigen bei Widerruf der Einwilligung oder Kontolöschung.
* **Kontolöschung („Konto löschen“):** Über „Konto löschen“ in den Einstellungen werden im aktiven System Konto, Dokumente, Ordner, Cloud-Sicherungen deiner App-Daten (technische Sicherungskopien des Anbieters sind davon nicht umfasst) sowie nach Bestätigung die lokalen Daten dieses Kontos auf dem Gerät entfernt.
* **Server-Protokolle:** werden nach Ablauf der technischen Speicherfristen des Hosting-Anbieters gelöscht (siehe Abschnitt 6).

---

## 10. Ihre Rechte

Sie haben nach der DSGVO folgende Rechte hinsichtlich der Sie betreffenden personenbezogenen Daten:

* Recht auf Auskunft (Art. 15 DSGVO)
* Recht auf Berichtigung (Art. 16 DSGVO)
* Recht auf Löschung (Art. 17 DSGVO)
* Recht auf Einschränkung der Verarbeitung (Art. 18 DSGVO)
* Recht auf Datenübertragbarkeit (Art. 20 DSGVO)
* Widerspruchsrecht gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21 DSGVO)
* Recht auf Widerruf erteilter Einwilligungen mit Wirkung für die Zukunft (Art. 7 Abs. 3 DSGVO)

Sie können diese Rechte direkt in der App ausüben (Einträge bearbeiten, löschen, als PDF/Excel/JSON exportieren, die Cloud-Einwilligung unter „Einstellungen → Konto“ widerrufen, Ihr Konto über „Konto löschen“ entfernen sowie die Standort-Einwilligung unter „Einstellungen → Datenschutz · Standort“ widerrufen). Für alle weiteren Anfragen wenden Sie sich bitte an die in Abschnitt 1 genannte E-Mail-Adresse.

Zudem haben Sie das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren, z. B. bei:

**Die Landesbeauftragte für den Datenschutz Niedersachsen**  
Prinzenstraße 5  
30159 Hannover  
Deutschland

---

## 11. Keine Tracker, Schriftarten und Änderungen

Die App verwendet keine Analyse-, Werbe- oder Tracking-Dienste und setzt keine Cookies zu solchen Zwecken ein. Alle Schriftarten werden lokal mit der App ausgeliefert; es werden keine externen Schriftdienste (wie z. B. Google Fonts) geladen.

Wir passen diese Datenschutzerklärung an, wenn sich die Funktionen der App oder die rechtlichen Rahmenbedingungen ändern.