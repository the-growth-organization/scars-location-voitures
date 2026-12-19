"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, phoneCampaigns } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { e164, phoneSetup, sendPhoneMessage } from "@/server/phone-messages";
import { phoneAudience } from "@/server/queries/marketing";

const input = z.object({
  channel: z.enum(["sms", "whatsapp"]),
  message: z.string().trim().min(1, "required").max(1200),
  ids: z.array(z.string().uuid()).min(1).max(300),
  filters: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Envoi groupé par SMS ou WhatsApp. {prenom} est remplacé par le prénom du client.
 * 300 destinataires au plus par envoi (durée d'une fonction Netlify) ; chaque message est noté dans le journal.
 */
export async function sendPhoneCampaign(raw: unknown): Promise<ActionResult<{ sent: number; failed: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const p = input.safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues.some((i) => i.path[0] === "ids") ? "phone_campaign_recipients" : "validation", fieldErrors: { message: "required" } };
    const setup = await phoneSetup();
    if (!(p.data.channel === "sms" ? setup.sms : setup.whatsapp)) return { ok: false, error: "sms_not_configured" };
    const wanted = new Set(p.data.ids);
    const rows = (await phoneAudience()).filter((r) => wanted.has(r.id));
    const targets = rows
      .map((r) => ({ r, to: p.data.channel === "whatsapp" ? (e164(r.whatsapp) ? r.whatsapp : r.phone) : e164(r.phone) ? r.phone : r.whatsapp }))
      .filter((x) => e164(x.to));
    const [camp] = await db
      .insert(phoneCampaigns)
      .values({ channel: p.data.channel, message: p.data.message, filters: p.data.filters ?? null, recipientCount: targets.length, createdBy: admin.id })
      .returning({ id: phoneCampaigns.id });
    let sent = 0;
    let failed = 0;
    // Six envois en parallèle.
    for (let i = 0; i < targets.length; i += 6) {
      const res = await Promise.all(
        targets.slice(i, i + 6).map(({ r, to }) => sendPhoneMessage(p.data.channel, `campaign_${camp.id}`, to, p.data.message.replaceAll("{prenom}", r.firstName || "").replaceAll("{name}", r.firstName || ""), r.firstName)),
      );
      for (const x of res) if (x.ok) sent++; else failed++;
    }
    await db.update(phoneCampaigns).set({ sentCount: sent, failedCount: failed }).where(eq(phoneCampaigns.id, camp.id));
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "phone_campaign", entityId: String(camp.id), action: "send", changes: { channel: p.data.channel, recipients: targets.length, sent, failed } });
    revalidatePath("/admin/marketing/phone");
    return { ok: true, data: { sent, failed } };
  } catch (err) {
    return toActionError(err);
  }
}
