"use client";

import { Building2, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, EmptyState, Panel } from "@/components/ui/misc";
import { MultiSelect } from "@/components/ui/multi-select";
import { useRouter } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/utils";
import { sendPhoneCampaign } from "@/server/actions/phone-campaigns";

type Row = { id: string; firstName: string; name: string; phone: string | null; whatsapp: string | null; city: string | null; days: number };
type Camp = { id: number; channel: string; message: string; recipientCount: number; sentCount: number; failedCount: number; createdAt: string };
const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const MAX = 300;

/** Campagne → SMS et WhatsApp : envoi groupé avec filtres (villes, jours loués, recherche) et historique. */
export function PhoneCampaign({ rows, history, ready }: { rows: Row[]; history: Camp[]; ready: { sms: boolean; whatsapp: boolean } }) {
  const t = useTranslations("PhoneCampaign");
  const tm = useTranslations("Managers");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [channel, setChannel] = useState<"whatsapp" | "sms">(ready.whatsapp || !ready.sms ? "whatsapp" : "sms");
  const [cities, setCities] = useState<string[]>([]);
  const [minDays, setMinDays] = useState("");
  const [maxDays, setMaxDays] = useState("");
  const [q, setQ] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const noCity = t("noCity");

  const cityOptions = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.city?.trim() || noCity, (m.get(r.city?.trim() || noCity) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([value, count]) => ({ value, label: value, count }));
  }, [rows, noCity]);
  const recipients = useMemo(() => {
    const lo = minDays === "" ? null : Number(minDays);
    const hi = maxDays === "" ? null : Number(maxDays);
    const n = norm(q.trim());
    return rows.filter(
      (r) =>
        (channel === "whatsapp" ? Boolean(r.whatsapp || r.phone) : Boolean(r.phone || r.whatsapp)) &&
        (!cities.length || cities.includes(r.city?.trim() || noCity)) &&
        (lo === null || r.days >= lo) &&
        (hi === null || r.days <= hi) &&
        (!n || norm(`${r.name} ${r.phone ?? ""} ${r.whatsapp ?? ""} ${r.city ?? ""}`).includes(n)),
    );
  }, [rows, channel, cities, minDays, maxDays, q, noCity]);
  const configured = channel === "sms" ? ready.sms : ready.whatsapp;

  const send = () => {
    if (!window.confirm(t("confirm", { count: recipients.length }))) return;
    start(async () => {
      const r = await sendPhoneCampaign({ channel, message, ids: recipients.map((x) => x.id), filters: { cities, minDays: minDays || null, maxDays: maxDays || null, search: q || null } });
      if (!r.ok) {
        toast.error(r.error === "phone_campaign_recipients" ? t("tooMany", { max: MAX }) : te(r.error as "unknown"));
        return;
      }
      toast.success(t("done", { sent: r.data!.sent, failed: r.data!.failed }));
      setMessage("");
      router.refresh();
    });
  };

  return (
    <div className="space-y-8">
      <Panel className="space-y-5 p-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t("channel")}>
            {(f) => (
              <Select {...f} value={channel} onChange={(e) => setChannel(e.target.value as "whatsapp" | "sms")}>
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS</option>
              </Select>
            )}
          </Field>
          <div className="sm:col-span-2 lg:col-span-1">
            <MultiSelect label={t("cities")} icon={<Building2 />} options={cityOptions} value={cities} onChange={setCities} searchPlaceholder={tm("searchCity")} allLabel={tm("allCities")} clearLabel={tm("clearChoice")} emptyLabel={tm("noOption")} />
          </div>
          <div className="flex gap-2">
            <Field label={t("minDays")}>{(f) => <Input {...f} type="number" min={0} value={minDays} onChange={(e) => setMinDays(e.target.value)} />}</Field>
            <Field label={t("maxDays")}>{(f) => <Input {...f} type="number" min={0} value={maxDays} onChange={(e) => setMaxDays(e.target.value)} />}</Field>
          </div>
          <Field label={t("search")}>{(f) => <Input {...f} value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
        </div>
        <Field label={t("message")} hint={t("messageHint")}>
          {(f) => <Textarea {...f} rows={5} maxLength={1200} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("placeholder")} />}
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={recipients.length > MAX ? "danger" : "info"}>{t("recipients", { count: recipients.length })}</Badge>
          {!configured && <Badge tone="warning">{t("notConfigured")}</Badge>}
          {channel === "whatsapp" && <span className="text-xs text-ink-3">{t("whatsappNote")}</span>}
          <Button className="ms-auto" loading={pending} disabled={!configured || !message.trim() || !recipients.length || recipients.length > MAX} onClick={send}>
            <Send />
            {t("send")}
          </Button>
        </div>
      </Panel>
      <div>
        <h2 className="mb-3 text-lg font-bold text-ink">{t("historyTitle")}</h2>
        {history.length === 0 ? (
          <Panel><EmptyState title={t("noHistory")} /></Panel>
        ) : (
          <Panel className="divide-y divide-mist">
            {history.map((c) => (
              <div key={c.id} className="flex flex-wrap items-start gap-3 px-5 py-4 text-sm">
                <Badge tone={c.channel === "whatsapp" ? "success" : "info"}>{c.channel === "whatsapp" ? "WhatsApp" : "SMS"}</Badge>
                <p className="min-w-0 flex-1 whitespace-pre-line text-ink-2">{c.message}</p>
                <span className="text-xs text-ink-3 tabular">{t("stats", { total: c.recipientCount, sent: c.sentCount, failed: c.failedCount })}</span>
                <span className="w-36 text-end text-xs text-ink-3">{formatDateTime(new Date(c.createdAt), locale)}</span>
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  );
}
