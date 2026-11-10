"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { addInspection } from "@/server/actions/car-file";
import { transitionReservation } from "@/server/actions/reservations";
import type { StaffReservationRow } from "@/server/queries/reservations";
import type { ReservationStatus } from "@/db/schema";
import { FuelGauge } from "@/features/fleet/car-file/inspections-tab";

type Row = StaffReservationRow;
type Draft = { mileage: string; fuel: number; damages: string };

/**
 * Actions groupées de la liste des réservations :
 * - Confirmer : un état des lieux de départ rapide (kilométrage, carburant, dégâts) par réservation, puis confirmation ;
 * - Refuser : un motif commun.
 * Seules les réservations en attente que l'utilisateur peut valider sont concernées.
 */
export function BulkReservationActions({
  selected,
  canValidate,
  onDone,
}: {
  selected: Row[];
  canValidate: (r: Row) => boolean;
  onDone: (ids: string[], status: ReservationStatus) => void;
}) {
  const t = useTranslations("Reservations");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"confirm" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const eligible = selected.filter((r) => r.status === "pending" && canValidate(r));

  const open = (m: "confirm" | "reject") => {
    setDrafts(Object.fromEntries(eligible.map((r) => [r.id, { mileage: String(r.carMileage ?? 0), fuel: 8, damages: "" }])));
    setReason("");
    setMode(m);
  };
  const setDraft = (id: string, d: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...d } }));

  const run = () =>
    start(async () => {
      const done: string[] = [];
      let failed = 0;
      for (const r of eligible) {
        if (mode === "confirm") {
          const d = drafts[r.id];
          const ins = await addInspection(r.carId, { kind: "departure", reservationId: r.id, mileage: d.mileage, fuelEighths: d.fuel, damages: d.damages, notes: "", signedByName: "" }, [], null);
          if (!ins.ok) {
            failed++;
            toast.error(`${r.reference} · ${te(ins.error as "unknown")}`);
            continue;
          }
        }
        const res = await transitionReservation(r.id, mode === "confirm" ? "confirm" : "reject", mode === "reject" ? { reason } : {});
        if (res.ok) done.push(r.id);
        else {
          failed++;
          toast.error(`${r.reference} · ${te(res.error as "unknown")}`);
        }
      }
      if (done.length) {
        toast.success(t(mode === "confirm" ? "bulkConfirmed" : "bulkRejected", { count: done.length }));
        onDone(done, mode === "confirm" ? "confirmed" : "rejected");
      }
      if (!failed) setMode(null);
      router.refresh();
    });

  if (!eligible.length) return null;
  const mileageOk = eligible.every((r) => /^\d+$/.test(drafts[r.id]?.mileage ?? ""));

  return (
    <>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => open("confirm")}>
        <CheckCircle2 />
        {t("bulkConfirm")} ({eligible.length})
      </Button>
      <Button size="sm" variant="dangerOutline" disabled={pending} onClick={() => open("reject")}>
        <XCircle />
        {t("bulkReject")} ({eligible.length})
      </Button>
      <Dialog open={mode !== null} onOpenChange={(o) => !o && !pending && setMode(null)}>
        <DialogContent
          className="max-w-2xl"
          closeLabel={tc("close")}
          title={t(mode === "confirm" ? "bulkConfirmTitle" : "bulkRejectTitle", { count: eligible.length })}
          description={mode === "confirm" ? t("bulkConfirmHint") : undefined}
        >
          {mode === "confirm" ? (
            <div className="space-y-3">
              {eligible.map((r) => (
                <div key={r.id} className="rounded-xl border border-mist p-3">
                  <p className="mb-2 text-sm font-semibold text-ink">
                    <span dir="ltr" className="font-mono text-xs">{r.reference}</span> · {r.car} ({r.plate}) · {r.driver}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                    <Field label={t("inspMileage")} required>
                      {(p) => <Input {...p} inputMode="numeric" dir="ltr" value={drafts[r.id]?.mileage ?? ""} onChange={(e) => setDraft(r.id, { mileage: e.target.value.replace(/\D/g, "") })} />}
                    </Field>
                    <Field label={t("inspFuel")}>{() => <FuelGauge value={drafts[r.id]?.fuel ?? 8} onChange={(v) => setDraft(r.id, { fuel: v })} />}</Field>
                  </div>
                  <Field label={t("inspDamages")} className="mt-2">
                    {(p) => <Textarea {...p} rows={2} value={drafts[r.id]?.damages ?? ""} onChange={(e) => setDraft(r.id, { damages: e.target.value })} />}
                  </Field>
                </div>
              ))}
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-2">{eligible.map((r) => r.reference).join(", ")}</p>
              <Field label={t("reasonLabel")} required>
                {(p) => <Textarea {...p} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />}
              </Field>
            </>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => setMode(null)}>{tc("cancel")}</Button>
            {mode === "confirm" ? (
              <Button loading={pending} disabled={!mileageOk} onClick={run}>
                <CheckCircle2 />
                {t("bulkConfirm")}
              </Button>
            ) : (
              <Button variant="danger" loading={pending} disabled={reason.trim().length < 3} onClick={run}>
                <XCircle />
                {t("bulkReject")}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
