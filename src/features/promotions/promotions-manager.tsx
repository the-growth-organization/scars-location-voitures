"use client";

import { Pencil, Plus, Shuffle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { useRowPatches } from "@/components/data-table/use-row-patches";
import { DeleteButton } from "@/components/delete-confirm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Badge, type Tone } from "@/components/ui/misc";
import { ClientPicker } from "@/features/clients/client-picker";
import { useRouter } from "@/i18n/navigation";
import { generatePromotionCode, promotionLabel, promotionState, type PromotionState } from "@/lib/promotion-label";
import { cn, formatDate, todayISO } from "@/lib/utils";
import type { ClientOption } from "@/server/queries/clients";
import { deletePromotions, savePromotion, setPromotionActive } from "@/server/actions/promotions";

const TARGETS = ["code", "all", "car", "group", "client"] as const;
type Target = (typeof TARGETS)[number];
const STATES: PromotionState[] = ["active", "scheduled", "expired", "inactive"];
const STATE_TONE: Record<PromotionState, Tone> = { active: "success", scheduled: "info", expired: "warning", inactive: "neutral" };

type Row = {
  id: string;
  code: string;
  label: string;
  kind: "percent" | "amount";
  value: number;
  minDays: number;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
  restricted: boolean;
  target: Target;
  carId: string | null;
  groupId: number | null;
  clientId: string | null;
  showOnHome: boolean;
  uses: number;
  /** Nom de la voiture, du groupe ou du client visé */
  targetName: string | null;
};
type Draft = Omit<Row, "id" | "uses" | "targetName" | "clientId" | "value" | "minDays"> & { value: string | number; minDays: string | number; client: ClientOption | null };

const EMPTY: Draft = { code: "", label: "", kind: "percent", value: 10, minDays: 1, startsOn: null, endsOn: null, isActive: true, restricted: false, target: "code", carId: null, groupId: null, showOnHome: false, client: null };

const toDraft = (r: Row): Draft => ({
  code: r.code,
  label: r.label,
  kind: r.kind,
  value: r.value,
  minDays: r.minDays,
  startsOn: r.startsOn,
  endsOn: r.endsOn,
  isActive: r.isActive,
  restricted: r.restricted,
  target: r.target,
  carId: r.carId,
  groupId: r.groupId,
  showOnHome: r.showOnHome,
  client: r.clientId ? { id: r.clientId, name: r.targetName ?? "", email: null, phone: null } : null,
});

/** Liste des promotions (filtres, export), création et modification, interrupteur actif, suppression logique. */
export function PromotionsManager({ rows: serverRows, cars, groups }: { rows: Row[]; cars: { id: string; label: string }[]; groups: { id: number; name: string }[] }) {
  const t = useTranslations("Promotions");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [rows, patch] = useRowPatches(serverRows);
  const [edit, setEdit] = useState<{ id: number | null; d: Draft } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));
  const err = (k: string) => (errors[k] ? (t.has(`err.${errors[k]}` as "err.codeTaken") ? t(`err.${errors[k]}` as "err.codeTaken") : te(errors[k] as "required")) : undefined);

  const openNew = () => {
    setErrors({});
    setEdit({ id: null, d: { ...EMPTY, code: generatePromotionCode() } });
  };

  const save = () =>
    start(async () => {
      if (!edit) return;
      setErrors({});
      const { client, ...d } = edit.d;
      const res = await savePromotion(edit.id, { ...d, clientId: client?.id ?? null });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(te(res.error as "unknown"));
        return;
      }
      toast.success(tc("saved"));
      setEdit(null);
      router.refresh();
    });

  const columns = useMemo<Column<Row>[]>(() => {
    const today = todayISO();
    const yes = t("yes");
    const no = t("no");
    const flag = (id: string, header: string, on: (r: Row) => boolean): Column<Row> => ({
      id,
      header,
      text: (r) => (on(r) ? yes : no),
      filter: { type: "select", options: [yes, no].map((x) => ({ value: x, label: x })) },
      cell: (r) => (on(r) ? <Badge tone="info">{yes}</Badge> : <span className="text-ink-3">{no}</span>),
    });
    const toggle = (r: Row) => {
      patch(r.id, { isActive: !r.isActive });
      start(async () => {
        const res = await setPromotionActive(Number(r.id), !r.isActive);
        if (!res.ok) {
          patch(r.id, { isActive: r.isActive });
          toast.error(te(res.error as "unknown"));
          return;
        }
        router.refresh();
      });
    };
    return [
      { id: "code", header: t("code"), text: (r) => r.code, filter: { type: "text" }, cell: (r) => <span className="font-mono font-semibold text-ink" dir="ltr">{r.code}</span> },
      { id: "label", header: t("labelCol"), text: (r) => r.label, filter: { type: "text" }, cell: (r) => <span className="block max-w-64 truncate" title={r.label}>{r.label}</span> },
      { id: "value", header: t("valueCol"), text: (r) => promotionLabel(r), sortValue: (r) => r.value, cell: (r) => <span className="font-semibold text-ink tabular" dir="ltr">{promotionLabel(r)}</span> },
      {
        id: "target",
        header: t("targetCol"),
        text: (r) => (r.targetName ? `${t(`target.${r.target}`)} : ${r.targetName}` : t(`target.${r.target}`)),
        filter: { type: "select", options: TARGETS.map((x) => ({ value: x, label: t(`target.${x}`) })), match: (r, label) => t(`target.${r.target}`) === label },
        cell: (r) => (
          <span>
            {t(`target.${r.target}`)}
            {r.targetName && <span className="block text-xs font-semibold text-ink">{r.targetName}</span>}
          </span>
        ),
      },
      { id: "minDays", header: t("minDays"), text: (r) => String(r.minDays), sortValue: (r) => r.minDays, align: "end" },
      { id: "startsOn", header: t("startsOn"), text: (r) => (r.startsOn ? formatDate(r.startsOn, locale) : ""), sortValue: (r) => r.startsOn },
      { id: "endsOn", header: t("endsOn"), text: (r) => (r.endsOn ? formatDate(r.endsOn, locale) : ""), sortValue: (r) => r.endsOn },
      {
        id: "state",
        header: tc("status"),
        text: (r) => t(`state.${promotionState(r, today)}`),
        filter: { type: "select", options: STATES.map((x) => ({ value: x, label: t(`state.${x}`) })) },
        cell: (r) => {
          const s = promotionState(r, today);
          return (
            <span className="flex items-center gap-2.5">
              <button
                type="button"
                role="switch"
                aria-checked={r.isActive}
                aria-label={`${tc("active")} : ${r.code}`}
                onClick={() => toggle(r)}
                className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", r.isActive ? "bg-palm" : "bg-mist-2")}
              >
                <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-[inset-inline-start]", r.isActive ? "start-[18px]" : "start-0.5")} aria-hidden />
              </button>
              <Badge tone={STATE_TONE[s]} dot>{t(`state.${s}`)}</Badge>
            </span>
          );
        },
      },
      flag("restricted", t("restricted"), (r) => r.restricted),
      flag("home", t("onHome"), (r) => r.showOnHome),
      { id: "uses", header: t("usesCol"), text: (r) => String(r.uses), sortValue: (r) => r.uses, align: "end" },
      {
        id: "actions",
        header: "",
        text: () => "",
        isAction: true,
        cell: (r) => (
          <span className="flex items-center justify-end">
            <Button
              size="icon"
              variant="ghost"
              aria-label={`${tc("edit")} : ${r.code}`}
              onClick={() => {
                setErrors({});
                setEdit({ id: Number(r.id), d: toDraft(r) });
              }}
            >
              <Pencil className="size-4" />
            </Button>
            <DeleteButton iconOnly entity="promotion" names={[`${r.code} · ${r.label}`]} run={(typed) => deletePromotions([Number(r.id)], typed)} />
          </span>
        ),
      },
    ];
  }, [t, tc, te, locale, patch, router]);

  return (
    <>
      <DataTable
        tableKey="promotions"
        columns={columns}
        data={rows}
        exportTitle={t("title")}
        exportFilename="promotions"
        toolbar={<Button onClick={openNew}><Plus />{t("new")}</Button>}
        bulkActions={(selected, clear) => (
          <DeleteButton entity="promotion" names={selected.map((r) => `${r.code} · ${r.label}`)} run={(typed) => deletePromotions(selected.map((r) => Number(r.id)), typed)} onDone={clear} />
        )}
      />

      <Dialog open={Boolean(edit)} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent title={edit?.id ? t("editTitle") : t("new")} closeLabel={tc("close")} className="max-w-2xl">
          {edit && (
            <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
              <Field label={t("code")} required error={err("code")} hint={t("codeHint")}>
                {(f) => (
                  <div className="flex gap-2">
                    <Input {...f} dir="ltr" maxLength={32} className="uppercase" value={edit.d.code} onChange={(e) => set("code", e.target.value.toUpperCase())} />
                    <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => set("code", generatePromotionCode())}><Shuffle />{t("generate")}</Button>
                  </div>
                )}
              </Field>
              <Field label={t("labelCol")} required error={err("label")}>{(f) => <Input {...f} maxLength={160} value={edit.d.label} onChange={(e) => set("label", e.target.value)} />}</Field>
              <Field label={t("kind")} required>
                {(f) => (
                  <Select {...f} value={edit.d.kind} onChange={(e) => set("kind", e.target.value as Draft["kind"])}>
                    <option value="percent">{t("percent")}</option>
                    <option value="amount">{t("amount")}</option>
                  </Select>
                )}
              </Field>
              <Field label={edit.d.kind === "percent" ? t("valuePercent") : t("valueAmount")} required error={err("value")}>
                {(f) => <Input {...f} type="number" min={0.01} max={edit.d.kind === "percent" ? 100 : undefined} step="any" value={edit.d.value} onChange={(e) => set("value", e.target.value)} />}
              </Field>
              <Field label={t("startsOn")} optionalLabel={tc("optional")} error={err("startsOn")}>{(f) => <Input {...f} type="date" value={edit.d.startsOn ?? ""} onChange={(e) => set("startsOn", e.target.value || null)} />}</Field>
              <Field label={t("endsOn")} optionalLabel={tc("optional")} error={err("endsOn")}>{(f) => <Input {...f} type="date" value={edit.d.endsOn ?? ""} onChange={(e) => set("endsOn", e.target.value || null)} />}</Field>
              <Field label={t("minDays")} required error={err("minDays")}>{(f) => <Input {...f} type="number" min={1} max={365} value={edit.d.minDays} onChange={(e) => set("minDays", e.target.value)} />}</Field>
              <Field label={t("targetCol")} required hint={t(`targetHint.${edit.d.target}`)}>
                {(f) => (
                  <Select {...f} value={edit.d.target} onChange={(e) => set("target", e.target.value as Target)}>
                    {TARGETS.map((x) => <option key={x} value={x}>{t(`target.${x}`)}</option>)}
                  </Select>
                )}
              </Field>
              {edit.d.target === "car" && (
                <Field label={t("target.car")} required error={err("carId")} className="sm:col-span-2">
                  {(f) => (
                    <Select {...f} value={edit.d.carId ?? ""} onChange={(e) => set("carId", e.target.value || null)}>
                      <option value="">—</option>
                      {cars.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </Select>
                  )}
                </Field>
              )}
              {edit.d.target === "group" && (
                <Field label={t("target.group")} required error={err("groupId")} hint={groups.length ? undefined : t("noGroups")} className="sm:col-span-2">
                  {(f) => (
                    <Select {...f} value={edit.d.groupId ?? ""} onChange={(e) => set("groupId", e.target.value ? Number(e.target.value) : null)}>
                      <option value="">—</option>
                      {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </Select>
                  )}
                </Field>
              )}
              {edit.d.target === "client" && (
                <Field label={t("target.client")} required error={err("clientId")} className="sm:col-span-2">
                  {(f) => <ClientPicker id={f.id} invalid={Boolean(errors.clientId)} value={edit.d.client} onChange={(c) => set("client", c)} allowCreate={false} />}
                </Field>
              )}
              <div className="flex flex-col items-start gap-2 sm:col-span-2">
                <Checkbox checked={edit.d.isActive} onChange={(e) => set("isActive", e.target.checked)} label={tc("active")} />
                <Checkbox checked={edit.d.restricted} onChange={(e) => set("restricted", e.target.checked)} label={t("restrictedHint")} />
                {edit.d.target === "all" && <Checkbox checked={edit.d.showOnHome && !edit.d.restricted} disabled={edit.d.restricted} onChange={(e) => set("showOnHome", e.target.checked)} label={t("onHomeHint")} />}
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setEdit(null)}>{tc("cancel")}</Button>
                <Button type="submit" loading={pending}>{tc("save")}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
