"use client";

import { useTranslations } from "next-intl";
import { createContext, useCallback, useContext, type ReactNode } from "react";
import { formatIn, type Currency } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";

type Ctx = { currency: Currency; rate: number };
const CurrencyContext = createContext<Ctx>({ currency: "MAD", rate: 1 });

/** Devise du visiteur et son taux (fournis par le serveur), pour les prix affichés côté navigateur. */
export function CurrencyProvider({ currency, rate, children }: Ctx & { children: ReactNode }) {
  return <CurrencyContext.Provider value={{ currency, rate }}>{children}</CurrencyContext.Provider>;
}

export const useCurrency = () => useContext(CurrencyContext);

/** Même signature que formatMoney(valeur, langue), dans la devise choisie. */
export function useMoney() {
  const { currency, rate } = useCurrency();
  return useCallback((value: number, locale: string) => (currency === "MAD" ? formatMoney(value, locale) : formatIn(value, locale, currency, rate)), [currency, rate]);
}

/** « Soit X MAD, montant facturé en dirhams » sous un total affiché dans une autre devise. */
export function MadEquivalent({ value, locale, className }: { value: number; locale: string; className?: string }) {
  const { currency } = useCurrency();
  const t = useTranslations("Currency");
  if (currency === "MAD") return null;
  return <p className={className ?? "mt-1 text-xs text-ink-3"}>{t("madEquivalent", { amount: formatMoney(value, locale) })}</p>;
}
