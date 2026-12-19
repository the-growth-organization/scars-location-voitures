import { intlLocale } from "@/i18n/config";

/** Devises proposées sur le site public, dans l'ordre d'affichage (MAD par défaut). */
export const CURRENCIES = ["MAD", "EUR", "USD", "GBP", "CHF", "CAD", "AUD", "JPY", "CNY", "KRW", "AED", "SAR", "QAR", "KWD", "SEK", "NOK", "DKK", "INR", "BRL", "TRY"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DEFAULT_CURRENCY: Currency = "MAD";
export const CURRENCY_COOKIE = "SCAR_CURRENCY";

/** Unités de chaque devise pour 1 MAD : taux de secours (relevés le 19/12/2026) si le service des taux ne répond pas. */
export const FALLBACK_RATES: Record<Currency, number> = {
  MAD: 1,
  EUR: 0.0906,
  USD: 0.0968,
  GBP: 0.0757,
  CHF: 0.0841,
  CAD: 0.14,
  AUD: 0.15,
  JPY: 15.7,
  CNY: 0.649,
  KRW: 131,
  AED: 0.355,
  SAR: 0.363,
  QAR: 0.352,
  KWD: 0.0302,
  SEK: 1.02,
  NOK: 0.968,
  DKK: 0.677,
  INR: 8.94,
  BRL: 0.558,
  TRY: 4.98,
};
export type Rates = Record<Currency, number>;

export const isCurrency = (v: unknown): v is Currency => typeof v === "string" && (CURRENCIES as readonly string[]).includes(v);

/** Devises sans décimales usuelles (prix ronds). */
const NO_DECIMALS = new Set<Currency>(["MAD", "JPY", "KRW", "INR", "TRY", "SEK", "NOK", "DKK", "CNY"]);

/** Formate un montant en dirhams dans la devise choisie (même signature que formatMoney, plus la devise et son taux). */
export function formatIn(valueMad: number, locale: string, currency: Currency, rate: number) {
  const v = currency === "MAD" ? valueMad : valueMad * rate;
  const decimals = currency === "MAD" || NO_DECIMALS.has(currency) || v >= 100 ? 0 : 2;
  return new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency, maximumFractionDigits: decimals, minimumFractionDigits: 0 }).format(v);
}

/** Symbole d'une devise dans la langue affichée (ex. € , $, د.م.). */
export function currencySymbol(currency: Currency, locale: string) {
  return new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
}

/** Nom d'une devise dans la langue affichée. */
export function currencyName(currency: Currency, locale: string) {
  try {
    return new Intl.DisplayNames([intlLocale(locale)], { type: "currency" }).of(currency) ?? currency;
  } catch {
    return currency;
  }
}
