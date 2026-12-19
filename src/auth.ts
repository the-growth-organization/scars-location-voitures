import NextAuth, { type DefaultSession, CredentialsSignin } from "next-auth";
import type { Provider } from "next-auth/providers";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import Credentials from "next-auth/providers/credentials";
import { readBookingToken } from "@/server/booking-token";
import Google from "next-auth/providers/google";
import Facebook from "next-auth/providers/facebook";
import bcrypt from "bcryptjs";
import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import { toE164 } from "@/lib/phone";
import { z } from "zod";
import { db } from "@/db";
import { accounts, auditLogs, sessions, users, verificationTokens, type Role } from "@/db/schema";
import {
  checkTotp,
  clearLoginFailures,
  clientIp,
  consumeRecoveryCode,
  isLoginLocked,
  loginKeys,
  looksLikeRecoveryCode,
  openSecret,
  recordLoginFailure,
} from "@/server/security";
import { getSecuritySettings, MAX_CLIENT_SESSION_DAYS } from "@/server/settings";

declare module "next-auth" {
  interface Session {
    user: { id: string; role: Role } & DefaultSession["user"];
  }
}

class InvalidLogin extends CredentialsSignin {
  code = "invalid";
}
class AccountDisabled extends CredentialsSignin {
  code = "disabled";
}
class LoginLocked extends CredentialsSignin {
  code = "locked";
}
class TotpRequired extends CredentialsSignin {
  code = "totp_required";
}
class TotpInvalid extends CredentialsSignin {
  code = "totp_invalid";
}


/**
 * X (Twitter) en OAuth 2.0 : adresse email confirmée (scope users.email, champ confirmed_email).
 * Un compte X créé autrefois sans email reçoit l'adresse à la connexion suivante si elle est libre.
 */
function XLogin(clientId: string, clientSecret: string): Provider {
  return {
    id: "twitter",
    name: "X",
    type: "oauth",
    clientId,
    clientSecret,
    checks: ["pkce", "state"],
    authorization: {
      url: "https://x.com/i/oauth2/authorize",
      params: { scope: "users.read tweet.read users.email offline.access" },
    },
    token: "https://api.x.com/2/oauth2/token",
    userinfo: "https://api.x.com/2/users/me?user.fields=profile_image_url,confirmed_email",
    allowDangerousEmailAccountLinking: true,
    profile(raw: { data?: { id: string; name?: string; username?: string; profile_image_url?: string; confirmed_email?: string } }) {
      const p = raw.data ?? ({} as NonNullable<typeof raw.data>);
      return {
        id: String(p.id),
        name: p.name || p.username || null,
        email: p.confirmed_email?.toLowerCase() ?? null,
        image: p.profile_image_url ?? null,
      };
    },
  };
}

/** Fournisseurs sociaux activés selon les variables d'environnement présentes. */
export const socialProviders = {
  google: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
  facebook: Boolean(process.env.AUTH_FACEBOOK_ID && process.env.AUTH_FACEBOOK_SECRET),
  twitter: Boolean(process.env.AUTH_TWITTER_ID && process.env.AUTH_TWITTER_SECRET),
} as const;
export type SocialProviderId = keyof typeof socialProviders;

const DUMMY_HASH = "$2b$12$ATwVEfNPtTA0fO2JYUoC2OguCtBigvAa0M2Fii6QPNNkt85uBNb.2";

const credentialsSchema = z.object({
  // Email ou numéro de téléphone (l'email est facultatif pour un client).
  email: z.string().trim().toLowerCase().min(3).max(255),
  password: z.string().min(1).max(200),
  code: z.string().trim().max(20).optional(),
});

