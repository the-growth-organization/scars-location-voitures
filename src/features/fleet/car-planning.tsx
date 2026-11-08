"use client";

import { CalendarDays, GanttChart, Table2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type View = "calendar" | "timeline" | "table";

/** Onglet Planning d'une voiture : ses réservations en calendrier, en frise (timeline) ou en tableau. */
export function CarPlanning({ calendar, timeline, table, initial = "calendar" }: { calendar: ReactNode; timeline: ReactNode; table: ReactNode; initial?: View }) {
  const t = useTranslations("CarFile");
  const [view, setView] = useState<View>(initial);
  const views: { id: View; Icon: typeof CalendarDays }[] = [
    { id: "calendar", Icon: CalendarDays },
    { id: "timeline", Icon: GanttChart },
    { id: "table", Icon: Table2 },
  ];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label={t("planningViews")} className="inline-flex rounded-xl bg-mist/60 p-1 text-sm font-semibold">
        {views.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-1.5 transition-colors", view === id ? "bg-paper text-ink shadow-sm" : "text-ink-3 hover:text-ink")}
          >
            <Icon className="size-4" />
            {t(`view.${id}`)}
          </button>
        ))}
      </div>
      {view === "calendar" && calendar}
      {view === "timeline" && timeline}
      {view === "table" && table}
    </div>
  );
}
