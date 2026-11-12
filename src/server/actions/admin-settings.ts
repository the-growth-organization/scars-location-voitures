"use server";

import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, extras } from "@/db/schema";
import { heroPhotoSchema, saveHeroPhoto, alertSettingsSchema, bookingSettingsSchema, contractSettingsSchema, saveAlertSettings, saveBookingSettings, saveContractSettings, saveEmailSettings } from "@/server/app-settings";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { getLocale } from "next-intl/server";
import { SWITCHABLE_KINDS } from "@/lib/email-kinds";
import { sendTestEmail } from "@/server/email";

/** Administration → Contrat : en-tête, corps et logo du contrat de location. */
export async function updateContractSettings(input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = contractSettingsSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation" };
    await saveContractSettings(p.data, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "contract", entityId: "template", action: "update" });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Seuils des alertes (assurance, vignette, vidange, visite technique, voiture disponible). */
export async function updateAlertSettings(input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = alertSettingsSchema.safeParse(input);
    if (!p.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
      return { ok: false, error: "validation", fieldErrors };
    }
    await saveAlertSettings(p.data, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "alerts", entityId: "settings", action: "update", changes: p.data });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

const extraRowSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(2, "required").max(160),
  price: z.coerce.number().min(0, "number").max(100000, "number"),
  pricing: z.enum(["per_day", "once"]),
  isActive: z.boolean(),
  /** Traductions du nom : { en: "...", ar: "..." } (le français est name) */
  names: z.record(z.string().regex(/^[a-z]{2,3}$/), z.string().trim().max(160)).optional().default({}),
});

/**
 * Administration → Suppléments : nom, prix, par jour ou une fois, actif ou non (jamais supprimés),
 * et prix du chauffeur par jour. L'ordre de la liste est l'ordre d'affichage.
 */
export async function saveExtras(rows: unknown, booking: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const list = z.array(extraRowSchema).max(50).safeParse(rows);
    const b = bookingSettingsSchema.safeParse(booking);
    if (!list.success || !b.success) return { ok: false, error: "validation" };
    await db.transaction(async (tx) => {
      for (const [i, x] of list.data.entries()) {
        const names = Object.fromEntries(Object.entries(x.names).filter(([, v]) => v));
        const values = { name: x.name, names, pricePerDay: x.price, pricing: x.pricing, isActive: x.isActive, sortOrder: i };
        if (x.id) await tx.update(extras).set(values).where(eq(extras.id, x.id));
        else await tx.insert(extras).values({ ...values, code: `x_${randomBytes(5).toString("hex")}` });
      }
      await tx.insert(auditLogs).values({ actorId: admin.id, entity: "extras", entityId: "all", action: "update", changes: { extras: list.data, booking: b.data } });
    });
    await saveBookingSettings(b.data, admin.id);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}


/** Administration → Emails : types d'emails automatiques activés ou non. */
export async function saveEmailSwitches(disabled: string[]): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const list = disabled.filter((k) => (SWITCHABLE_KINDS as readonly string[]).includes(k));
    await saveEmailSettings({ disabled: list }, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "settings", entityId: "emails", action: "update", changes: { disabled: list } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Email de test vers l'adresse de l'administrateur connecté (ou une autre) : vérifie la configuration d'envoi. */
export async function sendEmailTest(to?: string): Promise<ActionResult<{ status: string; error?: string | null }>> {
  try {
    const admin = await assertRole(["admin"]);
    const target = (to ?? "").trim() || admin.email;
    if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) return { ok: false, error: "validation" };
    const r = await sendTestEmail(target, await getLocale());
    const status = r.skipped ? "skipped" : r.error ? "failed" : "sent";
    const err = r.skipped ? null : r.error ? String((r.error as { message?: string }).message ?? r.error) : null;
    return { ok: true, data: { status, error: err } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Site public → photo du décor de l'accueil (tour Mohammed VI et Grand Théâtre, par exemple). */
export async function updateHeroPhoto(input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = heroPhotoSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation" };
    await saveHeroPhoto(p.data, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "site", entityId: "hero_photo", action: "update", changes: { note: p.data.url ? "photo" : "dessin" } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
