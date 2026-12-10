import { createFileRoute, Link } from "@tanstack/react-router";

import { LegalPageShell } from "@/components/minijob/LegalPageShell";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({ meta: [{ title: "Datenschutz – MiniJob Tracker" }] }),
  component: DatenschutzPage,
});

function DatenschutzPage() {
  return (
    <LegalPageShell>
      <h1 className="text-3xl font-extrabold tracking-tight">Datenschutz</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Technische Datenschutzhinweise für MiniJob Tracker. Diese Seite ist noch keine endgültige
        rechtliche Datenschutzerklärung.
      </p>

      <div className="mt-6 space-y-4">
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-5">
          <h2 className="text-lg font-bold">Status vor dem öffentlichen Release</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Rechtsgrundlagen, Auftragsverarbeitung, Übermittlungen in Drittländer und verbindliche
            Löschfristen werden anwaltlich geprüft und danach in die endgültige Datenschutzerklärung
            übernommen. Die Angaben unten beschreiben die tatsächliche technische Funktionsweise von
            Version 1.0.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5" data-testid="datenschutz-local-only">
          <h2 className="text-lg font-bold">Version 1.0: nur auf deinem Gerät</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Es gibt kein Benutzerkonto, keine Registrierung und keine Cloud-Synchronisierung. Deine
            Einträge verlassen dein Gerät nicht. Daten werden nur dann an einen externen Dienst
            gesendet, wenn du die optionale Adressfunktion ausdrücklich bestätigst (siehe „Optionale
            Funktionen“). Beim Aufruf der App verarbeitet der Hosting-Anbieter technisch notwendige
            Verbindungsdaten.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Welche Daten werden verarbeitet?</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Arbeitszeiten, Schichten, Pausen, Stunden und Verdienstangaben.</li>
            <li>Angaben zu Arbeitgebern, Jobs, Zahlungen, Zielen, Notizen und Einstellungen.</li>
            <li>Abwesenheiten (Urlaub, Krankheit) als Tage bzw. Stunden.</li>
            <li>
              Optional: Fotos und Standortkoordinaten, die du selbst zu einem Eintrag hinzufügst.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Speicherung auf dem Gerät</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Alle Eingaben liegen ausschließlich im lokalen Speicher deines Browsers (localStorage).
            Beim Start bittet die App den Browser um dauerhaften Speicher
            (navigator.storage.persist()), damit Websitedaten nicht automatisch gelöscht werden. In
            den Einstellungen kannst du jederzeit eine Sicherung als JSON-Datei erstellen. Exporte
            (PDF, Excel, JSON) entstehen nur auf deinem Gerät. Die Daten bleiben, bis du sie in der
            App oder in den Browser-Einstellungen löschst.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5" data-testid="datenschutz-sick">
          <h2 className="text-lg font-bold">Krankheitstage</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Krankheitstage sind Angaben mit Gesundheitsbezug. Die App erfasst nur Datum und Tage
            bzw. Stunden, hat kein Feld für Diagnosen und berechnet in Version 1.0 keine
            Entgeltfortzahlung in Euro. Bitte trage keine Diagnosen in Notizen oder andere
            Freitextfelder ein. Diese Angaben bleiben auf deinem Gerät.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5" data-testid="datenschutz-optional">
          <h2 className="text-lg font-bold">Optionale Funktionen</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>
              Standort: Vor der ersten Abfrage zeigt die App einen eigenen Hinweis und fragt nach
              deiner Zustimmung („Erlauben“ / „Nicht erlauben“). Ohne Zustimmung wird der Standort
              nicht abgefragt. Die Koordinaten werden nur im jeweiligen Eintrag auf deinem Gerät
              gespeichert. Du kannst die Zustimmung jederzeit unter „Einstellungen → Datenschutz ·
              Standort“ widerrufen; bereits gespeicherte Koordinaten bleiben dabei erhalten.
            </li>
            <li>
              Adresse aus dem Standort: Nur nach einer zusätzlichen, gesonderten Bestätigung werden
              die Koordinaten an OpenStreetMap Nominatim gesendet. Dabei erhält der Dienst auch
              deine IP-Adresse. Lehnst du ab, bleiben nur die Koordinaten lokal.
            </li>
            <li>
              PIN und Geräte-Entsperrung wirken nur auf diesem Gerät. Erinnerungen werden lokal
              angezeigt, wenn du sie im Browser erlaubst.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border bg-card p-5" data-testid="datenschutz-tech-stand">
          <h2 className="text-lg font-bold">Technischer Stand der eingesetzten Dienste</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Beschreibung der aktuellen technischen Konfiguration – keine Angabe von
            Rechtsgrundlagen, Verträgen oder Löschfristen.
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>
              Vercel: Auslieferung der App (Serverfunktionen in der Region Frankfurt, EU; statische
              Dateien über ein weltweites Netz). Verarbeitet werden technisch notwendige
              Verbindungsdaten wie IP-Adresse, Zeitpunkt, aufgerufene Adresse und Browser-Kennung.
            </li>
            <li>
              OpenStreetMap Nominatim: Adresssuche aus dem Standort – nur nach ausdrücklicher
              Bestätigung im Eintrag-Dialog.
            </li>
            <li>
              Die App ist eine Progressive Web App; ein Service Worker speichert die App-Dateien auf
              deinem Gerät, damit sie auch offline funktioniert.
            </li>
            <li>
              Schriftarten werden von der App selbst ausgeliefert (kein Abruf bei Google Fonts). Es
              gibt keine Analyse-, Werbe- oder Tracking-Dienste.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border bg-card p-5" data-testid="datenschutz-disabled">
          <h2 className="text-lg font-bold">In Version 1.0 abgeschaltet</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Benutzerkonto mit Google-Anmeldung, Cloud-Sicherung, Dokumenten-Upload, Spracheingabe
            und KI-Assistent sind abgeschaltet. Es werden keine Daten an Cloud-, Anmelde-,
            Spracherkennungs- oder KI-Dienste übermittelt. Vor einer späteren Aktivierung wird diese
            Seite ergänzt.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Deine Rechte</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Die endgültige Erklärung enthält die Informationen zu Auskunft, Berichtigung, Löschung,
            Einschränkung, Widerspruch, Datenübertragbarkeit, Widerruf von Einwilligungen und
            Beschwerderechten. Da deine App-Daten nur auf deinem Gerät liegen, kannst du sie direkt
            in der App bearbeiten, löschen und exportieren. Kontakt: siehe Impressum.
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
