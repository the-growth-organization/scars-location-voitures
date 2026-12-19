"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { ExportMenu } from "@/components/data-table/export-menu";
import { Input, Select } from "@/components/ui/field";
import { Badge, EmptyState, Panel } from "@/components/ui/misc";
import { Link } from "@/i18n/navigation";
import { intlLocale } from "@/i18n/config";
import { exportTable, type ExportFormat } from "@/lib/export";
import { formatDateTime, formatMoney } from "@/lib/utils";

type Row = {
  id: string;
  reference: string;
  at: string;
  amount: number;
  method: string;
  status: string;
  currency: string;
  charged: number;
  reservationId: string | null;
  reservationRef: string | null;
  car: string | null;
  plate: string | null;
  client: string | null;
  email: string | null;
};
const METHODS = ["paypal", "cmi", "payzone", "cash", "card", "transfer"] as const;
const STATUSES = ["paid", "pending", "failed", "cancelled", "refunded"] as const;
const TONE: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = { paid: "success", pending: "warning", failed: "danger", cancelled: "neutral", refunded: "info" };

export function PaymentsHistory({ rows }: { rows: Row[] }) {
  const t = useTranslations("Payment");
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!method || r.method === method) &&
        (!status || r.status === status) &&
        (!from || r.at.slice(0, 10) >= from) &&
        (!to || r.at.slice(0, 10) <= to) &&
        (!s || [r.reference, r.reservationRef, r.car, r.plate, r.client, r.email].some((x) => x?.toLowerCase().includes(s))),
    );
  }, [rows, q, method, status, from, to]);
  const paid = shown.filter((r) => r.status === "paid");
  const total = paid.reduce((a, r) => a + r.amount, 0);
  const byMethod = METHODS.map((m) => [m, paid.filter((r) => r.method === m).reduce((a, r) => a + r.amount, 0)] as const).filter(([, v]) => v > 0);
  const m = (n: number) => formatMoney(n, locale);

  async function onExport(format: ExportFormat) {
    await exportTable(
      {
        title: t("historyTitle"),
        subtitle: `${new Date().toLocaleString(intlLocale(locale))} · ${t("totalCollected")} ${m(total)}`,
        columns: [
          { key: "date", label: t("colDate") },
          { key: "reference", label: t("colReference") },
          { key: "amount", label: t("colAmount") },
          { key: "method", label: t("colMethod") },
          { key: "status", label: t("colStatus") },
          { key: "reservation", label: t("colReservation") },
          { key: "car", label: t("colCar") },
          { key: "client", label: t("colClient") },
          { key: "email", label: "Email" },
        ],
        rows: shown.map((r) => [
          formatDateTime(new Date(r.at), locale),
          r.reference,
          m(r.amount),
          t(`method.${r.method}` as "method.paypal"),
          t(`status.${r.status}` as "status.paid"),
          r.reservationRef ?? "",
          r.car ? `${r.car} (${r.plate})` : "",
          r.client ?? "",
          r.email ?? "",
        ]),
        filename: "paiements",
        rtl: locale === "ar" || locale === "ary",
      },
      format,
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Panel className="p-4">
          <p className="text-xs text-ink-3">{t("totalCollected")}</p>
          <p className="text-2xl font-extrabold text-ink tabular">{m(total)}</p>
          <p className="text-xs text-ink-3">{t("paymentsCount", { count: paid.length })}</p>
        </Panel>
        {byMethod.map(([k, v]) => (
          <Panel key={k} className="p-4">
            <p className="text-xs text-ink-3">{t(`method.${k}`)}</p>
            <p className="text-xl font-bold text-ink tabular">{m(v)}</p>
          </Panel>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Input aria-label={t("search")} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
        <Select aria-label={t("colMethod")} value={method} onChange={(e) => setMethod(e.target.value)} className="w-40">
          <option value="">{t("allMethods")}</option>
          {METHODS.map((x) => <option key={x} value={x}>{t(`method.${x}`)}</option>)}
        </Select>
        <Select aria-label={t("colStatus")} value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="">{t("allStatuses")}</option>
          {STATUSES.map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}
        </Select>
        <Input aria-label={t("from")} type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        <Input aria-label={t("to")} type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        <div className="ms-auto"><ExportMenu onExport={onExport} size="sm" /></div>
      </div>
      <Panel className="overflow-x-auto">
        {shown.length === 0 ? (
          <EmptyState title={t("noPayments")} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-chalk text-xs font-semibold text-ink-3">
              <tr>
                {["colDate", "colAmount", "colMethod", "colStatus", "colReservation", "colCar", "colClient"].map((k) => (
                  <th key={k} className="px-4 py-3 text-start">{t(k as "colDate")}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-mist">
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2">{formatDateTime(new Date(r.at), locale)}</td>
                  <td className="px-4 py-3 tabular">
                    <span className="font-semibold text-ink">{m(r.amount)}</span>
                    {r.currency !== "MAD" && <span className="block text-xs text-ink-3">{r.charged.toFixed(2)} {r.currency}</span>}
                  </td>
                  <td className="px-4 py-3">{t(`method.${r.method}` as "method.paypal")}</td>
                  <td className="px-4 py-3"><Badge tone={TONE[r.status] ?? "neutral"}>{t(`status.${r.status}` as "status.paid")}</Badge></td>
                  <td className="px-4 py-3">{r.reservationId ? <Link href={`/admin/reservations/${r.reservationId}`} className="font-mono text-majorelle hover:underline">{r.reservationRef}</Link> : "—"}</td>
                  <td className="px-4 py-3">{r.car ? <>{r.car} <span dir="ltr" className="font-mono text-xs text-ink-3">{r.plate}</span></> : "—"}</td>
                  <td className="px-4 py-3">{r.client}<span className="block text-xs text-ink-3">{r.email}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
