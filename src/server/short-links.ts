import "server-only";

/**
 * Liens courts TinyURL pour les emails, WhatsApp et SMS.
 * - TINYURL_API_TOKEN (recommandé) : API officielle (https://tinyurl.com/app/dev) ; sinon l'ancienne adresse publique.
 * - SHORT_LINKS=off : désactive les liens courts.
 * Les liens qui contiennent un jeton secret (choix du mot de passe, accès personnel) ne sont jamais raccourcis :
 * ils resteraient sinon enregistrés chez TinyURL, accessibles à quiconque devine le lien court.
 * En cas d'échec ou de lenteur, le lien d'origine est utilisé : un envoi n'échoue jamais à cause de TinyURL.
 */
const cache = new Map<string, string>();
const enabled = () => (process.env.SHORT_LINKS ?? "on").toLowerCase() !== "off";

export function isSecretLink(url: string) {
  return /[?&](token|code|key|secret)=/i.test(url) || /\/set-password|\/reset-password/i.test(url);
}

export async function shortUrl(url: string): Promise<string> {
  if (!enabled() || !/^https:\/\//i.test(url) || isSecretLink(url) || url.length < 30) return url;
  const hit = cache.get(url);
  if (hit) return hit;
  const signal = AbortSignal.timeout(4000);
  try {
    let short: string | null = null;
    const token = process.env.TINYURL_API_TOKEN;
    if (token) {
      const res = await fetch("https://api.tinyurl.com/create", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ url, domain: "tinyurl.com" }),
        signal,
      });
      if (res.ok) short = ((await res.json()) as { data?: { tiny_url?: string } }).data?.tiny_url ?? null;
    } else {
      const res = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`, { signal });
      const text = (await res.text()).trim();
      if (res.ok && /^https?:\/\/tinyurl\.com\//.test(text)) short = text.replace(/^http:/, "https:");
    }
    if (!short) return url;
    if (cache.size > 2000) cache.clear();
    cache.set(url, short);
    return short;
  } catch (e) {
    console.warn("[tinyurl] lien court indisponible", (e as Error).message);
    return url;
  }
}

/** Raccourcit tous les liens d'un texte (WhatsApp, SMS). */
export async function shortenText(text: string) {
  const urls = [...new Set(text.match(/https:\/\/[^\s<>"')]+/g) ?? [])];
  const pairs = await Promise.all(urls.map(async (u) => [u, await shortUrl(u)] as const));
  return pairs.reduce((t, [u, s]) => (u === s ? t : t.split(u).join(s)), text);
}

/** Raccourcit les liens (href) d'un email HTML. Les images et les liens secrets restent tels quels. */
export async function shortenHtmlLinks(html: string) {
  const urls = [...new Set([...html.matchAll(/href="(https:\/\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")))];
  if (!urls.length) return html;
  const pairs = await Promise.all(urls.map(async (u) => [u, await shortUrl(u)] as const));
  let out = html;
  for (const [u, s] of pairs) if (u !== s) out = out.split(`href="${u.replace(/&/g, "&amp;")}"`).join(`href="${s}"`).split(`href="${u}"`).join(`href="${s}"`);
  return out;
}
