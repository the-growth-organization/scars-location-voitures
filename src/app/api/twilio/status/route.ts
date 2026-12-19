import { createHmac, timingSafeEqual } from "node:crypto";
import { markProviderStatus, TWILIO_STATUS_URL } from "@/server/message-tracking";
import { phoneGateway } from "@/server/phone-messages";

/**
 * Accusés de Twilio (SMS et WhatsApp) : délivré, lu, échec. La signature X-Twilio-Signature est vérifiée
 * avec TWILIO_AUTH_TOKEN : seuls les appels de Twilio sont pris en compte.
 */
export async function POST(req: Request) {
  const { token } = await phoneGateway();
  if (!token) return new Response("Not configured", { status: 404 });
  const form = await req.formData();
  const params = [...form.entries()].map(([k, v]) => [k, String(v)] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const data = TWILIO_STATUS_URL + params.map(([k, v]) => k + v).join("");
  const want = Buffer.from(createHmac("sha1", token).update(data).digest("base64"));
  const got = Buffer.from(req.headers.get("x-twilio-signature") ?? "");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return new Response("Forbidden", { status: 403 });
  const sid = String(form.get("MessageSid") ?? "");
  const status = String(form.get("MessageStatus") ?? "");
  if (sid && status) await markProviderStatus(sid, status);
  return new Response("<Response/>", { headers: { "content-type": "text/xml" } });
}
