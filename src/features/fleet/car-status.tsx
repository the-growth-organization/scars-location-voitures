"use client";

import { Check, ChevronDown, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Link, useRouter } from "@/i18n/navigation";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { setCarMaintenance } from "@/server/actions/fleet";
import type { CarDayKind, CarLiveStatus } from "@/server/queries/car-status";
import { DeactivateCarButton } from "./deactivate-car";

/** Couleur de chaque statut (badge, frise du calendrier, légende). */
export const STATUS_STYLE: Record<CarDayKind, { dot: string; cell: string; badge: string }> = {
  available: { dot: "bg-palm", cell: "bg-palm/15", badge: "bg-palm-soft text-palm" },
  pending: { dot: "bg-saffron", cell: "bg-saffron/40", badge: "bg-saffron/15 text-saffron-ink" },
  rented: { dot: "bg-majorelle", cell: "bg-majorelle text-white", badge: "bg-majorelle/10 text-majorelle" },
  extended: { dot: "bg-[#8b5cf6]", cell: "bg-[#8b5cf6] text-white", badge: "bg-[#8b5cf6]/12 text-[#7c3aed]" },
  returned: { dot: "bg-[#0ea5e9]", cell: "bg-[#0ea5e9]/70 text-white", badge: "bg-[#0ea5e9]/12 text-[#0284c7]" },
  repair: { dot: "bg-[#e8aa28]", cell: "bg-[repeating-linear-gradient(45deg,#f3d18a,#f3d18a_4px,#e8aa28_4px,#e8aa28_8px)]", badge: "bg-saffron/20 text-saffron-ink" },
  deactivated: { dot: "bg-ink-3", cell: "bg-ink-3/40", badge: "bg-mist text-ink-2" },
};

/** Libellé complet : « Louée jusqu'au 12 déc. », « En réparation depuis le… »… */
export function useStatusLabel() {
  const t = useTranslations("CarStatus");
  const locale = useLocale();
  const today = new Date().toISOString().slice(0, 10);
  return (s: CarLiveStatus) =>
    s.until && s.until < today
      ? t("overdue", { date: formatDate(s.until, locale) })
      : s.until
      ? t(`${s.kind}Until`, { date: formatDate(s.until, locale) })
      : s.since
        ? t(`${s.kind}Since`, { date: s.kind === "returned" ? formatDateTime(s.since, locale) : formatDate(s.since, locale) })
        : t(s.kind);
}

/**
 * Statut de la voiture en haut de sa fiche, modifiable : Disponible, En réparation ou Désactivée.
 * Louée, prolongée et remise découlent des réservations (clés remises, prolongation acceptée, retour).
 */
export function CarStatusControl({ carId, name, status, base, readOnly }: { carId: string; name: string; status: CarLiveStatus; base: string; readOnly?: boolean }) {
  const t = useTranslations("CarStatus");
  const te = useTranslations("Errors");
  const label = useStatusLabel();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const choose = (k: "available" | "repair" | "deactivated") => {
    setOpen(false);
    if (k === "deactivated") return setDeactivating(true);
    const wantRepair = k === "repair";
    if (wantRepair === (status.kind === "repair")) return;
    start(async () => {
      const r = await setCarMaintenance(carId, wantRepair);
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      toast.success(t("changed"));
      router.refresh();
    });
  };
  const fromReservations = status.kind === "rented" || status.kind === "extended" || status.kind === "pending";
  const options: { k: CarDayKind; selectable: boolean }[] = [
    { k: "available", selectable: !fromReservations },
    { k: "rented", selectable: false },
    { k: "extended", selectable: false },
    { k: "returned", selectable: false },
    { k: "repair", selectable: !fromReservations },
    { k: "deactivated", selectable: !fromReservations },
  ];
  const isChecked = (k: CarDayKind) => k === status.kind;

  return (
    <div ref={ref} className="relative inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={readOnly || pending || status.kind === "deactivated"}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn("inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold transition-colors disabled:cursor-default", STATUS_STYLE[status.kind].badge)}
      >
        <span className={cn("size-2 rounded-full", STATUS_STYLE[status.kind].dot)} />
        {label(status)}
        {!readOnly && status.kind !== "deactivated" && <ChevronDown className="size-3.5 opacity-70" />}
      </button>
      {status.reservationId && (
        <Link href={`${base}/reservations/${status.reservationId}`} className="text-xs font-medium text-ink-3 hover:text-ink hover:underline">
          {status.reference} · {status.client}
        </Link>
      )}
      {open && (
        <div role="listbox" aria-label={t("change")} className="absolute start-0 top-full z-30 mt-2 w-72 rounded-xl border border-mist bg-paper p-1.5 shadow-xl">
          <p className="px-2.5 pt-1.5 pb-2 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{t("change")}</p>
          {options.map(({ k, selectable }) => (
            <button
              key={k}
              type="button"
              role="option"
              aria-selected={isChecked(k)}
              disabled={!selectable}
              onClick={() => choose(k as "available" | "repair" | "deactivated")}
              className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-sm", selectable ? "text-ink hover:bg-chalk" : "cursor-default text-ink-3")}
            >
              <span className={cn("grid size-4 shrink-0 place-items-center rounded border", isChecked(k) ? "border-majorelle bg-majorelle text-white" : "border-mist-2")}>
                {isChecked(k) && <Check className="size-3" />}
              </span>
              <span className={cn("size-2 shrink-0 rounded-full", STATUS_STYLE[k].dot)} />
              <span className="flex-1">{t(k)}</span>
              {!selectable && <Lock className="size-3.5 opacity-60" />}
            </button>
          ))}
          <p className="px-2.5 pt-2 pb-1 text-xs text-ink-3">{fromReservations ? t("lockedHint") : t("autoHint")}</p>
        </div>
      )}
      <DeactivateCarButton id={carId} name={name} open={deactivating} onOpenChange={setDeactivating} trigger={false} />
    </div>
  );
}
