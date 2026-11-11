"use client";

import { ArrowDown, ArrowUp, Languages, Plus, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Checkbox } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { routing } from "@/i18n/routing";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { saveExtras } from "@/server/actions/admin-settings";

type Row = { id?: number; name: string; price: number | string; pricing: "per_day" | "once"; isActive: boolean; names: Record<string, string>; staffOnly?: boolean };

const LANG_NAMES: Record<string, string> = { en: "English", es: "Español", de: "Deutsch", ar: "العربية", ary: "الدارجة", ja: "日本語", zh: "中文", ko: "한국어" };

/** Suppléments proposés à la réservation, et prix du chauffeur. */
export function ExtrasForm({ initial, booking }: { initial: Row[]; booking: { driverPricePerDay: number; responseHours: number; idsAtBooking: boolean; docsBeforePickup: boolean }; locale?: string }) {
  const t = useTranslations("ExtrasAdmin");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial);
  const [b, setB] = useState({ driverPricePerDay: String(booking.driverPricePerDay), responseHours: String(booking.responseHours), idsAtBooking: booking.idsAtBooking, docsBeforePickup: booking.docsBeforePickup });
  const [pending, start] = useTransition();
  const [translating, setTranslating] = useState<number | null>(null);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) =>
    setRows((r) => {
      const n = [...r];
      const j = i + d;
      if (j < 0 || j >= n.length) return r;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Panel className="overflow-hidden">
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-chalk text-xs font-semibold text-ink-3">
              <tr>
                <th className="w-16 px-3 py-2.5" />
                <th className="px-3 py-2.5 text-start">{t("name")}</th>
                <th className="w-36 px-3 py-2.5 text-start">{t("price")}</th>
                <th className="w-40 px-3 py-2.5 text-start">{t("pricing")}</th>
                <th className="w-24 px-3 py-2.5 text-start">{t("active")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {rows.map((x, i) => (
                <tr key={x.id ?? `new-${i}`} className={cn(!x.isActive && "opacity-60")}>
                  <td className="px-2 py-2">
                    <div className="flex">
                      <button type="button" aria-label={t("up")} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded text-ink-3 hover:bg-mist hover:text-ink"><ArrowUp className="size-3.5" /></button>
                      <button type="button" aria-label={t("down")} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded text-ink-3 hover:bg-mist hover:text-ink"><ArrowDown className="size-3.5" /></button>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Input aria-label={t("name")} value={x.name} onChange={(e) => set(i, { name: e.target.value })} />
                      <Button size="icon" variant="ghost" aria-label={t("translations")} title={t("translations")} onClick={() => setTranslating(i)} className="relative shrink-0">
                        <Languages className="size-4" />
                        {Object.values(x.names).filter(Boolean).length > 0 && <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-palm" />}
                      </Button>
                    </div>
                    {x.staffOnly && <Badge tone="info" className="mt-1">{t("staffOnly")}</Badge>}
                  </td>
                  <td className="px-3 py-2">
                    <Input aria-label={t("price")} type="number" min={0} step="0.01" value={x.price} onChange={(e) => set(i, { price: e.target.value })} />
                  </td>
                  <td className="px-3 py-2">
                    <Select aria-label={t("pricing")} value={x.pricing} onChange={(e) => set(i, { pricing: e.target.value as Row["pricing"] })}>
                      <option value="per_day">{t("perDay")}</option>
                      <option value="once">{t("once")}</option>
                    </Select>
                  </td>
                  <td className="px-3 py-2">
                    <input type="checkbox" aria-label={t("active")} checked={x.isActive} onChange={(e) => set(i, { isActive: e.target.checked })} className="size-4 accent-[var(--majorelle)]" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mist p-4">
          <Button variant="outline" onClick={() => setRows((r) => [...r, { name: "", price: 0, pricing: "once", isActive: true, names: {} }])}>
            <Plus />
            {t("add")}
          </Button>
          <p className="text-xs text-ink-3">{t("neverDeleted")}</p>
        </div>
      </Panel>
      {/* Nom du supplément dans chaque langue du site (le français est le nom ci-dessus). */}
      <Dialog open={translating !== null} onOpenChange={(o) => !o && setTranslating(null)}>
        {translating !== null && (
          <DialogContent title={t("translationsTitle", { name: rows[translating].name || "…" })} description={t("translationsHint")} closeLabel={tc("close")}>
            <div className="grid gap-3 sm:grid-cols-2">
              {routing.locales.filter((l) => l !== "fr").map((l) => (
                <Field key={l} label={LANG_NAMES[l] ?? l}>
                  {(p) => (
                    <Input
                      {...p}
                      dir={l === "ar" || l === "ary" ? "rtl" : "ltr"}
                      value={rows[translating].names[l] ?? ""}
                      onChange={(e) => set(translating, { names: { ...rows[translating].names, [l]: e.target.value } })}
                    />
                  )}
                </Field>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <Button onClick={() => setTranslating(null)}>{t("translationsDone")}</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
      <div className="space-y-4">
        <Panel className="space-y-4 p-5">
          {/* Le chauffeur se règle comme un supplément (« Vous avez besoin d'un chauffeur ? ») dans la liste. */}
          <Field label={t("responseHours")} hint={t("responseHoursHint")}>
            {(p) => <Input {...p} type="number" min={1} max={72} value={b.responseHours} onChange={(e) => setB((s) => ({ ...s, responseHours: e.target.value }))} />}
          </Field>
          {/* Règles de réservation : quand demander les pièces d'identité. */}
          <div className="space-y-2 border-t border-mist pt-4">
            <p className="text-sm font-semibold text-ink">{t("rulesTitle")}</p>
            <Checkbox checked={b.idsAtBooking} onChange={(e) => setB((s) => ({ ...s, idsAtBooking: e.target.checked }))} label={t("idsAtBooking")} />
            <p className="ps-6 text-xs text-ink-3">{t("idsAtBookingHint")}</p>
            <Checkbox checked={b.docsBeforePickup} onChange={(e) => setB((s) => ({ ...s, docsBeforePickup: e.target.checked }))} label={t("docsBeforePickup")} />
            <p className="ps-6 text-xs text-ink-3">{t("docsBeforePickupHint")}</p>
          </div>
        </Panel>
        <Button
          className="w-full"
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await saveExtras(
                rows.map((x) => ({ ...x, price: Number(x.price) || 0 })),
                b,
              );
              if (!r.ok) return void toast.error(te(r.error as "unknown"));
              toast.success(tc("saved"));
              router.refresh();
            })
          }
        >
          <Save />
          {tc("save")}
        </Button>
      </div>
    </div>
  );
}
