"use client";

import { Cookie } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { CONSENT_COOKIE, consentModeState, parseConsent, type Consent } from "@/lib/consent";
import { cn } from "@/lib/utils";

const OPEN_EVENT = "scar:consent-open";
/** Rouvre le bandeau (lien « Gérer les cookies » du pied de page). */
export const openConsent = () => window.dispatchEvent(new Event(OPEN_EVENT));

function readCookie() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CONSENT_COOKIE}=([^;]*)`));
  return parseConsent(m?.[1]);
}

/** Bandeau de cookies au premier accès : Refuser, Personnaliser, Tout accepter. */
export function CookieBanner() {
  const t = useTranslations("Consent");
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [choice, setChoice] = useState({ analytics: false, marketing: false });

  useEffect(() => {
    // Lu après l'affichage (le cookie n'existe que dans le navigateur).
    const first = window.setTimeout(() => {
      const c = readCookie();
      if (c) setChoice({ analytics: c.analytics, marketing: c.marketing });
      else setOpen(true);
    }, 0);
    const reopen = () => {
      const cur = readCookie();
      if (cur) setChoice({ analytics: cur.analytics, marketing: cur.marketing });
      setCustom(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, reopen);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener(OPEN_EVENT, reopen);
    };
  }, []);

  function save(v: { analytics: boolean; marketing: boolean }) {
    const c: Consent = { ...v, at: new Date().toISOString() };
    document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify(c))}; path=/; max-age=31536000; samesite=lax`;
    const w = window as unknown as { gtag?: (...a: unknown[]) => void; dataLayer?: unknown[] };
    w.gtag?.("consent", "update", consentModeState(c));
    w.dataLayer?.push({ event: "consent_update", consent: c });
    setChoice(v);
    setOpen(false);
    setCustom(false);
  }

  if (!open) return null;
  return (
    <div role="dialog" aria-live="polite" aria-label={t("title")} className="no-print fixed inset-x-0 bottom-0 z-50 p-3 sm:p-4">
      <div className="mx-auto max-w-4xl rounded-2xl border border-mist bg-paper p-5 shadow-[0_24px_60px_-20px_rgba(20,26,46,.45)]">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 size-5 shrink-0 text-majorelle" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">{t("title")}</p>
            <p className="mt-1 text-sm text-ink-2">
              {t("body")}{" "}
              <Link href="/privacy" className="font-semibold text-majorelle hover:underline">{t("privacy")}</Link>
            </p>
          </div>
        </div>
        {custom && (
          <ul className="mt-4 space-y-2">
            {(
              [
                ["necessary", true, true],
                ["analytics", choice.analytics, false],
                ["marketing", choice.marketing, false],
              ] as const
            ).map(([k, on, locked]) => (
              <li key={k} className="flex items-start justify-between gap-4 rounded-xl bg-chalk px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-ink">{t(`${k}.title`)}</p>
                  <p className="text-xs text-ink-3">{t(`${k}.body`)}</p>
                </div>
                <label className="mt-0.5 inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-ink-2">
                  {locked ? t("alwaysOn") : null}
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--majorelle)]"
                    checked={on}
                    disabled={locked}
                    aria-label={t(`${k}.title`)}
                    onChange={(e) => k !== "necessary" && setChoice((c) => ({ ...c, [k]: e.target.checked }))}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => save({ analytics: false, marketing: false })} className="h-10 rounded-full border border-mist-2 px-4 text-sm font-semibold text-ink hover:border-ink-3">
            {t("refuse")}
          </button>
          {custom ? (
            <button type="button" onClick={() => save(choice)} className="h-10 rounded-full border border-mist-2 px-4 text-sm font-semibold text-ink hover:border-ink-3">
              {t("saveChoice")}
            </button>
          ) : (
            <button type="button" onClick={() => setCustom(true)} className="h-10 rounded-full border border-mist-2 px-4 text-sm font-semibold text-ink hover:border-ink-3">
              {t("customize")}
            </button>
          )}
          <button type="button" onClick={() => save({ analytics: true, marketing: true })} className={cn("h-10 rounded-full bg-majorelle px-5 text-sm font-bold text-white hover:bg-majorelle-deep dark:text-[#0f1322]")}>
            {t("acceptAll")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Lien du pied de page pour modifier son choix. */
export function ConsentLink({ className }: { className?: string }) {
  const t = useTranslations("Consent");
  return (
    <button type="button" onClick={openConsent} className={className}>
      {t("manage")}
    </button>
  );
}
