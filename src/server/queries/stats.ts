import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { pgArray } from "@/lib/utils";

/**
 * Statistiques des tableaux de bord et des listes (12 derniers mois glissants).
 * Filtre : périmètre d'un gestionnaire (agences), une agence, une voiture ou un gestionnaire (réservations qu'il a traitées).
 * Une location compte au mois de son départ ; elle est « réalisée » si confirmée, en cours ou terminée.
 */
export type StatsFilter = { scope?: number[] | null; agencyId?: number; carId?: string; handledBy?: string };

const RENTED = sql`('confirmed', 'ongoing', 'completed')`;

function where(f: StatsFilter): SQL {
  const parts: SQL[] = [sql`true`];
  if (f.scope) parts.push(sql`(c.agency_id = ANY(${pgArray(f.scope)}::int[]) OR r.pickup_agency_id = ANY(${pgArray(f.scope)}::int[]))`);
  if (f.agencyId) parts.push(sql`(r.pickup_agency_id = ${f.agencyId} OR c.agency_id = ${f.agencyId})`);
  if (f.carId) parts.push(sql`r.car_id = ${f.carId}`);
  if (f.handledBy) parts.push(sql`r.handled_by = ${f.handledBy}`);
  return sql.join(parts, sql` AND `);
}

function carWhere(f: StatsFilter): SQL {
  const parts: SQL[] = [sql`c.status <> 'deactivated'`];
  if (f.scope) parts.push(sql`c.agency_id = ANY(${pgArray(f.scope)}::int[])`);
  if (f.agencyId) parts.push(sql`c.agency_id = ${f.agencyId}`);
  if (f.carId) parts.push(sql`c.id = ${f.carId}`);
  return sql.join(parts, sql` AND `);
}

export type MonthStat = { month: string; rentals: number; revenue: number; days: number; lost: number; requests: number; occupancy: number | null };

/** Mois par mois : locations réalisées, chiffre d'affaires, jours loués, demandes perdues, taux d'occupation. */
export async function monthlyStats(f: StatsFilter): Promise<MonthStat[]> {
  const res = await db.execute<{ month: string; rentals: number; revenue: string; days: number; lost: number; requests: number; cars: number; month_days: number }>(sql`
    WITH months AS (
      SELECT to_char(m, 'YYYY-MM') AS month, m::date AS m0, (m + interval '1 month')::date AS m1,
             extract(day FROM (m + interval '1 month' - interval '1 day'))::int AS month_days
      FROM generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month') m
    ),
    res AS (
      SELECT r.* FROM reservations r JOIN cars c ON c.id = r.car_id
      WHERE r.deleted_at IS NULL AND r.end_date > date_trunc('month', current_date) - interval '11 months' AND ${where(f)}
    )
    SELECT mo.month, mo.month_days,
           count(x.id) FILTER (WHERE x.status IN ${RENTED} AND x.start_date >= mo.m0)::int AS rentals,
           coalesce(sum(x.total_price) FILTER (WHERE x.status IN ${RENTED} AND x.start_date >= mo.m0), 0) AS revenue,
           coalesce(sum(
             GREATEST(0, LEAST(x.end_date, mo.m1) - GREATEST(x.start_date, mo.m0))
           ) FILTER (WHERE x.status IN ${RENTED}), 0)::int AS days,
           count(x.id) FILTER (WHERE x.status IN ('rejected', 'cancelled') AND x.start_date >= mo.m0)::int AS lost,
           count(x.id) FILTER (WHERE x.start_date >= mo.m0)::int AS requests,
           (SELECT count(*)::int FROM cars c WHERE ${carWhere(f)}) AS cars
    FROM months mo
    LEFT JOIN res x ON x.start_date < mo.m1 AND x.end_date > mo.m0
    GROUP BY mo.month, mo.month_days, mo.m0, mo.m1
    ORDER BY mo.month`);
  return res.rows.map((r) => ({
    month: r.month,
    rentals: r.rentals,
    revenue: Number(r.revenue),
    days: r.days,
    lost: r.lost,
    requests: r.requests,
    occupancy: r.cars > 0 ? Math.min(100, Math.round((r.days / (r.cars * r.month_days)) * 100)) : null,
  }));
}

