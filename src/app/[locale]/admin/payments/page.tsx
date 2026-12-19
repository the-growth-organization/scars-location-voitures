import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { getOnlinePaymentSettings } from "@/server/app-settings";
import { OnlinePaymentForm } from "@/features/payments/online-payment-form";

/** Paiement → Paiement en ligne : PayPal, acompte, taux EUR. Le paiement sur place reste toujours possible. */
export default async function OnlinePaymentPage({ params }: PageProps<"/[locale]/admin/payments">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/payments");
  const [t, s] = await Promise.all([getTranslations("Payment"), getOnlinePaymentSettings()]);
  const app = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return (
    <>
      <PageHeader title={t("settingsTitle")} subtitle={t("settingsSubtitle")} />
      <OnlinePaymentForm
        initial={{
          enabled: s.enabled,
          depositPercent: s.depositPercent,
          eurRate: s.eurRate,
          live: s.live || process.env.PAYPAL_ENV === "live",
          hasClientId: Boolean(s.paypalClientIdSealed),
          hasSecret: Boolean(s.paypalSecretSealed),
          envKeys: Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET),
          returnUrl: `${app}/api/payments/paypal/return`,
        }}
      />
    </>
  );
}
