"use client";

import { WhatsAppIcon } from "@/components/whatsapp-icon";

/**
 * Bouton WhatsApp flottant du site public (en bas, côté début de ligne : la discussion client est à l'autre bout).
 * Le message est rempli au clic avec le titre et l'adresse de la page affichée.
 */
export function WhatsAppFloat({ number, label, template }: { number: string; label: string; /** « … {title} … {url} » */ template: string }) {
  function open(ev: React.MouseEvent<HTMLAnchorElement>) {
    const title = document.title.split("|")[0].trim();
    const text = template.replace("{title}", title).replace("{url}", window.location.href);
    ev.currentTarget.href = `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  }
  return (
    <a
      href={`https://wa.me/${number}`}
      onClick={open}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className="no-print fixed start-4 bottom-4 z-40 grid size-14 place-items-center rounded-full bg-[#25d366] text-white shadow-lg ring-4 ring-white/70 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 dark:ring-black/30"
    >
      <WhatsAppIcon className="size-7" />
    </a>
  );
}
