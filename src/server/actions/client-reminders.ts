"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { waLink, waNumber } from "@/lib/wa";
import { assertReservationInScope } from "@/server/agency-scope";
import { sendSimpleEmail } from "@/server/email";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { phoneSetup, sendPhoneMessage } from "@/server/phone-messages";
import { buildClientMessage } from "@/server/phone-notify";
import { shortenText } from "@/server/short-links";
import { setTrackingStatus, startTracking } from "@/server/message-tracking";

const kinds = z.enum(["received", "contract_reminder", "pickup_reminder", "return_reminder"]);
export type ReminderKind = z.infer<typeof kinds>;

/**
 * Prévenir le client à l'étape en cours (accusé de réception, contrat à signer, rappel la veille, retour),
 * par son canal : email s'il en a un ; sinon WhatsApp s'il a WhatsApp ; sinon SMS.
 * WhatsApp sans Twilio configuré : le lien WhatsApp pré-rempli est renvoyé pour un envoi à la main.
 */
export async function remindClient(reservationId: string, kind: ReminderKind): Promise<ActionResult<{ channel: "email" | "whatsapp" | "sms"; waLink?: string }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    if (!kinds.safeParse(kind).success) return { ok: false, error: "validation" };
    await assertReservationInScope(staff, reservationId);
    const m = await buildClientMessage(reservationId, kind);
    if (!m) return { ok: false, error: "not_found" };
    if (!m.channel) return { ok: false, error: "no_contact" };
    let out: { channel: "email" | "whatsapp" | "sms"; waLink?: string };
    // Suivi : envoyé, délivré, lu (affiché sur la fiche de la réservation, à l'étape concernée).
    const manual = m.channel === "whatsapp" && !(await phoneSetup()).whatsapp;
    const trackId = await startTracking({ reservationId, kind, channel: m.channel, to: m.channel === "email" ? m.email! : m.phone!.to, sentBy: staff.id, status: manual ? "manual" : "sent" });
    if (m.channel === "email") {
      const t = await getTranslations({ locale: m.locale, namespace: "ClientReminder" });
      const res = await sendSimpleEmail("client_reminder", m.email!, m.locale, t(`${kind}.subject`, { ref: m.r.reference }), t(`${kind}.title`), m.text, [{ label: t(`${kind}.cta`), href: m.link }], trackId);
      if (res.skipped || ("error" in res && res.error)) await setTrackingStatus(trackId, res.skipped ? "skipped" : "failed");
      if (res.skipped) return { ok: false, error: "email_not_sent" };
      if ("error" in res && res.error) return { ok: false, error: "email_failed" };
      out = { channel: "email" };
    } else if (manual) {
      // WhatsApp ouvert par l'équipe : le lien du message est suivi (lu quand le client clique).
      out = { channel: "whatsapp", waLink: waLink(waNumber(m.phone!.to), await shortenText(m.text, trackId)) };
    } else {
      const res = await sendPhoneMessage(m.channel, `reminder_${kind}`, m.phone!.to, m.text, m.firstName, trackId);
      if (!res.ok) return { ok: false, error: res.error === "not_configured" ? "sms_not_configured" : "sms_failed" };
      out = { channel: m.channel };
    }
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: reservationId, action: "client_reminder", changes: { note: `${kind} · ${out.channel}` } });
    return { ok: true, data: out };
  } catch (err) {
    return toActionError(err);
  }
}
