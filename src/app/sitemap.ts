import type { MetadataRoute } from "next";
import { getSitemapSnapshot } from "@/server/app-settings";
import { buildSitemapEntries } from "@/server/seo";

// Lu à chaque demande : sert la version générée depuis l'administration (Administration → SEO).
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await getSitemapSnapshot();
    // Pas encore généré : on calcule la liste à la volée.
    const entries = snap.entries.length ? snap.entries : await buildSitemapEntries();
    return entries.map((e) => ({
      url: e.url,
      lastModified: e.lastModified ? new Date(e.lastModified) : undefined,
      priority: e.priority,
      alternates: e.languages ? { languages: e.languages } : undefined,
    }));
  } catch (err) {
    console.error("[sitemap]", err);
    return [];
  }
}
