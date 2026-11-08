"use client";

import { AlertTriangle, CheckCircle2, Lock, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { EMAIL_GROUPS, EMAIL_KINDS } from "@/lib/email-kinds";
import { cn, formatDateTime } from "@/lib/utils";
import { saveEmailSwitches, sendEmailTest } from "@/server/actions/admin-settings";

export type EmailLogRow = { id: number; kind: string; to: string; subject: string; status: string; error: string | null; at: string };

/**
 * Administration → Emails : chaque email automatique s'active ou se désactive, un email de test vérifie
 * la configuration d'envoi, et le journal montre ce qui est parti (ou pourquoi rien n'est parti).
 */
export function EmailSettings({ disabled, setup, logs, adminEmail }: { disabled: string[]; setup: { hasKey: boolean; from: string; testSender: boolean }; logs: EmailLogRow[]; adminEmail: string }) {
  const t = useTranslations("EmailSettings");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [off, setOff] = useState<string[]>(disabled);
  const [to, setTo] = useState(adminEmail);
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  const dirty = off.slice().sort().join() !== disabled.slice().sort().join();

  const toggle = (k: string) => setOff((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]));

  return (
    <div className="space-y-6">
      {/* Configuration d'envoi */}
      <Panel className="p-6">
        <h2 className="font-bold text-ink">{t("setupTitle")}</h2>
        {!setup.hasKey ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{t("noKey")}</p>
        ) : setup.testSender ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-saffron/15 px-4 py-3 text-sm font-medium text-saffron-ink"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{t("testSender", { from: setup.from })}</p>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-sm font-medium text-palm"><CheckCircle2 className="size-4" />{t("ready", { from: setup.from })}</p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Input aria-label={t("testTo")} type="email" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} className="max-w-xs" />
          <Button
            variant="outline"
            loading={testing}
            onClick={() =>
              startTest(async () => {
                const r = await sendEmailTest(to);
                if (!r.ok) return void toast.error(te(r.error as "unknown"));
                const d = r.data!;
                if (d.status === "sent") toast.success(t("testSent", { to }));
                else if (d.status === "skipped") toast.error(t("testSkipped"));
                else toast.error(t("testFailed", { error: d.error ?? "" }));
                router.refresh();
              })
            }
          >
            <Send />
            {t("sendTest")}
          </Button>
        </div>
      </Panel>

      {/* Interrupteurs par type d'email */}
      <Panel className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-ink">{t("switchesTitle")}</h2>
            <p className="text-sm text-ink-3">{t("switchesHint")}</p>
          </div>
          <Button
            disabled={!dirty}
            loading={saving}
            onClick={() =>
              startSave(async () => {
                const r = await saveEmailSwitches(off);
                if (!r.ok) return void toast.error(te(r.error as "unknown"));
                toast.success(t("saved"));
                router.refresh();
              })
            }
          >
            {t("save")}
          </Button>
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {EMAIL_GROUPS.map((g) => (
            <fieldset key={g} className="rounded-xl border border-mist p-4">
              <legend className="px-1 text-xs font-bold tracking-wide text-ink-3 uppercase">{t(`group.${g}`)}</legend>
              <ul className="space-y-1">
                {EMAIL_KINDS.filter((k) => k.group === g).map((k) => {
                  const locked = g === "always";
                  const on = locked || !off.includes(k.key);
                  return (
                    <li key={k.key}>
                      <label className={cn("flex items-start gap-3 rounded-lg px-2 py-2", !locked && "cursor-pointer hover:bg-chalk")}>
                        <input type="checkbox" className="mt-1 size-4 accent-majorelle" checked={on} disabled={locked} onChange={() => toggle(k.key)} />
                        <span className="flex-1">
                          <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                            {t(`kind.${k.key}.label`)}
                            {locked && <Lock className="size-3 text-ink-3" />}
                          </span>
                          <span className="block text-xs text-ink-3">{t(`kind.${k.key}.to`)}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}
        </div>
      </Panel>

      {/* Journal */}
      <Panel className="p-6">
        <h2 className="font-bold text-ink">{t("logTitle")}</h2>
        <p className="mb-4 text-sm text-ink-3">{t("logHint")}</p>
        {logs.length === 0 ? (
          <p className="text-sm text-ink-3">{t("logEmpty")}</p>
        ) : (
          <div className="scroll-thin max-h-[28rem] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-paper text-start text-xs text-ink-3">
                <tr>
                  <th className="py-2 pe-3 text-start font-semibold">{t("colDate")}</th>
                  <th className="py-2 pe-3 text-start font-semibold">{t("colKind")}</th>
                  <th className="py-2 pe-3 text-start font-semibold">{t("colTo")}</th>
                  <th className="py-2 pe-3 text-start font-semibold">{t("colStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t border-mist align-top">
                    <td className="py-2 pe-3 whitespace-nowrap text-ink-3 tabular">{formatDateTime(l.at, locale)}</td>
                    <td className="py-2 pe-3">
                      <span className="block font-medium text-ink">{t.has(`kind.${l.kind}.label` as "kind.test.label") ? t(`kind.${l.kind}.label` as "kind.test.label") : l.kind}</span>
                      <span className="block max-w-xs truncate text-xs text-ink-3">{l.subject}</span>
                    </td>
                    <td className="py-2 pe-3 text-ink-2" dir="ltr">{l.to}</td>
                    <td className="py-2 pe-3">
                      <Badge tone={l.status === "sent" ? "success" : l.status === "failed" ? "danger" : "neutral"} dot>{t(`status.${l.status}` as "status.sent")}</Badge>
                      {l.error && <span className="mt-1 block max-w-xs text-xs break-words text-danger">{l.error}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
