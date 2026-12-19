import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { db } from "@/db";
import { cars, reservations } from "@/db/schema";
import { formatDate, formatMoney } from "@/lib/utils";
import { checkPayToken, paypalConfig, reservationPaymentDue } from "@/server/payments";
import { PayButton } from "@/features/payments/pay-button";

export const metadata: Metadata = { robots: { index: false } };

/** Paiement en ligne (lien signé, sans compte). Les montants restent en dirhams, recalculés par le serveur. */
export default async function PayPage({ params, searchParams }: PageProps<"/[locale]/pay/[kind]/[id]">) {
  const { locale, kind, id } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  if ((kind !== "car" && kind !== "service") || !/^[0-9a-f-]{36}$/i.test(id) || !checkPayToken(kind, id, token)) notFound();
  if (kind !== "car") notFound();
  const t = await getTranslations("Payment");
  const [due, cfg, [r]] = await Promise.all([
    reservationPaymentDue(id),
    paypalConfig(),
    db
      .select({ reference: reservations.reference, start: reservations.startDate, end: reservations.endDate, brand: cars.brand, model: cars.model })
      .from(reservations)
      .innerJoin(cars, eq(cars.id, reservations.carId))
      .where(eq(reservations.id, id))
      .limit(1),
  ]);
  if (!due || !r) notFound();
  const money = (n: number) => formatMoney(n, locale);
  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <h1 className="display-md text-3xl text-ink">{t("title")}</h1>
      <p className="mt-2 text-ink-2">{t("subtitle", { reference: r.reference, car: `${r.brand} ${r.model}`, start: formatDate(r.start, locale), end: formatDate(r.end, locale) })}</p>
      <dl className="mt-8 space-y-3 rounded-2xl border border-mist bg-paper p-6 text-sm tabular">
        <div className="flex justify-between"><dt className="text-ink-2">{t("total")}</dt><dd className="font-semibold text-ink">{money(due.total)}</dd></div>
        {due.paid > 0 && <div className="flex justify-between"><dt className="text-ink-2">{t("alreadyPaid")}</dt><dd className="font-semibold text-palm">−{money(due.paid)}</dd></div>}
        <div className="flex justify-between"><dt className="text-ink-2">{due.percent >= 100 ? t("fullPayment") : t("deposit", { percent: due.percent })}</dt><dd className="font-semibold text-ink">{money(due.deposit)}</dd></div>
        <div className="flex items-baseline justify-between border-t border-mist pt-3">
          <dt className="font-bold text-ink">{t("toPayNow")}</dt>
          <dd className="text-2xl font-extrabold text-ink">{money(due.toPayOnline)}</dd>
        </div>
        <div className="flex justify-between"><dt className="text-ink-2">{t("remainingOnSite")}</dt><dd className="font-semibold text-ink">{money(due.remainingOnSite)}</dd></div>
      </dl>
      <div className="mt-6">
        {!cfg.enabled ? (
          <p className="rounded-xl bg-chalk p-4 text-sm text-ink-2">{t("disabled")}</p>
        ) : due.toPayOnline <= 0 ? (
          <p className="rounded-xl bg-palm/10 p-4 text-sm font-semibold text-palm">{t("nothingDue")}</p>
        ) : (
          <>
            <PayButton kind="car" id={id} token={token} label={t("payWithPaypal")} />
            <p className="mt-3 text-center text-xs text-ink-3">{t("eurNote", { amount: new Intl.NumberFormat(locale === "ary" ? "ar-MA" : locale, { style: "currency", currency: "EUR" }).format(Math.round(due.toPayOnline * cfg.eurRate * 100) / 100) })}</p>
          </>
        )}
        <p className="mt-5 flex items-start gap-2 text-xs text-ink-3"><ShieldCheck className="size-4 shrink-0" />{t("optionalNote")}</p>
      </div>
    </div>
  );
}
