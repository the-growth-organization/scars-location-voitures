import { and, eq } from "drizzle-orm";
import { BarChart3, Plus } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@/db";
import { tablePreferences } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { listManagersWithStats } from "@/server/queries/managers";
import { ManagersTable } from "@/features/managers/managers-table";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/managers">) {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "Managers" }))("title") };
}

export default async function ManagersPage({ params }: PageProps<"/[locale]/admin/managers">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const admin = await requireRole(["admin"], "/admin/managers");
  const [t, tb] = await Promise.all([getTranslations("Managers"), getTranslations("Back")]);
  const [rows, [prefs]] = await Promise.all([
    listManagersWithStats(),
    db
      .select()
      .from(tablePreferences)
      .where(and(eq(tablePreferences.userId, admin.id), eq(tablePreferences.tableKey, "managers"))),
  ]);

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <>
            <Button asChild variant="outline"><Link href="/admin/managers/stats"><BarChart3 />{tb("statistics")}</Link></Button>
            <Button asChild><Link href="/admin/managers/new"><Plus />{t("new")}</Link></Button>
          </>
        }
      />
      <ManagersTable rows={rows} meUserId={admin.id} prefs={prefs ? { visibleColumns: prefs.visibleColumns, pageSize: prefs.pageSize } : null} />
    </>
  );
}
