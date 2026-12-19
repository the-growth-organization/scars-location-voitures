import { setRequestLocale } from "next-intl/server";
import { StatsPage } from "@/features/stats/stats-page";
import { requireRole } from "@/server/guards";

export default async function Page({ params }: PageProps<"/[locale]/manager/reservations/stats">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["manager"], "/manager/reservations/stats");
  return <StatsPage kind="reservations" locale={locale} />;
}
