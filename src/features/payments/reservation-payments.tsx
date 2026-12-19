"use client";

import { Copy, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { formatDateTime, formatMoney } from "@/lib/utils";
import { recordManualPayment, reservationPayLink } from "@/server/actions/payments";

export type PaymentRow = { id: string; reference: string; method: string; status: string; amountMad: number; currency: string; chargedAmount: number; paidAt: string | null; createdAt: string; failureReason: string | null };
const TONE: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = { paid: "success", pending: "warning", failed: "danger", cancelled: "neutral", refunded: "info" };

/** Fiche réservation (équipe) : paiements, reste à payer, lien de paiement, encaissement à l'agence. */
export function ReservationPayments({ reservationId, rows, total, paid }: { reservationId: string; rows: PaymentRow[]; total: number; paid: number }) {
  const t = useTranslations("Payment");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const [method, setMethod] = useState<"cash" | "card" | "transfer">("cash");
  const [amount, setAmount] = useState("");
  const m = (n: number) => formatMoney(n, locale);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-ink">{t("paymentsTitle")}</h2>
        <Button
          size="sm"
          variant="outline"
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await reservationPayLink(reservationId);
              if (!r.ok) {
                toast.error(te(r.error as "unknown"));
                return;
              }
              await navigator.clipboard.writeText(r.data!.url).catch(() => {});
              toast.success(t("linkCopied"));
            })
          }
        >
          <Copy />
          {t("copyLink")}
        </Button>
      </div>
      <dl className="mb-4 grid grid-cols-2 gap-2 text-sm tabular">
        <div className="rounded-xl bg-chalk px-3 py-2"><dt className="text-xs text-ink-3">{t("collected")}</dt><dd className="font-bold text-palm">{m(paid)}</dd></div>
        <div className="rounded-xl bg-chalk px-3 py-2"><dt className="text-xs text-ink-3">{t("balance")}</dt><dd className="font-bold text-ink">{m(Math.max(0, total - paid))}</dd></div>
      </dl>
      {rows.length ? (
        <ul className="space-y-2 text-sm">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-mist px-3 py-2">
              <span className="font-semibold text-ink tabular">{m(p.amountMad)}</span>
              {p.currency !== "MAD" && <span className="text-xs text-ink-3 tabular">({p.chargedAmount.toFixed(2)} {p.currency})</span>}
              <span className="text-ink-2">{t(`method.${p.method}` as "method.paypal")}</span>
              <Badge tone={TONE[p.status] ?? "neutral"}>{t(`status.${p.status}` as "status.paid")}</Badge>
              <span className="ms-auto text-xs text-ink-3">{formatDateTime(new Date(p.paidAt ?? p.createdAt), locale)}</span>
              {p.failureReason && <span className="w-full text-xs text-ink-3">{p.failureReason}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-3">{t("noPayments")}</p>
      )}
      {adding ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await recordManualPayment(reservationId, { method, amount: Number(amount.replace(",", ".")) });
              if (!r.ok) {
                toast.error(te(r.error as "unknown"));
                return;
              }
              toast.success(t("recorded"));
              setAdding(false);
              setAmount("");
              router.refresh();
            });
          }}
        >
          <Select aria-label={t("methodLabel")} value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className="w-36">
            {(["cash", "card", "transfer"] as const).map((x) => <option key={x} value={x}>{t(`method.${x}`)}</option>)}
          </Select>
          <Input aria-label={t("amountMad")} inputMode="decimal" placeholder={t("amountMad")} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-32" />
          <Button size="sm" type="submit" loading={pending}>{t("record")}</Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setAdding(false)}>{t("cancel")}</Button>
        </form>
      ) : (
        <Button size="sm" variant="ghost" className="mt-3" onClick={() => setAdding(true)}>
          <Plus />
          {t("addManual")}
        </Button>
      )}
    </div>
  );
}
