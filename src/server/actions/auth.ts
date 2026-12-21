"use server";

import bcrypt from "bcryptjs";
import { and, desc, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { AuthError } from "next-auth";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { auth, signIn, signOut } from "@/auth";
import { db } from "@/db";
import { auditLogs, clientProfiles, managerEvents, managers, passwordTokens, users } from "@/db/schema";
import { guestClientSchema } from "@/lib/validation";
import { toE164 } from "@/lib/phone";
import { notifyClientRegistered } from "@/server/notifications";
import { INVITATION_PENDING } from "@/lib/manager-status";
import { sendPasswordReset } from "@/server/email";
import { hashToken, issuePasswordToken } from "@/server/tokens";
import { mintBookingToken } from "@/server/booking-token";
import { isLocale } from "@/i18n/config";
import { verifyRecaptcha } from "@/server/recaptcha";

export type AuthFormState = { error?: string; ok?: boolean } | undefined;

const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{10,200}$/;

/** Déconnexion : retour à la page d'accueil publique, dans la langue en cours. */
export async function signOutAction() {
  const locale = await getLocale();
  await signOut({ redirectTo: `/${locale}` });
}

export async function loginAction(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const locale = await getLocale();
  // Le code de double authentification (2e étape) n'a pas besoin d'un nouveau contrôle anti-robot.
  if (!form.get("code") && !(await verifyRecaptcha(form.get("recaptcha"), "login"))) return { error: "captcha" };
  const callbackUrl = String(form.get("callbackUrl") || "");
  try {
    await signIn("credentials", {
      email: form.get("email"),
      password: form.get("password"),
      code: String(form.get("code") ?? ""),
      redirectTo: callbackUrl.startsWith(`/${locale}/`) ? callbackUrl : `/${locale}/after-login`,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      // Seule une vraie erreur d'identifiants s'affiche "email ou mot de passe incorrect".
      if (err.type === "CredentialsSignin") {
        const code = (err as AuthError & { code?: string }).code ?? "";
        return { error: ["disabled", "locked", "totp_required", "totp_invalid"].includes(code) ? code : "invalid" };
      }
      // Base inaccessible, AUTH_SECRET manquant… : on le dit clairement et on détaille dans le terminal.
      console.error("[auth] Échec de connexion côté serveur :", err.type, err.cause ?? err.message);
      return { error: "server" };
    }
    throw err; // redirection Next.js
  }
}

export async function socialLoginAction(provider: string, callbackUrl?: string) {
  // Seuls Google, Facebook et X sont acceptés.
  if (provider !== "google" && provider !== "facebook" && provider !== "twitter") return;
  const locale = await getLocale();
  await signIn(provider, { redirectTo: callbackUrl?.startsWith(`/${locale}/`) ? callbackUrl : `/${locale}/after-login` });
}

const registerSchema = guestClientSchema.extend({
  password: z.string().regex(PASSWORD_RE, "passwordWeak"),
});

/**
 * Création d'un compte client : civilité, nom, prénom, ville, téléphone (obligatoire), WhatsApp et email facultatifs.
 * Connexion ensuite par email ou par téléphone. Les erreurs sont renvoyées, jamais levées (sinon la page plante).
 */
export async function registerAction(
  input: unknown,
  recaptcha: string,
  callbackUrl?: string,
): Promise<{ ok: true; redirect: string } | { ok: false; error: string; fields?: Record<string, string> }> {
  try {
    const locale = await getLocale();
    if (!(await verifyRecaptcha(recaptcha, "register"))) return { ok: false, error: "captcha" };
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const i of parsed.error.issues) fields[String(i.path[0])] ??= i.message === "passwordWeak" ? "passwordWeak" : i.message || "invalid";
      return { ok: false, error: fields.password ? "passwordWeak" : "generic", fields };
    }
    const g = parsed.data;
    const phone = toE164(g.phone) ?? g.phone;
    const whatsapp = g.whatsapp ? (toE164(g.whatsapp) ?? g.whatsapp) : null;
    if (g.email) {
      const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, g.email)).limit(1);
      if (taken) return { ok: false, error: "emailTaken", fields: { email: "emailTaken" } };
    }
    const [phoneTaken] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.phone, phone), eq(users.role, "client"), isNotNull(users.passwordHash)))
      .limit(1);
    if (phoneTaken) return { ok: false, error: "phoneTaken", fields: { phone: "phoneTaken" } };

    const hash = await bcrypt.hash(g.password, 12);
    await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({ name: `${g.firstName} ${g.lastName}`, email: g.email, phone, passwordHash: hash, role: "client", preferredLocale: isLocale(locale) ? locale : "fr" })
        .returning({ id: users.id });
      await tx.insert(clientProfiles).values({ userId: u.id, civility: g.civility, firstName: g.firstName, lastName: g.lastName, city: g.city, whatsapp });
      await tx.insert(auditLogs).values({ actorId: u.id, entity: "client", entityId: u.id, action: "create", changes: { source: "register", city: g.city } });
    });
    const [created] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).orderBy(desc(users.createdAt)).limit(1);
    if (created) await notifyClientRegistered(created.id, "register").catch((e) => console.error("[email] inscription", e));
    const target = callbackUrl?.startsWith(`/${locale}/`) ? callbackUrl : `/${locale}/account`;
    try {
      await signIn("credentials", { email: g.email ?? phone, password: g.password, redirect: false });
    } catch (err) {
      // Compte créé mais connexion impossible ici : il se connectera depuis la page de connexion.
      console.error("[register] connexion après inscription", err);
      return { ok: true, redirect: `/${locale}/login` };
    }
    return { ok: true, redirect: target };
  } catch (err) {
    console.error("[register] échec", err);
    return { ok: false, error: "server" };
  }
}

