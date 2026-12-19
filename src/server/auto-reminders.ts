import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { clientProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAutoMessagesSettings } from "@/server/app-settings";
import { sendSimpleEmail } from "@/server/email";
import { setTrackingStatus, startTracking } from "@/server/message-tracking";
import { sendPhoneMessage } from "@/server/phone-messages";
import { autoPhoneRoute, buildClientMessage } from "@/server/phone-notify";

/** Clé de l'appel programmé (fonction Netlify) : dérivée d'AUTH_SECRET, aucune variable de plus. */
export function cronKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET manquant");
  return createHmac("sha256", secret).update("dizy-cron").digest("hex");
}
export function checkCronKey(header: string | null) {
  const got = Buffer.from((header ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(cronKey());
  return got.length === want.length && timingSafeEqual(got, want);
}

type ReminderKind = "pickup_reminder" | "return_reminder";

/** Un rappel automatique : email (type « Rappels automatiques ») et WhatsApp / SMS selon les réglages. */
async function sendReminder(reservationId: string, kind: ReminderKind) {
  const m = await buildClientMessage(reservationId, kind);
  if (!m) return "missing";
  let any = false;
  if (m.email) {
    const t = await getTranslations({ locale: m.locale, namespace: "ClientReminder" });
    const trackId = await startTracking({ reservationId, kind, channel: "email", to: m.email });
    const res = await sendSimpleEmail("auto_reminder", m.email, m.locale, t(`${kind}.subject`, { ref: m.r.reference }), t(`${kind}.title`), m.text, [{ label: t(`${kind}.cta`), href: m.link }], trackId);
    if (res.skipped || ("error" in res && res.error)) await setTrackingStatus(trackId, res.skipped ? "skipped" : "failed");
    any = true;
  }
  const [p] = await db.select({ whatsapp: clientProfiles.whatsapp }).from(clientProfiles).where(eq(clientProfiles.userId, m.r.clientId)).limit(1);
  const route = await autoPhoneRoute(kind, { email: m.email, whatsapp: p?.whatsapp, phone: m.r.client.phone || m.r.driverPhone });
  if (route) {
    const trackId = await startTracking({ reservationId, kind, channel: route.channel, to: route.to });
    await sendPhoneMessage(route.channel, `auto_${kind}`, route.to, m.text, m.firstName, trackId);
    any = true;
  }
  // Aucun canal : noté pour ne pas réessayer à chaque passage.
  if (!any) await startTracking({ reservationId, kind, channel: "email", to: "—", status: "skipped" });
  return any ? "sent" : "skipped";
}

/**
 * Rappels programmés (appelés toutes les heures) : avant la prise en charge des réservations confirmées et
 * avant le retour des locations en cours. Un seul rappel de chaque sorte par réservation.
 */
export async function runAutoReminders() {
  const s = await getAutoMessagesSettings();
  const out = { pickup: 0, return: 0 };
  if (s.pickupReminder) {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT r.id FROM reservations r
      WHERE r.status = 'confirmed'
        AND ((r.start_date + coalesce(r.pickup_time, time '09:00')) AT TIME ZONE 'Africa/Casablanca') BETWEEN now() AND now() + make_interval(hours => ${s.pickupReminderHours}::int)
        AND NOT EXISTS (SELECT 1 FROM client_messages m WHERE m.reservation_id = r.id AND m.kind = 'pickup_reminder')
      LIMIT 100`);
    for (const r of rows.rows) if ((await sendReminder(r.id, "pickup_reminder").catch(() => "failed")) === "sent") out.pickup++;
  }
  if (s.returnReminder) {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT r.id FROM reservations r
      WHERE r.status = 'ongoing'
        AND ((r.end_date + coalesce(r.return_time, time '18:00')) AT TIME ZONE 'Africa/Casablanca') BETWEEN now() AND now() + make_interval(hours => ${s.returnReminderHours}::int)
        AND NOT EXISTS (SELECT 1 FROM client_messages m WHERE m.reservation_id = r.id AND m.kind = 'return_reminder')
      LIMIT 100`);
    for (const r of rows.rows) if ((await sendReminder(r.id, "return_reminder").catch(() => "failed")) === "sent") out.return++;
  }
  return out;
}
