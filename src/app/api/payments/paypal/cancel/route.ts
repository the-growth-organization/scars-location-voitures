import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { payments } from "@/db/schema";

/** Le client a abandonné le paiement sur PayPal. */
export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  const locale = /^[a-z]{2,3}$/.test(req.nextUrl.searchParams.get("l") ?? "") ? req.nextUrl.searchParams.get("l")! : "fr";
  await db.update(payments).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(payments.reference, ref), eq(payments.status, "pending")));
  return NextResponse.redirect(new URL(`/${locale}/pay/result?ref=${encodeURIComponent(ref)}&status=cancelled`, req.nextUrl.origin));
}
