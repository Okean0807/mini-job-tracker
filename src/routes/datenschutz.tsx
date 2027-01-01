import { createFileRoute, Link } from "@tanstack/react-router";

import { LegalPageShell } from "@/components/minijob/LegalPageShell";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({ meta: [{ title: "Datenschutz – MiniJob Tracker" }] }),
  component: DatenschutzPage,
});

/**
 * Datenschutzerklärung Version 2.0.1 (lokal + optionale E2E-Cloud-Sicherung). Der Wortlaut
 * entspricht Wort für Wort `docs/legal/DATENSCHUTZ.md` (Prüfung: `legal-readiness.test.ts`).
 * Bei Textänderungen beide Stellen gemeinsam anpassen.
 */
function DatenschutzPage() {
  return (
    <LegalPageShell>
      <h1 className="text-3xl font-extrabold tracking-tight">
        Datenschutzerklärung – MiniJob Tracker
      </h1>

      <div className="mt-6 space-y-4" data-testid="datenschutz-final">
        <p className="text-sm text-muted-foreground">
          <strong className="text-foreground">Stand: 01.01.2027 (Version 2.0.1)</strong>
        </p>
        <p className="text-sm text-muted-foreground">
          Der Schutz Ihrer personenbezogenen Daten ist uns wichtig. Nachfolgend informieren wir Sie
          darüber, welche Daten bei der Nutzung der Web-App{" "}
          <strong className="text-foreground">„MiniJob Tracker“</strong> verarbeitet werden.
        </p>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">1. Verantwortlicher</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Verantwortlich für die Datenverarbeitung im Sinne der Datenschutz-Grundverordnung
            (DSGVO) ist:
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            <strong className="text-foreground">Juri Vollmer</strong>
            <br />
            Blumhardtstr. 23
            <br />
            30625 Hannover, Deutschland
            <br />
            E-Mail: jurivollmer84@gmail.com
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Ein Datenschutzbeauftragter ist nicht benannt, da die gesetzlichen Voraussetzungen für
            eine Benennungspflicht nicht vorliegen.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">2. Überblick über die Datenverarbeitung</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Die App <strong className="text-foreground">MiniJob Tracker</strong> speichert Ihre
            Arbeits- und Verdienstdaten standardmäßig lokal auf Ihrem Gerät. In Version 2.0.1 können
            Sie zusätzlich optional ein Benutzerkonto (Anmeldung per Google über Supabase Auth) und
            eine Ende-zu-Ende-verschlüsselte Cloud-Synchronisierung aktivieren.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Eine Datenübermittlung an externe Server findet nur technisch bedingt beim Abruf der App
            (Hosting/Server-Protokolle), bei optional aktivierter Konto- und Cloud-Funktion (nach
            ausdrücklicher Einwilligung) sowie dann statt, wenn Sie die optionale Adressabfrage aus
            dem Standort ausdrücklich aktivieren.
          </p>
          <div className="mt-3 overflow-x-auto rounded-lg">
            <table className="w-full min-w-[28rem] border-collapse text-left text-xs text-muted-foreground [overflow-wrap:anywhere]">
              <thead>
                <tr>
                  <th className="border-b px-2 py-1.5 font-semibold text-foreground">
                    Verarbeitung
                  </th>
                  <th className="border-b px-2 py-1.5 font-semibold text-foreground">
                    Speicherort / Empfänger
                  </th>
                  <th className="border-b px-2 py-1.5 font-semibold text-foreground">Zeitpunkt</th>
                  <th className="border-b px-2 py-1.5 font-semibold text-foreground">Anbieter</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    Arbeitszeiten, Verdienst, Jobs, Abwesenheiten, Einstellungen
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Lokaler Browser-Speicher Ihres Geräts
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Immer</td>
                  <td className="border-b px-2 py-1.5 align-top">Kein externer Anbieter</td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    Benutzerkonto (Google-Anmeldung, Sitzung, Einwilligungsnachweis)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Datenbank &amp; Auth in Frankfurt (EU,{" "}
                    <code className="rounded bg-muted px-1 text-xs">eu-central-1</code>)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Nur bei optionaler Anmeldung</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Supabase Inc. / Google Ireland Ltd.
                  </td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    Ende-zu-Ende-verschlüsselte Cloud-Sicherung &amp; Dokumente
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Datenbank &amp; Storage in Frankfurt (EU,{" "}
                    <code className="rounded bg-muted px-1 text-xs">eu-central-1</code>)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Nur nach ausdrücklicher Art.-9-Einwilligung
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Supabase Inc.</td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    Adresse aus Standort (Reverse Geocoding)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Server von OpenStreetMap</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Nur nach ausdrücklicher Einwilligung und Bestätigung
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    OpenStreetMap Foundation (Nominatim)
                  </td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    Auslieferung der App, Server-Protokolle
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Server von Vercel (Funktionen: Frankfurt, EU)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Bei jedem Aufruf</td>
                  <td className="border-b px-2 py-1.5 align-top">Vercel Inc.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">3. Lokale Datenspeicherung auf Ihrem Gerät</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Alle Eingaben werden im lokalen Speicher Ihres Browsers (
            <code className="rounded bg-muted px-1 text-xs">localStorage</code>) auf Ihrem Endgerät
            gespeichert. Dazu gehören Arbeitszeiten, Pausen, Verdienst, Jobs und Arbeitgeberangaben,
            Abwesenheiten (Urlaub, Krankheit), Zahlungen, Ziele, Notizen und Einstellungen. Wenn Sie
            die optionale Cloud-Sicherung mit automatischer Entsperrung nutzen, wird ein
            nicht-exportierbarer Schlüssel (
            <code className="rounded bg-muted px-1 text-xs">CryptoKey</code>) lokal in IndexedDB
            Ihres Geräts mit konfigurierbarem Ablaufzeitraum gespeichert.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Beim Start fragt die App Ihren Browser nach persistentem Speicher (
            <code className="rounded bg-muted px-1 text-xs">navigator.storage.persist()</code>), um
            einem automatischen Löschen lokaler Websitedaten durch den Browser vorzubeugen. Eine
            eigene Sicherungskopie können Sie jederzeit lokal als JSON-Datei in den Einstellungen
            erstellen. Exporte (PDF, Excel, JSON) werden ausschließlich lokal auf Ihrem Gerät
            erzeugt.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Die lokalen Daten verbleiben auf Ihrem Gerät, bis Sie sie in der App löschen oder die
            Websitedaten Ihres Browsers entfernen.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            <strong className="text-foreground">Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. b DSGVO
            (Bereitstellung der von Ihnen gewünschten App-Funktionen). Der Zugriff auf den lokalen
            Speicher Ihres Endgeräts ist für die Bereitstellung des von Ihnen ausdrücklich
            gewünschten Dienstes unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">
            4. Krankheitstage (Angaben mit Gesundheitsbezug) und Art. 9 DSGVO
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Wenn Sie Abwesenheiten der Art „krank“ eintragen, erfassen Sie Angaben mit
            Gesundheitsbezug (Datum sowie Anzahl der Krankheitstage bzw. Abwesenheitsstunden). Eine
            Berechnung oder Schätzung von Entgeltfortzahlung in Euro findet in Version 2.0.1 nicht
            statt.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Die App enthält kein Feld für Diagnosen. Bitte tragen Sie keine Diagnosen oder
            medizinischen Details in Notizen oder sonstige Freitextfelder ein. Ohne aktivierte
            Cloud-Sicherung verbleiben diese Angaben ausschließlich lokal auf Ihrem Gerät.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Wenn Sie die optionale Cloud-Sicherung aktivieren, werden Ihre App-Daten —
            einschließlich eingetragener Krankheitstage — verschlüsselt an Supabase (Region
            Frankfurt, <code className="rounded bg-muted px-1 text-xs">eu-central-1</code>)
            übertragen. Hierfür holen wir vorab Ihre gesonderte, ausdrückliche Einwilligung gemäß{" "}
            <strong className="text-foreground">Art. 9 Abs. 2 lit. a DSGVO</strong> ein (mit
            Protokollierung von Textversion, Zeitstempel und Prüfsumme des Einwilligungstextes).
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            <strong className="text-foreground">Widerruf in einem Klick:</strong> Sie können diese
            Einwilligung jederzeit mit Wirkung für die Zukunft unter{" "}
            <strong className="text-foreground">„Einstellungen → Konto“</strong> mit einem Klick
            widerrufen. Die Synchronisierung wird sofort gestoppt, die verschlüsselte Cloud-Kopie
            samt Backup-Verlauf in der aktiven Datenbank wird gelöscht und der lokale Schlüssel
            entfernt; Ihre lokalen Daten auf dem Gerät bleiben erhalten.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">
            5. Optionale Funktionen: Benutzerkonto, Cloud-Sicherung (E2E) und weitere Dienste
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Diese Funktionen sind standardmäßig deaktiviert und werden erst ausgeführt, wenn Sie sie
            selbst aktivieren:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>
              <strong className="text-foreground">
                Benutzerkonto (Anmeldung per Google / Supabase Auth):
              </strong>{" "}
              Für die optionale Anmeldung nutzen wir Supabase Auth (Region Frankfurt,{" "}
              <code className="rounded bg-muted px-1 text-xs">eu-central-1</code>) mit Google OAuth.
              Dabei werden Konto-Kennung, E-Mail-Adresse und technisch erforderliche Sitzungstoken
              verarbeitet. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
            </li>
            <li>
              <strong className="text-foreground">
                Ende-zu-Ende-verschlüsselte Cloud-Sicherung:
              </strong>{" "}
              Die Cloud-Sicherung wird vor dem Versand auf deinem Gerät Ende-zu-Ende-verschlüsselt
              (AES-256-GCM); wir haben keinen Zugriff auf dein Verschlüsselungs-Passwort, deinen
              Wiederherstellungsschlüssel oder die unverschlüsselten Inhalte — wir können deine
              Daten nicht lesen. Zusätzlich werden bis zu 10 der letzten
              Ende-zu-Ende-verschlüsselten Backup-Versionen (Verlauf) gespeichert, um dich vor
              versehentlichem Überschreiben zu schützen; ältere Versionen werden automatisch
              gelöscht. Bei Widerruf der Einwilligung („Einwilligung widerrufen &amp; Cloud
              löschen“) oder Löschung deines Kontos („Konto löschen“) wird der verschlüsselte
              Datensatz zusammen mit dem gesamten Verlauf in der aktiven Datenbank unverzüglich
              gelöscht. Aus technischen Gründen können verschlüsselte Kopien in automatischen
              Datenbank-Sicherungen unseres Hosting-Partners (Supabase) noch bis zum Ablauf der
              jeweiligen Backup-Aufbewahrungsfrist verbleiben und werden danach automatisch
              überschrieben; ohne deinen Schlüssel sind diese Sicherungen nicht lesbar.
            </li>
            <li>
              <strong className="text-foreground">Standort und Adresse:</strong> Vor dem ersten
              Zugriff auf Ihren Gerätestandort zeigt die App einen eigenen Einwilligungsdialog an.
              Ohne Ihre ausdrückliche Zustimmung fragt die App den Standort Ihres Geräts nicht ab.
              Nach Ihrer Zustimmung werden die Koordinaten ermittelt und lokal beim jeweiligen
              Eintrag gespeichert. Nur wenn Sie zusätzlich bestätigen, werden die Koordinaten an den
              Dienst <strong className="text-foreground">Nominatim</strong> der OpenStreetMap
              Foundation (Vereinigtes Königreich) übermittelt, um daraus eine Adresse zu ermitteln.
              Dabei erhält Nominatim technisch bedingt auch Ihre IP-Adresse. Lehnen Sie die
              Adressabfrage ab, bleiben lediglich die Koordinaten lokal gespeichert.
              <br />
              <strong className="text-foreground">Widerruf:</strong> Sie können Ihre Einwilligung
              jederzeit mit Wirkung für die Zukunft in der App unter{" "}
              <strong className="text-foreground">„Einstellungen → Datenschutz · Standort“</strong>{" "}
              widerrufen.
              <br />
              <strong className="text-foreground">Rechtsgrundlage:</strong> Ihre Einwilligung gemäß
              Art. 6 Abs. 1 lit. a DSGVO. Die Übermittlung an das Vereinigte Königreich erfolgt auf
              Grundlage des Angemessenheitsbeschlusses der Europäischen Kommission gemäß Art. 45
              DSGVO.
            </li>
            <li>
              <strong className="text-foreground">PIN und Passkey:</strong> PIN-Schutz und
              Geräte-Entsperrung (Passkey/WebAuthn) wirken ausschließlich lokal auf Ihrem Gerät.
              Biometrische Merkmale werden nicht an uns übermittelt.
            </li>
            <li>
              <strong className="text-foreground">Benachrichtigungen:</strong> Erinnerungen werden
              ausschließlich lokal durch Ihr Gerät angezeigt, sofern Sie dies im Browser erlauben.
              Es wird kein Push-Dienst eines Drittanbieters genutzt.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">6. Hosting, PWA und Server-Protokolle</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Die App wird über <strong className="text-foreground">Vercel Inc.</strong> (USA)
            ausgeliefert. Die Serverfunktionen laufen in der Region Frankfurt am Main (EU,{" "}
            <code className="rounded bg-muted px-1 text-xs">fra1</code>); statische App-Dateien
            werden über das weltweite Auslieferungsnetz (CDN) von Vercel bereitgestellt.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Bei jedem Aufruf verarbeitet Vercel technisch notwendige Verbindungsdaten
            (Server-Logfiles): IP-Adresse, Zeitpunkt des Abrufs, aufgerufene Adresse,
            Browser-Kennung (User-Agent) und HTTP-Statuscodes. Diese Daten dienen der sicheren und
            stabilen Auslieferung der App. Die Server-Protokolle stehen uns eine Stunde lang zur
            Verfügung und werden danach automatisch gelöscht.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Die App wird als Progressive Web App (PWA) mit einem Service Worker betrieben, der
            statische App-Dateien lokal auf Ihrem Gerät zwischenspeichert, damit die App auch
            offline funktioniert.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            <strong className="text-foreground">Rechtsgrundlage:</strong> Art. 6 Abs. 1 lit. f DSGVO
            (berechtigtes Interesse an der technischen Sicherheit und stabilen Bereitstellung der
            App). Mit Vercel besteht ein Auftragsverarbeitungsvertrag (Art. 28 DSGVO); die
            Datenübermittlung in die USA stützt sich auf das EU-US Data Privacy Framework bzw.
            EU-Standardvertragsklauseln.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">7. Deaktivierte Funktionen in Version 2.0.1</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Die Berechnung bzw. Schätzung von Entgeltfortzahlung im Krankheitsfall in Euro, die
            Spracheingabe (Web Speech API) sowie der KI-Assistent sind in Version 2.0.1 deaktiviert.
            Es werden keine Daten an Spracherkennungs- oder KI-Dienste übermittelt. Sollten solche
            Funktionen in einer späteren Version eingeführt werden, wird diese Datenschutzerklärung
            vorab entsprechend aktualisiert.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">8. Empfänger und Datenübermittlung</h2>
          <div className="mt-3 overflow-x-auto rounded-lg">
            <table className="w-full min-w-[46rem] border-collapse text-left text-xs text-muted-foreground [overflow-wrap:normal] [word-break:normal] hyphens-none">
              <thead>
                <tr>
                  <th className="min-w-[9rem] border-b px-3 py-2 font-semibold text-foreground">
                    Empfänger
                  </th>
                  <th className="min-w-[9rem] border-b px-3 py-2 font-semibold text-foreground">
                    Rolle
                  </th>
                  <th className="min-w-[9rem] border-b px-3 py-2 font-semibold text-foreground">
                    Daten
                  </th>
                  <th className="min-w-[9rem] border-b px-3 py-2 font-semibold text-foreground">
                    Sitz / Server
                  </th>
                  <th className="min-w-[9rem] border-b px-3 py-2 font-semibold text-foreground">
                    Grundlage der Übermittlung
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    <strong className="text-foreground">Vercel Inc.</strong>
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Auftragsverarbeiter</td>
                  <td className="border-b px-2 py-1.5 align-top">Verbindungsdaten, Auslieferung</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    USA / Funktionen Frankfurt (EU), weltweites CDN
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Art. 28 DSGVO; EU-US Data Privacy Framework / SCC
                  </td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    <strong className="text-foreground">Supabase Inc.</strong>
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Auftragsverarbeiter</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Konto-Daten, Einwilligungsnachweis, Ende-zu-Ende-verschlüsselte Cloud-Sicherung,
                    hochgeladene Dokumente (nur bei Nutzung)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    USA / Datenbank &amp; Storage Frankfurt (EU,{" "}
                    <code className="rounded bg-muted px-1 text-xs">eu-central-1</code>)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Art. 28 DSGVO; EU-US Data Privacy Framework / SCC
                  </td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    <strong className="text-foreground">Google Ireland Ltd.</strong>
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Eigener Verantwortlicher (OAuth-Anbieter)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Anmelde- und Profildaten für Google OAuth (nur bei Google-Anmeldung)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Irland / EU (ggf. USA)</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Art. 6 Abs. 1 lit. b DSGVO; EU-US Data Privacy Framework / SCC
                  </td>
                </tr>
                <tr>
                  <td className="border-b px-2 py-1.5 align-top">
                    <strong className="text-foreground">OpenStreetMap Foundation</strong>
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Eigener Verantwortlicher</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Koordinaten, IP-Adresse (nur nach Einwilligung und Bestätigung)
                  </td>
                  <td className="border-b px-2 py-1.5 align-top">Vereinigtes Königreich</td>
                  <td className="border-b px-2 py-1.5 align-top">
                    Angemessenheitsbeschluss (Art. 45 DSGVO)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Eine Weitergabe an sonstige Dritte, ein Verkauf von Daten oder die Einbindung von
            Werbung findet nicht statt.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">9. Speicherdauer und Löschung</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>
              <strong className="text-foreground">Lokale App-Daten:</strong> bleiben auf Ihrem Gerät
              gespeichert, bis Sie sie in der App oder über die Browser-Einstellungen löschen.
            </li>
            <li>
              <strong className="text-foreground">Backup-Verlauf (Cloud):</strong> höchstens die 10
              letzten verschlüsselten Versionen; ältere werden automatisch gelöscht, alle übrigen
              bei Widerruf der Einwilligung oder Kontolöschung.
            </li>
            <li>
              <strong className="text-foreground">Kontolöschung („Konto löschen“):</strong> Über
              „Konto löschen“ in den Einstellungen werden im aktiven System Konto, Dokumente,
              Ordner, Cloud-Sicherungen deiner App-Daten (technische Sicherungskopien des Anbieters
              sind davon nicht umfasst) sowie nach Bestätigung die lokalen Daten dieses Kontos auf
              dem Gerät entfernt.
            </li>
            <li>
              <strong className="text-foreground">Server-Protokolle:</strong> werden nach Ablauf der
              technischen Speicherfristen des Hosting-Anbieters gelöscht (siehe Abschnitt 6).
            </li>
          </ul>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">10. Ihre Rechte</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Sie haben nach der DSGVO folgende Rechte hinsichtlich der Sie betreffenden
            personenbezogenen Daten:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Recht auf Auskunft (Art. 15 DSGVO)</li>
            <li>Recht auf Berichtigung (Art. 16 DSGVO)</li>
            <li>Recht auf Löschung (Art. 17 DSGVO)</li>
            <li>Recht auf Einschränkung der Verarbeitung (Art. 18 DSGVO)</li>
            <li>Recht auf Datenübertragbarkeit (Art. 20 DSGVO)</li>
            <li>
              Widerspruchsrecht gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21
              DSGVO)
            </li>
            <li>
              Recht auf Widerruf erteilter Einwilligungen mit Wirkung für die Zukunft (Art. 7 Abs. 3
              DSGVO)
            </li>
          </ul>
          <p className="mt-2 text-sm text-muted-foreground">
            Sie können diese Rechte direkt in der App ausüben (Einträge bearbeiten, löschen, als
            PDF/Excel/JSON exportieren, die Cloud-Einwilligung unter „Einstellungen → Konto“
            widerrufen, Ihr Konto über „Konto löschen“ entfernen sowie die Standort-Einwilligung
            unter „Einstellungen → Datenschutz · Standort“ widerrufen). Für alle weiteren Anfragen
            wenden Sie sich bitte an die in Abschnitt 1 genannte E-Mail-Adresse.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Zudem haben Sie das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren, z.
            B. bei:
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            <strong className="text-foreground">
              Die Landesbeauftragte für den Datenschutz Niedersachsen
            </strong>
            <br />
            Prinzenstraße 5<br />
            30159 Hannover
            <br />
            Deutschland
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">11. Keine Tracker, Schriftarten und Änderungen</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Die App verwendet keine Analyse-, Werbe- oder Tracking-Dienste und setzt keine Cookies
            zu solchen Zwecken ein. Alle Schriftarten werden lokal mit der App ausgeliefert; es
            werden keine externen Schriftdienste (wie z. B. Google Fonts) geladen.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Wir passen diese Datenschutzerklärung an, wenn sich die Funktionen der App oder die
            rechtlichen Rahmenbedingungen ändern.
          </p>
        </section>
      </div>

      <nav className="mt-6 flex flex-wrap gap-3 text-sm" aria-label="Rechtliche Informationen">
        <Link className="underline underline-offset-4" to="/impressum">
          Impressum
        </Link>
        <Link className="underline underline-offset-4" to="/ki-hinweise">
          KI-Hinweise
        </Link>
        <Link className="underline underline-offset-4" to="/einstellungen">
          Einstellungen
        </Link>
      </nav>
    </LegalPageShell>
  );
}
