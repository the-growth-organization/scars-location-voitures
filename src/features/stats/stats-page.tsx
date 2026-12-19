import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { currentAgencyScope } from "@/server/agency-scope";
import { AgenciesStats, DashboardStats, FleetStats, ManagersStats, ReservationsStats } from "./sections";

export type StatsKind = "dashboard" | "managers" | "fleet" | "agencies" | "reservations";

/** Vue « Statistiques » d'une rubrique du menu (compteurs et graphiques), limitée aux agences du gestionnaire. */
export async function StatsPage({ kind, locale }: { kind: StatsKind; locale: string }) {
  const [t, scope] = await Promise.all([getTranslations("Back"), currentAgencyScope()]);
  const filter = { scope };
  return (
    <>
      <PageHeader title={t(`stats.${kind}`)} subtitle={t("stats.subtitle")} />
      {kind === "dashboard" && <DashboardStats filter={filter} locale={locale} />}
      {kind === "managers" && <ManagersStats locale={locale} />}
      {kind === "fleet" && <FleetStats filter={filter} locale={locale} />}
      {kind === "agencies" && <AgenciesStats filter={filter} locale={locale} />}
      {kind === "reservations" && <ReservationsStats filter={filter} locale={locale} />}
    </>
  );
}
