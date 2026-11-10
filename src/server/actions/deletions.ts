"use server";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { agencies, auditLogs, cars, managers, reservations, users } from "@/db/schema";
import { canValidateReservation } from "@/server/queries/reservations";
import { assertReservationInScope } from "@/server/agency-scope";
import { deletePhrase, type DeleteEntity } from "@/lib/delete-phrase";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { notifyClientStatus } from "@/server/notifications";

/**
 * Suppressions depuis l'administration (agences, gestionnaires, clients), une ou plusieurs à la fois.
 * Il faut avoir tapé la phrase de confirmation (« Delete Agency », « Delete Managers »…).
 *
 * Supprimer = retirer de toutes les listes et bloquer l'accès. Les réservations, contrats, paiements et
 * l'historique restent (obligations comptables et légales) ; la base interdit d'ailleurs de les effacer.
 */

const idsSchema = z.array(z.string().min(1).max(64)).min(1).max(300);

function checkPhrase(entity: DeleteEntity, count: number, typed: string) {
  return typed.trim() === deletePhrase(entity, count);
}

/** Agences : impossible tant qu'elles ont des voitures en service (à déplacer ou désactiver avant). */
export async function deleteAgencies(ids: number[], typed: string): Promise<ActionResult<{ done: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const list = z.array(z.number().int().positive()).min(1).max(300).safeParse(ids);
    if (!list.success) return { ok: false, error: "validation" };
    if (!checkPhrase("agency", list.data.length, typed)) return { ok: false, error: "delete_phrase" };
    const busy = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM cars WHERE agency_id IN (${sql.join(list.data.map((i) => sql`${i}`), sql`, `)}) AND status <> 'deactivated'`,
    );
    if ((busy.rows[0]?.n ?? 0) > 0) return { ok: false, error: "agency_has_cars", fieldErrors: { count: String(busy.rows[0].n) } };
    const now = new Date();
    const rows = await db
      .update(agencies)
      .set({ isActive: false, deletedAt: now, deactivationReason: "Agence supprimée", updatedBy: admin.id, updatedAt: now })
      .where(and(inArray(agencies.id, list.data), isNull(agencies.deletedAt)))
      .returning({ id: agencies.id, name: agencies.name, city: agencies.city });
    if (rows.length)
      await db.insert(auditLogs).values(rows.map((r) => ({ actorId: admin.id, entity: "agency", entityId: String(r.id), action: "delete", changes: { name: r.name, city: r.city } })));
    revalidatePath("/", "layout");
    return { ok: true, data: { done: rows.length } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Gestionnaires (et administrateurs) : jamais soi-même, jamais le dernier administrateur actif. */
export async function deleteManagers(ids: string[], typed: string): Promise<ActionResult<{ done: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const list = idsSchema.safeParse(ids);
    if (!list.success) return { ok: false, error: "validation" };
    if (!checkPhrase("manager", list.data.length, typed)) return { ok: false, error: "delete_phrase" };
    const targets = await db
      .select({ id: managers.id, userId: managers.userId, role: users.role, name: sql<string>`${managers.firstName} || ' ' || ${managers.lastName}` })
      .from(managers)
      .innerJoin(users, eq(users.id, managers.userId))
      .where(and(inArray(managers.id, list.data), isNull(managers.deletedAt)));
    if (targets.some((t) => t.userId === admin.id)) return { ok: false, error: "delete_self" };
    // L'administrateur connecté ne peut pas se supprimer : il reste toujours au moins un administrateur.
    const now = new Date();
    await db.transaction(async (tx) => {
      for (const t of targets) {
        await tx
          .update(managers)
          .set({ status: "deactivated", deactivationReason: sql`COALESCE(${managers.deactivationReason}, 'Compte supprimé')`, deactivatedAt: sql`COALESCE(${managers.deactivatedAt}, now())`, deletedAt: now })
          .where(eq(managers.id, t.id));
        await tx.update(users).set({ status: "deactivated", deletedAt: now }).where(eq(users.id, t.userId));
        await tx.insert(auditLogs).values({ actorId: admin.id, entity: "manager", entityId: t.id, action: "delete", changes: { name: t.name, role: t.role } });
      }
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { done: targets.length } };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Clients : impossible s'ils ont une location en cours ou à venir. Le client est prévenu par email (si activé),
 * puis son email et son téléphone sont effacés (il pourra se réinscrire) ; son nom reste sur ses anciennes réservations.
 */
export async function deleteClients(ids: string[], typed: string): Promise<ActionResult<{ done: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const list = idsSchema.safeParse(ids);
    if (!list.success) return { ok: false, error: "validation" };
    if (!checkPhrase("client", list.data.length, typed)) return { ok: false, error: "delete_phrase" };
    const ongoing = await db.execute<{ n: number }>(
      sql`SELECT count(DISTINCT client_id)::int AS n FROM reservations WHERE client_id IN (${sql.join(list.data.map((i) => sql`${i}`), sql`, `)})
          AND status IN ('pending', 'confirmed', 'ongoing') AND end_date >= CURRENT_DATE`,
    );
    if ((ongoing.rows[0]?.n ?? 0) > 0) return { ok: false, error: "client_has_reservations", fieldErrors: { count: String(ongoing.rows[0].n) } };
    const targets = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(inArray(users.id, list.data), eq(users.role, "client"), isNull(users.deletedAt)));
    for (const t of targets) await notifyClientStatus(t.id, "deleted").catch((e) => console.error("[email] client supprimé", e));
    const now = new Date();
    await db.transaction(async (tx) => {
      for (const t of targets) {
        await tx.update(users).set({ status: "deactivated", deletedAt: now, email: null, phone: null, passwordHash: null }).where(eq(users.id, t.id));
        await tx.insert(auditLogs).values({ actorId: admin.id, entity: "client", entityId: t.id, action: "delete", changes: { name: t.name } });
      }
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { done: targets.length } };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Voitures : retirées du parc, du site et des listes ; leurs réservations passées et documents restent.
 * Impossible tant qu'une réservation en attente, confirmée ou en cours n'est pas terminée.
 */
export async function deleteCars(ids: string[], typed: string): Promise<ActionResult<{ done: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const list = z.array(z.string().uuid()).min(1).max(300).safeParse(ids);
    if (!list.success) return { ok: false, error: "validation" };
    if (!checkPhrase("car", list.data.length, typed)) return { ok: false, error: "delete_phrase" };
    const busy = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM reservations WHERE car_id IN (${sql.join(list.data.map((i) => sql`${i}`), sql`, `)}) AND status IN ('pending', 'confirmed', 'ongoing') AND deleted_at IS NULL`,
    );
    if ((busy.rows[0]?.n ?? 0) > 0) return { ok: false, error: "car_has_bookings", fieldErrors: { count: String(busy.rows[0].n) } };
    const now = new Date();
    const targets = await db.select({ id: cars.id, status: cars.status, plate: cars.plateNumber, brand: cars.brand, model: cars.model }).from(cars).where(and(inArray(cars.id, list.data), isNull(cars.deletedAt)));
    for (const c of targets) {
      // Une voiture déjà désactivée est figée : seule la date de suppression est posée (la base l'autorise).
      if (c.status === "deactivated") await db.update(cars).set({ deletedAt: now }).where(eq(cars.id, c.id));
      else
        await db
          .update(cars)
          .set({ status: "deactivated", deactivationReason: "other", deactivationNote: "Voiture supprimée", deactivatedAt: now, deactivatedBy: admin.id, deletedAt: now })
          .where(eq(cars.id, c.id));
    }
    if (targets.length)
      await db.insert(auditLogs).values(targets.map((c) => ({ actorId: admin.id, entity: "car", entityId: c.id, action: "delete", changes: { plate: c.plate, car: `${c.brand} ${c.model}` } })));
    revalidatePath("/", "layout");
    return { ok: true, data: { done: targets.length } };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Réservations : retirées des listes. Une réservation en attente ou confirmée est d'abord annulée (la voiture
 * redevient libre) ; une location en cours doit être rendue avant. Rien n'est effacé de la base (historique, contrat).
 */
