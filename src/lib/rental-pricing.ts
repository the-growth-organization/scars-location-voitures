/**
 * Calcul des prix d'une location, partagé entre le navigateur (aperçu) et le serveur (prix enregistré).
 * Le serveur recalcule toujours : il ne fait jamais confiance au prix envoyé par le navigateur.
 *
 * - Prix dégressif : par groupe de carrosserie, des paliers « à partir de N jours : -X % sur le prix par jour ».
 * - Franchise et caution : celles de la voiture, ou calculées à partir du prix par jour (coefficients et bornes).
 * - Offres de protection : % de franchise et de caution laissés au client, prix par jour, âge minimum.
 * - Frais de retour dans une autre ville : distance à vol d'oiseau × facteur route × prix par km.
 * Tous les montants sont en dirhams (MAD).
 */
import { z } from "zod";

/* ─────────────────────────── Groupes de carrosserie ─────────────────────────── */

export const PRICING_GROUPS = ["city", "suv", "mpv", "luxury", "sedan"] as const;
export type PricingGroup = (typeof PRICING_GROUPS)[number];

/** Groupe de prix par défaut de chaque carrosserie (modifiable voiture par voiture). */
export const CATEGORY_GROUP: Record<string, PricingGroup> = {
  city_car: "city",
  micro_car: "city",
  compact: "city",
  sedan: "sedan",
  estate: "sedan",
  coupe: "luxury",
  cabriolet: "luxury",
  cc: "luxury",
  suv_4x4: "suv",
  crossover: "suv",
  pickup: "suv",
  mpv: "mpv",
  minivan: "mpv",
  van: "mpv",
};

export function pricingGroupOf(car: { category: string; pricingGroup?: string | null }): PricingGroup {
  const g = car.pricingGroup as PricingGroup | null | undefined;
  return g && PRICING_GROUPS.includes(g) ? g : (CATEGORY_GROUP[car.category] ?? "city");
}

/* ─────────────────────────────── Paliers dégressifs ─────────────────────────────── */

/** Paliers fixes : à partir de N jours. */
export const TIER_DAYS = [1, 2, 3, 5, 10, 15, 20, 30] as const;
export const DEFAULT_TIER_PERCENTS = [0, 5, 8, 10, 15, 18, 20, 25];

const percentList = z.array(z.coerce.number().min(0).max(90)).length(TIER_DAYS.length);
export const pricingTiersSchema = z.object({
  enabled: z.boolean().default(true),
  groups: z.object(Object.fromEntries(PRICING_GROUPS.map((g) => [g, percentList])) as Record<PricingGroup, typeof percentList>),
});
export type PricingTiers = z.infer<typeof pricingTiersSchema>;
export const DEFAULT_PRICING_TIERS: PricingTiers = {
  enabled: true,
  groups: Object.fromEntries(PRICING_GROUPS.map((g) => [g, [...DEFAULT_TIER_PERCENTS]])) as Record<PricingGroup, number[]>,
};

/** Remise (en %) du palier atteint pour une location de `days` jours. */
export function tierPercent(tiers: PricingTiers, group: PricingGroup, days: number) {
  if (!tiers.enabled) return 0;
  const list = tiers.groups[group] ?? DEFAULT_TIER_PERCENTS;
  let pct = 0;
  TIER_DAYS.forEach((d, i) => {
    if (days >= d) pct = list[i] ?? 0;
  });
  return pct;
}

/** Plus forte remise du groupe (prix « à partir de »). */
export function maxTierPercent(tiers: PricingTiers, group: PricingGroup) {
  if (!tiers.enabled) return 0;
  return Math.max(0, ...(tiers.groups[group] ?? DEFAULT_TIER_PERCENTS));
}

/** Prix par jour d'une location : prix de la voiture (après sa promotion) × (1 − remise du palier), arrondi au dirham. */
export function tieredDailyPrice(pricePerDay: number, percent: number) {
  return Math.round(pricePerDay * (1 - percent / 100));
}

/* ─────────────────────────── Franchise, caution, protection ─────────────────────────── */

const localizedName = z.record(z.string(), z.string().trim().max(80));

