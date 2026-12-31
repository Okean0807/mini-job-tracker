import { useState } from "react";

import { AbsenceDialog } from "@/components/minijob/AbsenceDialog";
import { ShiftDialog } from "@/components/minijob/ShiftDialog";
import type { AbsenceKind } from "@/lib/minijob/absence-range";
import { isoDate } from "@/lib/minijob/calc";
import { useAppData } from "@/lib/minijob/store";

/** Neuer Eintrag von jeder Seite aus (Dock „+“); lazy geladen. Bearbeiten bleibt auf der Übersicht. */
export default function NewEntryDialogs({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { shifts, jobs, customers, projects, objects, settings } = useAppData();
  const [absence, setAbsence] = useState<{ kind: AbsenceKind; date: string } | null>(null);
  const today = isoDate(new Date());
  return (
    <>
      <ShiftDialog
        open={open}
        onOpenChange={onOpenChange}
        date={today}
        shift={null}
        shiftId={null}
        jobs={jobs}
        customers={customers}
        projects={projects}
        settings={settings}
        objects={objects}
        history={shifts}
        onRequestAbsence={(kind, date) => {
          onOpenChange(false);
          setAbsence({ kind, date });
        }}
      />
      <AbsenceDialog
        open={absence !== null}
        onOpenChange={(next) => {
          if (!next) setAbsence(null);
        }}
        jobs={jobs}
        shifts={shifts}
        seed={null}
        defaultFrom={absence?.date ?? today}
        defaultKind={absence?.kind ?? "urlaub"}
        activeJobId={settings.activeJobId}
      />
    </>
  );
}
