"use client";

import { Truck, Undo2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { setReservationSupplement } from "@/server/actions/supplements";

type Code = "delivery" | "collection";

/**
 * Avant la confirmation, l'administrateur ou le responsable de l'agence peut ajouter
 * « Déplacement de la voiture jusqu'au client » et « Récupération de la voiture chez le client », avec leur prix.
 */
export function StaffSupplements({ id, current }: { id: string; current: Partial<Record<Code, number>> }) {
  const t = useTranslations("Supplements");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Record<Code, string>>({ delivery: current.delivery != null ? String(current.delivery) : "", collection: current.collection != null ? String(current.collection) : "" });

  const save = (code: Code, price: number | null) =>
    start(async () => {
      const r = await setReservationSupplement(id, { code, price });
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      toast.success(t(price === null ? "removed" : "saved"));
      if (price === null) setDraft((d) => ({ ...d, [code]: "" }));
      router.refresh();
    });

  return (
    <div className="mt-5 rounded-xl border border-dashed border-mist-2 p-4">
      <p className="text-xs font-semibold text-ink-3">{t("title")}</p>
      <p className="mb-3 text-xs text-ink-3">{t("hint")}</p>
      <div className="space-y-2.5">
        {(["delivery", "collection"] as const).map((code) => {
          const Icon = code === "delivery" ? Truck : Undo2;
          const has = current[code] != null;
          const value = draft[code];
          const valid = /^\d+(\.\d{1,2})?$/.test(value);
          return (
            <div key={code} className="flex flex-wrap items-center gap-2">
              <span className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-sm text-ink-2"><Icon className="size-4 shrink-0 text-majorelle" />{t(code)}</span>
              <Input aria-label={t("price")} inputMode="decimal" dir="ltr" placeholder="MAD" className="h-9 w-24" value={value} onChange={(e) => setDraft((d) => ({ ...d, [code]: e.target.value.replace(",", ".").replace(/[^\d.]/g, "") }))} />
              <Button size="sm" variant={has ? "outline" : "primary"} disabled={!valid || pending || (has && Number(value) === current[code])} onClick={() => save(code, Number(value))}>
                {has ? t("update") : t("add")}
              </Button>
              {has && (
                <Button size="icon" variant="ghost" aria-label={t("remove")} title={t("remove")} disabled={pending} onClick={() => save(code, null)}>
                  <X className="size-4" />
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