export const protectionOfferSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9_]{2,32}$/),
  /** Nom par langue (fr obligatoire) */
  names: localizedName,
  active: z.boolean().default(true),
  /** Part de la franchise et de la caution laissée au client (en %) */
  franchisePercent: z.coerce.number().min(0).max(100),
  depositPercent: z.coerce.number().min(0).max(100),
  /** Prix par jour = % du prix par jour de la voiture, borné par un minimum et un maximum (0 = sans maximum) */
  pricePercent: z.coerce.number().min(0).max(100),
  minPerDay: z.coerce.number().min(0).max(100000),
  maxPerDay: z.coerce.number().min(0).max(100000),
  minAge: z.coerce.number().int().min(18).max(99),
});
export type ProtectionOffer = z.infer<typeof protectionOfferSchema>;

export const protectionSettingsSchema = z.object({
  franchiseFactor: z.coerce.number().min(0).max(1000),
  franchiseMin: z.coerce.number().min(0).max(1_000_000),
  franchiseMax: z.coerce.number().min(0).max(1_000_000),
  depositFactor: z.coerce.number().min(0).max(1000),
  depositMin: z.coerce.number().min(0).max(1_000_000),
  depositMax: z.coerce.number().min(0).max(1_000_000),
  rounding: z.coerce.number().int().min(1).max(10_000),
  /** Jeune conducteur : moins de `youngYears` ans de permis */
  youngFee: z.coerce.number().min(0).max(100_000),
  youngMinDeposit: z.coerce.number().min(0).max(1_000_000),
  youngYears: z.coerce.number().int().min(0).max(10),
  /** Protection facturée N jours au maximum par location (0 = sans plafond) */
  maxBilledDays: z.coerce.number().int().min(0).max(365),
  offers: z.array(protectionOfferSchema).min(1).max(8),
});
export type ProtectionSettings = z.infer<typeof protectionSettingsSchema>;

export const DEFAULT_PROTECTION: ProtectionSettings = {
  franchiseFactor: 25,
  franchiseMin: 5000,
  franchiseMax: 50000,
  depositFactor: 15,
  depositMin: 2000,
  depositMax: 30000,
  rounding: 500,
  youngFee: 500,
  youngMinDeposit: 6000,
  youngYears: 2,
  maxBilledDays: 10,
  offers: [
    { code: "basic", names: { fr: "Base", en: "Basic", es: "Básica", de: "Basis", ar: "أساسي", ary: "عادي", ja: "ベーシック", zh: "基础", ko: "기본" }, active: true, franchisePercent: 100, depositPercent: 100, pricePercent: 0, minPerDay: 0, maxPerDay: 0, minAge: 18 },
    { code: "smart", names: { fr: "Smart sans caution", en: "Smart, no deposit", es: "Smart sin fianza", de: "Smart ohne Kaution", ar: "سمارت بدون كفالة", ary: "سمارت بلا ضمانة", ja: "スマート（保証金なし）", zh: "智能·免押金", ko: "스마트 (보증금 없음)" }, active: true, franchisePercent: 50, depositPercent: 0, pricePercent: 8, minPerDay: 60, maxPerDay: 0, minAge: 23 },
    { code: "premium", names: { fr: "Premium", en: "Premium", es: "Premium", de: "Premium", ar: "بريميوم", ary: "بريميوم", ja: "プレミアム", zh: "高级", ko: "프리미엄" }, active: true, franchisePercent: 20, depositPercent: 50, pricePercent: 12, minPerDay: 80, maxPerDay: 0, minAge: 21 },
    { code: "zero", names: { fr: "Zéro risque", en: "Zero risk", es: "Riesgo cero", de: "Null Risiko", ar: "صفر مخاطر", ary: "بلا خطر", ja: "ゼロリスク", zh: "零风险", ko: "제로 리스크" }, active: true, franchisePercent: 0, depositPercent: 0, pricePercent: 15, minPerDay: 90, maxPerDay: 0, minAge: 25 },
  ],
};

export function offerName(o: Pick<ProtectionOffer, "names" | "code">, locale: string) {
  return o.names[locale]?.trim() || o.names.fr?.trim() || o.code;
}

const roundTo = (v: number, step: number) => Math.round(v / step) * step;
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max || Number.POSITIVE_INFINITY);

