import { createFileRoute } from "@tanstack/react-router";
import { Plus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { JobDialog } from "@/components/minijob/JobDialog";
import { JobWalletCard } from "@/components/minijob/JobWalletCard";
import { OrdersCard } from "@/components/minijob/OrdersCard";
import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { ObjectsCard } from "@/components/minijob/ObjectsCard";
import { WorkCodesCard } from "@/components/minijob/WorkCodesCard";
import { CustomTasksCard } from "@/components/minijob/CustomTasksCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n";
import { formatEuro, monthNames, shiftsInMonth } from "@/lib/minijob/calc";
import { payrollTotals } from "@/lib/minijob/payroll";
import { resolveRate } from "@/lib/minijob/rate";
import { makeResolver } from "@/lib/minijob/resolve";
import {
  deleteCustomer,
  deleteProject,
  newId,
  saveCustomer,
  saveProject,
  updateSettings,
  useAppData,
} from "@/lib/minijob/store";
import { type Job } from "@/lib/minijob/types";

export const Route = createFileRoute("/jobs")({
  head: () => ({
    meta: [
      { title: "Jobs & Kunden – MiniJob Tracker" },
      {
        name: "description",
        content:
          "Beliebig viele Jobs mit Farbe, Stundenlohn, Arbeitgeber und Kontaktdaten verwalten – plus Kunden und Projekte.",
      },
      { property: "og:title", content: "Jobs & Kunden – MiniJob Tracker" },
      {
        property: "og:description",
        content: "Jobs, Wochenpläne, Zuschläge sowie Kunden und Projekte verwalten.",
      },
    ],
  }),
  component: JobsPage,
});

function JobsPage() {
  const { t } = useT();
  const { jobs, customers, projects, orders, objects, settings, shifts } = useAppData();
  const now = new Date();
  const monthLabel = monthNames()[now.getMonth()] ?? "";
  const monthShifts = shiftsInMonth(shifts, now.getFullYear(), now.getMonth());
  const resolve = useMemo(() => makeResolver(jobs, settings), [jobs, settings]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Job | null>(null);

  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <h1 className="text-2xl font-extrabold tracking-tight">{t("job.pageTitle")}</h1>

      <Tabs defaultValue="jobs" className="mt-4">
        <TabsList className="w-full">
          <TabsTrigger value="jobs" className="flex-1">
            {t("job.tabJobs")}
          </TabsTrigger>
          <TabsTrigger value="kunden" className="flex-1">
            {t("job.tabCustomers")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="jobs" className="mt-4 space-y-3">
          {jobs.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-8 text-center">
              <SpriteIcon name="empty-jobs" className="mx-auto h-16 w-24 text-muted-foreground" />
              <p className="mt-3 text-sm text-muted-foreground">{t("job.empty")}</p>
            </div>
          ) : null}

          {[...jobs]
            .sort((x, y) => Number(x.archived ?? false) - Number(y.archived ?? false))
            .map((job) => {
              const totals = payrollTotals(
                monthShifts.filter((s) => s.jobId === job.id),
                resolve,
                shifts,
              );
              return (
                <JobWalletCard
                  key={job.id}
                  job={job}
                  rate={resolveRate({ jobId: job.id }, jobs, settings).rate}
                  isDefault={settings.activeJobId === job.id}
                  monthLabel={monthLabel}
                  hours={totals.workedHours}
                  earnings={totals.earnings}
                  entries={shifts.filter((s) => s.jobId === job.id).length}
                  onEdit={() => {
                    setEditing(job);
                    setOpen(true);
                  }}
                  onMakeDefault={() => {
                    updateSettings({ activeJobId: job.id });
                    toast.success(t("job.setActiveToast", { name: job.name }));
                  }}
                />
              );
            })}

          <Button
            className="w-full"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="size-4" /> {t("job.add")}
          </Button>

          {orders.length > 0 ? (
            <div className="grid grid-cols-2 items-start gap-3">
              <OrdersCard orders={orders} jobs={jobs} />
            </div>
          ) : null}

          <CollapsibleCard
            title={t("job.catalogs")}
            summary={t("job.catalogsHint")}
            testId="job-catalogs"
            bare
          >
            <div className="space-y-3">
              <ObjectsCard objects={objects} />
              <WorkCodesCard workCodes={settings.workCodes ?? []} />
              <CustomTasksCard tasks={settings.customTasks ?? []} />
            </div>
          </CollapsibleCard>
        </TabsContent>

        <TabsContent value="kunden" className="mt-4 space-y-4">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold">{t("cust.title")}</h2>
            {customers.length === 0 ? (
              <div className="rounded-2xl border border-dashed p-6 text-center">
                <Users className="mx-auto size-7 text-muted-foreground" />
                <p className="mt-2 text-xs text-muted-foreground">{t("cust.empty")}</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {customers.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between rounded-2xl border bg-card p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold">{c.name}</p>
                      {c.rate ? (
                        <p className="text-xs text-muted-foreground">
                          {formatEuro(c.rate)}
                          {t("job.perHour")}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => deleteCustomer(c.id)}
                    >
                      {t("action.delete")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <AddCustomer />
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">{t("cust.projectsTitle")}</h2>
            <ul className="space-y-2">
              {projects.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-2xl border bg-card p-3"
                >
                  <div>
                    <p className="text-sm font-semibold">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {customers.find((c) => c.id === p.customerId)?.name ?? t("cust.noCustomer")}
                      {p.rate ? ` · ${formatEuro(p.rate)}${t("job.perHour")}` : ""}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => deleteProject(p.id)}
                  >
                    {t("action.delete")}
                  </Button>
                </li>
              ))}
            </ul>
            <AddProject />
          </section>
        </TabsContent>
      </Tabs>

      <JobDialog
        open={open}
        onOpenChange={setOpen}
        job={editing}
        defaultRate={settings.defaultRate}
      />
    </main>
  );
}

function AddCustomer() {
  const { t } = useT();
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");

  return (
    <div className="space-y-2 rounded-2xl border bg-card p-3">
      <Label className="text-xs">{t("cust.newCustomer")}</Label>
      <div className="flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("cust.namePlaceholder")}
        />
        <Input
          className="w-24"
          type="number"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          placeholder={t("cust.ratePlaceholder")}
        />
        <Button
          onClick={() => {
            if (!name.trim()) return;
            const customer = {
              id: newId(),
              name: name.trim(),
              ...(rate ? { rate: Number(rate.replace(",", ".")) } : {}),
            };
            saveCustomer(customer);
            setName("");
            setRate("");
            toast.success(t("cust.created"));
          }}
        >
          <Plus className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function AddProject() {
  const { t } = useT();
  const { customers } = useAppData();
  const [name, setName] = useState("");
  const [customerId, setCustomerId] = useState("");

  return (
    <div className="space-y-2 rounded-2xl border bg-card p-3">
      <Label className="text-xs">{t("cust.newProject")}</Label>
      <div className="flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("cust.projectNamePlaceholder")}
        />
        <select
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          className="h-9 rounded-md border bg-background px-2 text-sm"
          aria-label={t("cust.customerOption")}
        >
          <option value="">{t("cust.customerOption")}</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Button
          onClick={() => {
            if (!name.trim()) return;
            saveProject({ id: newId(), name: name.trim(), customerId });
            setName("");
            toast.success(t("cust.projectCreated"));
          }}
        >
          <Plus className="size-4" />
        </Button>
      </div>
    </div>
  );
}
