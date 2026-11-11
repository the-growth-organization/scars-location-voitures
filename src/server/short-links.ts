import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { markMessageRead } from "@/server/message-tracking";
import { shortLinks } from "@/db/schema";

/**
 * Liens courts du site : dizy-cars.com/e2F → la vraie page. Utilisés dans les emails, WhatsApp et SMS.
 * - Seules les adresses du site sont raccourcies (les liens externes restent tels quels).
 * - Un code contient toujours une majuscule ou un chiffre : il ne peut pas être confondu avec une page
 *   du site (toujours en minuscules) ni avec une langue (/fr, /ar…).
 * - Liens personnels (choix du mot de passe, accès) : code long (10 caractères) qui expire après 7 jours.
 * - SHORT_LINKS=off désactive tout ; SHORT_LINKS_EMAIL=off garde les liens entiers dans les emails.
 * Un lien court qui ne peut pas être créé laisse le lien d'origine : un envoi n'échoue jamais pour ça.
 */
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const enabled = () => (process.env.SHORT_LINKS ?? "on").toLowerCase() !== "off";
const ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SHORT_CODE = /^(?=[A-Za-z0-9]*[A-Z0-9])[A-Za-z0-9]{3,12}$/;

export function isSecretLink(url: string) {
  return /[?&](token|code|key|secret)=/i.test(url) || /\/set-password|\/reset-password/i.test(url);
}

function makeCode(len: number) {
  for (;;) {
    const code = Array.from(randomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join("");
    if (SHORT_CODE.test(code)) return code;
  }
}

/** messageId : lien d'un message suivi (un clic marque le message comme lu) ; toujours un nouveau code. */
export async function shortUrl(url: string, messageId?: number | null): Promise<string> {
  if (!enabled() || !url.startsWith(`${APP_URL}/`) || url.length < 30) return url;
  try {
    const secret = isSecretLink(url);
    // Même lien déjà raccourci (et encore valable) : même code.
    if (!secret && !messageId) {
      const [hit] = await db
        .select({ code: shortLinks.code })
        .from(shortLinks)
        .where(and(eq(shortLinks.url, url), or(isNull(shortLinks.expiresAt), gt(shortLinks.expiresAt, new Date()))))
        .orderBy(desc(shortLinks.createdAt))
        .limit(1);
      if (hit) return `${APP_URL}/${hit.code}`;
    }
    for (let i = 0; i < 6; i++) {
      // 3 caractères tant qu'il y a de la place, puis 4, 5… ; 10 pour un lien personnel.
      const code = makeCode(secret ? 10 : 3 + Math.floor(i / 2));
      const [row] = await db
        .insert(shortLinks)
        .values({ code, url, messageId: messageId ?? null, expiresAt: secret ? new Date(Date.now() + 7 * 86_400_000) : null })
        .onConflictDoNothing()
        .returning({ code: shortLinks.code });
      if (row) return `${APP_URL}/${row.code}`;
    }
    return url;
  } catch (e) {
    console.warn("[lien court] indisponible", (e as Error).message);
    return url;
  }
}

/** Adresse d'origine d'un code (null s'il n'existe pas ou a expiré) ; compte les clics. */
export async function resolveShortCode(code: string) {
  if (!SHORT_CODE.test(code)) return null;
  const [row] = await db.select().from(shortLinks).where(eq(shortLinks.code, code)).limit(1);
  if (!row || (row.expiresAt && row.expiresAt < new Date())) return null;
  await db.update(shortLinks).set({ hits: row.hits + 1 }).where(eq(shortLinks.code, code)).catch(() => undefined);
  if (row.messageId) await markMessageRead(row.messageId, "link");
  return row.url;
}

/** Raccourcit tous les liens du site dans un texte (WhatsApp, SMS). */
export async function shortenText(text: string, messageId?: number | null) {
  const urls = [...new Set(text.match(/https?:\/\/[^\s<>"')]+/g) ?? [])];
  const pairs = await Promise.all(urls.map(async (u) => [u, await shortUrl(u, messageId)] as const));
  return pairs.reduce((t, [u, s]) => (u === s ? t : t.split(u).join(s)), text);
}

/** Raccourcit les liens (href) du site dans un email HTML. Les images restent telles quelles. */
export async function shortenHtmlLinks(html: string, messageId?: number | null) {
  const urls = [...new Set([...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")))];
  if (!urls.length) return html;
  const pairs = await Promise.all(urls.map(async (u) => [u, await shortUrl(u, messageId)] as const));
  let out = html;
  for (const [u, s] of pairs) if (u !== s) out = out.split(`href="${u.replace(/&/g, "&amp;")}"`).join(`href="${s}"`).split(`href="${u}"`).join(`href="${s}"`);
  return out;
}
