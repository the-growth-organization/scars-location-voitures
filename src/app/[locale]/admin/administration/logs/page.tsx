import { desc } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@/db";
import { emailLogs, messageLogs } from "@/db/schema";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { phoneSetup } from "@/server/phone-messages";
import { SendLogs } from "@/features/administration/send-logs";

/** Emails → Journal des envois : emails, SMS et WhatsApp (les 1 000 derniers de chaque). */
export default async function SendLogsPage({ params }: PageProps<"/[locale]/admin/administration/logs">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/administration/logs");
  const [t, emails, phones] = await Promise.all([
    getTranslations("Admin"),
    db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(1000),
    db.select().from(messageLogs).orderBy(desc(messageLogs.createdAt)).limit(1000),
  ]);
  return (
    <>
      <PageHeader title={t("logsPageTitle")} subtitle={t("logsPageSubtitle")} />
      <SendLogs
        emails={emails.map((l) => ({ id: String(l.id), kind: l.kind, to: l.toEmail, subject: l.subject, status: l.status, error: l.error, at: l.createdAt.toISOString() }))}
        phones={phones.map((l) => ({ id: String(l.id), channel: l.channel === "sms" ? "sms" : "whatsapp", kind: l.kind, to: l.toPhone, body: l.body, status: l.status, error: l.error, at: l.createdAt.toISOString() }))}
        phoneSetup={await phoneSetup()}
      />
    </>
  );
}
