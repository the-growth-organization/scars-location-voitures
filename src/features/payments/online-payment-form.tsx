"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { updateOnlinePaymentSettings } from "@/server/actions/payments";

type Initial = { enabled: boolean; depositPercent: number; eurRate: number; live: boolean; hasClientId: boolean; hasSecret: boolean; envKeys: boolean; returnUrl: string };

/** Administration → Paiement → Paiement en ligne (PayPal). Les clés ne sont jamais réaffichées. */
export function OnlinePaymentForm({ initial }: { initial: Initial }) {
  const t = useTranslations("Payment");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [v, setV] = useState({ enabled: initial.enabled, depositPercent: String(initial.depositPercent), eurRate: String(initial.eurRate), live: initial.live, clientId: "", secret: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const err = (k: string) => (errors[k] ? te(errors[k] as "required") : undefined);
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((s) => ({ ...s, [k]: x }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setErrors({});
        start(async () => {
          const r = await updateOnlinePaymentSettings({ ...v, depositPercent: v.depositPercent, eurRate: v.eurRate.replace(",", ".") });
          if (!r.ok) {
            if (r.fieldErrors) setErrors(r.fieldErrors as Record<string, string>);
            toast.error(te(r.error as "unknown"));
            return;
          }
          toast.success(tc("saved"));
          setV((s) => ({ ...s, clientId: "", secret: "" }));
          router.refresh();
        });
      }}
      className="space-y-6"
    >
      <Panel className="space-y-5 p-6">
        <Checkbox checked={v.enabled} onChange={(e) => set("enabled", e.target.checked)} label={<span className="font-semibold text-ink">{t("enable")}</span>} />
        <p className="text-sm text-ink-3">{t("enableHint")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("depositPercentLabel")} hint={t("depositPercentHint")} error={err("depositPercent")}>
            {(p) => <Input {...p} type="number" min={1} max={100} value={v.depositPercent} onChange={(e) => set("depositPercent", e.target.value)} />}
          </Field>
          <Field label={t("eurRateLabel")} hint={t("eurRateHint")} error={err("eurRate")}>
            {(p) => <Input {...p} dir="ltr" inputMode="decimal" value={v.eurRate} onChange={(e) => set("eurRate", e.target.value)} />}
          </Field>
        </div>
      </Panel>
      <Panel className="space-y-5 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-ink">PayPal</h2>
          <Badge tone={v.live ? "success" : "warning"}>{v.live ? t("live") : t("sandbox")}</Badge>
          {initial.envKeys && <Badge tone="info">{t("envKeys")}</Badge>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("clientId")} hint={initial.hasClientId ? t("keySaved") : t("keyEmpty")} error={err("clientId")}>
            {(p) => <Input {...p} dir="ltr" autoComplete="off" value={v.clientId} onChange={(e) => set("clientId", e.target.value)} />}
          </Field>
          <Field label={t("secret")} hint={initial.hasSecret ? t("keySaved") : t("keyEmpty")} error={err("secret")}>
            {(p) => <Input {...p} dir="ltr" type="password" autoComplete="new-password" value={v.secret} onChange={(e) => set("secret", e.target.value)} />}
          </Field>
        </div>
        <Checkbox checked={v.live} onChange={(e) => set("live", e.target.checked)} label={t("liveLabel")} />
        <p className="text-xs text-ink-3">{t("returnUrlHint", { url: initial.returnUrl })}</p>
      </Panel>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}><Save />{tc("save")}</Button>
      </div>
    </form>
  );
}
