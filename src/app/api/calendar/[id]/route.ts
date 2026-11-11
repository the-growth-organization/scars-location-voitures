import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { db } from "@/db";
import { reservations } from "@/db/schema";
import { APP_BASE_URL } from "@/server/email";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (date: string, time: string | null, fallback: string) => `${date.replace(/-/g, "")}T${(time ?? fallback).slice(0, 5).replace(":", "")}00`;

/**
 * « Ajouter au calendrier » : fichier .ics de la réservation (départ → retour), avec l'agence, la référence,
 * le lien vers la réservation et un rappel la veille. Réservé au client de la réservation et à l'équipe.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/calendar/[id]">) {
  const user = (await auth())?.user;
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, id), with: { car: true, pickupAgency: true, returnAgency: true } });
  if (!r || (user.role === "client" && r.clientId !== user.id)) return new Response("Not found", { status: 404 });
  const t = await getTranslations({ locale: r.locale, namespace: "Calendar" });
  const car = `${r.car.brand} ${r.car.model}`;
  const pickup = r.pickupPlace ?? `${r.pickupAgency.name}, ${r.pickupAgency.address}, ${r.pickupAgency.city}`;
  const back = r.returnPlace ?? `${r.returnAgency.name}, ${r.returnAgency.address}, ${r.returnAgency.city}`;
  const link = `${APP_BASE_URL}/${r.locale}/account/reservations/${r.id}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dizy Cars//Reservation//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${r.id}@dizy-cars.com`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;TZID=Africa/Casablanca:${stamp(r.startDate, r.pickupTime, "10:00")}`,
    `DTEND;TZID=Africa/Casablanca:${stamp(r.endDate, r.returnTime, "10:00")}`,
    `SUMMARY:${esc(t("title", { car }))}`,
    `LOCATION:${esc(pickup)}`,
    `DESCRIPTION:${esc(t("details", { reference: r.reference, pickup, back, link }))}`,
    `URL:${link}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(t("alarm", { car }))}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="dizy-cars-${r.reference}.ics"`, "cache-control": "private, no-store" } });
}
