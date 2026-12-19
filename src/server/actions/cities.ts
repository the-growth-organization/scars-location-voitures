"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { agencies, auditLogs, cities } from "@/db/schema";
import { citySlug, geoOf } from "@/lib/morocco-geo";
import { normCity } from "@/lib/rental-pricing";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { clearCityCache, ourCities } from "@/server/cities";

const num = (min: number, max: number) => z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(min, "number").max(max, "number").nullable());
const citySchema = z.object({
  name: z.string().trim().min(2, "required").max(120),
  featured: z.boolean(),
  lat: num(20, 37),
  lng: num(-18, 0),
  airportCode: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() || null : null), z.string().regex(/^[A-Z]{3}$/, "invalid").nullable()),
});

function done() {
  clearCityCache();
  revalidatePath("/", "layout");
}

/** Ajoute ou modifie une ville (« Nos villes », coordonnées pour les frais de retour, code de l'aéroport). */
export async function saveCity(id: number | null, input: unknown): Promise<ActionResult<{ id: number }>> {
  try {
    const me = await assertRole(["admin"]);
    const p = citySchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])) };
    const d = p.data;
    const geo = geoOf(d.name);
    const values = { name: d.name, slug: citySlug(d.name), featured: d.featured, lat: d.lat ?? geo?.lat ?? null, lng: d.lng ?? geo?.lng ?? null, airportCode: d.airportCode, updatedAt: new Date() };
    const clash = (await db.select({ id: cities.id, name: cities.name }).from(cities)).find((c) => c.id !== id && normCity(c.name) === normCity(d.name));
    if (clash) return { ok: false, error: "validation", fieldErrors: { name: "duplicate" } };
    let rowId = id;
    if (id) await db.update(cities).set(values).where(eq(cities.id, id));
    else {
      const max = (await db.select({ s: cities.sortOrder }).from(cities)).reduce((m, r) => Math.max(m, r.s), 0);
      const [row] = await db.insert(cities).values({ ...values, sortOrder: max + 1 }).returning({ id: cities.id });
      rowId = row.id;
    }
    await db.insert(auditLogs).values({ actorId: me.id, entity: "city", entityId: String(rowId), action: id ? "update" : "create", changes: d });
    done();
    return { ok: true, data: { id: rowId! } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteCity(id: number): Promise<ActionResult> {
  try {
    const me = await assertRole(["admin"]);
    await db.delete(cities).where(eq(cities.id, id));
    await db.insert(auditLogs).values({ actorId: me.id, entity: "city", entityId: String(id), action: "delete" });
    done();
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Nouvel ordre de « Nos villes » (identifiants dans l'ordre voulu). */
export async function reorderCities(ids: number[]): Promise<ActionResult> {
  try {
    await assertRole(["admin"]);
    await db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) await tx.update(cities).set({ sortOrder: i + 1 }).where(eq(cities.id, id));
    });
    done();
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Reprend les villes des agences actives dans la liste (avec leurs coordonnées), sans doublon. */
export async function importAgencyCities(): Promise<ActionResult<{ added: number }>> {
  try {
    await assertRole(["admin"]);
    const [have, agencyCities] = await Promise.all([db.select({ name: cities.name, s: cities.sortOrder }).from(cities), ourCities()]);
    const known = new Set(have.map((c) => normCity(c.name)));
    let order = have.reduce((m, c) => Math.max(m, c.s), 0);
    const add = agencyCities.filter((c) => !known.has(normCity(c)));
    for (const name of add) {
      const geo = geoOf(name);
      await db.insert(cities).values({ name, slug: citySlug(name), lat: geo?.lat ?? null, lng: geo?.lng ?? null, airportCode: geo?.airport ?? null, featured: true, sortOrder: ++order }).onConflictDoNothing();
    }
    done();
    return { ok: true, data: { added: add.length } };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Pour chaque ville active (agence active ou « Nos villes ») qui a un aéroport commercial et pas encore
 * d'agence aéroport : crée l'agence « Aéroport {ville} », sur le parking de l'aéroport.
 */
export async function createAirportAgencies(): Promise<ActionResult<{ created: string[] }>> {
  try {
    const me = await assertRole(["admin"]);
    const [rows, active, list] = await Promise.all([
      db.select().from(cities),
      db.select({ city: agencies.city, isAirport: agencies.isAirport, slug: agencies.slug }).from(agencies).where(and(eq(agencies.isActive, true), isNull(agencies.deletedAt))),
      ourCities(),
    ]);
    const slugs = new Set((await db.select({ slug: agencies.slug }).from(agencies)).map((a) => a.slug));
    const names = [...new Set([...active.map((a) => a.city), ...list])];
    const created: string[] = [];
    for (const city of names) {
      const n = normCity(city);
      const row = rows.find((c) => normCity(c.name) === n);
      const code = row?.airportCode ?? geoOf(city)?.airport;
      if (!code) continue;
      if (active.some((a) => a.isAirport && normCity(a.city) === n)) continue;
      let slug = `aeroport-${citySlug(city)}`.slice(0, 64);
      for (let i = 2; slugs.has(slug); i++) slug = `aeroport-${citySlug(city)}-${i}`.slice(0, 64);
      slugs.add(slug);
      await db.insert(agencies).values({
        slug,
        city,
        name: `Aéroport ${city}`,
        address: `Parking de l'aéroport ${city} (${code})`,
        isAirport: true,
        isActive: true,
        createdBy: me.id,
        updatedBy: me.id,
      });
      created.push(city);
    }
    if (created.length) await db.insert(auditLogs).values({ actorId: me.id, entity: "agency", entityId: "airport", action: "create", changes: { cities: created } });
    done();
    return { ok: true, data: { created } };
  } catch (err) {
    return toActionError(err);
  }
}
