"use server";

import { and, eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, payments } from "@/db/schema";
import { getOnlinePaymentSettings, onlinePaymentSchema, saveOnlinePaymentSettings } from "@/server/app-settings";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { checkPayToken, newPaymentReference, payLink, paypalConfig, paypalCreateOrder, reservationPaymentDue, type PayKind } from "@/server/payments";
import { sealSecret } from "@/server/security";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * Le client paie l'acompte en ligne (lien signé, sans compte) : le montant est recalculé ici, une commande
 * PayPal est créée en EUR, puis le navigateur part vers PayPal.
 */
export async function startOnlinePayment(kind: PayKind, id: string, token: string): Promise<ActionResult<{ url: string }>> {
  try {
    if (!checkPayToken(kind, id, token)) return { ok: false, error: "forbidden" };
    if (kind !== "car") return { ok: false, error: "not_found" };
    const cfg = await paypalConfig();
    if (!cfg.enabled) return { ok: false, error: "payment_disabled" };
    const due = await reservationPaymentDue(id);
    if (!due) return { ok: false, error: "not_found" };
    if (["cancelled", "rejected", "completed"].includes(due.reservation.status)) return { ok: false, error: "payment_closed" };
    if (due.toPayOnline <= 0) return { ok: false, error: "payment_nothing_due" };
    const locale = await getLocale();
    const reference = newPaymentReference();
    const amountEur = Math.max(0.01, Math.round(due.toPayOnline * cfg.eurRate * 100) / 100);
    const [p] = await db
      .insert(payments)
      .values({ reference, reservationId: id, method: "paypal", status: "pending", amountMad: due.toPayOnline, currency: "EUR", chargedAmount: amountEur })
      .returning({ id: payments.id });
    try {
      const order = await paypalCreateOrder({
        reference,
        amountEur,
        description: `Dizy Cars ${due.reservation.reference}`,
        returnUrl: `${APP_URL}/api/payments/paypal/return?ref=${reference}&l=${locale}`,
        cancelUrl: `${APP_URL}/api/payments/paypal/cancel?ref=${reference}&l=${locale}`,
      });
      await db.update(payments).set({ providerRef: order.orderId, updatedAt: new Date() }).where(eq(payments.id, p.id));
      return { ok: true, data: { url: order.approve } };
    } catch (e) {
      await db.update(payments).set({ status: "failed", failureReason: String((e as Error).message).slice(0, 500), updatedAt: new Date() }).where(eq(payments.id, p.id));
      console.error("[paypal] commande", e);
      return { ok: false, error: "payment_provider" };
    }
  } catch (err) {
    return toActionError(err);
  }
}

/** Lien de paiement à copier depuis la fiche réservation (équipe). */
export async function reservationPayLink(id: string): Promise<ActionResult<{ url: string }>> {
  try {
    await assertRole(["admin", "manager"]);
    return { ok: true, data: { url: payLink("car", id, await getLocale()) } };
  } catch (err) {
    return toActionError(err);
  }
}

const settingsInput = z.object({
  enabled: z.boolean(),
  depositPercent: z.coerce.number().int().min(1, "number").max(100, "number"),
  eurRate: z.coerce.number().positive("number").max(1, "number"),
  live: z.boolean(),
  /** Vide = garder la valeur enregistrée ; "-" = effacer */
  clientId: z.string().trim().max(200).default(""),
  secret: z.string().trim().max(200).default(""),
});

/** Administration → Paiement → Paiement en ligne. Les identifiants PayPal sont chiffrés et jamais réaffichés. */
export async function updateOnlinePaymentSettings(input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = settingsInput.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])) };
    const cur = await getOnlinePaymentSettings();
    const keep = (v: string, old: string) => (v === "-" ? "" : v ? sealSecret(v) : old);
    const next = onlinePaymentSchema.parse({
      enabled: p.data.enabled,
      depositPercent: p.data.depositPercent,
      eurRate: p.data.eurRate,
      live: p.data.live,
      paypalClientIdSealed: keep(p.data.clientId, cur.paypalClientIdSealed),
      paypalSecretSealed: keep(p.data.secret, cur.paypalSecretSealed),
    });
    await saveOnlinePaymentSettings(next, admin.id);
    await db.insert(auditLogs).values({
      actorId: admin.id,
      entity: "settings",
      entityId: "online_payment",
      action: "update",
      changes: { enabled: next.enabled, depositPercent: next.depositPercent, eurRate: next.eurRate, live: next.live, clientIdChanged: Boolean(p.data.clientId), secretChanged: Boolean(p.data.secret) },
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Paiement enregistré à l'agence (espèces, carte, virement). */
export async function recordManualPayment(reservationId: string, input: { method: "cash" | "card" | "transfer"; amount: number }): Promise<ActionResult> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    const amount = Math.round(Number(input.amount) * 100) / 100;
    if (!["cash", "card", "transfer"].includes(input.method) || !(amount > 0)) return { ok: false, error: "validation", fieldErrors: { amount: "number" } };
    const ref = newPaymentReference();
    await db.insert(payments).values({ reference: ref, reservationId, method: input.method, status: "paid", amountMad: amount, currency: "MAD", chargedAmount: amount, paidAt: new Date(), createdBy: staff.id });
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: reservationId, action: "payment", changes: { reference: ref, method: input.method, amount } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Remboursement (marquage) d'un paiement encaissé. */
export async function markPaymentRefunded(paymentId: string): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const [p] = await db.update(payments).set({ status: "refunded", updatedAt: new Date() }).where(and(eq(payments.id, paymentId), eq(payments.status, "paid"))).returning({ id: payments.id, reservationId: payments.reservationId });
    if (!p) return { ok: false, error: "not_found" };
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "payment", entityId: paymentId, action: "refund" });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