/** Réservations par état (créées sur 12 mois). */
export async function statusSplit(f: StatsFilter) {
  const res = await db.execute<{ status: string; n: number }>(sql`
    SELECT r.status::text AS status, count(*)::int AS n FROM reservations r JOIN cars c ON c.id = r.car_id
    WHERE r.deleted_at IS NULL AND r.created_at >= now() - interval '12 months' AND ${where(f)}
    GROUP BY r.status ORDER BY n DESC`);
  return res.rows;
}

/** Chiffre d'affaires et locations par agence de départ (12 mois). */
export async function byAgency(f: StatsFilter) {
  const res = await db.execute<{ id: number; name: string; revenue: string; rentals: number; cars: number }>(sql`
    SELECT a.id, a.city || ' · ' || a.name AS name,
           coalesce(sum(r.total_price) FILTER (WHERE r.status IN ${RENTED}), 0) AS revenue,
           count(r.id) FILTER (WHERE r.status IN ${RENTED})::int AS rentals,
           (SELECT count(*)::int FROM cars c2 WHERE c2.agency_id = a.id AND c2.status <> 'deactivated') AS cars
    FROM agencies a
    LEFT JOIN reservations r ON r.pickup_agency_id = a.id AND r.deleted_at IS NULL AND r.start_date >= current_date - interval '12 months'
    WHERE a.deleted_at IS NULL ${f.scope ? sql`AND a.id = ANY(${pgArray(f.scope)}::int[])` : sql``}
    GROUP BY a.id, a.city, a.name
    ORDER BY revenue DESC`);
  return res.rows.map((r) => ({ id: r.id, name: r.name, revenue: Number(r.revenue), rentals: r.rentals, cars: r.cars }));
}

/** Voitures qui rapportent le plus (12 mois). */
export async function topCars(f: StatsFilter, limit = 8) {
  const res = await db.execute<{ name: string; revenue: string; rentals: number; days: number }>(sql`
    SELECT c.brand || ' ' || c.model || ' · ' || c.plate_number AS name,
           coalesce(sum(r.total_price), 0) AS revenue, count(r.id)::int AS rentals, coalesce(sum(r.days), 0)::int AS days
    FROM reservations r JOIN cars c ON c.id = r.car_id
    WHERE r.deleted_at IS NULL AND r.status IN ${RENTED} AND r.start_date >= current_date - interval '12 months' AND ${where(f)}
    GROUP BY c.id, c.brand, c.model, c.plate_number
    ORDER BY revenue DESC LIMIT ${limit}`);
  return res.rows.map((r) => ({ name: r.name, revenue: Number(r.revenue), rentals: r.rentals, days: r.days }));
}

