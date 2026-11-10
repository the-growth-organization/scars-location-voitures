"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, extras, reservationExtras, reservations } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { assertReservationInScope } from "@/server/agency-scope";
import { canValidateReservation } from "@/server/queries/reservations";

/** Suppléments ajoutés par l'agence : livraison de la voiture chez le client, récupération chez le client. */
const STAFF_SUPPLEMENTS = ["delivery", "collection"] as const;

const schema = z.object({
  code: z.enum(STAFF_SUPPLEMENTS),
  /** null = retirer le supplément */
  price: z.coerce.number().min(0).max(100000).nullable(),
});

/**
 * Ajoute, modifie ou retire un supplément « Déplacement de la voiture jusqu'au client » ou
 * « Récupération de la voiture chez le client » sur une réservation en attente (avant sa confirmation).
 * Réservé à l'administrateur et aux responsables de l'agence / de la voiture. Le total est recalculé.
 */
export async function setReservationSupplement(reservationId: string, input: unknown): Promise<ActionResult<{ extrasTotal: number; totalPrice: number }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    await assertReservationInScope(staff, reservationId);
    if (!(await canValidateReservation(staff, reservationId))) return { ok: false, error: "validation_reserved" };
    const p = schema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation" };
    const { code, price } = p.data;

    const out = await db.transaction(async (tx) => {
      const [r] = await tx
        .select({ status: reservations.status, extrasTotal: reservations.extrasTotal, totalPrice: reservations.totalPrice })
        .from(reservations)
        .where(eq(reservations.id, reservationId))
        .for("update")
        .limit(1);
      if (!r) throw new Error("not_found");
      if (r.status !== "pending") throw new Error("supplement_locked");
      const [x] = await tx.select({ id: extras.id }).from(extras).where(eq(extras.code, code)).limit(1);
      if (!x) throw new Error("not_found");
      const [old] = await tx
        .select({ unit: reservationExtras.unitPricePerDay, qty: reservationExtras.quantity })
        .from(reservationExtras)
        .where(and(eq(reservationExtras.reservationId, reservationId), eq(reservationExtras.extraId, x.id)))
        .limit(1);
      const before = old ? Number(old.unit) * old.qty : 0;
      const after = price ?? 0;
      if (old) await tx.delete(reservationExtras).where(and(eq(reservationExtras.reservationId, reservationId), eq(reservationExtras.extraId, x.id)));
      if (price !== null) await tx.insert(reservationExtras).values({ reservationId, extraId: x.id, quantity: 1, unitPricePerDay: price, pricing: "once" });
      const extrasTotal = Math.max(0, Number(r.extrasTotal) - before + after);
      const totalPrice = Math.max(0, Number(r.totalPrice) - before + after);
      await tx.update(reservations).set({ extrasTotal, totalPrice, updatedAt: new Date() }).where(eq(reservations.id, reservationId));
      await tx.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: reservationId, action: "supplement", changes: { code, before, after } });
      return { extrasTotal, totalPrice };
    });
    revalidatePath("/", "layout");
    return { ok: true, data: out };
  } catch (err) {
    if (err instanceof Error && (err.message === "supplement_locked" || err.message === "not_found")) return { ok: false, error: err.message };
    return toActionError(err);
  }
}