export async function forgotPasswordAction(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const locale = await getLocale();
  if (!(await verifyRecaptcha(form.get("recaptcha"), "forgot_password"))) return { error: "captcha" };
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (email.success) {
    const [user] = await db
      .select({ id: users.id, status: users.status, hash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email.data))
      .limit(1);
    if (user && user.status === "active") {
      const token = await issuePasswordToken(user.id, "reset");
      await sendPasswordReset({ to: email.data, token, locale });
    }
  }
  // Réponse identique dans tous les cas, pour ne pas révéler l'existence d'un compte.
  return { ok: true };
}

export async function setPasswordAction(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const token = String(form.get("token") || "");
  const password = String(form.get("password") || "");
  const confirm = String(form.get("confirm") || "");
  if (password !== confirm) return { error: "passwordMismatch" };
  if (!PASSWORD_RE.test(password)) return { error: "passwordWeak" };

  const [row] = await db
    .select({ id: passwordTokens.id, userId: passwordTokens.userId })
    .from(passwordTokens)
    .where(
      and(eq(passwordTokens.tokenHash, hashToken(token)), isNull(passwordTokens.usedAt), gt(passwordTokens.expiresAt, new Date())),
    )
    .limit(1);
  if (!row) return { error: "tokenInvalid" };

  const hash = await bcrypt.hash(password, 12);
  const [u] = await db.select({ email: users.email, role: users.role }).from(users).where(eq(users.id, row.userId)).limit(1);
  await db.transaction(async (tx) => {
    await tx.update(passwordTokens).set({ usedAt: new Date() }).where(eq(passwordTokens.userId, row.userId));
    await tx.update(users).set({ passwordHash: hash, emailVerified: new Date() }).where(eq(users.id, row.userId));
    // Premier clic sur l'invitation : le gestionnaire en attente devient actif.
    const [activated] = await tx
      .update(managers)
      .set({ status: "active", deactivationReason: null, deactivatedAt: null })
      .where(and(eq(managers.userId, row.userId), eq(managers.status, "deactivated"), eq(managers.deactivationReason, INVITATION_PENDING)))
      .returning({ id: managers.id });
    if (activated) {
      await tx.update(users).set({ status: "active" }).where(eq(users.id, row.userId));
      await tx.insert(managerEvents).values({ managerId: activated.id, event: "activated", actorId: row.userId });
    }
  });
  // Connexion directe, puis ouverture de la page demandée (lien d'accès : sa réservation, son contrat) ou de « Mon profil ».
  const locale = await getLocale();
  const nextRaw = String(form.get("next") || "");
  const next = /^\/(account|contract)\/[\w/?=&.-]*$/.test(nextRaw) ? `/${locale}${nextRaw}` : null;
  if (u?.role === "client") {
    // Client (même sans email, connu par son seul téléphone) : connexion par jeton serveur.
    try {
      await signIn("booking-token", { token: mintBookingToken(row.userId), redirectTo: next ?? `/${locale}/account/profile?welcome=1` });
    } catch (err) {
      if (err instanceof AuthError) return { ok: true };
      throw err;
    }
  }
  if (u?.email) {
    const target = u.role === "manager" ? `/${locale}/manager/profile?edit=1` : `/${locale}/after-login`;
    try {
      await signIn("credentials", { email: u.email, password, redirectTo: target });
    } catch (err) {
      // Double authentification exigée ou compte bloqué : il se connectera depuis la page de connexion.
      if (err instanceof AuthError) return { ok: true };
      throw err; // redirection Next.js
    }
  }
  return { ok: true };
}

/**
 * Connexion par email et mot de passe au moment de réserver, sans quitter la page : la réservation est ensuite
 * envoyée avec la session ouverte.
 */
export async function bookingLoginAction(email: string, password: string, recaptcha?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await verifyRecaptcha(recaptcha, "login"))) return { ok: false, error: "captcha" };
  try {
    await signIn("credentials", { email, password, code: "", redirect: false });
    const session = await auth();
    if (session?.user?.role && session.user.role !== "client") return { ok: false, error: "staff" };
    return { ok: true };
  } catch (err) {
    if (err instanceof AuthError && err.type === "CredentialsSignin") {
      const code = (err as AuthError & { code?: string }).code ?? "";
      return { ok: false, error: ["disabled", "locked", "totp_required"].includes(code) ? code : "invalid" };
    }
    console.error("[auth] connexion pendant la réservation", err);
    return { ok: false, error: "server" };
  }
}
