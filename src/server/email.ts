import "server-only";
import { Resend } from "resend";
import { createTranslator } from "next-intl";
import { isLocale, localeMeta, type Locale } from "@/i18n/config";
import { emailButton, fillTemplate, type TemplateKey } from "@/lib/email-template-defs";
import { getTemplate } from "@/server/email-templates";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { emailLogs } from "@/db/schema";
import { getEmailSettings } from "@/server/app-settings";
import { SWITCHABLE_KINDS, type EmailKind } from "@/lib/email-kinds";
import { shortenHtmlLinks } from "@/server/short-links";
import { trackingPixel } from "@/server/message-tracking";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.EMAIL_FROM ?? "Dizy Cars <onboarding@resend.dev>";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

async function translator(locale: string) {
  const l: Locale = isLocale(locale) ? locale : "fr";
  const messages = (await import(`../messages/${l}.json`)).default;
  return { t: createTranslator({ locale: l, messages, namespace: "Email" }), locale: l };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(locale: Locale, title: string, body: string, cta?: { label: string; href: string }) {
  const dir = localeMeta[locale].dir;
  return `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#f5f6fa;font-family:Arial,'Segoe UI',sans-serif;color:#141a2e">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
    <tr><td style="background:#141a2e;padding:18px 28px"><img src="${APP_URL}/brand/dizy-cars-logo-dark.png" alt="Dizy Cars" width="160" height="60" style="display:block;border:0;height:60px;width:auto"></td></tr>
    <tr><td style="height:4px;background:repeating-linear-gradient(90deg,#f2b53a 0 24px,transparent 24px 40px)"></td></tr>
    <tr><td style="padding:28px">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">${escapeHtml(title)}</h1>
      <div style="font-size:15px;line-height:1.65;color:#3d4560">${body}</div>
      ${cta ? `<p style="margin:26px 0 0"><a href="${cta.href}" style="display:inline-block;background:#4b3fd8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700">${escapeHtml(cta.label)}</a></p>` : ""}
    </td></tr>
  </table></td></tr></table></body></html>`;
}

/** L'adresse d'expédition est celle de test de Resend : seuls les emails vers le titulaire du compte Resend partent. */
export const EMAIL_SETUP = { hasKey: Boolean(resend), from: FROM, testSender: FROM.includes("resend.dev") };

/** Ce type d'email est-il activé (Administration → Emails) ? */
export async function emailEnabled(kind: EmailKind) {
  if (!(SWITCHABLE_KINDS as readonly string[]).includes(kind)) return true;
  const s = await getEmailSettings().catch(() => ({ disabled: [] as string[] }));
  return !s.disabled.includes(kind);
}

async function logEmail(kind: string, to: string, subject: string, status: "sent" | "failed" | "skipped" | "disabled", error?: string | null) {
  await db
    .insert(emailLogs)
    .values({ kind, toEmail: to.slice(0, 255), subject: subject.slice(0, 500), status, error: error?.slice(0, 1000) ?? null })
    .catch((e) => console.error("[email] journal", e));
}

/**
 * Envoi d'un email, avec contrôle du réglage et trace dans le journal (Administration → Emails).
 * Ne lève jamais : un email qui échoue ne doit pas faire échouer l'action de l'utilisateur.
 */
async function deliver(kind: EmailKind, to: string | null | undefined, subject: string, html: string, replyTo?: string | null, trackId?: number | null) {
  if (!to) return { skipped: true as const };
  if (!(await emailEnabled(kind))) {
    await logEmail(kind, to, subject, "disabled");
    return { skipped: true as const };
  }
  if (!resend) {
    console.info(`[email] RESEND_API_KEY absent — email non envoyé à ${to} : ${subject}`);
    await logEmail(kind, to, subject, "skipped", "RESEND_API_KEY absent");
    return { skipped: true as const };
  }
  try {
    // Liens courts du site (dizy-cars.com/e2F) ; SHORT_LINKS_EMAIL=off les garde entiers dans les emails.
    if ((process.env.SHORT_LINKS_EMAIL ?? "on").toLowerCase() !== "off" || trackId) html = await shortenHtmlLinks(html, trackId);
    // Email suivi : image invisible qui signale son ouverture.
    if (trackId) html = html.includes("</body>") ? html.replace("</body>", `${trackingPixel(trackId)}</body>`) : html + trackingPixel(trackId);
    // Réponses du destinataire : vers l'adresse donnée, sinon EMAIL_REPLY_TO (une vraie boîte de réception).
    const reply = replyTo || process.env.EMAIL_REPLY_TO || null;
    const { error } = await resend.emails.send({ from: FROM, to, subject, html, ...(reply ? { replyTo: reply } : {}) });
    if (error) console.error("[email] échec Resend", error);
    await logEmail(kind, to, subject, error ? "failed" : "sent", error ? `${error.name}: ${error.message}` : null);
    return { skipped: false as const, error };
  } catch (err) {
    console.error("[email] échec Resend", err);
    await logEmail(kind, to, subject, "failed", (err as Error).message);
    return { skipped: false as const, error: err };
  }
}

/**
 * Email « application démarrée » (vérifie Resend à chaque mise en ligne) : envoyé une seule fois par build,
 * même si plusieurs serveurs démarrent (démarrages à froid sur Netlify). Destinataire : STARTUP_EMAIL_TO.
 */
export async function sendStartupEmail() {
  const to = (process.env.STARTUP_EMAIL_TO ?? "satour.abdelahad@gmail.com").trim();
  if (!to) return;
  const stamp = process.env.APP_BUILD_STAMP || "dev";
  // Verrou en base : seul le premier démarrage de ce build envoie l'email.
  const claimed = await db.execute(sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('startup_email', ${JSON.stringify({ stamp })}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
    WHERE app_settings.value->>'stamp' IS DISTINCT FROM EXCLUDED.value->>'stamp'
    RETURNING key`);
  if (!claimed.rows.length) return;
  const at = new Date().toLocaleString("fr-FR", { timeZone: "Africa/Casablanca" });
  const env = process.env.CONTEXT || process.env.NODE_ENV || "";
  const commit = process.env.APP_BUILD_COMMIT || "";
  const rows = [
    ["Date", at],
    ["Site", APP_URL],
    ["Environnement", env],
    ...(commit ? [["Version (commit)", commit]] : []),
    ["Expéditeur", FROM],
  ]
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7390">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:700">${escapeHtml(v)}</td></tr>`)
    .join("");
  const html = layout("fr", "L'application est démarrée", `<p>Dizy Cars vient de démarrer. Si vous lisez cet email, l'envoi par Resend fonctionne.</p><table style="margin-top:12px">${rows}</table>`);
  const r = await deliver("test", to, `Dizy Cars démarrée — ${at}`, html);
  if (r.skipped) console.info("[email] démarrage : email non envoyé (RESEND_API_KEY absent ?)");
  else if (r.error) console.error("[email] démarrage : échec Resend", r.error);
  else console.info(`[email] démarrage : email envoyé à ${to}`);
}

/** Email de test : vérifie la configuration d'envoi depuis Administration → Emails. */
export async function sendTestEmail(to: string, locale: string) {
  const { t, locale: l } = await translator(locale);
  return deliver("test", to, t("testSubject"), layout(l, t("testTitle"), `<p>${escapeHtml(t("testBody"))}</p>`));
}

/** Message envoyé depuis le formulaire de la page Contact du site public. */
export async function sendContactMessage(opts: { to: string; name: string; email: string; phone?: string | null; message: string; locale: string }) {
  const body = `<p><strong>${escapeHtml(opts.name)}</strong> &lt;${escapeHtml(opts.email)}&gt;${opts.phone ? ` · ${escapeHtml(opts.phone)}` : ""} · ${escapeHtml(opts.locale)}</p>
<p style="white-space:pre-wrap">${escapeHtml(opts.message)}</p>`;
  const r = await deliver("contact_message", opts.to, `Contact — ${opts.name}`, layout("fr", `Message de ${opts.name}`, body), opts.email);
  if (!r.skipped && r.error) throw new Error("send_failed");
  return r.skipped ? { skipped: true as const } : { sent: true as const };
}

export async function sendManagerInvite(opts: { to: string; firstName: string; token: string; locale?: string }) {
  const { t, locale } = await translator(opts.locale ?? "fr");
  const href = `${APP_URL}/${locale}/set-password?token=${opts.token}`;
  return deliver(
    "manager_invite",
    opts.to,
    t("inviteSubject"),
    layout(locale, t("inviteTitle", { name: opts.firstName }), `<p>${escapeHtml(t("inviteBody"))}</p>`, {
      label: t("inviteCta"),
      href,
    }),
  );
}

export async function sendPasswordReset(opts: { to: string; token: string; locale?: string }) {
  const { t, locale } = await translator(opts.locale ?? "fr");
  const href = `${APP_URL}/${locale}/set-password?token=${opts.token}`;
  return deliver("password_reset", opts.to, t("resetSubject"), layout(locale, t("resetTitle"), `<p>${escapeHtml(t("resetBody"))}</p>`, { label: t("resetCta"), href }));
}

export type ReservationMail = {
  to: string | null | undefined;
  locale: string;
  /** Id de la réservation : le bouton ouvre toujours sa page dans l'espace client */
  id: string;
  /** Refus : lien vers les autres voitures disponibles aux mêmes dates */
  alternatives?: string;
  reference: string;
  car: string;
  start: string;
  end: string;
  pickup: string;
  /** Adresse de l'agence de départ */
  pickupAddress?: string;
  returnAgency?: string;
  returnAddress?: string;
  driver?: string | null;
  extras?: string | null;
  /** Remise de la promotion utilisée : code et montant déjà mis en forme */
  discount?: { code: string | null; amount: string } | null;
  total: string;
  deposit?: string;
  reason?: string | null;
  /** Documents encore à fournir (libellés déjà traduits) */
  missingDocs?: string[];
  /** Adresse à laquelle le client peut répondre (agence ou contact du site) */
  replyTo?: string | null;
  /** Suivi de lecture (client_messages) */
  trackId?: number | null;
};

export async function sendReservationEmail(kind: "received" | "confirmed" | "rejected" | "cancelled", r: ReservationMail) {
  const { t, locale } = await translator(r.locale);
  const link = `${APP_URL}/${locale}/account/reservations/${r.id}`;
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#6b7390;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:700;text-align:end">${escapeHtml(v)}</td></tr>`;
  const place = (name: string, address?: string) => (address ? `${name} — ${address}` : name);
  const rows = [
    row(t("labelReference"), r.reference),
    row(t("labelCar"), r.car),
    row(t("labelDates"), `${r.start} → ${r.end}`),
    row(t("labelPickup"), place(r.pickup, r.pickupAddress)),
    ...(r.returnAgency ? [row(t("labelReturn"), place(r.returnAgency, r.returnAddress))] : []),
    ...(r.driver ? [row(t("labelDriver"), r.driver)] : []),
    ...(r.extras ? [row(t("labelExtras"), r.extras)] : []),
    ...(r.discount ? [row(`${t("labelDiscount")}${r.discount.code ? ` (${r.discount.code})` : ""}`, `-${r.discount.amount}`)] : []),
    row(t("labelTotal"), r.total),
    ...(r.deposit ? [row(t("labelDeposit"), r.deposit)] : []),
  ].join("");
  const reason = r.reason ? `<p><strong>${escapeHtml(t("labelReason"))}</strong> ${escapeHtml(r.reason)}</p>` : "";
  let extra = "";
  if (kind === "rejected" && r.alternatives) {
    extra += `<p style="margin:18px 0 0">${escapeHtml(t("rejectedAlternatives"))}</p><p style="margin:10px 0 0"><a href="${r.alternatives}" style="display:inline-block;background:#ffffff;color:#4b3fd8;border:1px solid #4b3fd8;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:700">${escapeHtml(t("rejectedAlternativesCta"))}</a></p>`;
  }
  if (kind === "confirmed") {
    // Réservation confirmée : le client signe son contrat en ligne.
    extra += `<p style="margin:18px 0 0">${escapeHtml(t("signContractText"))}</p><p style="margin:10px 0 0"><a href="${APP_URL}/${locale}/contract/${r.id}" style="display:inline-block;background:#ffffff;color:#4b3fd8;border:1px solid #4b3fd8;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:700">${escapeHtml(t("signContractCta"))}</a></p>`;
    extra += `<p style="margin:18px 0 0;padding:12px 14px;background:#f5f6fa;border-radius:10px">${escapeHtml(t("confirmPlaces"))}</p>`;
    if (r.missingDocs?.length) {
      extra += `<p style="margin:18px 0 6px;font-weight:700;color:#141a2e">${escapeHtml(t("missingDocsTitle"))}</p><ul style="margin:0;padding-inline-start:20px">${r.missingDocs.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}</ul><p style="margin:10px 0 0">${escapeHtml(t("missingDocsHow"))}</p>`;
    } else {
      extra += `<p style="margin:18px 0 0">${escapeHtml(t("docsComplete"))}</p>`;
    }
  }
  const body = `<p>${escapeHtml(t(`${kind}Body`))}</p>${reason}<table width="100%" style="border-top:1px solid #e3e5ef;margin-top:14px">${rows}</table>${extra}`;
  if (!r.to) return { skipped: true as const };
  const html = layout(locale, t(`${kind}Title`), body, { label: t("viewThisReservation"), href: link });
  return deliver(kind === "received" ? "reservation_created" : (`reservation_${kind}` as EmailKind), r.to, t(`${kind}Subject`, { ref: r.reference }), html, r.replyTo, r.trackId);
}

/** Email simple : titre, texte (sauts de ligne conservés) et boutons. */
export async function sendSimpleEmail(kind: EmailKind, to: string, locale: string, subject: string, title: string, text: string, buttons: { label: string; href: string }[] = [], trackId?: number | null) {
  return deliver(kind, to, subject, simpleEmailHtml(locale, title, text, buttons), null, trackId);
}

/** HTML d'un email simple (aperçu et envoi). */
export function simpleEmailHtml(locale: string, title: string, text: string, buttons: { label: string; href: string }[] = []) {
  const l: Locale = isLocale(locale) ? locale : "fr";
  const body =
    escapeHtml(text).replace(/\n/g, "<br>") +
    (buttons.length
      ? `<p style="margin:24px 0 0">${buttons.map((b, i) => `<a href="${b.href}" style="display:inline-block;margin:0 8px 8px 0;background:${i ? "#ffffff" : "#4b3fd8"};color:${i ? "#4b3fd8" : "#ffffff"};border:1px solid #4b3fd8;text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:700">${escapeHtml(b.label)}</a>`).join("")}</p>`
      : "");
  return layout(l, title, body);
}

/** Habillage Dizy Cars autour du contenu d'un modèle (en-tête, liseré, carte blanche). */
export function brandedEmail(bodyHtml: string, locale: Locale = "fr") {
  const dir = localeMeta[locale].dir;
  return `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#f5f6fa;font-family:Arial,'Segoe UI',sans-serif;color:#141a2e">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
    <tr><td style="background:#141a2e;padding:18px 28px"><img src="${APP_URL}/brand/dizy-cars-logo-dark.png" alt="Dizy Cars" width="160" height="60" style="display:block;border:0;height:60px;width:auto"></td></tr>
    <tr><td style="height:4px;background:repeating-linear-gradient(90deg,#f2b53a 0 24px,transparent 24px 40px)"></td></tr>
    <tr><td style="padding:28px;font-size:15px;line-height:1.65;color:#3d4560">${bodyHtml}</td></tr>
  </table></td></tr></table></body></html>`;
}

export const APP_BASE_URL = APP_URL;
export { emailButton };

/**
 * Envoie un modèle d'email (Administration → Modèles d'email) à chaque destinataire,
 * avec ses propres valeurs de variables (prénom, lien vers son espace…).
 */
export async function sendTemplate(key: TemplateKey, recipients: { to: string | null | undefined; locale?: string | null; vars: Record<string, string>; trackId?: number | null }[]) {
  const seen = new Set<string>();
  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const r of recipients) {
    if (!r.to || seen.has(r.to.toLowerCase())) continue;
    seen.add(r.to.toLowerCase());
    // Chaque destinataire reçoit le modèle de sa langue.
    const locale: Locale = isLocale(r.locale ?? "") ? (r.locale as Locale) : "fr";
    const tpl = await getTemplate(key, locale);
    const vars: Record<string, string> = { site: "Dizy Cars", ...r.vars };
    const kind: EmailKind = key === "marketing_promotion" ? "marketing" : key;
    let body = fillTemplate(tpl.html, vars, { html: true });
    // Modèle personnalisé sans le lien de la réservation : le bouton est ajouté à la fin (toujours un accès direct).
    if (vars.bouton_reservation && !tpl.html.includes("{bouton_reservation}") && !tpl.html.includes("{lien_reservation}")) body += `<p style="margin:20px 0 0">${vars.bouton_reservation}</p>`;
    const res = await deliver(kind, r.to, fillTemplate(tpl.subject, vars, { html: false }), brandedEmail(body, locale), null, r.trackId).catch((e) => {
      console.error(`[email] modèle ${key} vers ${r.to}`, e);
      return { skipped: false as const, error: e };
    });
    if (res.skipped) out.skipped++;
    else if (res.error) out.failed++;
    else out.sent++;
  }
  return out;
}
