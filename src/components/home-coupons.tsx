"use client";

import { Check, Copy, TicketPercent } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { promotionLabel } from "@/lib/promotion-label";
import { formatDate } from "@/lib/utils";

type Coupon = { id: number; code: string; label: string; kind: "percent" | "amount"; value: number; endsOn: string | null; minDays: number };

/** Coupons de l'accueil : remise, libellé, conditions et bouton qui copie le code. */
export function HomeCoupons({ coupons }: { coupons: Coupon[] }) {
  const t = useTranslations("Home");
  const locale = useLocale();
  const [copied, setCopied] = useState<number | null>(null);
  if (!coupons.length) return null;

  const copy = async (c: Coupon) => {
    try {
      await navigator.clipboard.writeText(c.code);
    } catch {
      return void toast.error(t("couponCopyFailed", { code: c.code }));
    }
    setCopied(c.id);
    toast.success(t("couponCopied", { code: c.code }));
    setTimeout(() => setCopied((x) => (x === c.id ? null : x)), 2000);
  };

  return (
    <div className="mt-5">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={t("couponsTitle")}>
        {coupons.map((c) => (
          <li key={c.id} className="flex flex-col gap-2 rounded-2xl border border-dashed border-saffron bg-saffron/15 px-4 py-3">
            <div className="flex items-start gap-3">
              <TicketPercent className="mt-0.5 size-5 shrink-0 text-saffron-ink" aria-hidden />
              <p className="min-w-0 flex-1 text-sm font-semibold break-words text-ink">{c.label}</p>
              <span className="shrink-0 text-lg leading-none font-extrabold text-saffron-ink tabular" dir="ltr">{promotionLabel(c)}</span>
            </div>
            <p className="text-xs text-ink-2">
              {[c.endsOn && t("couponUntil", { date: formatDate(c.endsOn, locale) }), c.minDays > 1 && t("couponMinDays", { days: c.minDays })].filter(Boolean).join(" · ")}
            </p>
            <button
              type="button"
              onClick={() => copy(c)}
              aria-label={t("couponCopy", { code: c.code })}
              className="mt-auto inline-flex h-9 items-center justify-between gap-2 rounded-lg border border-saffron/60 bg-paper px-3 font-mono text-sm font-bold text-ink hover:border-saffron-ink"
            >
              <span dir="ltr" className="truncate">{c.code}</span>
              {copied === c.id ? <Check className="size-4 shrink-0 text-palm" aria-hidden /> : <Copy className="size-4 shrink-0" aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">{t("couponAuto")}</p>
    </div>
  );
}
