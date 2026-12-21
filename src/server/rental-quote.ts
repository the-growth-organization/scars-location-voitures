import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { extras } from "@/db/schema";
import { activePromoPercent, promoPrice } from "@/lib/car-promo";
import { extrasCost } from "@/lib/pricing";
import { geoOf } from "@/lib/morocco-geo";
import { carCover, offerCover, offerName, offerPerDay, pricingGroupOf, quote, returnFee, tierPercent } from "@/lib/rental-pricing";
import { rentalDays } from "@/lib/utils";
import { getBookingSettings, getPricingConfig } from "@/server/app-settings";
import { cityGeo } from "@/server/cities";
import { automaticPromotions, bestPromotion, computeDiscount, findApplicablePromotion } from "@/server/promotions";

export type QuoteCar = {
  id: string;
  category: string;
  pricingGroup: string | null;
  dailyPrice: number;
  deposit: number | null;
  franchise: number | null;
  promoPercent: number | null;
  promoStartsOn: string | null;
  promoEndsOn: string | null;
};

export type QuoteRequest = {
  startDate: string;
  endDate: string;
  extras: number[];
  withDriver?: boolean;
  staffOnlyAllowed?: boolean;
  protectionCode?: string | null;
  youngDriver?: boolean;
  /** Ville de départ et de retour (ville de l'agence ou ville de livraison) */
  pickupCity?: string | null;
  returnCity?: string | null;
  promoCode?: string | null;
  clientId?: string | null;
  /** Aperçu avant identification : un code réservé est accepté (vérifié à la réservation) */
  trustRestricted?: boolean;
  locale?: string;
};

/**
 * Prix d'une location, toujours recalculé côté serveur à partir des tarifs et réglages en base :
 * prix par jour (promotion de la voiture puis palier dégressif), suppléments, chauffeur, protection,
 * jeune conducteur, retour dans une autre ville, promotion (la meilleure entre le code saisi et les promotions automatiques).
 * La promotion porte sur location + suppléments + chauffeur ; protection, jeune conducteur et frais de retour s'ajoutent après.
 */
export async function serverQuote(car: QuoteCar, r: QuoteRequest) {
  const days = rentalDays(r.startDate, r.endDate);
  const [cfg, bookingCfg] = await Promise.all([getPricingConfig(), getBookingSettings()]);
  const carPromo = activePromoPercent(car, r.startDate);
  const pricePerDay = promoPrice(car.dailyPrice, carPromo);
  const tierPct = tierPercent(cfg.tiers, pricingGroupOf(car), days);

  const ids = r.extras.filter((n) => Number.isInteger(n)).slice(0, 10);
  const chosen = ids.length
    ? await db.select().from(extras).where(and(inArray(extras.id, ids), eq(extras.isActive, true), r.staffOnlyAllowed ? undefined : eq(extras.staffOnly, false)))
    : [];
  const extrasTotal = extrasCost(chosen.map((x) => ({ price: x.pricePerDay, pricing: x.pricing })), days);
  const driverTotal = r.withDriver ? bookingCfg.driverPricePerDay * days : 0;

  const cover = carCover(car, cfg.protection);
  const offers = cfg.protection.offers.filter((o) => o.active);
  const offer = offers.find((o) => o.code === r.protectionCode) ?? null;
  const offerAmounts = offer ? offerCover(offer, cover) : cover;
  const youngFee = r.youngDriver ? cfg.protection.youngFee : 0;
  const deposit = r.youngDriver ? Math.max(offerAmounts.deposit, cfg.protection.youngMinDeposit) : offerAmounts.deposit;

  const sameCity = !r.returnCity || !r.pickupCity || r.returnCity.trim().toLowerCase() === r.pickupCity.trim().toLowerCase();
  const fee = sameCity ? null : returnFee((await cityGeo(r.pickupCity!)) ?? geoOf(r.pickupCity), (await cityGeo(r.returnCity!)) ?? geoOf(r.returnCity), cfg.returnFee);

  const base = quote({
    pricePerDay,
    basePricePerDay: car.dailyPrice,
    days,
    tierPct,
    extrasTotal,
    driverTotal,
    protection: offer ? { perDay: offerPerDay(offer, car.dailyPrice), maxBilledDays: cfg.protection.maxBilledDays } : null,
    youngFee,
    returnFee: fee?.fee ?? 0,
  });

  // Une seule promotion : la plus avantageuse entre le code saisi et les promotions automatiques (tous, voiture, groupe, client).
  const clientId = r.clientId ?? null;
  const [typed, automatic] = await Promise.all([
    r.promoCode?.trim() ? findApplicablePromotion(r.promoCode, r.startDate, days, clientId, { carId: car.id, trustRestricted: r.trustRestricted }) : null,
    automaticPromotions({ carId: car.id, clientId, startDate: r.startDate, days }),
  ]);
  const promoInvalid = Boolean(r.promoCode?.trim()) && !typed;
  const promo = bestPromotion([typed, ...automatic], base.subtotal);
  const discount = promo ? computeDiscount(promo, base.subtotal) : 0;

  return {
    days,
    carPromo,
    tierPct,
    dailyPrice: base.dailyPrice,
    rental: base.rental,
    chosenExtras: chosen,
    extrasTotal,
    driverTotal,
    offer: offer ? { code: offer.code, name: offerName(offer, r.locale ?? "fr") } : null,
    protectionTotal: base.protectionTotal,
    youngFee,
    franchise: offerAmounts.franchise,
    deposit,
    returnFee: fee,
    subtotal: base.subtotal,
    promo,
    typed,
    promoInvalid,
    discount,
    total: base.total - discount,
    bookingCfg,
  };
}