export async function deleteReservations(ids: string[], typed: string): Promise<ActionResult<{ done: number }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    const list = z.array(z.string().uuid()).min(1).max(300).safeParse(ids);
    if (!list.success) return { ok: false, error: "validation" };
    if (!checkPhrase("reservation", list.data.length, typed)) return { ok: false, error: "delete_phrase" };
    const rows = await db.select({ id: reservations.id, status: reservations.status, reference: reservations.reference }).from(reservations).where(and(inArray(reservations.id, list.data), isNull(reservations.deletedAt)));
    const ongoing = rows.filter((r) => r.status === "ongoing").length;
    if (ongoing) return { ok: false, error: "reservation_ongoing", fieldErrors: { count: String(ongoing) } };
    for (const r of rows) {
      await assertReservationInScope(staff, r.id);
      if (!(await canValidateReservation(staff, r.id))) return { ok: false, error: "validation_reserved" };
    }
    const now = new Date();
    for (const r of rows) {
      const cancel = r.status === "pending" || r.status === "confirmed";
      await db
        .update(reservations)
        .set(cancel ? { status: "cancelled", cancelledAt: now, cancelReason: "Réservation supprimée", deletedAt: now } : { deletedAt: now })
        .where(eq(reservations.id, r.id));
    }
    if (rows.length)
      await db.insert(auditLogs).values(rows.map((r) => ({ actorId: staff.id, entity: "reservation", entityId: r.id, action: "delete", changes: { reference: r.reference, status: r.status } })));
    revalidatePath("/", "layout");
    return { ok: true, data: { done: rows.length } };
  } catch (err) {
    return toActionError(err);
  }
}
