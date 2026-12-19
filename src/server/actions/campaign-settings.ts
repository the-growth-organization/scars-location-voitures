"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { AUTO_EVENTS, autoMessagesSchema, getPhoneGatewaySettings, phoneGatewaySchema, saveAutoMessagesSettings, savePhoneGatewaySettings } from "@/server/app-settings";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { sendPhoneMessage } from "@/server/phone-messages";
import { sealSecret } from "@/server/security";

const gatewayInput = z.object({
  accountSid: z.string().trim().max(64).refine((v) => v === "" || /^AC[0-9a-f]{32}$/i.test(v), "invalid_format"),
  /** Vide = garder le jeton enregistré ; "-" = l'effacer */
  authToken: z.string().trim().max(128).default(""),
  smsFrom: z.string().trim().max(32),
  messagingServiceSid: z.string().trim().max(64).refine((v) => v === "" || /^MG[0-9a-f]{32}$/i.test(v), "invalid_format"),
  whatsappFrom: z.string().trim().max(32),
  waContentSid: z.string().trim().max(64).refine((v) => v === "" || /^HX[0-9a-f]{32}$/i.test(v), "invalid_format"),
});

/** Campagne → Passerelles : compte Twilio (SMS et WhatsApp). Le jeton est chiffré et jamais réaffiché. */
export async function updatePhoneGateway(raw: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = gatewayInput.safeParse(raw);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])) };
    const cur = await getPhoneGatewaySettings();
    const { authToken, ...rest } = p.data;
    const next = phoneGatewaySchema.parse({ ...rest, authTokenSealed: authToken === "-" ? "" : authToken ? sealSecret(authToken) : cur.authTokenSealed });
    await savePhoneGatewaySettings(next, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "settings", entityId: "phone_gateway", action: "update", changes: { ...rest, tokenChanged: Boolean(authToken) } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Message d'essai vers un numéro saisi par l'administrateur. */
export async function testPhoneGateway(channel: "sms" | "whatsapp", to: string): Promise<ActionResult> {
  try {
    await assertRole(["admin"]);
    const r = await sendPhoneMessage(channel, "test", to, "Dizy Cars : message d'essai / test message ✅");
    return r.ok ? { ok: true } : { ok: false, error: r.error === "not_configured" ? "sms_not_configured" : r.error === "no_number" ? "phone" : "sms_failed" };
  } catch (err) {
    return toActionError(err);
  }
}

/** Campagne → Messages automatiques : canaux SMS / WhatsApp par événement et rappels programmés. */
export async function updateAutoMessages(raw: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = autoMessagesSchema.safeParse(raw);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), "number"])) };
    await saveAutoMessagesSettings(p.data, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "settings", entityId: "auto_messages", action: "update", changes: { events: AUTO_EVENTS.length, pickup: p.data.pickupReminder, return: p.data.returnReminder } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
