import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { cn } from "@/lib/utils";

/** Bouton WhatsApp avec message prérempli (format wa.me : numéro international sans +). */
export function WhatsAppLink({ number, text, label, className, compact = false }: { number: string; text: string; label: string; className?: string; compact?: boolean }) {
  if (!number) return null;
  return (
    <a
      href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={cn(
        "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#25d366] font-bold text-white transition hover:brightness-105",
        compact ? "size-8" : "px-4 py-2 text-sm",
        className,
      )}
    >
      <WhatsAppIcon className={compact ? "size-4" : "size-4"} />
      {!compact && label}
    </a>
  );
}
