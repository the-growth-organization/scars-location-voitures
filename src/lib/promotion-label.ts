type PromotionValue = { kind: "percent" | "amount"; value: number };

/** Libellé lisible d'une remise, identique dans toutes les langues : « -15 % » ou « -200 MAD ». */
export function promotionLabel(promo: PromotionValue) {
  return promo.kind === "percent" ? `-${promo.value} %` : `-${promo.value} MAD`;
}

/** Code et remise, pour les listes de l'équipe : « ETE2026 (-15 %) ». */
export function promotionCodeLabel(promo: PromotionValue & { code: string }) {
  return `${promo.code} (${promotionLabel(promo)})`;
}

export type PromotionState = "active" | "scheduled" | "expired" | "inactive";
/** État d'une promotion à la date donnée (AAAA-MM-JJ). */
export function promotionState(p: { isActive: boolean; startsOn: string | null; endsOn: string | null }, today: string): PromotionState {
  if (!p.isActive) return "inactive";
  if (p.endsOn && p.endsOn < today) return "expired";
  if (p.startsOn && p.startsOn > today) return "scheduled";
  return "active";
}

/** Code lisible proposé par le bouton « Générer » (sans 0, O, 1, I). */
export function generatePromotionCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return `DIZY-${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => chars[b % chars.length]).join("")}`;
}
