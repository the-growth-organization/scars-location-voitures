"use client";

import { AlertTriangle, CheckCircle2, Mail, MessageCircle, Smartphone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Badge, Panel } from "@/components/ui/misc";
import { cn, formatDateTime } from "@/lib/utils";

export type EmailLogRow = { id: string; kind: string; to: string; subject: string; status: string; error: string | null; at: string };
export type PhoneLogRow = { id: string; channel: "sms" | "whatsapp"; kind: string; to: string; body: string; status: string; error: string | null; at: string };
type PhoneSetup = { account: boolean; sms: boolean; whatsapp: boolean; whatsappTemplate: boolean };

const tone = (s: string) => (s === "sent" ? "success" : s === "failed" ? "danger" : "neutral");

/**
 * Journal des envois : tous les emails (automatiques, communications, campagnes) et les SMS / WhatsApp
 * envoyés automatiquement par Twilio, avec l'erreur quand un envoi échoue.
 */
export function SendLogs({ emails, phones, phoneSetup }: { emails: EmailLogRow[]; phones: PhoneLogRow[]; phoneSetup: PhoneSetup }) {
  const t = useTranslations("EmailSettings");
  const locale = useLocale();
  const [tab, setTab] = useState<"email" | "phone">("email");
  const kindLabel = (k: string) => (t.has(`kind.${k}.label` as "kind.test.label") ? t(`kind.${k}.label` as "kind.test.label") : k);
  const status = (s: string) => (t.has(`status.${s}` as "status.sent") ? t(`status.${s}` as "status.sent") : s);

  const emailCols = useMemo<Column<EmailLogRow>[]>(
    () => [
      { id: "at", header: t("colDate"), text: (l) => formatDateTime(l.at, locale), sortValue: (l) => l.at, minWidth: 150 },
      {
        id: "kind",
        header: t("colKind"),
        text: (l) => `${kindLabel(l.kind)} ${l.subject}`,
        filter: { type: "text" },
        minWidth: 240,
        cell: (l) => (
          <span className="block max-w-sm">
            <span className="block font-medium text-ink">{kindLabel(l.kind)}</span>
            <span className="block truncate text-xs text-ink-3">{l.subject}</span>
          </span>
        ),
      },
      { id: "to", header: t("colTo"), text: (l) => l.to, filter: { type: "text" }, cell: (l) => <span dir="ltr">{l.to}</span> },
      {
        id: "status",
        header: t("colStatus"),
        text: (l) => status(l.status),
        filter: { type: "text" },
        cell: (l) => (
          <span>
            <Badge tone={tone(l.status)} dot>{status(l.status)}</Badge>
            {l.error && <span className="mt-1 block max-w-xs text-xs break-words text-danger">{l.error}</span>}
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, locale],
  );
  const phoneCols = useMemo<Column<PhoneLogRow>[]>(
    () => [
      { id: "at", header: t("colDate"), text: (l) => formatDateTime(l.at, locale), sortValue: (l) => l.at, minWidth: 150 },
      {
        id: "channel",
        header: t("colChannel"),
        text: (l) => (l.channel === "sms" ? "SMS" : "WhatsApp"),
        filter: { type: "text" },
        cell: (l) => (
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            {l.channel === "sms" ? <Smartphone className="size-4 text-ink-3" /> : <MessageCircle className="size-4 text-palm" />}
            {l.channel === "sms" ? "SMS" : "WhatsApp"}
          </span>
        ),
      },
      { id: "to", header: t("colTo"), text: (l) => l.to, filter: { type: "text" }, cell: (l) => <span dir="ltr">{l.to}</span> },
      {
        id: "body",
        header: t("colMessage"),
        text: (l) => l.body,
        filter: { type: "text" },
        minWidth: 280,
        cell: (l) => <span className="line-clamp-3 block max-w-md text-xs whitespace-pre-line text-ink-2">{l.body}</span>,
      },
      {
        id: "status",
        header: t("colStatus"),
        text: (l) => status(l.status),
        filter: { type: "text" },
        cell: (l) => (
          <span>
            <Badge tone={tone(l.status)} dot>{status(l.status)}</Badge>
            {l.error && <span className="mt-1 block max-w-xs text-xs break-words text-danger">{l.error}</span>}
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, locale],
  );

  const ok = (on: boolean, label: string) => (
    <li className={cn("flex items-center gap-2", on ? "text-palm" : "text-ink-3")}>
      {on ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4 text-saffron-ink" />}
      {label}
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl border border-mist bg-paper p-1 text-sm font-semibold" role="tablist">
        {(["email", "phone"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5", tab === k ? "bg-majorelle-soft text-majorelle" : "text-ink-3 hover:text-ink")}>
            {k === "email" ? <Mail className="size-4" /> : <Smartphone className="size-4" />}
            {t(k === "email" ? "logEmails" : "logPhones", { count: k === "email" ? emails.length : phones.length })}
          </button>
        ))}
      </div>
      {tab === "email" ? (
        <DataTable tableKey="send-logs-email" columns={emailCols} data={emails} initialPrefs={null} exportTitle={t("logTitle")} exportFilename="journal-emails" />
      ) : (
        <>
          <Panel className="p-5">
            <h2 className="font-bold text-ink">{t("phoneSetupTitle")}</h2>
            <p className="mt-0.5 text-sm text-ink-3">{t("phoneSetupHint")}</p>
            <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
              {ok(phoneSetup.account, t("phoneAccount"))}
              {ok(phoneSetup.sms, t("phoneSms"))}
              {ok(phoneSetup.whatsapp, t("phoneWhatsapp"))}
              {ok(phoneSetup.whatsappTemplate, t("phoneTemplate"))}
            </ul>
          </Panel>
          <DataTable tableKey="send-logs-phone" columns={phoneCols} data={phones} initialPrefs={null} exportTitle={t("logTitle")} exportFilename="journal-sms-whatsapp" />
        </>
      )}
    </div>
  );
}