/** Parc : voitures par état (en location aujourd'hui, disponibles, en réparation) et par catégorie. */
export async function fleetSplit(f: StatsFilter) {
  const res = await db.execute<{ on_road: number; available: number; maintenance: number; deactivated: number }>(sql`
    SELECT
      count(*) FILTER (WHERE c.status = 'active' AND EXISTS (SELECT 1 FROM reservations r WHERE r.car_id = c.id AND r.deleted_at IS NULL
        AND (r.status = 'ongoing' OR (r.status = 'confirmed' AND current_date >= r.start_date AND current_date < r.end_date))))::int AS on_road,
      count(*) FILTER (WHERE c.status = 'active' AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.car_id = c.id AND r.deleted_at IS NULL
        AND (r.status = 'ongoing' OR (r.status = 'confirmed' AND current_date >= r.start_date AND current_date < r.end_date))))::int AS available,
      count(*) FILTER (WHERE c.status = 'maintenance')::int AS maintenance,
      count(*) FILTER (WHERE c.status = 'deactivated')::int AS deactivated
    FROM cars c WHERE c.deleted_at IS NULL ${f.scope ? sql`AND c.agency_id = ANY(${pgArray(f.scope)}::int[])` : sql``} ${f.agencyId ? sql`AND c.agency_id = ${f.agencyId}` : sql``}`);
  const cat = await db.execute<{ category: string; n: number }>(sql`
    SELECT c.category::text AS category, count(*)::int AS n FROM cars c
    WHERE c.deleted_at IS NULL AND c.status <> 'deactivated' ${f.scope ? sql`AND c.agency_id = ANY(${pgArray(f.scope)}::int[])` : sql``} ${f.agencyId ? sql`AND c.agency_id = ${f.agencyId}` : sql``}
    GROUP BY c.category ORDER BY n DESC`);
  const s = res.rows[0];
  return {
    byStatus: [
      { key: "onRoad", n: s?.on_road ?? 0 },
      { key: "available", n: s?.available ?? 0 },
      { key: "maintenance", n: s?.maintenance ?? 0 },
      { key: "deactivated", n: s?.deactivated ?? 0 },
    ],
    byCategory: cat.rows,
  };
}

/** Départs par jour de la semaine (12 mois) : 0 = lundi. */
export async function pickupsByWeekday(f: StatsFilter) {
  const res = await db.execute<{ dow: number; n: number }>(sql`
    SELECT ((extract(isodow FROM r.start_date)::int) - 1) AS dow, count(*)::int AS n
    FROM reservations r JOIN cars c ON c.id = r.car_id
    WHERE r.deleted_at IS NULL AND r.status IN ${RENTED} AND r.start_date >= current_date - interval '12 months' AND ${where(f)}
    GROUP BY 1 ORDER BY 1`);
  const out = Array.from({ length: 7 }, (_, i) => ({ dow: i, n: 0 }));
  for (const r of res.rows) out[r.dow].n = r.n;
  return out;
}

/** Gestionnaires : chiffre d'affaires et locations traitées (12 mois). */
export async function managersRevenue() {
  const res = await db.execute<{ name: string; revenue: string; rentals: number }>(sql`
    SELECT m.first_name || ' ' || m.last_name AS name, coalesce(sum(r.total_price), 0) AS revenue, count(r.id)::int AS rentals
    FROM managers m JOIN users u ON u.id = m.user_id
    LEFT JOIN reservations r ON r.handled_by = u.id AND r.deleted_at IS NULL AND r.status IN ${RENTED} AND r.start_date >= current_date - interval '12 months'
    WHERE m.deleted_at IS NULL AND m.status = 'active'
    GROUP BY m.id, m.first_name, m.last_name
    ORDER BY revenue DESC`);
  return res.rows.map((r) => ({ name: r.name, revenue: Number(r.revenue), rentals: r.rentals }));
}

/** Indicateurs clés calculés sur les 12 mois. */
export function kpis(months: MonthStat[]) {
  const sum = (k: keyof MonthStat) => months.reduce((s, m) => s + (Number(m[k]) || 0), 0);
  const rentals = sum("rentals");
  const revenue = sum("revenue");
  const days = sum("days");
  const requests = sum("requests");
  const occ = months.filter((m) => m.occupancy != null);
  const last = months.at(-1);
  const prev = months.at(-2);
  return {
    revenue,
    rentals,
    avgBasket: rentals ? revenue / rentals : 0,
    avgDays: rentals ? days / rentals : 0,
    lostRate: requests ? Math.round((sum("lost") / requests) * 100) : 0,
    occupancy: occ.length ? Math.round(occ.reduce((s, m) => s + (m.occupancy ?? 0), 0) / occ.length) : null,
    monthRevenue: last?.revenue ?? 0,
    monthTrend: prev && prev.revenue ? Math.round(((last!.revenue - prev.revenue) / prev.revenue) * 100) : null,
  };
}
