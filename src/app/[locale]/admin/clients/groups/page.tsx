import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { ClientGroupsManager } from "@/features/clients/client-groups-manager";
import { requireRole } from "@/server/guards";
import { clientsForGroup, listClientGroups } from "@/server/queries/client-groups";

/** Clients → Groupes de clients : les groupes à gauche, les membres du groupe choisi (`?group=id`) à droite. */
export default async function ClientGroupsPage({ params, searchParams }: PageProps<"/[locale]/admin/clients/groups">) {
  const [{ locale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/clients/groups");
  const [t, groups] = await Promise.all([getTranslations("ClientGroups"), listClientGroups()]);
  const current = groups.find((g) => String(g.id) === sp.group) ?? groups[0] ?? null;
  const clients = current ? await clientsForGroup(current.id) : [];
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ClientGroupsManager groups={groups} currentId={current?.id ?? null} clients={clients} />
    </>
  );
}
