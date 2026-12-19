"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { pricingTiersSchema, protectionSettingsSchema, returnFeeSettingsSchema } from "@/lib/rental-pricing";
import { savePricingTiers, saveProtectionSettings, saveReturnFeeSettings } from "@/server/app-settings";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

const schema = z.object({ tiers: pricingTiersSchema, protection: protectionSettingsSchema, returnFee: returnFeeSettingsSchema });

/** Administration → Prix : paliers dégressifs, franchise et protection, retour dans une autre ville. */
export async function updatePricingSettings(input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = schema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: { [p.error.issues[0]?.path.join(".") ?? "form"]: "number" } };
    const v = p.data;
    if (v.protection.franchiseMax < v.protection.franchiseMin || v.protection.depositMax < v.protection.depositMin)
      return { ok: false, error: "validation", fieldErrors: { "protection.franchiseMax": "number" } };
    if (!v.protection.offers.some((o) => o.active)) return { ok: false, error: "validation", fieldErrors: { "protection.offers": "required" } };
    const codes = v.protection.offers.map((o) => o.code);
    if (new Set(codes).size !== codes.length) return { ok: false, error: "validation", fieldErrors: { "protection.offers": "duplicate" } };
    await Promise.all([savePricingTiers(v.tiers, admin.id), saveProtectionSettings(v.protection, admin.id), saveReturnFeeSettings(v.returnFee, admin.id)]);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "pricing", entityId: "settings", action: "update", changes: v as unknown as Record<string, unknown> });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
