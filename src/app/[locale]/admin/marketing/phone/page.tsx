import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { phoneSetup } from "@/server/phone-messages";
import { listPhoneCampaigns, phoneAudience } from "@/server/queries/marketing";
import { PhoneCampaign } from "@/features/campaign/phone-campaign";

/** Campagne → SMS et WhatsApp (Twilio). */
export default async function PhoneCampaignPage({ params }: PageProps<"/[locale]/admin/marketing/phone">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/marketing/phone");
  const [t, rows, history, ready] = await Promise.all([getTranslations("PhoneCampaign"), phoneAudience(), listPhoneCampaigns(), phoneSetup()]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <PhoneCampaign rows={rows} history={history.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() }))} ready={{ sms: ready.sms, whatsapp: ready.whatsapp }} />
    </>
  );
}
