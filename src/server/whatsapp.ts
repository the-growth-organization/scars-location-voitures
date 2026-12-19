import "server-only";
import { waNumber } from "@/lib/wa";
import { publicSite } from "@/server/public-site";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Numéro WhatsApp du site (Administration → Site → Contact), au format wa.me. */
export async function siteWhatsApp() {
  const { contact } = await publicSite();
  return waNumber(contact.whatsapp || "");
}

/** Adresse absolue d'une page du site public. */
export const absoluteUrl = (locale: string, path: string) => `${APP_URL}/${locale}${path.startsWith("/") ? path : `/${path}`}`;
