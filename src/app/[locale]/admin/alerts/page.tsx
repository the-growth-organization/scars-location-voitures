import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { getAlertSettings } from "@/server/app-settings";
import { AlertSettingsForm } from "@/features/administration/alert-settings-form";
import { RemindersPanel } from "@/features/administration/reminders-panel";
import { asc, isNull, sql, and } from "drizzle-orm";
import { db } from "@/db";
import { reminders } from "@/db/schema";

export default async function AlertSettingsPage({ params }: PageProps<"/[locale]/admin/alerts">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/alerts");
  const [t, settings, rows] = await Promise.all([
    getTranslations("AlertSettings"),
    getAlertSettings(),
    // Rappels encore présents (non supprimés à la main, ni passés de plus de « Y jours »).
    db.select().from(reminders).where(and(isNull(reminders.deletedAt), sql`current_date <= ${reminders.dueDate} + ${reminders.autoDeleteDays}`)).orderBy(asc(reminders.dueDate)),
  ]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <AlertSettingsForm initial={settings} />
      <RemindersPanel rows={rows.map((r) => ({ id: r.id, title: r.title, note: r.note, dueDate: r.dueDate, remindDays: r.remindDays, autoDeleteDays: r.autoDeleteDays, audience: r.audience === "admins" ? "admins" : "all" }))} />
    </>
  );
}
