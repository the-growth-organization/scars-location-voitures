"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{10,200}$/;

/** Premier mot de passe d'un client connecté qui n'en a pas encore (écran obligatoire). */
export async function setOwnPassword(password: string, confirm: string): Promise<ActionResult> {
  try {
    const me = await assertRole(["client"]);
    if (password !== confirm) return { ok: false, error: "mismatch" };
    if (!PASSWORD_RE.test(password)) return { ok: false, error: "passwordWeak" };
    const [u] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, me.id)).limit(1);
    // Déjà un mot de passe : il se change depuis le profil (avec l'ancien).
    if (u?.hash) return { ok: false, error: "forbidden" };
    await db.update(users).set({ passwordHash: await bcrypt.hash(password, 12) }).where(eq(users.id, me.id));
    await db.insert(auditLogs).values({ actorId: me.id, entity: "client", entityId: me.id, action: "password_set" });
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

