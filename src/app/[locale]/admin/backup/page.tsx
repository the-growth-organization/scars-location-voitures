import { getTranslations, setRequestLocale } from "next-intl/server";
import { desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { BackupPanel } from "@/features/administration/backup-panel";

export default async function BackupPage({ params }: PageProps<"/[locale]/admin/backup">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/backup");
  const t = await getTranslations("Backup");
  const history = await db
    .select({ at: auditLogs.createdAt, action: auditLogs.action, format: auditLogs.entityId, by: users.email })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(eq(auditLogs.entity, "backup"))
    .orderBy(desc(auditLogs.createdAt))
    .limit(20);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <BackupPanel history={history.map((h) => ({ at: h.at.toISOString(), action: h.action, format: h.format, by: h.by ?? "" }))} />
    </>
  );
}
