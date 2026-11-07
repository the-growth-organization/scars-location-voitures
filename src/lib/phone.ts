import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/**
 * Numéro saisi (« 06 12 34 56 78 », « +212612345678 », « 00212… ») au format international +212…,
 * le Maroc étant le pays par défaut. Null si le numéro n'est pas valide.
 */
export function toE164(raw: string): string | null {
  const v = raw.replace(/[\s.\-()]/g, "").replace(/^00/, "+");
  if (!/^\+?\d{6,16}$/.test(v)) return null;
  const n = parsePhoneNumberFromString(v, "MA");
  return n?.isPossible() ? n.number : null;
}
