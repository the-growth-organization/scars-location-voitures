"use client";

import { BellRing, Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { formatDate, todayISO } from "@/lib/utils";
import { deleteReminder, saveReminder } from "@/server/actions/reminders";
import { emitAppEvent } from "@/lib/app-events";

export type ReminderRow = { id: number; title: string; note: string | null; dueDate: string; remindDays: number; autoDeleteDays: number; audience: "all" | "admins" };
type Draft = { title: string; note: string; dueDate: string; remindDays: string; autoDeleteDays: string; audience: "all" | "admins" };
const EMPTY: Draft = { title: "", note: "", dueDate: "", remindDays: "7", autoDeleteDays: "7", audience: "all" };

/** Rappels personnalisés : affichés dans les alertes X jours avant leur date, retirés seuls Y jours après. */
export function RemindersPanel({ rows }: { rows: ReminderRow[] }) {
  const t = useTranslations("Reminders");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [d, setD] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const today = todayISO();

  const open = (r?: ReminderRow) => {
    setErrors({});
    setD(r ? { title: r.title, note: r.note ?? "", dueDate: r.dueDate, remindDays: String(r.remindDays), autoDeleteDays: String(r.autoDeleteDays), audience: r.audience } : EMPTY);
    setEditing(r ? r.id : "new");
  };
  const save = () =>
    start(async () => {
      const res = await saveReminder(editing === "new" ? null : (editing as number), d);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        return void toast.error(te(res.error as "unknown"));
      }
      toast.success(t("saved"));
      setEditing(null);
      router.refresh();
      emitAppEvent("alerts");
    });
  const remove = (id: number) =>
    start(async () => {
      const res = await deleteReminder(id);
      if (!res.ok) return void toast.error(te(res.error as "unknown"));
      toast.success(t("deleted"));
      router.refresh();
      emitAppEvent("alerts");
    });
  const err = (k: string) => (errors[k] ? te(errors[k] as "required") : undefined);
  const state = (r: ReminderRow) => {
    const add = (iso: string, n: number) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
    if (today < add(r.dueDate, -r.remindDays)) return { label: t("upcoming", { date: formatDate(add(r.dueDate, -r.remindDays), locale) }), tone: "neutral" as const };
    if (today <= r.dueDate) return { label: t("shown"), tone: "warning" as const };
    return { label: t("removedOn", { date: formatDate(add(r.dueDate, r.autoDeleteDays), locale) }), tone: "info" as const };
  };

  return (
    <Panel className="mt-6 p-6" id="reminders">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold text-ink"><BellRing className="size-5 text-majorelle" />{t("title")}</h2>
          <p className="mt-0.5 text-sm text-ink-3">{t("hint")}</p>
        </div>
        <Button size="sm" onClick={() => open()}><Plus />{t("add")}</Button>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-mist-2 px-4 py-8 text-center text-sm text-ink-3">{t("none")}</p>
      ) : (
        <ul className="divide-y divide-mist">
          {rows.map((r) => {
            const s = state(r);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{r.title}</span>
                  <span className="block text-xs text-ink-3">
                    {formatDate(r.dueDate, locale)} · {t("summary", { before: r.remindDays, after: r.autoDeleteDays })} · {t(r.audience === "all" ? "audienceAll" : "audienceAdmins")}
                  </span>
                  {r.note && <span className="mt-0.5 block text-xs text-ink-2">{r.note}</span>}
                </span>
                <Badge tone={s.tone}>{s.label}</Badge>
                <Button size="icon" variant="ghost" aria-label={t("edit")} title={t("edit")} onClick={() => open(r)}><Pencil className="size-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={t("delete")} title={t("delete")} disabled={pending} onClick={() => remove(r.id)}><Trash2 className="size-4 text-danger" /></Button>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing === "new" ? t("add") : t("edit")} closeLabel={tc("close")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("fieldTitle")} required error={err("title")} className="sm:col-span-2">
              {(f) => <Input {...f} value={d.title} onChange={(e) => setD((s) => ({ ...s, title: e.target.value }))} placeholder={t("titlePlaceholder")} />}
            </Field>
            <Field label={t("fieldDate")} required error={err("dueDate")}>
              {(f) => <Input {...f} type="date" value={d.dueDate} onChange={(e) => setD((s) => ({ ...s, dueDate: e.target.value }))} />}
            </Field>
            <Field label={t("fieldAudience")}>
              {(f) => (
                <Select {...f} value={d.audience} onChange={(e) => setD((s) => ({ ...s, audience: e.target.value as Draft["audience"] }))}>
                  <option value="all">{t("audienceAll")}</option>
                  <option value="admins">{t("audienceAdmins")}</option>
                </Select>
              )}
            </Field>
            <Field label={t("fieldBefore")} hint={t("fieldBeforeHint")} error={err("remindDays")}>
              {(f) => <Input {...f} type="number" min={0} max={365} value={d.remindDays} onChange={(e) => setD((s) => ({ ...s, remindDays: e.target.value }))} />}
            </Field>
            <Field label={t("fieldAfter")} hint={t("fieldAfterHint")} error={err("autoDeleteDays")}>
              {(f) => <Input {...f} type="number" min={0} max={365} value={d.autoDeleteDays} onChange={(e) => setD((s) => ({ ...s, autoDeleteDays: e.target.value }))} />}
            </Field>
            <Field label={t("fieldNote")} optionalLabel={tc("optional")} className="sm:col-span-2">
              {(f) => <Textarea {...f} rows={2} value={d.note} onChange={(e) => setD((s) => ({ ...s, note: e.target.value }))} />}
            </Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>{tc("cancel")}</Button>
            <Button loading={pending} onClick={save}>{t("save")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
