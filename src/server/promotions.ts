import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientGroupMembers, clientPromotions, promotions, type Promotion } from "@/db/schema";

/**
 * Code promo valable pour une location commençant à `startDate` et durant `days` jours.
 * Un code « réservé » (campagne d'email marketing) ne vaut que pour un client à qui il a été attribué
 * et qui ne l'a pas encore utilisé. `trustRestricted` : aperçu du prix avant identification.
 */
export async function findApplicablePromotion(
  code: string,
  startDate: string,
  days: number,
  clientId?: string | null,
  { trustRestricted = false }: { trustRestricted?: boolean } = {},
): Promise<Promotion | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  const [promo] = await db
    .select()
    .from(promotions)
    .where(
      and(
        eq(promotions.code, clean),
        eq(promotions.isActive, true),
        eq(promotions.target, "code"),
        isNull(promotions.deletedAt),
        sql`(${promotions.startsOn} IS NULL OR ${promotions.startsOn} <= ${startDate}::date)`,
        sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= ${startDate}::date)`,
      ),
    )
    .limit(1);
  if (!promo || days < promo.minDays) return null;
  if (promo.restricted && !trustRestricted) {
    if (!clientId) return null;
    const [own] = await db
      .select({ id: clientPromotions.promotionId })
      .from(clientPromotions)
      .where(and(eq(clientPromotions.clientId, clientId), eq(clientPromotions.promotionId, promo.id), isNull(clientPromotions.usedAt)))
      .limit(1);
    if (!own) return null;
  }
  return promo;
}

/** Codes attribués à un client et pas encore utilisés (proposés automatiquement à la réservation). */
export async function assignedPromotions(clientId: string) {
  return db
    .select({ code: promotions.code, kind: promotions.kind, value: promotions.value, endsOn: promotions.endsOn, minDays: promotions.minDays })
    .from(clientPromotions)
    .innerJoin(promotions, eq(promotions.id, clientPromotions.promotionId))
    .where(
      and(
        eq(clientPromotions.clientId, clientId),
        isNull(clientPromotions.usedAt),
        eq(promotions.isActive, true),
        sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= CURRENT_DATE)`,
      ),
    )
    .orderBy(sql`${clientPromotions.assignedAt} DESC`);
}

/** Remise arrondie au dirham, jamais supérieure au montant de la location. */
export function computeDiscount(promo: Pick<Promotion, "kind" | "value">, subtotal: number) {
  const raw = promo.kind === "percent" ? (subtotal * promo.value) / 100 : promo.value;
  return Math.max(0, Math.min(subtotal, Math.round(raw)));
}

/**
 * Promotions qui s'appliquent d'elles-mêmes (cibles all, car, group, client) : la plus avantageuse pour cette location.
 */
export async function bestAutoPromotion(o: { carId: string; clientId: string | null; startDate: string; days: number; subtotal: number }): Promise<Promotion | null> {
  const rows = await db
    .select()
    .from(promotions)
    .where(
      and(
        eq(promotions.isActive, true),
        isNull(promotions.deletedAt),
        sql`${promotions.target} <> 'code'`,
        sql`${promotions.minDays} <= ${o.days}`,
        sql`(${promotions.startsOn} IS NULL OR ${promotions.startsOn} <= ${o.startDate}::date)`,
        sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= ${o.startDate}::date)`,
        or(
          eq(promotions.target, "all"),
          and(eq(promotions.target, "car"), eq(promotions.carId, o.carId)),
          o.clientId ? and(eq(promotions.target, "client"), eq(promotions.clientId, o.clientId)) : sql`false`,
          o.clientId
            ? and(
                eq(promotions.target, "group"),
                sql`EXISTS (SELECT 1 FROM ${clientGroupMembers} m WHERE m.group_id = ${promotions.groupId} AND m.client_id = ${o.clientId})`,
              )
            : sql`false`,
        ),
      ),
    );
  let best: Promotion | null = null;
  for (const p of rows) if (!best || computeDiscount(p, o.subtotal) > computeDiscount(best, o.subtotal)) best = p;
  return best;
}

/** Coupon affiché sur l'accueil : promotion « tous » en cours, marquée pour l'accueil. */
export async function homeCoupon() {
  const [p] = await db
    .select()
    .from(promotions)
    .where(
      and(
        eq(promotions.isActive, true),
        isNull(promotions.deletedAt),
        eq(promotions.target, "all"),
        eq(promotions.showOnHome, true),
        sql`(${promotions.startsOn} IS NULL OR ${promotions.startsOn} <= CURRENT_DATE)`,
        sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= CURRENT_DATE)`,
      ),
    )
    .orderBy(sql`${promotions.createdAt} DESC`)
    .limit(1);
  return p ?? null;
}

export { promotionLabel } from "@/lib/promotion-label";
