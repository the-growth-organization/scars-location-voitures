import { History } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EmptyState } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/utils";
import type { ClientEvent } from "@/server/queries/client-space";

/** Historique d'un client (son espace, ou sa fiche côté administrateur / gestionnaire). */
export async function ClientHistoryList({ events, locale, reservationsBase }: { events: ClientEvent[]; locale: string; reservationsBase: string }) {
  const t = await getTranslations("Account");
  if (!events.length) return <div className="rounded-[22px] border border-dashed border-mist-2"><EmptyState icon={<History />} title={t("historyEmpty")} /></div>;
  return (
    <ol className="space-y-3 border-s border-mist-2 ps-6">
      {events.map((ev, i) => (
        <li key={i} className="relative">
          <span className="absolute -start-[29px] top-1.5 size-2.5 rounded-full bg-majorelle ring-4 ring-chalk" aria-hidden />
          <p className="text-sm font-semibold text-ink">
            {t(`ev.${ev.kind}` as "ev.booked", { detail: ev.kind === "document" && ev.detail ? t(`doc.${ev.detail}` as "doc.id_front") : (ev.detail ?? "") })}
            {ev.reference && ev.reservationId && (
              <Link href={`${reservationsBase}/${ev.reservationId}`} className="ms-2 font-mono text-xs text-majorelle hover:underline" dir="ltr">{ev.reference}</Link>
            )}
          </p>
          <p className="text-xs text-ink-3">{formatDateTime(ev.at, locale)}</p>
        </li>
      ))}
    </ol>
  );
}
