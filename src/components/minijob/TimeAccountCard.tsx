import { Scale } from "lucide-react";

import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { useT } from "@/lib/i18n";
import { formatHours } from "@/lib/minijob/calc";
import type { FestMonthAccount } from "@/lib/minijob/fest-time-account";
import { cn } from "@/lib/utils";

interface TimeAccountCardProps {
  account: FestMonthAccount;
  monthLabel: string;
  year: number;
}

export function TimeAccountCard({ account, monthLabel, year }: TimeAccountCardProps) {
  const { t } = useT();
  const saldoPositive = account.saldo >= 0;
  const rows = [
    [t("timeAccount.soll"), formatHours(account.soll)],
    [t("timeAccount.ist"), formatHours(account.ist)],
    [t("timeAccount.vacation"), String(account.vacationDays)],
    [t("timeAccount.sick"), String(account.sickDays)],
  ] as const;

  return (
    <CollapsibleCard
      title={t("timeAccount.title")}
      icon={<Scale className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
      testId="time-account"
      summary={
        <>
          <span
            className={cn(
              "text-base font-bold",
              saldoPositive ? "text-primary" : "text-destructive",
            )}
          >
            {saldoPositive ? "+" : ""}
            {formatHours(account.saldo)}
          </span>{" "}
          · {t("timeAccount.saldo")}
        </>
      }
    >
      <p className="text-xs text-muted-foreground">
        {monthLabel} {year}
      </p>
      <dl className="mt-1 divide-y text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </CollapsibleCard>
  );
}
