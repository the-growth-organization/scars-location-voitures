import "server-only";
import { and, eq, exists, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { clientGroupMembers, clientPromotions, promotions, type Promotion } from "@/db/schema";

/** Promotion active, non supprimée. */
const live = and(eq(promotions.isActive, true), isNull(promotions.deletedAt));
/** Promotion en cours à la date donnée (aujourd'hui par défaut). */
const runsOn = (day: SQL = sql`CURRENT_DATE`) =>
  and(sql`(${promotions.startsOn} IS NULL OR ${promotions.startsOn} <= ${day})`, sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= ${day})`);

/** Le client est membre du groupe visé par la promotion. */
const inTargetGroup = (clientId: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(clientGroupMembers)
      .where(and(eq(clientGroupMembers.groupId, promotions.groupId), eq(clientGroupMembers.clientId, clientId))),
  );
/** Le code a été attribué au client, qui ne l'a pas encore utilisé. */
const assignedTo = (clientId: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(clientPromotions)
      .where(and(eq(clientPromotions.promotionId, promotions.id), eq(clientPromotions.clientId, clientId), isNull(clientPromotions.usedAt))),
  );

/**
 * Code promo valable pour une location commençant à `startDate` et durant `days` jours, sinon null.
 * Le code d'une promotion ciblée ne vaut que pour sa cible (voiture, membre du groupe, client).
 * Un code « réservé » (campagne) ne vaut que pour un client à qui il a été attribué et qui ne l'a pas encore
 * utilisé ; `trustRestricted` : aperçu du prix avant identification (vérifié à la réservation).
 */
export async function findApplicablePromotion(
  code: string,
  startDate: string,
  days: number,
  clientId: string | null | undefined,
  { carId, trustRestricted = false }: { carId: string; trustRestricted?: boolean },
): Promise<Promotion | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  const [promo] = await db
    .select()
    .from(promotions)
    .where(
      and(
        eq(promotions.code, clean),
        live,
        runsOn(sql`${startDate}::date`),
        sql`${promotions.minDays} <= ${days}`,
        or(
          eq(promotions.target, "code"),
          eq(promotions.target, "all"),
          and(eq(promotions.target, "car"), eq(promotions.carId, carId)),
          clientId ? and(eq(promotions.target, "client"), eq(promotions.clientId, clientId)) : undefined,
          clientId ? and(eq(promotions.target, "group"), inTargetGroup(clientId)) : undefined,
        ),
        clientId ? or(eq(promotions.restricted, false), assignedTo(clientId)) : trustRestricted ? undefined : eq(promotions.restricted, false),
      ),
    )
    .limit(1);
  return promo ?? null;
}

/**
 * Promotions qui s'appliquent d'elles-mêmes : actives, hors « code », visant tout le monde, cette voiture, ce client
 * ou un de ses groupes. Avec des dates : période et durée minimale respectées. Sans dates : celles pas encore terminées.
 */
export async function automaticPromotions(o: { carId: string; clientId?: string | null; startDate?: string | null; days?: number | null }): Promise<Promotion[]> {
  return db
    .select()
    .from(promotions)
    .where(
      and(
        live,
        ne(promotions.target, "code"),
        o.startDate ? runsOn(sql`${o.startDate}::date`) : sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= CURRENT_DATE)`,
        o.days ? sql`${promotions.minDays} <= ${o.days}` : undefined,
        or(
          eq(promotions.target, "all"),
          and(eq(promotions.target, "car"), eq(promotions.carId, o.carId)),
          o.clientId ? and(eq(promotions.target, "client"), eq(promotions.clientId, o.clientId)) : undefined,
          o.clientId ? and(eq(promotions.target, "group"), inTargetGroup(o.clientId)) : undefined,
        ),
        o.clientId ? or(eq(promotions.restricted, false), assignedTo(o.clientId)) : eq(promotions.restricted, false),
      ),
    )
    .orderBy(promotions.id);
}

/** Codes attribués à un client et pas encore utilisés (proposés automatiquement à la réservation). */
export async function assignedPromotions(clientId: string) {
  return db
    .select({ code: promotions.code, label: promotions.label, kind: promotions.kind, value: promotions.value, startsOn: promotions.startsOn, endsOn: promotions.endsOn, minDays: promotions.minDays })
    .from(clientPromotions)
    .innerJoin(promotions, eq(promotions.id, clientPromotions.promotionId))
    .where(
      and(
        eq(clientPromotions.clientId, clientId),
        isNull(clientPromotions.usedAt),
        live,
        sql`(${promotions.endsOn} IS NULL OR ${promotions.endsOn} >= CURRENT_DATE)`,
      ),
    )
    .orderBy(sql`${clientPromotions.assignedAt} DESC`);
}

/** Remise arrondie au dirham, jamais supérieure au sous-total. */
export function computeDiscount(promo: Pick<Promotion, "kind" | "value">, subtotal: number) {
  const raw = promo.kind === "percent" ? (subtotal * promo.value) / 100 : promo.value;
  return Math.max(0, Math.min(subtotal, Math.round(raw)));
}

/** Une seule promotion par réservation : la plus avantageuse (à égalité, la première de la liste). */
export function bestPromotion<P extends Pick<Promotion, "kind" | "value">>(list: (P | null | undefined)[], subtotal: number): P | null {
  let best: P | null = null;
  for (const p of list) if (p && (!best || computeDiscount(p, subtotal) > computeDiscount(best, subtotal))) best = p;
  return best;
}

/** Coupons de l'accueil : 3 promotions « tous les clients » en cours au maximum, la plus forte valeur d'abord. */
export async function homeCoupons() {
  return db
    .select({ id: promotions.id, code: promotions.code, label: promotions.label, kind: promotions.kind, value: promotions.value, endsOn: promotions.endsOn, minDays: promotions.minDays })
    .from(promotions)
    .where(and(live, eq(promotions.target, "all"), eq(promotions.showOnHome, true), eq(promotions.restricted, false), runsOn()))
    .orderBy(sql`${promotions.value} DESC`, promotions.id)
    .limit(3);
}

export { promotionLabel } from "@/lib/promotion-label";
