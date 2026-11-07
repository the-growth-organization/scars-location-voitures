import type { MetadataRoute } from "next";
import { buildSitemapEntries } from "@/server/seo";

// Recalculé automatiquement : chaque nouvelle voiture, agence fermée ou voiture retirée apparaît
// dans le sitemap sans rien faire (mis en cache 1 heure).
export const revalidate = 3600;
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const entries = await buildSitemapEntries();
    return entries.map((e) => ({
      url: e.url,
      lastModified: e.lastModified ? new Date(e.lastModified) : undefined,
      priority: e.priority,
      alternates: { languages: e.languages },
    }));
  } catch (err) {
    console.error("[sitemap]", err);
    return [];
  }
}
