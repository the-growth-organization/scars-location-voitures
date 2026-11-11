import { CalendarPlus, Download } from "lucide-react";
import { getTranslations } from "next-intl/server";

const stamp = (date: string, time: string | null) => `${date.replace(/-/g, "")}T${(time ?? "10:00").slice(0, 5).replace(":", "")}00`;

/**
 * « Ajouter au calendrier » à la fin de la réservation : Google Agenda (lien pré-rempli) ou fichier .ics
 * (Apple Calendrier, Outlook et les autres), du départ au retour, avec l'agence et un rappel la veille.
 */
export async function AddToCalendar({ r, link }: { r: { id: string; reference: string; startDate: string; endDate: string; pickupTime: string | null; returnTime: string | null; car: string; pickup: string; back: string; locale: string }; link: string }) {
  const t = await getTranslations({ locale: r.locale, namespace: "Calendar" });
  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: "TEMPLATE",
    text: t("title", { car: r.car }),
    dates: `${stamp(r.startDate, r.pickupTime)}/${stamp(r.endDate, r.returnTime)}`,
    ctz: "Africa/Casablanca",
    location: r.pickup,
    details: t("details", { reference: r.reference, pickup: r.pickup, back: r.back, link }),
  })}`;
  const btn = "inline-flex items-center gap-2 rounded-xl border border-mist-2 bg-paper px-3.5 py-2 text-sm font-semibold text-ink hover:border-majorelle hover:text-majorelle";
  return (
    <section className="no-print mt-4 flex flex-wrap items-center gap-3 rounded-[22px] border border-mist bg-paper p-4 sm:px-5">
      <p className="me-auto flex items-center gap-2 text-sm font-bold text-ink">
        <CalendarPlus className="size-4 text-majorelle" />
        {t("add")}
      </p>
      <a href={google} target="_blank" rel="noopener noreferrer" className={btn}>
        <CalendarPlus className="size-4" />
        {t("google")}
      </a>
      <a href={`/api/calendar/${r.id}`} className={btn}>
        <Download className="size-4" />
        {t("ics")}
      </a>
    </section>
  );
}
