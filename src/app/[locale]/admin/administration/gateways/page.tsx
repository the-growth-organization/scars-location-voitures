import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { getPhoneGatewaySettings } from "@/server/app-settings";
import { requireRole } from "@/server/guards";
import { TWILIO_STATUS_URL } from "@/server/message-tracking";
import { phoneGateway, phoneSetup } from "@/server/phone-messages";
import { GatewayForm } from "@/features/campaign/gateway-form";

/** Campagne → Passerelles SMS et WhatsApp. Valeurs du back-office, sinon variables TWILIO_* de Netlify. */
export default async function GatewaysPage({ params }: PageProps<"/[locale]/admin/administration/gateways">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/administration/gateways");
  const [t, s, g, ready] = await Promise.all([getTranslations("Gateway"), getPhoneGatewaySettings(), phoneGateway(), phoneSetup()]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <GatewayForm
        initial={{
          accountSid: s.accountSid || g.sid,
          hasToken: Boolean(s.authTokenSealed || process.env.TWILIO_AUTH_TOKEN),
          smsFrom: s.smsFrom || g.smsFrom,
          messagingServiceSid: s.messagingServiceSid || g.smsService,
          whatsappFrom: s.whatsappFrom || g.waFrom,
          waContentSid: s.waContentSid || g.waTemplate,
          ready,
          statusUrl: TWILIO_STATUS_URL,
        }}
      />
    </>
  );
}
