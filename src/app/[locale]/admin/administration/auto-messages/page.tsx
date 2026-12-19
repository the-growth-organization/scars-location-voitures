import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { getAutoMessagesSettings, getEmailSettings, type AutoEvent } from "@/server/app-settings";
import { requireRole } from "@/server/guards";
import { phoneSetup } from "@/server/phone-messages";
import { AutoMessagesForm } from "@/features/campaign/auto-messages-form";

/** Type d'email de chaque événement (activé ou non dans Modèles d'emails). */
const EMAIL_KIND: Record<AutoEvent, string> = {
  received: "reservation_created",
  confirmed: "reservation_confirmed",
  rejected: "reservation_rejected",
  cancelled: "reservation_cancelled",
  contract_signed: "contract_signed",
  extension: "extension_decision",
  payment: "payment_received",
  pickup_reminder: "auto_reminder",
  return_reminder: "auto_reminder",
};

/** Campagne → Messages automatiques. */
export default async function AutoMessagesPage({ params }: PageProps<"/[locale]/admin/administration/auto-messages">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/administration/auto-messages");
  const [t, s, emails, ready] = await Promise.all([getTranslations("AutoMessages"), getAutoMessagesSettings(), getEmailSettings(), phoneSetup()]);
  const emailKinds = Object.fromEntries(Object.entries(EMAIL_KIND).map(([e, k]) => [e, !emails.disabled.includes(k)])) as Record<AutoEvent, boolean>;
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <AutoMessagesForm initial={s} ready={{ sms: ready.sms, whatsapp: ready.whatsapp }} emailKinds={emailKinds} />
    </>
  );
}
