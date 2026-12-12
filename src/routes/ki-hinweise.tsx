import { createFileRoute, Link } from "@tanstack/react-router";

import { LegalPageShell } from "@/components/minijob/LegalPageShell";
import { useAiAvailability } from "@/hooks/use-ai-availability";

export const Route = createFileRoute("/ki-hinweise")({
  head: () => ({ meta: [{ title: "KI-Hinweise – MiniJob Tracker" }] }),
  component: AiNoticePage,
});

function AiNoticePage() {
  const availability = useAiAvailability();
  return (
    <LegalPageShell>
      <h1 className="text-3xl font-extrabold tracking-tight">KI-Hinweise</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Technische Informationen zur optionalen Nutzung des KI-Assistenten.
      </p>

      {availability !== "enabled" ? (
        <section
          className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/5 p-5"
          data-testid="ki-hinweise-unavailable"
        >
          <h2 className="text-lg font-bold">KI vorübergehend nicht verfügbar</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Der KI-Assistent ist in Version 1.0 der App abgeschaltet. Solange er deaktiviert ist,
            werden keine Anfragen und keine Daten an KI-Dienste gesendet (siehe
            Datenschutzerklärung, Abschnitt 7). Die folgenden Angaben beschreiben ausschließlich die
            vorgesehene Architektur für den Fall, dass der Assistent später wieder angeboten wird;
            sie gelten in Version 1.0 nicht.
          </p>
        </section>
      ) : null}

      <div className="mt-6 space-y-4">
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-5">
          <h2 className="text-lg font-bold">Vor einer späteren Aktivierung</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Diese Seite beschreibt die technische Architektur des abgeschalteten Assistenten. Vor
            einer Aktivierung wird die Datenschutzerklärung um die dann eingesetzten KI-Dienste und
            ihre datenschutzrechtliche Einordnung ergänzt.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Welche Daten können übertragen werden?</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Je nach Anfrage kann der Assistent Arbeitszeiten, Jobs, Stundenlöhne, Verdienstwerte,
            Monatswerte und gesetzliche Grenzwerte als Kontext erhalten. Der aktuelle Chat-Kontext
            wird durch die Anwendung begrenzt; die Anfrage wird anschließend an den konfigurierten
            KI-Dienst weitergegeben.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Aktuelle technische Provider</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Gemini: LLM-Verarbeitung der KI-Antwort.</li>
            <li>
              Tavily: optionale Web-Suche bei Fragen, für die aktuelle Informationen benötigt
              werden.
            </li>
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            Welche konkreten Modelle, Konten, Regionen, Auftragsverarbeiter und Speicheroptionen in
            Produktion verwendet werden, muss vor dem Release anhand der Deployment-Konfiguration
            und der Verträge geprüft werden.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Datensparsamkeit</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Der Assistent sollte nur den Kontext erhalten, der für die konkrete Funktion
            erforderlich ist. Nutzer können sensible Arbeits- und Verdienstinformationen enthalten;
            deshalb ist die KI-Funktion als optionaler Bestandteil der App zu behandeln.
          </p>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-bold">Kein Ersatz für Rechtsberatung</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Antworten des Assistenten sind informative Hilfestellung und ersetzen keine individuelle
            Rechts-, Steuer- oder Sozialversicherungsberatung.
          </p>
        </section>
      </div>

      <nav className="mt-6 flex flex-wrap gap-3 text-sm" aria-label="Rechtliche Informationen">
        <Link className="underline underline-offset-4" to="/impressum">
          Impressum
        </Link>
        <Link className="underline underline-offset-4" to="/datenschutz">
          Datenschutz
        </Link>
        <Link className="underline underline-offset-4" to="/einstellungen">
          Einstellungen
        </Link>
      </nav>
    </LegalPageShell>
  );
}
