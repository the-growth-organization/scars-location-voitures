"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { Link, useRouter } from "@/i18n/navigation";
import { updateAutoMessages } from "@/server/actions/campaign-settings";
import type { AutoEvent, AutoMessagesSettings } from "@/server/app-settings";

const EVENTS: AutoEvent[] = ["received", "confirmed", "rejected", "cancelled", "contract_signed", "extension", "payment", "pickup_reminder", "return_reminder"];

/** Campagne → Messages automatiques : SMS et WhatsApp par événement, rappels programmés. */
export function AutoMessagesForm({ initial, ready, emailKinds }: { initial: AutoMessagesSettings; ready: { sms: boolean; whatsapp: boolean }; emailKinds: Record<AutoEvent, boolean> }) {
  const t = useTranslations("AutoMessages");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const setCh = (e: AutoEvent, ch: "sms" | "whatsapp", on: boolean) => setV((s) => ({ ...s, events: { ...s.events, [e]: { ...s.events[e], [ch]: on } } }));
  return (
    <div className="space-y-6">
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-chalk text-xs font-semibold text-ink-3">
            <tr>
              <th className="px-4 py-3 text-start">{t("event")}</th>
              <th className="px-4 py-3 text-center">Email</th>
              <th className="px-4 py-3 text-center">WhatsApp {!ready.whatsapp && <Badge tone="warning">{t("notConfigured")}</Badge>}</th>
              <th className="px-4 py-3 text-center">SMS {!ready.sms && <Badge tone="warning">{t("notConfigured")}</Badge>}</th>
            </tr>
          </thead>
          <tbody>
            {EVENTS.map((e) => (
              <tr key={e} className="border-t border-mist">
                <td className="px-4 py-3">
                  <p className="font-semibold text-ink">{t(`ev.${e}`)}</p>
                  <p className="text-xs text-ink-3">{t(`evHint.${e}`)}</p>
                </td>
                <td className="px-4 py-3 text-center">
                  <Link href="/admin/administration" className="text-xs font-semibold text-majorelle hover:underline">{emailKinds[e] ? t("emailOn") : t("emailOff")}</Link>
                </td>
                {(["whatsapp", "sms"] as const).map((ch) => (
                  <td key={ch} className="px-4 py-3 text-center">
                    <input type="checkbox" aria-label={`${t(`ev.${e}`)} · ${ch}`} className="size-4 accent-majorelle" checked={v.events[e][ch]} onChange={(x) => setCh(e, ch, x.target.checked)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel className="space-y-4 p-6">
        <Checkbox checked={v.phoneAlsoWithEmail} onChange={(e) => setV((s) => ({ ...s, phoneAlsoWithEmail: e.target.checked }))} label={t("phoneAlsoWithEmail")} />
        <p className="text-sm text-ink-3">{t("phoneAlsoWithEmailHint")}</p>
      </Panel>
      <Panel className="space-y-5 p-6">
        <h2 className="font-bold text-ink">{t("remindersTitle")}</h2>
        <p className="text-sm text-ink-3">{t("remindersHint")}</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-3">
            <Checkbox checked={v.pickupReminder} onChange={(e) => setV((s) => ({ ...s, pickupReminder: e.target.checked }))} label={t("pickupReminder")} />
            <Field label={t("hoursBefore")}>{(f) => <Input {...f} type="number" min={1} max={168} value={v.pickupReminderHours} onChange={(e) => setV((s) => ({ ...s, pickupReminderHours: Number(e.target.value) }))} className="w-28" />}</Field>
          </div>
          <div className="space-y-3">
            <Checkbox checked={v.returnReminder} onChange={(e) => setV((s) => ({ ...s, returnReminder: e.target.checked }))} label={t("returnReminder")} />
            <Field label={t("hoursBefore")}>{(f) => <Input {...f} type="number" min={1} max={168} value={v.returnReminderHours} onChange={(e) => setV((s) => ({ ...s, returnReminderHours: Number(e.target.value) }))} className="w-28" />}</Field>
          </div>
        </div>
      </Panel>
      <div className="flex justify-end">
        <Button
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await updateAutoMessages(v);
              if (!r.ok) {
                toast.error(te(r.error as "unknown"));
                return;
              }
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
