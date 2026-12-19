import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { getPricingConfig } from "@/server/app-settings";
import { PricingForm } from "@/features/pricing/pricing-form";

/** Administration → Prix : grille dégressive par carrosserie, franchise et offres de protection, frais de retour. */
export default async function PricingPage({ params }: PageProps<"/[locale]/admin/pricing">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/pricing");
  const [t, cfg] = await Promise.all([getTranslations("Pricing"), getPricingConfig()]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <PricingForm initial={cfg} locale={locale} />
    </>
  );
}
