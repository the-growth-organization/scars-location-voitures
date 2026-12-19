"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { analyticsSettingsSchema, saveAnalyticsSettings } from "@/server/app-settings";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

/** Administration → SEO : conteneur Google Tag Manager. */
export async function updateAnalyticsSettings(input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const p = analyticsSettingsSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: { gtmId: "invalid" } };
    await saveAnalyticsSettings(p.data, admin.id);
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "settings", entityId: "analytics", action: "update", changes: p.data });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
