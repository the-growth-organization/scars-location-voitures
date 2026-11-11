import "server-only";
import { eq, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { clientProfiles, reservations, users } from "@/db/schema";
import { formatDate, formatMoney } from "@/lib/utils";
import { APP_BASE_URL } from "@/server/email";
import { phoneRoute, sendPhoneMessage, type PhoneChannel } from "@/server/phone-messages";
import { issuePasswordToken } from "@/server/tokens";
import { startTracking } from "@/server/message-tracking";
import { CLIENT_DOC_KINDS, latestClientDocuments } from "@/server/queries/client-documents";

/** Événements automatiques (client sans email) et rappels envoyés depuis la fiche de la réservation. */
export type PhoneEvent = "received" | "confirmed" | "rejected" | "cancelled" | "contract_signed";
export type ClientMessageKind = PhoneEvent | "contract_reminder" | "pickup_reminder" | "return_reminder";

/**
 * Prépare le message d'une étape pour le client, dans sa langue : texte (mêmes textes que WhatsApp), lien vers
 * sa réservation ou son contrat (lien personnel de 48 h s'il n'a pas de mot de passe) et le canal à utiliser :
 * email s'il en a un, sinon WhatsApp s'il a un numéro WhatsApp, sinon SMS.
 */
export async function buildClientMessage(reservationId: string, kind: ClientMessageKind, reason?: string | null) {
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true, client: true, pickupAgency: true, returnAgency: true } });
  if (!r) return null;
  const [p] = await db.select({ whatsapp: clientProfiles.whatsapp, firstName: clientProfiles.firstName }).from(clientProfiles).where(eq(clientProfiles.userId, r.clientId)).limit(1);
  const phone = phoneRoute({ email: null, whatsapp: p?.whatsapp, phone: r.client.phone || r.driverPhone });
  const channel: "email" | PhoneChannel | null = r.client.email ? "email" : (phone?.channel ?? null);
  const [u] = await db.select({ hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL` }).from(users).where(eq(users.id, r.clientId)).limit(1);
  const l = r.locale;
  const tw = await getTranslations({ locale: l, namespace: "WhatsApp" });
  const ta = await getTranslations({ locale: l, namespace: "Account" });

  const page =
    kind === "confirmed" || kind === "contract_reminder"
      ? `/contract/${r.id}`
      : kind === "contract_signed"
        ? `/contract/${r.id}?download=1`
        : `/account/reservations/${r.id}`;
  const personal = !u?.hasPassword && kind !== "rejected" && kind !== "cancelled";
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
    // WhatsApp affiche l'aperçu du premier lien (photo de la voiture) ; inutile par SMS et par email.
    carLink: channel === "whatsapp" ? `${APP_BASE_URL}/${l}/cars/${r.car.id}` : "",
    reason: reason || "—",
    alternatives: `${APP_BASE_URL}/${l}/cars?start=${r.startDate}&end=${r.endDate}&dispo=1`,
  };
  const key = {
    received: "received",
    confirmed: personal ? "contractLink" : "confirm",
    rejected: "rejected",
    cancelled: "cancelled",
    contract_signed: "contractSigned",
    contract_reminder: "contractReminder",
    pickup_reminder: "reminder",
    return_reminder: "return",
  }[kind];
  const text = tw(key, vars).replace(/^\s+/, "");
  return { r, channel, phone, text, link, firstName: vars.name, locale: l, email: r.client.email };
}

/**
 * Client sans email : il reçoit automatiquement, sans clic de l'équipe, les étapes de sa réservation
 * par WhatsApp (s'il a un numéro WhatsApp) ou sinon par SMS.
 */
export async function phoneNotifyReservation(reservationId: string, event: PhoneEvent, reason?: string | null) {
  const m = await buildClientMessage(reservationId, event, reason);
  if (!m || m.email || !m.phone) return;
  const trackId = await startTracking({ reservationId, kind: event, channel: m.phone.channel, to: m.phone.to });
  await sendPhoneMessage(m.phone.channel, `reservation_${event}`, m.phone.to, m.text, m.firstName, trackId);
}

/** Variante qui n'échoue jamais (appelée après une action de l'utilisateur). */
export function phoneNotifySafe(reservationId: string, event: PhoneEvent, reason?: string | null) {
  return phoneNotifyReservation(reservationId, event, reason).catch((e) => console.error(`[sms] réservation ${event}`, e));
}
