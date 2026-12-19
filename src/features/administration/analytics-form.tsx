"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { updateAnalyticsSettings } from "@/server/actions/analytics";

/** SEO → Google Tag Manager (Consent Mode v2, chargé seulement après le bandeau de cookies). */
export function AnalyticsForm({ initial, envId }: { initial: string; envId: string }) {
  const t = useTranslations("Consent");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const [gtmId, setGtmId] = useState(initial);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <Panel className="mt-6 p-6">
      <h2 className="font-bold text-ink">{t("gtmTitle")}</h2>
      <p className="mt-1 text-sm text-ink-3">{t("gtmHint")}</p>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(undefined);
          start(async () => {
            const r = await updateAnalyticsSettings({ gtmId });
            if (!r.ok) {
              setError(t("gtmInvalid"));
              toast.error(te(r.error as "unknown"));
              return;
            }
            toast.success(tc("saved"));
          });
        }}
      >
        <Field label={t("gtmId")} error={error} hint={!gtmId && envId ? t("gtmEnv", { id: envId }) : undefined} className="min-w-64 flex-1">
          {(p) => <Input {...p} dir="ltr" placeholder="GTM-XXXXXXX" value={gtmId} onChange={(e) => setGtmId(e.target.value.toUpperCase())} />}
        </Field>
        <Button type="submit" loading={pending}><Save />{tc("save")}</Button>
      </form>
    </Panel>
  );
}
