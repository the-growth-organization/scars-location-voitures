"use client";

import { useLocale, useTranslations } from "next-intl";
import { Panel } from "@/components/ui/misc";
import { intlLocale } from "@/i18n/config";
import { cn, formatDate } from "@/lib/utils";
import type { CarDayKind, CarLiveStatus } from "@/server/queries/car-status";
import { STATUS_STYLE, useStatusLabel } from "./car-status";

const KINDS: CarDayKind[] = ["available", "pending", "rented", "extended", "returned", "repair", "deactivated"];

/** Statut de la voiture aujourd'hui, puis jour par jour de 2 mois avant à 3 mois après. */
export function CarStatusTimeline({ live, days, today }: { live: CarLiveStatus; days: { date: string; kind: CarDayKind; ref?: string }[]; today: string }) {
  const t = useTranslations("CarStatus");
  const locale = useLocale();
  const label = useStatusLabel();
  const months = new Map<string, typeof days>();
  for (const d of days) months.set(d.date.slice(0, 7), [...(months.get(d.date.slice(0, 7)) ?? []), d]);
  const monthName = (ym: string) => new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric" }).format(new Date(`${ym}-15T12:00:00Z`));

  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wide text-ink-3 uppercase">{t("today", { date: formatDate(today, locale) })}</p>
          <p className={cn("mt-1 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold", STATUS_STYLE[live.kind].badge)}>
            <span className={cn("size-2 rounded-full", STATUS_STYLE[live.kind].dot)} />
            {label(live)}
          </p>
        </div>
        <p className="text-sm text-ink-3">{t("range")}</p>
      </div>
      <div className="scroll-thin mt-5 overflow-x-auto">
        <div className="min-w-max space-y-2">
          {Array.from(months).map(([ym, list]) => {
            const lead = Number(list[0].date.slice(8, 10)) - 1;
            return (
              <div key={ym} className="flex items-center gap-3">
                <span className="w-32 shrink-0 text-xs font-semibold text-ink-2 capitalize">{monthName(ym)}</span>
                <div className="flex gap-[3px]">
                  {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} className="h-7 w-5" />)}
                  {list.map((d) => (
                    <span
                      key={d.date}
                      title={`${formatDate(d.date, locale)} · ${t(d.kind)}${d.ref ? ` · ${d.ref}` : ""}`}
                      className={cn(
                        "grid h-7 w-5 place-items-center rounded-[4px] text-[9px] font-semibold tabular",
                        STATUS_STYLE[d.kind].cell,
                        d.kind === "available" && "text-palm",
                        d.date === today && "ring-2 ring-ink ring-offset-1 ring-offset-paper",
                      )}
                    >
                      {Number(d.date.slice(8, 10))}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-3 text-xs text-ink-3">
        {KINDS.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className={cn("size-3 rounded-sm", STATUS_STYLE[k].cell)} />{t(k)}</span>
        ))}
      </div>
    </Panel>
  );
}
