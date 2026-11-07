import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { buildSitemapEntries, SITE_URL } from "@/server/seo";
import { SeoPanel } from "@/features/administration/seo-panel";

/** Administration → SEO : sitemap (automatique), robots.txt et aperçu du partage sur les réseaux. */
export default async function SeoPage({ params }: PageProps<"/[locale]/admin/seo">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/seo");
  const [t, tm, entries] = await Promise.all([getTranslations("SeoAdmin"), getTranslations("Meta"), buildSitemapEntries()]);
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
    </>
  );
}
