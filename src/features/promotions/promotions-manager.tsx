"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Badge, EmptyState, Panel } from "@/components/ui/misc";
import { ClientPicker } from "@/features/clients/client-picker";
import { useRouter } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils";
import type { ClientOption } from "@/server/queries/clients";
import { deletePromotions, savePromotion } from "@/server/actions/promotions";

type Target = "code" | "all" | "car" | "group" | "client";
type Row = {
  id: number;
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
  carLabel: string | null;
  clientLabel: string | null;
};
type Draft = Omit<Row, "id" | "uses" | "carLabel" | "clientLabel" | "value" | "minDays"> & { value: string | number; minDays: string | number; client: ClientOption | null };

const EMPTY: Draft = { code: "", label: "", kind: "percent", value: 10, minDays: 1, startsOn: null, endsOn: null, isActive: true, restricted: false, target: "code", carId: null, groupId: null, clientId: null, showOnHome: false, client: null };
const DELETE_PHRASE = "Delete Promotion";

/** Liste des promotions, création et modification, suppression logique (seule ou groupée). */
export function PromotionsManager({ rows, cars, groups, locale }: { rows: Row[]; cars: { id: string; label: string }[]; groups: { id: number; name: string }[]; locale: string }) {
  const t = useTranslations("Promotions");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [edit, setEdit] = useState<{ id: number | null; d: Draft } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [confirm, setConfirm] = useState<number[] | null>(null);
  const [phrase, setPhrase] = useState("");
  const [filter, setFilter] = useState<"" | Target>("");
  const [pending, start] = useTransition();
  const list = rows.filter((r) => !filter || r.target === filter);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setEdit((e) => (e ? { ...e, d: { ...e.d, [k]: v } } : e));
  const err = (k: string) => (errors[k] ? (errors[k] === "duplicate" ? t("codeTaken") : te(errors[k] as "required")) : undefined);

  const targetLabel = (r: Row) =>
    r.target === "car" ? r.carLabel ?? "—" : r.target === "group" ? groups.find((g) => g.id === r.groupId)?.name ?? "—" : r.target === "client" ? r.clientLabel ?? "—" : t(`target.${r.target}`);

  const save = () =>
    start(async () => {
      if (!edit) return;
      setErrors({});
      const { client, ...d } = edit.d;
      const res = await savePromotion(edit.id, { ...d, clientId: client?.id ?? d.clientId ?? "", carId: d.carId ?? "", groupId: d.groupId ?? "", startsOn: d.startsOn ?? "", endsOn: d.endsOn ?? "" });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(te(res.error as "unknown"));
        return;
      }
      toast.success(tc("saved"));
      setEdit(null);
      router.refresh();
    });

  const remove = (ids: number[]) =>
    start(async () => {
      const res = await deletePromotions(ids);
      if (!res.ok) {
        toast.error(te(res.error as "unknown"));
        return;
      }
      toast.success(t("deleted", { count: ids.length }));
      setConfirm(null);
      setSelected([]);
      setPhrase("");
      router.refresh();
    });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label={t("targetCol")} value={filter} onChange={(e) => setFilter(e.target.value as Target | "")} className="w-48">
            <option value="">{tc("all")}</option>
            {(["code", "all", "car", "group", "client"] as const).map((x) => <option key={x} value={x}>{t(`target.${x}`)}</option>)}
          </Select>
          {selected.length > 0 && (
            <Button variant="outline" onClick={() => setConfirm(selected)}>
              <Trash2 />
              {t("deleteSelected", { count: selected.length })}
            </Button>
          )}
        </div>
        <Button onClick={() => { setErrors({}); setEdit({ id: null, d: EMPTY }); }}>
          <Plus />
          {t("new")}
        </Button>
      </div>

      {list.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <Panel className="overflow-hidden">
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-chalk text-xs font-semibold text-ink-3">
                <tr>
                  <th className="w-10 px-3 py-2.5">
                    <input type="checkbox" aria-label={t("selectAll")} className="size-4 accent-[var(--majorelle)]" checked={selected.length === list.length} onChange={(e) => setSelected(e.target.checked ? list.map((r) => r.id) : [])} />
                  </th>
                  <th className="px-3 py-2.5 text-start">{t("labelCol")}</th>
                  <th className="px-3 py-2.5 text-start">{t("targetCol")}</th>
                  <th className="px-3 py-2.5 text-start">{t("valueCol")}</th>
                  <th className="px-3 py-2.5 text-start">{t("minDays")}</th>
                  <th className="px-3 py-2.5 text-start">{t("periodCol")}</th>
                  <th className="px-3 py-2.5 text-start">{t("usesCol")}</th>
                  <th className="px-3 py-2.5 text-start">{tc("status")}</th>
                  <th className="w-24" />
                </tr>
              </thead>
              <tbody className="divide-y divide-mist">
                {list.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5">
                      <input type="checkbox" aria-label={r.label} className="size-4 accent-[var(--majorelle)]" checked={selected.includes(r.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))} />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold text-ink">{r.label}</span>
                      {r.target === "code" && <span className="block font-mono text-xs text-ink-3" dir="ltr">{r.code}</span>}
                      {r.restricted && <Badge tone="info" className="mt-1">{t("restricted")}</Badge>}
                      {r.showOnHome && <Badge tone="info" className="mt-1">{t("onHome")}</Badge>}
                    </td>
                    <td className="px-3 py-2.5 text-ink-2">{targetLabel(r)}</td>
                    <td className="px-3 py-2.5 font-semibold tabular">{r.kind === "percent" ? `-${r.value} %` : `-${r.value} MAD`}</td>
                    <td className="px-3 py-2.5 tabular">{r.minDays}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-2">{r.startsOn ? formatDate(r.startsOn, locale) : "…"} → {r.endsOn ? formatDate(r.endsOn, locale) : "…"}</td>
                    <td className="px-3 py-2.5 tabular">{r.uses}</td>
                    <td className="px-3 py-2.5"><Badge tone={r.isActive ? "success" : "neutral"}>{r.isActive ? tc("active") : tc("deactivated")}</Badge></td>
                    <td className="px-2 py-2.5">
                      <div className="flex justify-end">
                        <Button size="icon" variant="ghost" aria-label={tc("edit")} onClick={() => { setErrors({}); setEdit({ id: r.id, d: { ...r, client: r.clientId ? { id: r.clientId, name: r.clientLabel ?? "", email: null, phone: null } : null } }); }}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label={tc("remove")} onClick={() => setConfirm([r.id])}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Dialog open={Boolean(edit)} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent title={edit?.id ? t("editTitle") : t("new")} closeLabel={tc("close")} className="max-w-2xl">
          {edit && (
            <div className="scroll-thin grid max-h-[70vh] gap-4 overflow-y-auto pe-1 sm:grid-cols-2">
              <Field label={t("targetCol")} required hint={t(`targetHint.${edit.d.target}`)} className="sm:col-span-2">
                {(f) => (
                  <Select {...f} value={edit.d.target} onChange={(e) => set("target", e.target.value as Target)}>
                    {(["code", "all", "car", "group", "client"] as const).map((x) => <option key={x} value={x}>{t(`target.${x}`)}</option>)}
                  </Select>
                )}
              </Field>
              <Field label={t("labelCol")} required error={err("label")}>{(f) => <Input {...f} value={edit.d.label} onChange={(e) => set("label", e.target.value)} />}</Field>
              {edit.d.target === "code" && (
                <Field label={t("code")} required error={err("code")}>{(f) => <Input {...f} dir="ltr" className="uppercase" value={edit.d.code} onChange={(e) => set("code", e.target.value.toUpperCase())} />}</Field>
              )}
              {edit.d.target === "car" && (
                <Field label={t("target.car")} required error={err("carId")}>
                  {(f) => (
                    <Select {...f} value={edit.d.carId ?? ""} onChange={(e) => set("carId", e.target.value || null)}>
                      <option value="">—</option>
                      {cars.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </Select>
                  )}
                </Field>
              )}
              {edit.d.target === "group" && (
                <Field label={t("target.group")} required error={err("groupId")} hint={groups.length ? undefined : t("noGroups")}>
                  {(f) => (
                    <Select {...f} value={edit.d.groupId ?? ""} onChange={(e) => set("groupId", e.target.value ? Number(e.target.value) : null)}>
                      <option value="">—</option>
                      {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </Select>
                  )}
                </Field>
              )}
              {edit.d.target === "client" && (
                <Field label={t("target.client")} required error={err("clientId")}>
                  {(f) => <ClientPicker id={f.id} value={edit.d.client} onChange={(c) => setEdit((e) => (e ? { ...e, d: { ...e.d, client: c, clientId: c?.id ?? null } } : e))} allowCreate={false} />}
                </Field>
              )}
              <Field label={t("kind")} required>
                {(f) => (
                  <Select {...f} value={edit.d.kind} onChange={(e) => set("kind", e.target.value as Draft["kind"])}>
                    <option value="percent">{t("percent")}</option>
                    <option value="amount">{t("amount")}</option>
                  </Select>
                )}
              </Field>
              <Field label={edit.d.kind === "percent" ? t("valuePercent") : t("valueAmount")} required error={err("value")}>
                {(f) => <Input {...f} type="number" min={1} value={edit.d.value} onChange={(e) => set("value", e.target.value)} />}
              </Field>
              <Field label={t("minDays")} required error={err("minDays")}>{(f) => <Input {...f} type="number" min={1} value={edit.d.minDays} onChange={(e) => set("minDays", e.target.value)} />}</Field>
              <div />
              <Field label={t("startsOn")} optionalLabel={tc("optional")}>{(f) => <Input {...f} type="date" value={edit.d.startsOn ?? ""} onChange={(e) => set("startsOn", e.target.value || null)} />}</Field>
              <Field label={t("endsOn")} optionalLabel={tc("optional")} error={err("endsOn")}>{(f) => <Input {...f} type="date" value={edit.d.endsOn ?? ""} onChange={(e) => set("endsOn", e.target.value || null)} />}</Field>
              <div className="space-y-2 sm:col-span-2">
                <Checkbox checked={edit.d.isActive} onChange={(e) => set("isActive", e.target.checked)} label={tc("active")} />
                {edit.d.target === "code" && <Checkbox checked={edit.d.restricted} onChange={(e) => set("restricted", e.target.checked)} label={t("restrictedHint")} />}
                {edit.d.target === "all" && <Checkbox checked={edit.d.showOnHome} onChange={(e) => set("showOnHome", e.target.checked)} label={t("onHomeHint")} />}
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button variant="ghost" onClick={() => setEdit(null)}>{tc("cancel")}</Button>
                <Button loading={pending} onClick={save}>{tc("save")}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirm)} onOpenChange={(o) => { if (!o) { setConfirm(null); setPhrase(""); } }}>
        <DialogContent title={t("deleteTitle", { count: confirm?.length ?? 0 })} closeLabel={tc("close")}>
          <p className="text-sm text-ink-2">{t("deleteBody", { phrase: DELETE_PHRASE })}</p>
          <Input className="mt-3" dir="ltr" aria-label={t("deleteTitle", { count: confirm?.length ?? 0 })} value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder={DELETE_PHRASE} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(null)}>{tc("cancel")}</Button>
            <Button variant="danger" loading={pending} disabled={phrase !== DELETE_PHRASE} onClick={() => confirm && remove(confirm)}>{tc("remove")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
