import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { CircleCheck, CircleX } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { formatMoney } from "@/lib/utils";

export const metadata: Metadata = { robots: { index: false } };

/** Résultat du paiement en ligne (l'état réel est relu en base). */
export default async function PayResultPage({ params, searchParams }: PageProps<"/[locale]/pay/result">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const ref = typeof sp.ref === "string" ? sp.ref : "";
  const t = await getTranslations("Payment");
  const [p] = ref ? await db.select({ status: payments.status, amount: payments.amountMad, reference: payments.reference }).from(payments).where(eq(payments.reference, ref)).limit(1) : [];
  const ok = p?.status === "paid";
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
      {ok ? <CircleCheck className="mx-auto size-14 text-palm" /> : <CircleX className="mx-auto size-14 text-ink-3" />}
      <h1 className="display-md mt-4 text-3xl text-ink">{ok ? t("successTitle") : p?.status === "cancelled" ? t("cancelledTitle") : t("failedTitle")}</h1>
      <p className="mt-3 text-ink-2">{ok ? t("successBody", { amount: formatMoney(p!.amount, locale), reference: p!.reference }) : t("failedBody")}</p>
      <Link href="/account" className="mt-8 inline-flex h-11 items-center rounded-full bg-majorelle px-6 font-bold text-white dark:text-[#0f1322]">{t("toAccount")}</Link>
    </div>
  );
}
