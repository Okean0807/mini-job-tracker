# Datenschutzerklärung – MiniJob Tracker

**Stand: 10.12.2026 (Version 1.0)**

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

Die App **MiniJob Tracker** arbeitet in Version 1.0 vollständig lokal auf Ihrem Gerät. Es gibt keine Registrierung, kein Benutzerkonto und keine Cloud-Synchronisierung. Ihre eingetragenen Arbeits- und Verdienstdaten verlassen Ihr Gerät nicht.

Eine Datenübermittlung an externe Server findet nur technisch bedingt beim Abruf der App (Hosting/Server-Protokolle) sowie dann statt, wenn Sie die optionale Adressabfrage aus dem Standort ausdrücklich aktivieren.

| Verarbeitung | Speicherort / Empfänger | Zeitpunkt | Anbieter |
|---|---|---|---|
| Arbeitszeiten, Verdienst, Jobs, Abwesenheiten, Einstellungen | Lokaler Browser-Speicher Ihres Geräts | Immer | Kein externer Anbieter |
| Adresse aus Standort (Reverse Geocoding) | Server von OpenStreetMap | Nur nach ausdrücklicher Einwilligung und Bestätigung | OpenStreetMap Foundation (Nominatim) |
| Auslieferung der App, Server-Protokolle | Server von Vercel (Funktionen: Frankfurt, EU) | Bei jedem Aufruf | Vercel Inc. |

---

## 3. Lokale Datenspeicherung auf Ihrem Gerät

Alle Eingaben werden ausschließlich im lokalen Speicher Ihres Browsers (`localStorage`) auf Ihrem Endgerät gespeichert. Dazu gehören Arbeitszeiten, Pausen, Verdienst, Jobs und Arbeitgeberangaben, Abwesenheiten (Urlaub, Krankheit), Zahlungen, Ziele, Notizen und Einstellungen. Wir haben zu keinem Zeitpunkt Zugriff auf diese Daten.

Beim Start fragt die App Ihren Browser nach persistentem Speicher (`navigator.storage.persist()`), um einem automatischen Löschen lokaler Websitedaten durch den Browser vorzubeugen. Eine eigene Sicherungskopie können Sie jederzeit lokal als JSON-Datei in den Einstellungen erstellen. Exporte (PDF, Excel, JSON) werden ausschließlich lokal auf Ihrem Gerät erzeugt.

Die Daten verbleiben auf Ihrem Gerät, bis Sie sie in der App löschen oder die Websitedaten Ihres Browsers entfernen.

**Rechtsgrundlage:** Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der von Ihnen gewünschten App-Funktionen). Der Zugriff auf den lokalen Speicher Ihres Endgeräts ist für die Bereitstellung des von Ihnen ausdrücklich gewünschten Dienstes unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).

---

## 4. Krankheitstage (Angaben mit Gesundheitsbezug)

Wenn Sie Abwesenheiten der Art „krank“ eintragen, erfassen Sie Angaben mit Gesundheitsbezug (Datum sowie Anzahl der Krankheitstage bzw. Abwesenheitsstunden). Eine Berechnung oder Schätzung von Entgeltfortzahlung in Euro findet in Version 1.0 nicht statt.

Die App enthält kein Feld für Diagnosen. Bitte tragen Sie keine Diagnosen oder medizinischen Details in Notizen oder sonstige Freitextfelder ein. Alle entsprechenden Angaben verbleiben ausschließlich lokal auf Ihrem Gerät und werden weder an uns noch an Dritte übermittelt.

---

## 5. Optionale Funktionen

Diese Funktionen sind standardmäßig deaktiviert und werden erst ausgeführt, wenn Sie sie selbst aktivieren:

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

## 7. Deaktivierte Funktionen in Version 1.0

Benutzerkonten (Google-Anmeldung), Cloud-Sicherung, Dokumenten-Upload, Spracheingabe und KI-Assistent sind in Version 1.0 vollständig deaktiviert. Es werden keine Daten an Cloud-, Authentifizierungs-, Spracherkennungs- oder KI-Dienste übermittelt. Sollten solche Funktionen in einer späteren Version eingeführt werden, wird diese Datenschutzerklärung vorab entsprechend aktualisiert.

---

## 8. Empfänger und Datenübermittlung

| Empfänger | Rolle | Daten | Sitz / Server | Grundlage der Übermittlung |
|---|---|---|---|---|
| **Vercel Inc.** | Auftragsverarbeiter | Verbindungsdaten, Auslieferung | USA / Funktionen Frankfurt (EU), weltweites CDN | Art. 28 DSGVO; EU-US Data Privacy Framework / SCC |
| **OpenStreetMap Foundation** | Eigener Verantwortlicher | Koordinaten, IP-Adresse (nur nach Einwilligung und Bestätigung) | Vereinigtes Königreich | Angemessenheitsbeschluss (Art. 45 DSGVO) |

Eine Weitergabe an sonstige Dritte, ein Verkauf von Daten oder die Einbindung von Werbung findet nicht statt.

---

## 9. Speicherdauer und Löschung

* **Lokale App-Daten:** bleiben auf Ihrem Gerät gespeichert, bis Sie sie in der App oder über die Browser-Einstellungen löschen.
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

Da Ihre App-Daten ausschließlich lokal auf Ihrem Gerät gespeichert werden, können Sie diese Rechte direkt in der App ausüben (Einträge bearbeiten, löschen, als PDF/Excel/JSON exportieren sowie die Standort-Einwilligung unter „Einstellungen → Datenschutz · Standort“ widerrufen). Für alle weiteren Anfragen wenden Sie sich bitte an die in Abschnitt 1 genannte E-Mail-Adresse.

Zudem haben Sie das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren, z. B. bei:

**Die Landesbeauftragte für den Datenschutz Niedersachsen**  
Prinzenstraße 5  
30159 Hannover  
Deutschland

---

## 11. Keine Tracker, Schriftarten und Änderungen

Die App verwendet keine Analyse-, Werbe- oder Tracking-Dienste und setzt keine Cookies zu solchen Zwecken ein. Alle Schriftarten werden lokal mit der App ausgeliefert; es werden keine externen Schriftdienste (wie z. B. Google Fonts) geladen.

Wir passen diese Datenschutzerklärung an, wenn sich die Funktionen der App oder die rechtlichen Rahmenbedingungen ändern.