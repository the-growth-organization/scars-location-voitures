import "server-only";
import { eq, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { clientProfiles, reservations, users } from "@/db/schema";
import { formatDate, formatMoney } from "@/lib/utils";
import { APP_BASE_URL } from "@/server/email";
import { phoneRoute, sendPhoneMessage } from "@/server/phone-messages";
import { issuePasswordToken } from "@/server/tokens";
import { CLIENT_DOC_KINDS, latestClientDocuments } from "@/server/queries/client-documents";

export type PhoneEvent = "received" | "confirmed" | "rejected" | "cancelled" | "contract_signed";

/**
 * Client sans email : il reçoit automatiquement, sans clic de l'équipe, les étapes de sa réservation
 * par WhatsApp (s'il a un numéro WhatsApp) ou sinon par SMS. Mêmes textes que les boutons WhatsApp de la fiche.
 * Un client sans mot de passe reçoit un lien personnel (48 h, usage unique) pour accéder à sa réservation.
 */
export async function phoneNotifyReservation(reservationId: string, event: PhoneEvent, reason?: string | null) {
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true, client: true, pickupAgency: true, returnAgency: true } });
  if (!r) return;
  const [p] = await db.select({ whatsapp: clientProfiles.whatsapp, firstName: clientProfiles.firstName }).from(clientProfiles).where(eq(clientProfiles.userId, r.clientId)).limit(1);
  const route = phoneRoute({ email: r.client.email, whatsapp: p?.whatsapp, phone: r.client.phone || r.driverPhone });
  if (!route) return;
  const [u] = await db.select({ hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL` }).from(users).where(eq(users.id, r.clientId)).limit(1);
  const l = r.locale;
  const tw = await getTranslations({ locale: l, namespace: "WhatsApp" });
  const ta = await getTranslations({ locale: l, namespace: "Account" });

  // Lien vers sa réservation (ou son contrat) : lien personnel s'il n'a pas encore de mot de passe.
  const page = event === "confirmed" ? `/contract/${r.id}` : event === "contract_signed" ? `/contract/${r.id}?download=1` : `/account/reservations/${r.id}`;
  const personal = !u?.hasPassword && event !== "rejected" && event !== "cancelled";
  const link = personal
    ? `${APP_BASE_URL}/${l}/set-password?token=${await issuePasswordToken(r.clientId, "invite", 48)}&next=${encodeURIComponent(page)}`
    : `${APP_BASE_URL}/${l}${page}`;

  const docs = await latestClientDocuments(r.clientId);
  const missing = CLIENT_DOC_KINDS.filter((k) => !docs[k]).map((k) => ta(`doc.${k}`));
  const vars = {
    name: p?.firstName || r.driverFirstName,
    reference: r.reference,
    car: `${r.car.brand} ${r.car.model}`,
    start: `${formatDate(r.startDate, l)}${r.pickupTime ? ` ${r.pickupTime.slice(0, 5)}` : ""}`,
    end: `${formatDate(r.endDate, l)}${r.returnTime ? ` ${r.returnTime.slice(0, 5)}` : ""}`,
    agency: r.pickupPlace ?? `${r.pickupAgency.name}, ${r.pickupAgency.city} (${r.pickupAgency.address})`,
    returnAgency: r.returnPlace ?? `${r.returnAgency.name}, ${r.returnAgency.city} (${r.returnAgency.address})`,
    total: formatMoney(r.totalPrice, l),
    docs: missing.length ? tw("docsMissing", { list: missing.join(", ") }) : tw("docsOk"),
    link,
    // WhatsApp affiche l'aperçu du premier lien (photo de la voiture) ; inutile par SMS.
    carLink: route.channel === "whatsapp" ? `${APP_BASE_URL}/${l}/cars/${r.car.id}` : "",
    reason: reason || "—",
    alternatives: `${APP_BASE_URL}/${l}/cars?start=${r.startDate}&end=${r.endDate}&dispo=1`,
  };
  const key =
    event === "received" ? "received" : event === "confirmed" ? (personal ? "contractLink" : "confirm") : event === "rejected" ? "rejected" : event === "cancelled" ? "cancelled" : "contractSigned";
  const text = tw(key, vars).replace(/^\s+/, "");
  await sendPhoneMessage(route.channel, `reservation_${event}`, route.to, text, vars.name);
}

/** Variante qui n'échoue jamais (appelée après une action de l'utilisateur). */
export function phoneNotifySafe(reservationId: string, event: PhoneEvent, reason?: string | null) {
  return phoneNotifyReservation(reservationId, event, reason).catch((e) => console.error(`[sms] réservation ${event}`, e));
}
