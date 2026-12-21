"use server";

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, clientGroupMembers, clientGroups, promotions, users } from "@/db/schema";
import { ActionError, assertRole, toActionError, type ActionResult } from "@/server/guards";

const groupSchema = z.object({
  name: z.string().trim().min(2, "required").max(120, "nameLength"),
  description: z.string().trim().max(500, "descriptionLength").optional().default(""),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#ff5b00"),
});
const groupId = z.number().int().positive();
const clientIds = z.array(z.string().uuid()).min(1).max(1000);

/** Clients → Groupes de clients : création ou modification d'un groupe. */
export async function saveClientGroup(id: number | null, input: unknown): Promise<ActionResult<{ id: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const p = groupSchema.safeParse(input);
    if (!p.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
      return { ok: false, error: "validation", fieldErrors };
    }
    const values = { name: p.data.name, description: p.data.description || null, color: p.data.color.toLowerCase() };
    const rowId = await db.transaction(async (tx) => {
      const [row] = id
        ? await tx.update(clientGroups).set(values).where(eq(clientGroups.id, id)).returning({ id: clientGroups.id })
        : await tx.insert(clientGroups).values({ ...values, createdBy: admin.id }).returning({ id: clientGroups.id });
      if (row) await tx.insert(auditLogs).values({ actorId: admin.id, entity: "client_group", entityId: String(row.id), action: id ? "update" : "create", changes: { ...values, title: values.name } });
      return row?.id ?? null;
    });
    if (!rowId) return { ok: false, error: "not_found" };
    revalidatePath("/", "layout");
    return { ok: true, data: { id: rowId } };
  } catch (err) {
    const r = toActionError(err);
    return r.error === "unique:client_groups_name_unique" ? { ok: false, error: "validation", fieldErrors: { name: "nameTaken" } } : r;
  }
}

/**
 * Supprime un groupe ; ses membres restent des clients. Refusé tant qu'une promotion non supprimée le vise ;
 * les promotions déjà supprimées qui le visaient en sont détachées.
 */
export async function deleteClientGroup(id: number): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const gid = groupId.parse(id);
    await db.transaction(async (tx) => {
      const [group] = await tx.select({ name: clientGroups.name }).from(clientGroups).where(eq(clientGroups.id, gid)).for("update");
      if (!group) throw new ActionError("not_found");
      const [used] = await tx.select({ id: promotions.id }).from(promotions).where(and(eq(promotions.groupId, gid), isNull(promotions.deletedAt))).limit(1);
      if (used) throw new ActionError("group_has_promotions");
      await tx.update(promotions).set({ target: "code", groupId: null }).where(and(eq(promotions.groupId, gid), isNotNull(promotions.deletedAt)));
      await tx.delete(clientGroups).where(eq(clientGroups.id, gid));
      await tx.insert(auditLogs).values({ actorId: admin.id, entity: "client_group", entityId: String(gid), action: "delete", changes: { title: group.name } });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Ajoute des clients à un groupe ou les en retire (page des groupes et action groupée de la liste des clients). */
export async function setGroupMembers(id: number, ids: string[], member: boolean): Promise<ActionResult<{ done: number; name: string }>> {
  try {
    const admin = await assertRole(["admin"]);
    const gid = groupId.safeParse(id);
    const list = clientIds.safeParse([...new Set(ids)]);
    if (!gid.success || !list.success) return { ok: false, error: "validation" };
    const res = await db.transaction(async (tx) => {
      const [group] = await tx.select({ name: clientGroups.name }).from(clientGroups).where(eq(clientGroups.id, gid.data)).for("key share");
      if (!group) throw new ActionError("not_found");
      let changed: { id: string }[];
      if (member) {
        const clients = await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, list.data), eq(users.role, "client"), isNull(users.deletedAt)));
        changed = clients.length
          ? await tx
              .insert(clientGroupMembers)
              .values(clients.map((c) => ({ groupId: gid.data, clientId: c.id, addedBy: admin.id })))
              .onConflictDoNothing()
              .returning({ id: clientGroupMembers.clientId })
          : [];
      } else {
        changed = await tx
          .delete(clientGroupMembers)
          .where(and(eq(clientGroupMembers.groupId, gid.data), inArray(clientGroupMembers.clientId, list.data)))
          .returning({ id: clientGroupMembers.clientId });
      }
      if (changed.length)
        await tx.insert(auditLogs).values({
          actorId: admin.id,
          entity: "client_group",
          entityId: String(gid.data),
          action: member ? "add_member" : "remove_member",
          changes: { title: `${group.name} (${changed.length})`, clientIds: changed.map((c) => c.id) },
        });
      return { done: changed.length, name: group.name };
    });
    revalidatePath("/", "layout");
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

/** Fiche client : remplace la liste de ses groupes (aucun, un ou plusieurs). */
export async function setClientGroups(clientId: string, groupIds: number[]): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = z.object({ clientId: z.string().uuid(), groupIds: z.array(groupId).max(500) }).safeParse({ clientId, groupIds: [...new Set(groupIds)] });
    if (!p.success) return { ok: false, error: "validation" };
    await db.transaction(async (tx) => {
      const [client] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, p.data.clientId), eq(users.role, "client"), isNull(users.deletedAt))).limit(1);
      if (!client) throw new ActionError("not_found");
      const current = (await tx.select({ id: clientGroupMembers.groupId }).from(clientGroupMembers).where(eq(clientGroupMembers.clientId, client.id))).map((g) => g.id);
      const add = p.data.groupIds.filter((g) => !current.includes(g));
      const remove = current.filter((g) => !p.data.groupIds.includes(g));
      if (!add.length && !remove.length) return;
      if (add.length) {
        const known = await tx.select({ id: clientGroups.id }).from(clientGroups).where(inArray(clientGroups.id, add)).for("key share");
        if (known.length !== add.length) throw new ActionError("not_found");
        await tx.insert(clientGroupMembers).values(add.map((g) => ({ groupId: g, clientId: client.id, addedBy: admin.id }))).onConflictDoNothing();
      }
      if (remove.length) await tx.delete(clientGroupMembers).where(and(eq(clientGroupMembers.clientId, client.id), inArray(clientGroupMembers.groupId, remove)));
      const names = await tx.select({ name: clientGroups.name }).from(clientGroups).where(p.data.groupIds.length ? inArray(clientGroups.id, p.data.groupIds) : sql`false`).orderBy(clientGroups.name);
      await tx.insert(auditLogs).values({ actorId: admin.id, entity: "client", entityId: client.id, action: "groups", changes: { note: names.map((n) => n.name).join(", ") || "—", added: add, removed: remove } });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
