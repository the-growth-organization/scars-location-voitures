import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getAlertSettings } from "@/server/app-settings";

/**
 * Statut d'une voiture au fil des jours :
 * disponible, réservée (en attente), louée, location prolongée, remise (rendue, à nouveau disponible),
 * en réparation, désactivée.
 */
export type CarDayKind = "available" | "pending" | "rented" | "extended" | "returned" | "repair" | "deactivated";
export type CarLiveStatus = {
  kind: CarDayKind;
  /** Jusqu'au (location ou prolongation) */
  until?: string | null;
  /** Depuis (réparation, désactivation, remise) */
  since?: string | null;
  reference?: string | null;
  reservationId?: string | null;
  client?: string | null;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 86_400_000));

export async function carStatus(carId: string) {
  const cfg = await getAlertSettings();
  const today = iso(new Date());
  const from = iso(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 2, new Date().getUTCDate())));
  const to = iso(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 3, new Date().getUTCDate())));

  const [carRes, resRes, extRes, repairRes] = await Promise.all([
    db.execute<{ status: string; deactivated_at: string | null }>(sql`SELECT status, deactivated_at FROM cars WHERE id = ${carId}`),
    db.execute<{ id: string; reference: string; status: string; start_date: string; end_date: string; returned_at: string | null; client: string }>(sql`
      SELECT id, reference, status, start_date::text, end_date::text, returned_at, driver_first_name || ' ' || driver_last_name AS client
      FROM reservations WHERE car_id = ${carId} AND status IN ('pending','confirmed','ongoing','completed')
        AND start_date <= ${to} AND end_date >= ${from}
      ORDER BY start_date`),
    db.execute<{ reservation_id: string; from_end: string; to_end: string }>(sql`
      SELECT e.reservation_id, e.from_end_date::text AS from_end, e.requested_end_date::text AS to_end
      FROM reservation_extensions e JOIN reservations r ON r.id = e.reservation_id
      WHERE r.car_id = ${carId} AND e.status = 'accepted'`),
    db.execute<{ action: string; at: string }>(sql`
      SELECT action, created_at AS at FROM audit_logs
      WHERE entity = 'car' AND entity_id = ${carId} AND action IN ('repair_start','repair_end') ORDER BY created_at`),
  ]);
  const car = carRes.rows[0];
  if (!car) return null;

  // Périodes de réparation (début → fin, ou aujourd'hui si toujours en réparation).
  const repairs: { start: string; end: string }[] = [];
  let open: string | null = null;
  for (const r of repairRes.rows) {
    const d = iso(new Date(r.at));
    if (r.action === "repair_start") open = d;
    else if (open) {
      repairs.push({ start: open, end: d });
      open = null;
    }
  }
  if (car.status === "maintenance") repairs.push({ start: open ?? today, end: today });
  const lastRepairEnd = repairRes.rows.filter((r) => r.action === "repair_end").at(-1)?.at ?? null;

  const extended = new Map<string, { from: string; to: string }[]>();
  for (const e of extRes.rows) extended.set(e.reservation_id, [...(extended.get(e.reservation_id) ?? []), { from: e.from_end, to: e.to_end }]);

  const deactivatedOn = car.status === "deactivated" && car.deactivated_at ? iso(new Date(car.deactivated_at)) : null;

  // Une journée = le premier état qui s'applique, du plus fort au plus faible.
  const dayKind = (d: string): { kind: CarDayKind; ref?: string } => {
    if (deactivatedOn && d >= deactivatedOn) return { kind: "deactivated" };
    if (repairs.some((p) => d >= p.start && d <= p.end)) return { kind: "repair" };
    for (const r of resRes.rows) {
      if (d >= r.start_date && d < r.end_date) {
        if (r.status === "pending") return { kind: "pending", ref: r.reference };
        const ext = extended.get(r.id)?.some((x) => d >= x.from && d < x.to);
        return { kind: ext ? "extended" : "rented", ref: r.reference };
      }
      if (d === r.end_date && (r.status === "completed" || r.status === "ongoing" || r.status === "confirmed")) return { kind: "returned", ref: r.reference };
    }
    return { kind: "available" };
  };

  const days: { date: string; kind: CarDayKind; ref?: string }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push({ date: d, ...dayKind(d) });

  // Statut du jour, avec « jusqu'au » ou « depuis ».
  let live: CarLiveStatus;
  const current = resRes.rows.find((r) => r.status === "ongoing") ?? resRes.rows.find((r) => r.status === "confirmed" && r.start_date <= today && r.end_date >= today);
  // Réservation non confirmée en cours ou à venir (la plus proche).
  const pendingNext = resRes.rows.find((r) => r.status === "pending" && r.end_date >= today);
  const lastReturn = resRes.rows
    .map((r) => r.returned_at)
    .filter(Boolean)
    .concat(lastRepairEnd ? [lastRepairEnd] : [])
    .sort()
    .at(-1);
  if (car.status === "deactivated") live = { kind: "deactivated", since: car.deactivated_at };
  else if (car.status === "maintenance") live = { kind: "repair", since: repairs.at(-1)?.start ?? null };
  else if (current) {
    const isExtended = (extended.get(current.id)?.length ?? 0) > 0;
    live = { kind: isExtended ? "extended" : "rented", until: current.end_date, reference: current.reference, reservationId: current.id, client: current.client };
  } else if (pendingNext) {
    live = { kind: "pending", since: pendingNext.start_date, reference: pendingNext.reference, reservationId: pendingNext.id, client: pendingNext.client };
  } else if (lastReturn && Date.now() - new Date(lastReturn).getTime() < cfg.availableHours * 3_600_000) live = { kind: "returned", since: lastReturn };
  else live = { kind: "available" };

  return { live, days, today };
}
