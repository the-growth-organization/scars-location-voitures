import { setRequestLocale } from "next-intl/server";
import { FleetListPage } from "@/features/fleet/pages";
import { requireRole } from "@/server/guards";

export default async function Page({ params, searchParams }: PageProps<"/[locale]/manager/fleet">) {
  const { locale } = await params;
  const { view, agency } = await searchParams;
  setRequestLocale(locale);
  const user = await requireRole(["manager"]);
  return <FleetListPage base="/manager" userId={user.id} view={view === "calendar" || view === "timeline" ? view : "table"} agencyId={Number(agency) || undefined} />;
}
