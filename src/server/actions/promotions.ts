"use server";

import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, cars, clientGroupMembers, clientGroups, promotions, users } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optDate = z.preprocess((v) => (v === "" || v == null ? null : v), isoDate.nullable());

const promotionSchema = z
  .object({
    target: z.enum(["code", "all", "car", "group", "client"]),
    code: z.string().trim().max(32).optional().default(""),
    label: z.string().trim().min(2, "required").max(160),
    kind: z.enum(["percent", "amount"]),
    value: z.coerce.number().positive("number"),
    minDays: z.coerce.number().int().min(1, "number").max(365, "number"),
    startsOn: optDate,
    endsOn: optDate,
    isActive: z.boolean(),
    restricted: z.boolean().default(false),
    showOnHome: z.boolean().default(false),
    carId: z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable()).default(null),
    groupId: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().nullable()).default(null),
    clientId: z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable()).default(null),
  })
  .refine((p) => p.kind === "amount" || p.value <= 100, { path: ["value"], message: "number" })
  .refine((p) => !p.startsOn || !p.endsOn || p.endsOn >= p.startsOn, { path: ["endsOn"], message: "dateOrder" })
  .refine((p) => p.target !== "code" || /^[A-Z0-9_-]{3,32}$/i.test(p.code), { path: ["code"], message: "required" })
  .refine((p) => p.target !== "car" || p.carId, { path: ["carId"], message: "required" })
  .refine((p) => p.target !== "group" || p.groupId, { path: ["groupId"], message: "required" })
  .refine((p) => p.target !== "client" || p.clientId, { path: ["clientId"], message: "required" });

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

/** Administration → Promotions : création ou modification. Hors « code », un code interne est généré. */
export async function savePromotion(id: number | null, input: unknown): Promise<ActionResult<{ id: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const p = promotionSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: fieldErrors(p.error.issues) };
    const v = p.data;
    const values = {
      target: v.target,
      label: v.label,
      kind: v.kind,
      value: v.value,
      minDays: v.minDays,
      startsOn: v.startsOn,
      endsOn: v.endsOn,
      isActive: v.isActive,
      restricted: v.target === "code" ? v.restricted : false,
      showOnHome: v.target === "all" ? v.showOnHome : false,
      carId: v.target === "car" ? v.carId : null,
      groupId: v.target === "group" ? v.groupId : null,
      clientId: v.target === "client" ? v.clientId : null,
    };
    let rowId = id;
    if (id) {
      const [cur] = await db.select().from(promotions).where(and(eq(promotions.id, id), isNull(promotions.deletedAt))).limit(1);
      if (!cur) return { ok: false, error: "not_found" };
      const code = v.target === "code" ? v.code.toUpperCase() : cur.target === "code" ? `AUTO-${randomBytes(4).toString("hex").toUpperCase()}` : cur.code;
      await db.update(promotions).set({ ...values, code }).where(eq(promotions.id, id));
    } else {
      const code = v.target === "code" ? v.code.toUpperCase() : `AUTO-${randomBytes(4).toString("hex").toUpperCase()}`;
      const [row] = await db.insert(promotions).values({ ...values, code, createdBy: admin.id }).returning({ id: promotions.id });
      rowId = row.id;
    }
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "promotion", entityId: String(rowId), action: id ? "update" : "create", changes: values });
    revalidatePath("/", "layout");
    return { ok: true, data: { id: rowId! } };
  } catch (err) {
    const e = err as { code?: string; cause?: { code?: string } };
    if (e.code === "23505" || e.cause?.code === "23505") return { ok: false, error: "validation", fieldErrors: { code: "duplicate" } };
    return toActionError(err);
  }
}

/** Suppression logique : la promotion disparaît, les réservations qui l'ont utilisée la gardent. */
export async function deletePromotions(ids: number[]): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const list = ids.filter((n) => Number.isInteger(n)).slice(0, 200);
    if (!list.length) return { ok: true };
    await db.update(promotions).set({ deletedAt: new Date(), isActive: false }).where(and(inArray(promotions.id, list), isNull(promotions.deletedAt)));
    await db.insert(auditLogs).values(list.map((i) => ({ actorId: admin.id, entity: "promotion", entityId: String(i), action: "delete" })));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/* ─────────────────────────── Groupes de clients ─────────────────────────── */

const groupSchema = z.object({ name: z.string().trim().min(2, "required").max(120), description: z.string().trim().max(500).optional().default("") });

export async function saveClientGroup(id: number | null, input: unknown): Promise<ActionResult<{ id: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const p = groupSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: fieldErrors(p.error.issues) };
    let rowId = id;
    if (id) await db.update(clientGroups).set({ name: p.data.name, description: p.data.description || null }).where(eq(clientGroups.id, id));
    else rowId = (await db.insert(clientGroups).values({ name: p.data.name, description: p.data.description || null, createdBy: admin.id }).returning({ id: clientGroups.id }))[0].id;
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "client_group", entityId: String(rowId), action: id ? "update" : "create", changes: p.data });
    revalidatePath("/", "layout");
    return { ok: true, data: { id: rowId! } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteClientGroup(id: number): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    await db.update(clientGroups).set({ deletedAt: new Date() }).where(eq(clientGroups.id, id));
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "client_group", entityId: String(id), action: "delete" });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setGroupMember(groupId: number, clientId: string, member: boolean): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, clientId)).limit(1);
    if (u?.role !== "client") return { ok: false, error: "not_found" };
    if (member) await db.insert(clientGroupMembers).values({ groupId, clientId }).onConflictDoNothing();
    else await db.delete(clientGroupMembers).where(and(eq(clientGroupMembers.groupId, groupId), eq(clientGroupMembers.clientId, clientId)));
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "client_group", entityId: String(groupId), action: member ? "add_member" : "remove_member", changes: { clientId } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Liste des voitures pour la cible « voiture » (marque, modèle, immatriculation). */
export async function promotionCarOptions() {
  await assertRole(["admin"]);
  return db.select({ id: cars.id, label: cars.brand, model: cars.model, plate: cars.plateNumber }).from(cars).where(isNull(cars.deletedAt));
}
