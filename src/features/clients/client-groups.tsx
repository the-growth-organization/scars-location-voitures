"use client";

import { UserMinus, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { Link, useRouter } from "@/i18n/navigation";
import { setClientGroups, setGroupMembers } from "@/server/actions/client-groups";

export type GroupOption = { id: number; name: string; color: string };

/** Pastille d'un groupe : sa couleur et son nom. */
export function GroupChip({ group }: { group: GroupOption }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-mist-2 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-ink-2">
      <span className="size-2.5 rounded-full" style={{ backgroundColor: group.color }} aria-hidden />
      {group.name}
    </span>
  );
}

/** Liste des clients : ajoute les clients cochés à un groupe, ou les en retire. */
export function BulkGroupActions({ ids, groups, onDone }: { ids: string[]; groups: GroupOption[]; onDone: () => void }) {
  const t = useTranslations("ClientGroups");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [mode, setMode] = useState<"add" | "remove" | null>(null);
  const [groupId, setGroupId] = useState("");
  const [pending, start] = useTransition();
  const title = mode === "remove" ? t("removeMember") : t("addMembers");
  const open = (m: "add" | "remove") => {
    setGroupId("");
    setMode(m);
  };

  const run = () =>
    start(async () => {
      const r = await setGroupMembers(Number(groupId), ids, mode === "add");
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      toast.success(t(mode === "add" ? "addedN" : "removedN", { count: r.data!.done, name: r.data!.name }));
      setMode(null);
      onDone();
      router.refresh();
    });

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => open("add")}><UserPlus />{t("addMembers")}</Button>
      <Button size="sm" variant="outline" onClick={() => open("remove")}><UserMinus />{t("removeMember")}</Button>
      <Dialog open={Boolean(mode)} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent title={title} closeLabel={tc("close")}>
          <Field label={t("group")} required hint={groups.length ? undefined : t("emptyBody")}>
            {(f) => (
              <Select {...f} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">—</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
            )}
          </Field>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMode(null)}>{tc("cancel")}</Button>
            <Button loading={pending} disabled={!groupId} onClick={run}>{title}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Fiche client : cases à cocher pour choisir ses groupes (aucun, un ou plusieurs). */
export function ClientGroupsPanel({ clientId, groups, initial }: { clientId: string; groups: GroupOption[]; initial: number[] }) {
  const t = useTranslations("ClientGroups");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [ids, setIds] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  const dirty = ids.length !== saved.length || ids.some((i) => !saved.includes(i));

  const save = () =>
    start(async () => {
      const r = await setClientGroups(clientId, ids);
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      setSaved(ids);
      toast.success(tc("saved"));
      router.refresh();
    });

  return (
    <Panel className="mb-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-ink">{t("title")}</h2>
        <Link href="/admin/clients/groups" className="text-sm font-medium text-majorelle hover:underline">{t("manage")}</Link>
      </div>
      {groups.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">{t("empty")}</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          {groups.map((g) => (
            <Checkbox
              key={g.id}
              checked={ids.includes(g.id)}
              onChange={(e) => setIds((s) => (e.target.checked ? [...s, g.id] : s.filter((x) => x !== g.id)))}
              label={<span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />{g.name}</span>}
            />
          ))}
          <Button size="sm" className="ms-auto" loading={pending} disabled={!dirty} onClick={save}>{tc("save")}</Button>
        </div>
      )}
    </Panel>
  );
}
