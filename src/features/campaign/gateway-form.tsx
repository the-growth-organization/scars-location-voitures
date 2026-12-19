"use client";

import { Save, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { testPhoneGateway, updatePhoneGateway } from "@/server/actions/campaign-settings";

type Initial = { accountSid: string; hasToken: boolean; smsFrom: string; messagingServiceSid: string; whatsappFrom: string; waContentSid: string; ready: { sms: boolean; whatsapp: boolean }; statusUrl: string };

/** Campagne → Passerelles SMS et WhatsApp (Twilio). */
export function GatewayForm({ initial }: { initial: Initial }) {
  const t = useTranslations("Gateway");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [v, setV] = useState({ accountSid: initial.accountSid, authToken: "", smsFrom: initial.smsFrom, messagingServiceSid: initial.messagingServiceSid, whatsappFrom: initial.whatsappFrom, waContentSid: initial.waContentSid });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [testTo, setTestTo] = useState("");
  const [testCh, setTestCh] = useState<"sms" | "whatsapp">("whatsapp");
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v, x: string) => setV((s) => ({ ...s, [k]: x }));
  const err = (k: string) => (errors[k] ? te(errors[k] as "required") : undefined);
  const field = (k: keyof typeof v, ph: string, type = "text") => (
    <Field label={t(k)} hint={t(`${k}Hint`)} error={err(k)}>
      {(f) => <Input {...f} dir="ltr" type={type} autoComplete="off" placeholder={ph} value={v[k]} onChange={(e) => set(k, e.target.value)} />}
    </Field>
  );
  return (
    <div className="space-y-6">
      <Panel className="space-y-5 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-ink">Twilio</h2>
          <Badge tone={initial.ready.sms ? "success" : "neutral"}>SMS {initial.ready.sms ? t("ready") : t("notReady")}</Badge>
          <Badge tone={initial.ready.whatsapp ? "success" : "neutral"}>WhatsApp {initial.ready.whatsapp ? t("ready") : t("notReady")}</Badge>
        </div>
        <p className="text-sm text-ink-3">{t("intro")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("accountSid", "AC…")}
          <Field label={t("authToken")} hint={initial.hasToken ? t("tokenSaved") : t("authTokenHint")} error={err("authToken")}>
            {(f) => <Input {...f} dir="ltr" type="password" autoComplete="new-password" value={v.authToken} onChange={(e) => set("authToken", e.target.value)} />}
          </Field>
          {field("smsFrom", "+1…")}
          {field("messagingServiceSid", "MG…")}
          {field("whatsappFrom", "+212…")}
          {field("waContentSid", "HX…")}
        </div>
        <p className="text-xs text-ink-3">{t("statusUrl", { url: initial.statusUrl })}</p>
        <div className="flex justify-end">
          <Button
            loading={pending}
            onClick={() =>
              start(async () => {
                setErrors({});
                const r = await updatePhoneGateway(v);
                if (!r.ok) {
                  if (r.fieldErrors) setErrors(r.fieldErrors);
                  toast.error(te(r.error as "unknown"));
                  return;
                }
                toast.success(tc("saved"));
                setV((s) => ({ ...s, authToken: "" }));
                router.refresh();
              })
            }
          >
            <Save />
            {tc("save")}
          </Button>
        </div>
      </Panel>
      <Panel className="space-y-3 p-6">
        <h2 className="font-bold text-ink">{t("testTitle")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <Select aria-label={t("channel")} value={testCh} onChange={(e) => setTestCh(e.target.value as "sms" | "whatsapp")} className="w-36">
            <option value="whatsapp">WhatsApp</option>
            <option value="sms">SMS</option>
          </Select>
          <Input aria-label={t("testTo")} dir="ltr" placeholder="+212 6…" value={testTo} onChange={(e) => setTestTo(e.target.value)} className="w-56" />
          <Button
            variant="outline"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await testPhoneGateway(testCh, testTo);
                if (!r.ok) {
                  toast.error(te(r.error as "unknown"));
                  return;
                }
                toast.success(t("testSent"));
              })
            }
          >
            <Send />
            {t("testSend")}
          </Button>
        </div>
      </Panel>
    </div>
  );
}
