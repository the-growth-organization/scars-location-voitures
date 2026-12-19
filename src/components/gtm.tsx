import Script from "next/script";
import { consentModeState, type Consent } from "@/lib/consent";

/**
 * Google Tag Manager avec Consent Mode v2 : tout est refusé par défaut, puis mis à jour selon le choix
 * du visiteur (déjà enregistré, ou fait dans le bandeau). gtm.js est chargé en lazyOnload.
 */
export function Gtm({ id, consent }: { id: string; consent: Consent | null }) {
  if (!id) return null;
  const init = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;
gtag('consent','default',${JSON.stringify({ ...consentModeState(null), functionality_storage: "granted", security_storage: "granted", wait_for_update: 500 })});
${consent ? `gtag('consent','update',${JSON.stringify(consentModeState(consent))});` : ""}
dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});`;
  return (
    <>
      <script id="gtm-consent" dangerouslySetInnerHTML={{ __html: init }} />
      <Script id="gtm" src={`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`} strategy="lazyOnload" />
    </>
  );
}
