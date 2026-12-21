"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, promotions } from "@/db/schema";
import { deletePhrase } from "@/lib/delete-phrase";
import { promotionCodeLabel } from "@/lib/promotion-label";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

const optDate = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date").nullable());
const optUuid = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().uuid().nullable()).default(null);

/** Les messages propres aux promotions (codeFormat, valueRange…) sont traduits dans Promotions.err. */
const promotionSchema = z
  .object({
    target: z.enum(["code", "all", "car", "group", "client"]),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/, "codeFormat"),
    label: z.string().trim().min(2, "required").max(160, "labelLength"),
    kind: z.enum(["percent", "amount"]),
    value: z.coerce.number("valueRange").min(0.01, "valueRange").max(1_000_000, "valueRange"),
    minDays: z.coerce.number("minDaysRange").int("minDaysRange").min(1, "minDaysRange").max(365, "minDaysRange"),
    startsOn: optDate,
    endsOn: optDate,
    isActive: z.boolean(),
    restricted: z.boolean().default(false),
    showOnHome: z.boolean().default(false),
    carId: optUuid,
    groupId: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().nullable()).default(null),
    clientId: optUuid,
  })
  .refine((p) => p.kind === "amount" || p.value <= 100, { path: ["value"], message: "valueRange" })
  .refine((p) => !p.startsOn || !p.endsOn || p.endsOn >= p.startsOn, { path: ["endsOn"], message: "dates" })
  .refine((p) => p.target !== "car" || p.carId, { path: ["carId"], message: "target" })
  .refine((p) => p.target !== "group" || p.groupId, { path: ["groupId"], message: "target" })
  .refine((p) => p.target !== "client" || p.clientId, { path: ["clientId"], message: "target" });

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

/** Administration → Promotions : création ou modification. */
export async function savePromotion(id: number | null, input: unknown): Promise<ActionResult<{ id: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const p = promotionSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: fieldErrors(p.error.issues) };
    const v = p.data;
    const values = {
      ...v,
      // Seule la cible choisie garde son identifiant ; un coupon d'accueil s'adresse à tous.
      showOnHome: v.target === "all" && !v.restricted ? v.showOnHome : false,
      carId: v.target === "car" ? v.carId : null,
      groupId: v.target === "group" ? v.groupId : null,
      clientId: v.target === "client" ? v.clientId : null,
    };
    const rowId = await db.transaction(async (tx) => {
      const [row] = id
        ? await tx.update(promotions).set(values).where(and(eq(promotions.id, id), isNull(promotions.deletedAt))).returning({ id: promotions.id })
        : await tx.insert(promotions).values({ ...values, createdBy: admin.id }).returning({ id: promotions.id });
      if (row) await tx.insert(auditLogs).values({ actorId: admin.id, entity: "promotion", entityId: String(row.id), action: id ? "update" : "create", changes: { ...values, title: promotionCodeLabel(values) } });
      return row?.id ?? null;
    });
    if (!rowId) return { ok: false, error: "not_found" };
    revalidatePath("/", "layout");
    return { ok: true, data: { id: rowId } };
  } catch (err) {
    const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const code = e.code ?? e.cause?.code;
    const constraint = e.constraint ?? e.cause?.constraint ?? "";
    if (code === "23505") return { ok: false, error: "validation", fieldErrors: { code: "codeTaken" } };
    // Voiture, groupe ou client supprimé entre-temps.
    if (code === "23503") return { ok: false, error: "validation", fieldErrors: { [constraint.includes("car_id") ? "carId" : constraint.includes("group_id") ? "groupId" : "clientId"]: "target" } };
    return toActionError(err);
  }
}

/** Interrupteur actif / inactif de la liste. */
export async function setPromotionActive(id: number, isActive: boolean): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = z.object({ id: z.number().int().positive(), isActive: z.boolean() }).safeParse({ id, isActive });
    if (!p.success) return { ok: false, error: "validation" };
    const done = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(promotions)
        .set({ isActive: p.data.isActive })
        .where(and(eq(promotions.id, p.data.id), isNull(promotions.deletedAt)))
        .returning({ code: promotions.code, kind: promotions.kind, value: promotions.value });
      if (row) await tx.insert(auditLogs).values({ actorId: admin.id, entity: "promotion", entityId: String(p.data.id), action: p.data.isActive ? "activate" : "deactivate", changes: { title: promotionCodeLabel(row) } });
      return Boolean(row);
    });
    if (!done) return { ok: false, error: "not_found" };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Suppression logique, une ou plusieurs à la fois, après avoir tapé la phrase exacte (« Delete Promotion »,
 * « Delete 3 Promotions »). Les réservations qui en ont profité gardent leur remise.
 */
export async function deletePromotions(ids: number[], typed: string): Promise<ActionResult<{ done: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const list = z.array(z.number().int().positive()).min(1).max(300).safeParse([...new Set(ids)]);
    if (!list.success) return { ok: false, error: "validation" };
    if (typed.trim() !== deletePhrase("promotion", list.data.length)) return { ok: false, error: "delete_phrase" };
    const done = await db.transaction(async (tx) => {
      const rows = await tx
        .update(promotions)
        .set({ isActive: false, showOnHome: false, deletedAt: new Date() })
        .where(and(inArray(promotions.id, list.data), isNull(promotions.deletedAt)))
        .returning({ id: promotions.id, code: promotions.code, kind: promotions.kind, value: promotions.value });
      if (rows.length) await tx.insert(auditLogs).values(rows.map((r) => ({ actorId: admin.id, entity: "promotion", entityId: String(r.id), action: "delete", changes: { title: promotionCodeLabel(r) } })));
      return rows.length;
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { done } };
  } catch (err) {
    return toActionError(err);
  }
}