const providers: Provider[] = [
  Credentials({
    id: "credentials",
    credentials: { email: {}, password: {}, code: {} },
    async authorize(raw, request) {
      const parsed = credentialsSchema.safeParse(raw);
      if (!parsed.success) throw new InvalidLogin();
      // Contrôles faits ici (et pas seulement dans le formulaire) : l'URL de connexion d'Auth.js peut être appelée directement.
      const id = parsed.data.email;
      const phone = id.includes("@") ? null : toE164(id);
      const [user] = phone
        ? await db.select().from(users).where(and(eq(users.phone, phone), eq(users.role, "client"), isNotNull(users.passwordHash))).limit(1)
        : await db.select().from(users).where(eq(users.email, id)).limit(1);
      const keys = loginKeys(user?.email ?? phone ?? id, clientIp(request.headers));
      if (await isLoginLocked(keys)) throw new LoginLocked();

      // Même durée de calcul que l'email existe ou non : on ne révèle pas quels comptes existent.
      const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH).then((v) => v && Boolean(user?.passwordHash));
      if (!user || !ok) {
        await recordLoginFailure(keys);
        throw new InvalidLogin();
      }
      if (user.status !== "active") throw new AccountDisabled();

      if (user.totpEnabledAt && user.totpSecret) {
        const code = parsed.data.code ?? "";
        if (!code) throw new TotpRequired();
        const step = checkTotp(openSecret(user.totpSecret), code, user.totpLastStep);
        if (step !== null) {
          await db.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
        } else {
          const left = looksLikeRecoveryCode(code) ? consumeRecoveryCode(user.totpRecoveryCodes, code) : null;
          if (!left) {
            await recordLoginFailure(keys);
            throw new TotpInvalid();
          }
          await db.update(users).set({ totpRecoveryCodes: left }).where(eq(users.id, user.id));
          await db.insert(auditLogs).values({ actorId: user.id, entity: "session", entityId: user.id, action: "recovery_code", changes: { left: left.length } });
        }
      }

      await clearLoginFailures(keys);
      return { id: user.id, name: user.name, email: user.email, image: user.image };
    },
  }),
  // Connexion automatique d'un nouveau client juste après sa réservation (jeton serveur, 5 minutes).
  Credentials({
    id: "booking-token",
    credentials: { token: {} },
    async authorize(raw) {
      const userId = readBookingToken(String((raw as { token?: unknown })?.token ?? ""));
      if (!userId) return null;
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user || user.role !== "client" || user.status !== "active") return null;
      return { id: user.id, name: user.name, email: user.email, image: user.image };
    },
  }),
];
// Google et X : un client déjà inscrit avec le même email (vérifié) retrouve son compte.
if (socialProviders.google) providers.push(Google({ allowDangerousEmailAccountLinking: true }));
if (socialProviders.facebook) providers.push(Facebook);
if (socialProviders.twitter) providers.push(XLogin(process.env.AUTH_TWITTER_ID!, process.env.AUTH_TWITTER_SECRET!));

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  // JWT obligatoire avec le fournisseur "credentials" ; le rôle et le statut sont relus en base à chaque requête.
  // Durée maximale du cookie ; la durée réelle (équipe / clients) est réglée dans Administration → Sécurité.
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * MAX_CLIENT_SESSION_DAYS },
  pages: { signIn: "/fr/login", error: "/fr/login" },
  trustHost: true,
  providers,
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!account || account.type === "credentials") return true;
      // Google : rattachement par email seulement si Google confirme l'adresse.
      if (account.provider === "google" && (profile as { email_verified?: boolean } | undefined)?.email_verified !== true) return "/fr/login?error=google_unverified";
      if (!user?.id) return true;
      const [row] = await db
        .select({ status: users.status, role: users.role, email: users.email, totp: users.totpEnabledAt })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);
      if (!row) return true; // nouveau client, créé par l'adaptateur
      if (row.status !== "active") return "/fr/login?error=disabled";
      // Équipe : Google seulement, et jamais si la double authentification est activée (code exigé).
      if (row.role !== "client") {
        if (account.provider !== "google") return "/fr/login?error=staff";
        if (row.totp) return "/fr/login?error=staff_totp";
      }
      // Compte X créé sans email : l'adresse confirmée est ajoutée si elle n'appartient à personne.
      if (account.provider === "twitter" && !row.email && user.email) {
        const email = user.email.toLowerCase();
        const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
        if (!taken) await db.update(users).set({ email, emailVerified: new Date() }).where(eq(users.id, user.id));
      }
      return true;
    },
    async jwt({ token, user }) {
      const id = (user?.id ?? token.sub) as string | undefined;
      if (!id) return null;
      // Heure de connexion réelle (le jeton, lui, est réémis à chaque visite).
      if (user || typeof token.authAt !== "number") token.authAt = Date.now();
      const [row] = await db
        .select({ role: users.role, status: users.status, name: users.name, image: users.image, email: users.email })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      // Un compte désactivé est déconnecté immédiatement.
      if (!row || row.status !== "active") return null;
      // Durée de session : en heures pour l'équipe, en jours pour les clients.
      const sec = await getSecuritySettings();
      const limit = row.role === "client" ? sec.clientSessionDays * 86_400_000 : sec.staffSessionHours * 3_600_000;
      if (Date.now() - (token.authAt as number) > limit) return null;
      // Présence (« En ligne », équipe et clients) : au plus une écriture par minute, sans bloquer la page.
      void db
          .update(users)
          .set({ lastSeenAt: new Date() })
          .where(and(eq(users.id, id), or(isNull(users.lastSeenAt), lt(users.lastSeenAt, new Date(Date.now() - 60_000)))))
          .catch(() => {});
      token.sub = id;
      token.role = row.role;
      token.name = row.name;
      token.picture = row.image;
      token.email = row.email;
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.sub!;
      session.user.role = (token.role as Role) ?? "client";
      return session;
    },
  },
  events: {
    // Inscription par réseau social : bienvenue au client et avis à l'administrateur.
    async createUser({ user }) {
      if (!user.id) return;
      const { notifyClientRegistered } = await import("@/server/notifications");
      await notifyClientRegistered(user.id, "social").catch((e) => console.error("[email] inscription sociale", e));
    },
    // Connexions et déconnexions alimentent l'onglet "Historique" de la fiche gestionnaire.
    async signIn({ user, account }) {
      if (!user.id) return;
      await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
      await db
        .insert(auditLogs)
        .values({ actorId: user.id, entity: "session", entityId: user.id, action: "login", changes: { provider: account?.provider ?? "credentials" } })
        .catch((e) => console.error("[auth] journal de connexion", e));
    },
    async signOut(message) {
      const userId = "token" in message ? message.token?.sub : "session" in message ? message.session?.userId : undefined;
      if (!userId) return;
      await db.update(users).set({ lastSeenAt: null }).where(eq(users.id, userId)).catch(() => {});
      await db
        .insert(auditLogs)
        .values({ actorId: userId, entity: "session", entityId: userId, action: "logout" })
        .catch((e) => console.error("[auth] journal de déconnexion", e));
    },
  },
});
