import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { buildSitemapEntries, SITE_URL } from "@/server/seo";
import { SeoPanel } from "@/features/administration/seo-panel";
import { AnalyticsForm } from "@/features/administration/analytics-form";
import { getAnalyticsSettings } from "@/server/app-settings";

/** Administration → SEO : sitemap (automatique), robots.txt et aperçu du partage sur les réseaux. */
export default async function SeoPage({ params }: PageProps<"/[locale]/admin/seo">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/seo");
  const [t, tm, entries, analytics] = await Promise.all([getTranslations("SeoAdmin"), getTranslations("Meta"), buildSitemapEntries(), getAnalyticsSettings()]);
  const pages = new Set(entries.map((e) => e.url.replace(/^https?:\/\/[^/]+\/[^/]+/, "") || "/"));
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <SeoPanel
        siteUrl={SITE_URL}
        count={entries.length}
        pages={Array.from(pages)}
        share={{ title: tm("title"), description: tm("description"), image: "/og/dizy-cars.jpg" }}
      />
      <AnalyticsForm initial={analytics.gtmId} envId={process.env.NEXT_PUBLIC_GTM_ID ?? ""} />
    </>
  );
}
