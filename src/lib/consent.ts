/** Choix de cookies du visiteur, gardé dans le cookie scar_consent (JSON). */
export const CONSENT_COOKIE = "scar_consent";
export type Consent = { analytics: boolean; marketing: boolean; at: string };

export function parseConsent(raw: string | undefined | null): Consent | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as Partial<Consent>;
    if (typeof v.analytics !== "boolean" || typeof v.marketing !== "boolean") return null;
    return { analytics: v.analytics, marketing: v.marketing, at: String(v.at ?? "") };
  } catch {
    return null;
  }
}

/** Valeurs du Consent Mode v2 de Google pour un choix donné (tout refusé sans choix). */
export function consentModeState(c: Pick<Consent, "analytics" | "marketing"> | null) {
  const a = c?.analytics ? "granted" : "denied";
  const m = c?.marketing ? "granted" : "denied";
  return { analytics_storage: a, ad_storage: m, ad_user_data: m, ad_personalization: m } as const;
}
