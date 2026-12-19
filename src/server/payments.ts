import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { payments, reservations } from "@/db/schema";
import { getOnlinePaymentSettings } from "@/server/app-settings";
import { openSecret } from "@/server/security";

export type PayKind = "car" | "service";

/* ── Lien de paiement signé (HMAC), valable sans compte ── */
function hmac(kind: PayKind, id: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET manquant");
  return createHmac("sha256", `dizy-pay:${secret}`).update(`${kind}:${id}`).digest("base64url").slice(0, 32);
}
export const payToken = hmac;
export function checkPayToken(kind: PayKind, id: string, token: string | null | undefined) {
  if (!token) return false;
  const a = Buffer.from(hmac(kind, id));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
/** Adresse du lien de paiement à envoyer au client. */
export const payLink = (kind: PayKind, id: string, locale = "fr") => `${APP_URL}/${locale}/pay/${kind}/${id}?t=${hmac(kind, id)}`;

export const newPaymentReference = () => `PAY-${randomBytes(5).toString("hex").toUpperCase()}`;

/* ── Montants : toujours recalculés côté serveur ── */
export type PaymentDue = { total: number; paid: number; deposit: number; toPayOnline: number; remainingOnSite: number; percent: number };

export async function reservationPaymentDue(reservationId: string): Promise<(PaymentDue & { reservation: { id: string; reference: string; status: string; clientId: string } }) | null> {
  const [r] = await db
    .select({ id: reservations.id, reference: reservations.reference, status: reservations.status, total: reservations.totalPrice, clientId: reservations.clientId })
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .limit(1);
  if (!r) return null;
  const [{ paid }] = await db
    .select({ paid: sql<number>`coalesce(sum(${payments.amountMad}), 0)::float` })
    .from(payments)
    .where(and(eq(payments.reservationId, reservationId), eq(payments.status, "paid")));
  const s = await getOnlinePaymentSettings();
  const total = Number(r.total);
  const deposit = Math.min(total, Math.ceil((total * s.depositPercent) / 100));
  const toPayOnline = Math.max(0, Math.round((deposit - paid) * 100) / 100);
  return { reservation: r, total, paid, deposit, toPayOnline, remainingOnSite: Math.max(0, Math.round((total - paid - toPayOnline) * 100) / 100), percent: s.depositPercent };
}

export const listReservationPayments = (reservationId: string) => db.select().from(payments).where(eq(payments.reservationId, reservationId)).orderBy(desc(payments.createdAt));

/* ── PayPal Orders v2 ── */
export async function paypalConfig() {
  const s = await getOnlinePaymentSettings();
  const open = (v: string) => {
    try {
      return v ? openSecret(v) : "";
    } catch {
      return "";
    }
  };
  const clientId = open(s.paypalClientIdSealed) || process.env.PAYPAL_CLIENT_ID || "";
  const secret = open(s.paypalSecretSealed) || process.env.PAYPAL_CLIENT_SECRET || "";
  const live = s.live || process.env.PAYPAL_ENV === "live";
  return { enabled: s.enabled && Boolean(clientId && secret), clientId, secret, live, eurRate: s.eurRate, base: live ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com" };
}

async function paypalToken(c: Awaited<ReturnType<typeof paypalConfig>>) {
  const res = await fetch(`${c.base}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`paypal_auth_${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

export async function paypalCreateOrder(input: { reference: string; amountEur: number; description: string; returnUrl: string; cancelUrl: string }) {
  const c = await paypalConfig();
  if (!c.enabled) throw new Error("paypal_disabled");
  const token = await paypalToken(c);
  const res = await fetch(`${c.base}/v2/checkout/orders`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "PayPal-Request-Id": input.reference },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [{ reference_id: input.reference, description: input.description.slice(0, 127), amount: { currency_code: "EUR", value: input.amountEur.toFixed(2) } }],
      payment_source: { paypal: { experience_context: { return_url: input.returnUrl, cancel_url: input.cancelUrl, user_action: "PAY_NOW", shipping_preference: "NO_SHIPPING" } } },
    }),
    cache: "no-store",
  });
  const j = (await res.json()) as { id?: string; links?: { rel: string; href: string }[]; message?: string };
  if (!res.ok || !j.id) throw new Error(`paypal_order_${res.status}_${j.message ?? ""}`);
  const approve = j.links?.find((l) => l.rel === "payer-action" || l.rel === "approve")?.href;
  if (!approve) throw new Error("paypal_no_approve_link");
  return { orderId: j.id, approve };
}

export async function paypalCapture(orderId: string) {
  const c = await paypalConfig();
  const token = await paypalToken(c);
  const res = await fetch(`${c.base}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "PayPal-Request-Id": `cap-${orderId}` },
    cache: "no-store",
  });
  const j = (await res.json()) as {
    status?: string;
    details?: { issue?: string }[];
    purchase_units?: { payments?: { captures?: { id: string; status: string; amount?: { value: string } }[] } }[];
  };
  const cap = j.purchase_units?.[0]?.payments?.captures?.[0];
  // Commande déjà capturée (retour rejoué) : considérée comme réussie.
  if (!res.ok && j.details?.[0]?.issue === "ORDER_ALREADY_CAPTURED") return { ok: true as const, captureId: null };
  if (res.ok && j.status === "COMPLETED" && cap?.status === "COMPLETED") return { ok: true as const, captureId: cap.id };
  return { ok: false as const, reason: j.details?.[0]?.issue ?? cap?.status ?? j.status ?? `http_${res.status}` };
}
