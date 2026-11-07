import { eq } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { cars } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { getSitemapSnapshot } from "@/server/app-settings";
import { SITE_URL } from "@/server/seo";
import { SeoPanel } from "@/features/administration/seo-panel";

/** Administration → SEO : sitemap (génération), robots.txt et aperçu du partage sur les réseaux. */
export default async function SeoPage({ params }: PageProps<"/[locale]/admin/seo">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/seo");
  const [t, tm, snap, carRows] = await Promise.all([
    getTranslations("SeoAdmin"),
    getTranslations("Meta"),
    getSitemapSnapshot(),
    db.select({ id: cars.id }).from(cars).where(eq(cars.status, "active")),
  ]);
  // Voitures publiées depuis la dernière génération : le sitemap est à refaire.
  const inMap = new Set(snap.entries.map((e) => e.url.split("/cars/")[1]).filter(Boolean));
  const missing = snap.generatedAt ? carRows.filter((c) => !inMap.has(c.id)).length : carRows.length;
  const pages = new Set(snap.entries.map((e) => e.url.replace(/^https?:\/\/[^/]+\/[^/]+/, "") || "/"));
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <SeoPanel
        siteUrl={SITE_URL}
        generatedAt={snap.generatedAt}
        count={snap.entries.length}
        pages={Array.from(pages)}
        missingCars={missing}
        share={{ title: tm("title"), description: tm("description"), image: "/og/dizy-cars.jpg" }}
      />
    </>
  );
}
