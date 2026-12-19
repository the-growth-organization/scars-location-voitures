import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { auditLogs, payments } from "@/db/schema";
import { paypalCapture } from "@/server/payments";
import { notifyPaymentReceived } from "@/server/notifications";

/**
 * Retour de PayPal après validation : capture de la commande. Un paiement réussi n'est enregistré qu'une fois
 * (retour rejoué, double clic : on renvoie simplement vers le résultat).
 */
export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  const locale = /^[a-z]{2,3}$/.test(req.nextUrl.searchParams.get("l") ?? "") ? req.nextUrl.searchParams.get("l")! : "fr";
  const result = (status: string) => NextResponse.redirect(new URL(`/${locale}/pay/result?ref=${encodeURIComponent(ref)}&status=${status}`, req.nextUrl.origin));
  const [p] = await db.select().from(payments).where(eq(payments.reference, ref)).limit(1);
  if (!p || p.method !== "paypal" || !p.providerRef) return result("failed");
  if (p.status === "paid") return result("paid");
  const orderId = req.nextUrl.searchParams.get("token");
  if (orderId && orderId !== p.providerRef) return result("failed");
  try {
    const cap = await paypalCapture(p.providerRef);
    if (!cap.ok) {
      await db.update(payments).set({ status: "failed", failureReason: cap.reason, updatedAt: new Date() }).where(and(eq(payments.id, p.id), eq(payments.status, "pending")));
      return result("failed");
    }
    // Idempotent : seul le passage pending → paid écrit le journal.
    const [done] = await db
      .update(payments)
      .set({ status: "paid", paidAt: new Date(), providerCaptureId: cap.captureId, failureReason: null, updatedAt: new Date() })
      .where(and(eq(payments.id, p.id), eq(payments.status, "pending")))
      .returning({ id: payments.id });
    if (done && p.reservationId) {
      await db.insert(auditLogs).values({ entity: "reservation", entityId: p.reservationId, action: "payment", changes: { reference: p.reference, method: "paypal", amount: p.amountMad, charged: `${p.chargedAmount} ${p.currency}` } });
      await notifyPaymentReceived(p.reservationId, p.amountMad, p.reference).catch((e) => console.error("[paiement] avis", e));
    }
    return result("paid");
  } catch (e) {
    console.error("[paypal] capture", e);
    return result("failed");
  }
}
