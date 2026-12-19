import "server-only";
import { db } from "@/db";
import { messageLogs } from "@/db/schema";
import { waNumber } from "@/lib/wa";
import { getPhoneGatewaySettings } from "@/server/app-settings";
import { openSecret } from "@/server/security";
import { shortenText } from "@/server/short-links";
import { setTrackingStatus, TWILIO_STATUS_URL } from "@/server/message-tracking";

/**
 * Envoi automatique par SMS et WhatsApp (Twilio), sans clic de l'équipe, pour les clients sans email.
 *
 * Variables (Netlify → Site configuration → Environment variables) :
 * - TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN : identifiants du compte Twilio
 * - TWILIO_SMS_FROM : numéro Twilio qui envoie les SMS (+1…) ou TWILIO_MESSAGING_SERVICE_SID (MG…)
 * - TWILIO_WHATSAPP_FROM : numéro WhatsApp Business relié à Twilio (+212…), ou le bac à sable +14155238886
 * - TWILIO_WA_CONTENT_SID (facultatif) : modèle WhatsApp approuvé par Meta (HX…) avec deux variables,
 *   {{1}} = prénom, {{2}} = message. Indispensable pour écrire à un client qui n'a pas écrit dans les dernières 24 h.
 * Sans configuration, rien ne part et le journal l'indique (« non configuré »).
 */
/**
 * Réglages de la passerelle : Administration → Campagne → Passerelles (jeton chiffré), sinon les variables Netlify.
 */
export async function phoneGateway() {
  const g = await getPhoneGatewaySettings().catch(() => null);
  let token = "";
  if (g?.authTokenSealed) {
    try {
      token = openSecret(g.authTokenSealed);
    } catch {
      token = "";
    }
  }
  const sid = g?.accountSid || process.env.TWILIO_ACCOUNT_SID || "";
  token = token || process.env.TWILIO_AUTH_TOKEN || "";
  const smsFrom = g?.smsFrom || process.env.TWILIO_SMS_FROM || "";
  const smsService = g?.messagingServiceSid || process.env.TWILIO_MESSAGING_SERVICE_SID || "";
  const waFrom = g?.whatsappFrom || process.env.TWILIO_WHATSAPP_FROM || "";
  const waTemplate = g?.waContentSid || process.env.TWILIO_WA_CONTENT_SID || "";
  return { sid, token, smsFrom, smsService, waFrom, waTemplate };
}

/** Canaux prêts à l'envoi (affiché dans le journal et les réglages). */
export async function phoneSetup() {
  const g = await phoneGateway();
  return {
    account: Boolean(g.sid && g.token),
    sms: Boolean(g.sid && g.token && (g.smsFrom || g.smsService)),
    whatsapp: Boolean(g.sid && g.token && g.waFrom),
    whatsappTemplate: Boolean(g.waTemplate),
  };
}

export type PhoneChannel = "sms" | "whatsapp";

/** Numéro au format international E.164 (+212…), ou null. */
export function e164(raw: string | null | undefined) {
  const d = waNumber(raw ?? "");
  return d ? `+${d}` : null;
}

async function log(channel: PhoneChannel, kind: string, to: string, body: string, status: "sent" | "failed" | "skipped", error?: string | null, providerId?: string | null) {
  await db
    .insert(messageLogs)
    .values({ channel, kind: kind.slice(0, 40), toPhone: to.slice(0, 32), body, status, error: error?.slice(0, 1000) ?? null, providerId: providerId ?? null })
    .catch((e) => console.error("[sms] journal", e));
}

async function twilio(g: { sid: string; token: string }, params: Record<string, string>) {
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${g.sid}/Messages.json`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${g.sid}:${g.token}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
  if (!res.ok) throw new Error(`${json.code ?? res.status}: ${json.message ?? res.statusText}`);
  return json.sid ?? null;
}

/**
 * Envoie un message (liens raccourcis : dizy-cars.com/e2F). Ne lève jamais : un SMS qui échoue ne doit pas faire
 * échouer l'action de l'utilisateur ; tout est noté dans le journal des envois.
 */
export async function sendPhoneMessage(channel: PhoneChannel, kind: string, rawTo: string | null | undefined, text: string, firstName = "", trackId?: number | null) {
  const to = e164(rawTo);
  if (!to) return { ok: false as const, error: "no_number" };
  const body = await shortenText(text, trackId);
  const g = await phoneGateway();
  const setup = await phoneSetup();
  const ready = channel === "sms" ? setup.sms : setup.whatsapp;
  if (!ready) {
    await log(channel, kind, to, body, "skipped", "Twilio non configuré");
    await setTrackingStatus(trackId, "skipped");
    return { ok: false as const, error: "not_configured" };
  }
  try {
    let id: string | null;
    if (channel === "sms") {
      id = await twilio(g, { To: to, Body: body.slice(0, 1500), StatusCallback: TWILIO_STATUS_URL, ...(g.smsService ? { MessagingServiceSid: g.smsService } : { From: g.smsFrom }) });
    } else {
      const from = `whatsapp:${g.waFrom.startsWith("+") ? g.waFrom : `+${g.waFrom.replace(/\D/g, "")}`}`;
      // Modèle approuvé : le message passe même hors de la fenêtre de 24 h de WhatsApp.
      const msg: Record<string, string> = g.waTemplate
        ? { ContentSid: g.waTemplate, ContentVariables: JSON.stringify({ 1: firstName || "", 2: body.replace(/\n{2,}/g, "\n").slice(0, 900) }) }
        : { Body: body.slice(0, 1500) };
      id = await twilio(g, { To: `whatsapp:${to}`, From: from, StatusCallback: TWILIO_STATUS_URL, ...msg });
    }
    await log(channel, kind, to, body, "sent", null, id);
    await setTrackingStatus(trackId, "sent", id);
    return { ok: true as const };
  } catch (e) {
    console.error(`[${channel}] échec Twilio`, e);
    await log(channel, kind, to, body, "failed", (e as Error).message);
    await setTrackingStatus(trackId, "failed");
    return { ok: false as const, error: "failed" };
  }
}

/**
 * Canal à utiliser pour un client sans email : WhatsApp s'il a un numéro WhatsApp, sinon SMS sur son téléphone.
 * null : il a un email (l'email suffit) ou aucun numéro.
 */
export function phoneRoute(c: { email: string | null | undefined; whatsapp?: string | null; phone?: string | null }): { channel: PhoneChannel; to: string } | null {
  if (c.email) return null;
  if (e164(c.whatsapp)) return { channel: "whatsapp", to: c.whatsapp! };
  if (e164(c.phone)) return { channel: "sms", to: c.phone! };
  return null;
}
