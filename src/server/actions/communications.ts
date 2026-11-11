"use server";

import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, clientProfiles, emailCommunications, managers, users } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { sendSimpleEmail, simpleEmailHtml } from "@/server/email";

/**
 * Communication par emails : un email libre (objet + message) aux clients ou aux gestionnaires choisis par filtres.
 * {prenom} et {nom} sont remplacés pour chaque destinataire. Les gestionnaires ne peuvent écrire qu'aux clients.
 */
const schema = z.object({
  audience: z.enum(["clients", "managers"]),
  subject: z.string().trim().min(3, "required").max(200),
  message: z.string().trim().min(3, "required").max(10000),
  ids: z.array(z.string().uuid()).min(1, "required").max(5000),
  filters: z.record(z.string(), z.unknown()).default({}),
});

const fill = (s: string, v: { prenom: string; nom: string }) => s.replace(/\{prenom\}/g, v.prenom).replace(/\{nom\}/g, v.nom);

export async function previewCommunication(input: { subject: string; message: string }): Promise<ActionResult<{ subject: string; html: string }>> {
  try {
    await assertRole(["admin", "manager"]);
    const v = { prenom: "Youssef", nom: "Alaoui" };
    const subject = fill(input.subject || "—", v);
    return { ok: true, data: { subject, html: simpleEmailHtml(await getLocale(), subject, fill(input.message || "", v)) } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function sendCommunication(input: unknown): Promise<ActionResult<{ sent: number; failed: number; skipped: number }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    const p = schema.safeParse(input);
    if (!p.success) {
      const fe: Record<string, string> = {};
      for (const i of p.error.issues) fe[String(i.path[0])] ??= i.message;
      return { ok: false, error: "validation", fieldErrors: fe };
    }
    const c = p.data;
    if (c.audience === "managers" && staff.role !== "admin") return { ok: false, error: "forbidden" };
    const ids = [...new Set(c.ids)];
    const targets =
      c.audience === "clients"
        ? await db
            .select({ email: users.email, locale: users.preferredLocale, first: clientProfiles.firstName, last: clientProfiles.lastName, name: users.name })
            .from(users)
            .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
            .where(and(inArray(users.id, ids), eq(users.role, "client"), eq(users.status, "active"), isNotNull(users.email)))
        : await db
            .select({ email: users.email, locale: users.preferredLocale, first: managers.firstName, last: managers.lastName, name: users.name })
            .from(users)
            .innerJoin(managers, eq(managers.userId, users.id))
            .where(and(inArray(users.id, ids), eq(users.status, "active"), isNull(managers.deletedAt), isNotNull(users.email)));
    if (!targets.length) return { ok: false, error: "validation", fieldErrors: { ids: "required" } };

    const [row] = await db
      .insert(emailCommunications)
      .values({ subject: c.subject, message: c.message, audience: c.audience, filters: c.filters, recipientCount: targets.length, createdBy: staff.id })
      .returning({ id: emailCommunications.id });
    const out = { sent: 0, failed: 0, skipped: 0 };
    for (const t of targets) {
      const v = { prenom: t.first ?? t.name ?? "", nom: t.last ?? "" };
      const subject = fill(c.subject, v);
      const r = await sendSimpleEmail("communication", t.email!, t.locale ?? "fr", subject, subject, fill(c.message, v)).catch((e) => ({ skipped: false as const, error: e }));
      if (r.skipped) out.skipped++;
      else if (r.error) out.failed++;
      else out.sent++;
    }
    await db.update(emailCommunications).set({ sentCount: out.sent, failedCount: out.failed }).where(eq(emailCommunications.id, row.id));
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "communication", entityId: String(row.id), action: "send", changes: { title: c.subject, note: `${c.audience} · ${targets.length}`, filters: c.filters } });
    revalidatePath("/", "layout");
    return { ok: true, data: out };
  } catch (err) {
    return toActionError(err);
  }
}
