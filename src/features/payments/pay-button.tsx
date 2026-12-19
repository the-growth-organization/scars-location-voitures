"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startOnlinePayment } from "@/server/actions/payments";

/** Bouton « Payer avec PayPal » : crée la commande côté serveur puis ouvre PayPal. */
export function PayButton({ kind, id, token, label }: { kind: "car" | "service"; id: string; token: string; label: string }) {
  const t = useTranslations("Payment");
  const [pending, start] = useTransition();
  return (
    <Button
      size="lg"
      loading={pending}
      className="w-full"
      onClick={() =>
        start(async () => {
          const r = await startOnlinePayment(kind, id, token);
          if (!r.ok) {
            const known = ["forbidden", "not_found", "payment_disabled", "payment_closed", "payment_nothing_due", "payment_provider"];
            toast.error(t(`errors.${known.includes(r.error) ? r.error : "unknown"}` as "errors.unknown"));
            return;
          }
          window.location.assign(r.data!.url);
        })
      }
    >
      {label}
    </Button>
  );
}
