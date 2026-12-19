import { setRequestLocale } from "next-intl/server";
import { StatsPage } from "@/features/stats/stats-page";
import { requireRole } from "@/server/guards";

export default async function Page({ params }: PageProps<"/[locale]/manager/stats">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["manager"], "/manager/stats");
  return <StatsPage kind="dashboard" locale={locale} />;
}
