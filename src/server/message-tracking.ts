import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { clientMessages } from "@/db/schema";

/**
 * Suivi des messages envoyés au client pour une réservation : envoyé → délivré → lu.
 * - Email : lu quand l'image invisible (pixel) s'affiche ou qu'un lien est cliqué.
 * - WhatsApp : délivré et lu d'après les accusés de Twilio (si le client n'a pas désactivé les confirmations de lecture).
 * - SMS : pas d'accusé de lecture chez les opérateurs ; délivré par Twilio, lu quand le lien est cliqué.
 */
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const SECRET = process.env.AUTH_SECRET ?? "dizy";

export type TrackedKind = "received" | "confirmed" | "rejected" | "cancelled" | "contract_signed" | "contract_reminder" | "pickup_reminder" | "return_reminder" | "extension_accepted" | "extension_refused" | "payment_received";

export async function startTracking(m: { reservationId: string; kind: TrackedKind; channel: "email" | "sms" | "whatsapp"; to: string; sentBy?: string | null; status?: string }) {
  try {
    const [row] = await db
      .insert(clientMessages)
      .values({ reservationId: m.reservationId, kind: m.kind, channel: m.channel, toAddr: m.to.slice(0, 255), sentBy: m.sentBy ?? null, status: m.status ?? "sent" })
      .returning({ id: clientMessages.id });
    return row.id;
  } catch (e) {
    console.error("[suivi] message", e);
    return null;
  }
}

export async function setTrackingStatus(id: number | null | undefined, status: string, providerId?: string | null) {
  if (!id) return;
  await db.update(clientMessages).set({ status, ...(providerId ? { providerId } : {}) }).where(eq(clientMessages.id, id)).catch(() => undefined);
}

export async function markMessageRead(id: number, via: "pixel" | "link" | "whatsapp") {
  await db
    .update(clientMessages)
    .set({ readAt: new Date(), readVia: via })
    .where(and(eq(clientMessages.id, id), isNull(clientMessages.readAt)))
    .catch(() => undefined);
}

/** Accusés de Twilio (StatusCallback) : delivered, read, failed, undelivered. */
export async function markProviderStatus(providerId: string, status: string) {
  const now = new Date();
  if (status === "delivered") await db.update(clientMessages).set({ deliveredAt: now }).where(and(eq(clientMessages.providerId, providerId), isNull(clientMessages.deliveredAt)));
  else if (status === "read")
    await db.update(clientMessages).set({ readAt: now, readVia: "whatsapp" }).where(and(eq(clientMessages.providerId, providerId), isNull(clientMessages.readAt)));
  else if (status === "failed" || status === "undelivered") await db.update(clientMessages).set({ status: "failed" }).where(eq(clientMessages.providerId, providerId));
}

const sign = (id: number) => createHmac("sha256", SECRET).update(`msg:${id}`).digest("base64url").slice(0, 16);
export const trackingToken = (id: number) => `${id}.${sign(id)}`;

export function readTrackingToken(token: string) {
  const [raw, mac] = token.replace(/\.gif$/, "").split(".");
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0 || !mac) return null;
  const want = Buffer.from(sign(id));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

/** Image invisible ajoutée à la fin d'un email suivi. */
export const trackingPixel = (id: number) => `<img src="${APP_URL}/api/t/${trackingToken(id)}.gif" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">`;

/** Adresse appelée par Twilio pour les accusés de réception et de lecture. */
export const TWILIO_STATUS_URL = `${APP_URL}/api/twilio/status`;
