import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { CURRENCIES, CURRENCY_COOKIE, DEFAULT_CURRENCY, FALLBACK_RATES, formatIn, isCurrency, type Currency, type Rates } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";

let memo: { at: number; rates: Rates } | null = null;
const TTL = 12 * 3600_000;

/** Taux du jour (unités pour 1 MAD), gardés 12 h ; taux de secours si le service ne répond pas. */
export async function getRates(): Promise<Rates> {
  if (memo && Date.now() - memo.at < TTL) return memo.rates;
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/MAD", { next: { revalidate: 43200 }, signal: AbortSignal.timeout(4000) });
    const j = (await res.json()) as { result?: string; rates?: Record<string, number> };
    if (j.result !== "success" || !j.rates) throw new Error("rates");
    const rates = { ...FALLBACK_RATES };
    for (const c of CURRENCIES) if (typeof j.rates[c] === "number" && j.rates[c] > 0) rates[c] = j.rates[c];
    rates.MAD = 1;
    memo = { at: Date.now(), rates };
    return rates;
  } catch {
    return memo?.rates ?? FALLBACK_RATES;
  }
}

/** Devise choisie par le visiteur (cookie SCAR_CURRENCY), MAD par défaut. */
export async function getCurrency(): Promise<Currency> {
  const v = (await cookies()).get(CURRENCY_COOKIE)?.value;
  return isCurrency(v) ? v : DEFAULT_CURRENCY;
}

/**
 * Formateur des prix du site public : même usage que formatMoney(valeur, langue), dans la devise du visiteur.
 * Les montants restent enregistrés et facturés en dirhams.
 */
export const getMoney = cache(async () => {
  const [currency, rates] = await Promise.all([getCurrency(), getRates()]);
  const rate = rates[currency];
  const money = (value: number, locale: string) => (currency === "MAD" ? formatMoney(value, locale) : formatIn(value, locale, currency, rate));
  return Object.assign(money, { currency, rate, rates, isMad: currency === "MAD" });
});
