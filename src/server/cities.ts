import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agencies, cities } from "@/db/schema";
import { citySlug, geoOf, MOROCCO_GEO } from "@/lib/morocco-geo";
import { normCity } from "@/lib/rental-pricing";

type CityRow = typeof cities.$inferSelect;
let cache: { at: number; rows: CityRow[] } | null = null;

/** Villes réglées dans le back-office (30 s de cache). */
export async function cityRows(): Promise<CityRow[]> {
  if (cache && Date.now() - cache.at < 30_000) return cache.rows;
  const rows = await db.select().from(cities).orderBy(asc(cities.sortOrder), asc(cities.name));
  cache = { at: Date.now(), rows };
  return rows;
}
export function clearCityCache() {
  cache = null;
}

/** Coordonnées d'une ville : celles du back-office, sinon les valeurs par défaut. */
export async function cityGeo(name: string | null | undefined) {
  if (!name) return null;
  const n = normCity(name);
  const row = (await cityRows()).find((c) => normCity(c.name) === n);
  if (row?.lat != null && row?.lng != null) return { lat: row.lat, lng: row.lng, airport: row.airportCode ?? undefined };
  return geoOf(name);
}

/**
 * « Nos villes » : celles du back-office (ordre défini), sinon les villes des agences actives.
 */
export async function ourCities(): Promise<string[]> {
  const rows = (await cityRows()).filter((c) => c.featured);
  if (rows.length) return rows.map((c) => c.name);
  const ag = await db.selectDistinct({ city: agencies.city }).from(agencies).where(eq(agencies.isActive, true)).orderBy(asc(agencies.city));
  return ag.map((a) => a.city);
}

/** Ville à partir de son adresse (/city/{slug}). */
export async function cityFromSlug(slug: string): Promise<string | null> {
  const row = (await cityRows()).find((c) => c.slug === slug);
  if (row) return row.name;
  const ag = await db.selectDistinct({ city: agencies.city }).from(agencies);
  const fromAgency = ag.find((a) => citySlug(a.city) === slug);
  if (fromAgency) return fromAgency.city;
  return Object.keys(MOROCCO_GEO).find((c) => citySlug(c) === slug) ?? null;
}
