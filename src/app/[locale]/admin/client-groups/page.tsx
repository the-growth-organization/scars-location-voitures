import { asc, eq, isNull, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { clientGroupMembers, clientGroups, clientProfiles, users } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { ClientGroupsManager } from "@/features/promotions/client-groups-manager";

/** Clients → Groupes de clients : cibles possibles d'une promotion (VIP, entreprises…). */
export default async function ClientGroupsPage({ params }: PageProps<"/[locale]/admin/client-groups">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/client-groups");
  const [t, groups, members] = await Promise.all([
    getTranslations("ClientGroups"),
    db.select().from(clientGroups).where(isNull(clientGroups.deletedAt)).orderBy(asc(clientGroups.name)),
    db
      .select({
        groupId: clientGroupMembers.groupId,
        id: users.id,
        name: sql<string>`coalesce(${clientProfiles.firstName} || ' ' || ${clientProfiles.lastName}, ${users.name}, ${users.email}, '—')`,
        email: users.email,
        phone: users.phone,
      })
      .from(clientGroupMembers)
      .innerJoin(users, eq(users.id, clientGroupMembers.clientId))
      .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id)),
  ]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ClientGroupsManager groups={groups.map((g) => ({ id: g.id, name: g.name, description: g.description ?? "", members: members.filter((m) => m.groupId === g.id) }))} />
    </>
  );
}