/** Franchise et caution de la voiture : saisies sur sa fiche, sinon calculées à partir du prix par jour. */
export function carCover(car: { dailyPrice: number; franchise?: number | null; deposit?: number | null }, s: ProtectionSettings) {
  const franchise = car.franchise != null && car.franchise > 0 ? car.franchise : roundTo(clamp(car.dailyPrice * s.franchiseFactor, s.franchiseMin, s.franchiseMax), s.rounding);
  const deposit = car.deposit != null && car.deposit > 0 ? car.deposit : roundTo(clamp(car.dailyPrice * s.depositFactor, s.depositMin, s.depositMax), s.rounding);
  return { franchise, deposit };
}

/** Prix par jour d'une offre de protection pour une voiture. */
export function offerPerDay(o: ProtectionOffer, carDailyPrice: number) {
  if (!o.pricePercent && !o.minPerDay) return 0;
  return Math.round(clamp((carDailyPrice * o.pricePercent) / 100, o.minPerDay, o.maxPerDay));
}

/** Prix total d'une protection pour la location : facturée `maxBilledDays` jours au maximum (0 = sans plafond). */
export function protectionCost(perDay: number, days: number, maxBilledDays: number) {
  return perDay * (maxBilledDays > 0 ? Math.min(days, maxBilledDays) : days);
}

/**
 * Supplément de protection d'une location prolongée : même prix par jour qu'à la réservation, sans dépasser
 * `maxBilledDays` jours facturés sur toute la location (rien à ajouter si le plafond était déjà atteint).
 */
export function protectionExtension(protectionTotal: number, oldDays: number, newDays: number, maxBilledDays: number) {
  if (protectionTotal <= 0 || oldDays <= 0 || newDays <= oldDays) return 0;
  if (maxBilledDays > 0 && oldDays >= maxBilledDays) return 0;
  const perDay = protectionTotal / oldDays;
  return Math.round((protectionCost(perDay, newDays, maxBilledDays) - protectionTotal) * 100) / 100;
}

/** Montants laissés au client avec une offre (franchise et caution). */
export function offerCover(o: ProtectionOffer, cover: { franchise: number; deposit: number }) {
  return { franchise: Math.round((cover.franchise * o.franchisePercent) / 100), deposit: Math.round((cover.deposit * o.depositPercent) / 100) };
}

/* ─────────────────────────── Retour dans une autre ville ─────────────────────────── */

export const returnFeeSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  perKm: z.coerce.number().min(0).max(1000),
  roadFactor: z.coerce.number().min(1).max(3),
});
export type ReturnFeeSettings = z.infer<typeof returnFeeSettingsSchema>;
export const DEFAULT_RETURN_FEE: ReturnFeeSettings = { enabled: true, perKm: 3, roadFactor: 1.25 };

/** Distance à vol d'oiseau (km) entre deux points. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const normCity = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Frais de retour : null si même ville ou coordonnées inconnues. */
export function returnFee(
  from: { lat: number; lng: number } | null | undefined,
  to: { lat: number; lng: number } | null | undefined,
  s: ReturnFeeSettings,
): { km: number; fee: number } | null {
  if (!s.enabled || !from || !to) return null;
  const km = Math.round(haversineKm(from, to) * s.roadFactor);
  if (km <= 0) return null;
  return { km, fee: Math.round(km * s.perKm) };
}

/* ─────────────────────────────── Devis complet ─────────────────────────────── */

export type QuoteInput = {
  /** Prix par jour de la voiture, après sa promotion */
  pricePerDay: number;
  /** Prix par jour sans promotion (pour le calcul de la protection et de la franchise) */
  basePricePerDay: number;
  days: number;
  tierPct: number;
  extrasTotal: number;
  driverTotal: number;
  protection: { perDay: number; maxBilledDays: number } | null;
  youngFee: number;
  returnFee: number;
};

/** `subtotal` : montant sur lequel porte une promotion. Protection, jeune conducteur et retour s'ajoutent après la remise. */
export function quote(q: QuoteInput) {
  const dailyPrice = tieredDailyPrice(q.pricePerDay, q.tierPct);
  const rental = dailyPrice * q.days;
  const protectionTotal = q.protection ? protectionCost(q.protection.perDay, q.days, q.protection.maxBilledDays) : 0;
  const subtotal = rental + q.extrasTotal + q.driverTotal;
  return { dailyPrice, rental, protectionTotal, subtotal, total: subtotal + protectionTotal + q.youngFee + q.returnFee };
}
