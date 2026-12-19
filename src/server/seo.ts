import "server-only";
import { citySlug } from "@/lib/morocco-geo";
import { ourCities } from "@/server/cities";
import { sitemapPosts } from "@/server/blog";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agencies, cars } from "@/db/schema";
import { routing } from "@/i18n/routing";

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Pages publiques indexables (les espaces privés, la réservation et l'administration sont exclus). */
const PUBLIC_PAGES: { path: string; priority: number }[] = [
  { path: "", priority: 1 },
  { path: "/cars", priority: 0.9 },
  { path: "/reservation", priority: 0.8 },
  { path: "/agencies", priority: 0.7 },
  { path: "/blog", priority: 0.6 },
  { path: "/about", priority: 0.5 },
  { path: "/contact", priority: 0.5 },
  { path: "/terms", priority: 0.2 },
  { path: "/privacy", priority: 0.2 },
];

const hreflang = (l: string) => (l === "ary" ? "ar-MA" : l);

/** Toutes les adresses du site, dans chaque langue, avec leurs équivalents dans les autres langues. */
export async function buildSitemapEntries() {
  const [carRows, agencyCount] = await Promise.all([
    db
      .select({ id: cars.id, updatedAt: cars.updatedAt })
      .from(cars)
      .innerJoin(agencies, eq(agencies.id, cars.agencyId))
      .where(and(eq(cars.status, "active"), eq(agencies.isActive, true)))
      .orderBy(asc(cars.createdAt)),
    db.$count(agencies, eq(agencies.isActive, true)),
  ]);
  const pages = [
    ...PUBLIC_PAGES.filter((p) => p.path !== "/agencies" || agencyCount > 0).map((p) => ({ ...p, lastModified: undefined as string | undefined })),
    ...carRows.map((c) => ({ path: `/cars/${c.id}`, priority: 0.8, lastModified: c.updatedAt?.toISOString() })),
    // Pages ville : villes des agences et « Nos villes ».
    ...Array.from(new Set([...(await db.selectDistinct({ city: agencies.city }).from(agencies).where(eq(agencies.isActive, true))).map((a) => a.city), ...(await ourCities())])).map((c) => ({
      path: `/city/${citySlug(c)}`,
      priority: 0.7,
      lastModified: undefined as string | undefined,
    })),
  ];
  // Articles du blog : seulement les langues dans lesquelles l'article est écrit.
  const posts = (await sitemapPosts()).flatMap((b) => {
    const languages = Object.fromEntries(b.locales.map((l) => [hreflang(l), `${SITE_URL}/${l}/blog/${b.slug}`]));
    return b.locales.map((l) => ({ url: `${SITE_URL}/${l}/blog/${b.slug}`, lastModified: b.updatedAt.toISOString() as string | undefined, priority: 0.6, languages }));
  });
  return [...pages.flatMap((p) => {
    const languages = Object.fromEntries(routing.locales.map((l) => [hreflang(l), `${SITE_URL}/${l}${p.path}`]));
    return routing.locales.map((l) => ({ url: `${SITE_URL}/${l}${p.path}`, lastModified: p.lastModified, priority: p.priority, languages }));
  }), ...posts];
}

/** Image de partage (WhatsApp, Facebook…) d'une photo Cloudinary : 1200×630, JPEG léger. */
export function shareImage(url: string) {
  return url.includes("res.cloudinary.com") && url.includes("/upload/")
    ? url.replace("/upload/", "/upload/c_fill,g_auto,w_1200,h_630,f_jpg,q_auto:good/")
    : url;
}
