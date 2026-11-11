"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, reminders } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

const reminderSchema = z.object({
  title: z.string().trim().min(2, "required").max(160),
  note: z.string().trim().max(1000).optional().default(""),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "required"),
  remindDays: z.coerce.number().int().min(0, "number").max(365, "number"),
  autoDeleteDays: z.coerce.number().int().min(0, "number").max(365, "number"),
  audience: z.enum(["all", "admins"]),
});

/** Ajoute ou modifie un rappel (Administration → Alertes). */
export async function saveReminder(id: number | null, input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = reminderSchema.safeParse(input);
    if (!p.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
      return { ok: false, error: "validation", fieldErrors };
    }
    const values = { ...p.data, note: p.data.note || null };
    if (id) await db.update(reminders).set(values).where(and(eq(reminders.id, id), isNull(reminders.deletedAt)));
    else await db.insert(reminders).values({ ...values, createdBy: admin.id });
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "reminder", entityId: String(id ?? "new"), action: id ? "update" : "create", changes: values });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Supprime un rappel avant sa suppression automatique. */
export async function deleteReminder(id: number): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    await db.update(reminders).set({ deletedAt: new Date() }).where(eq(reminders.id, id));
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "reminder", entityId: String(id), action: "delete" });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
