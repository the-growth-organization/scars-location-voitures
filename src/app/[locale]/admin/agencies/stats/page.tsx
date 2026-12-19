import { setRequestLocale } from "next-intl/server";
import { StatsPage } from "@/features/stats/stats-page";
import { requireRole } from "@/server/guards";

export default async function Page({ params }: PageProps<"/[locale]/admin/agencies/stats">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/agencies/stats");
  return <StatsPage kind="agencies" locale={locale} />;
}
