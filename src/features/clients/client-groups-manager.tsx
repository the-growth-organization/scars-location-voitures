"use client";

import { Pencil, Plus, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge, EmptyState, Panel } from "@/components/ui/misc";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { deleteClientGroup, saveClientGroup, setGroupMembers } from "@/server/actions/client-groups";
import type { ClientGroupRow, GroupClientRow } from "@/server/queries/client-groups";

const PATH = "/admin/clients/groups";
type Draft = { id: number | null; name: string; description: string; color: string };

/** Groupes à gauche ; à droite, les membres du groupe choisi puis les autres clients, avec retrait et ajout groupés. */
export function ClientGroupsManager({ groups, currentId, clients }: { groups: ClientGroupRow[]; currentId: number | null; clients: GroupClientRow[] }) {
  const t = useTranslations("ClientGroups");
  const tcl = useTranslations("Clients");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<ClientGroupRow | null>(null);
  const [pending, start] = useTransition();
  const current = groups.find((g) => g.id === currentId) ?? null;
  const members = useMemo(() => clients.filter((c) => c.member), [clients]);
  const others = useMemo(() => clients.filter((c) => !c.member), [clients]);
  const err = (k: string) => (errors[k] ? (t.has(`err.${errors[k]}` as "err.nameTaken") ? t(`err.${errors[k]}` as "err.nameTaken") : te(errors[k] as "required")) : undefined);

  const open = (d: Draft) => {
    setErrors({});
    setEdit(d);
  };
  const save = () =>
    start(async () => {
      if (!edit) return;
      setErrors({});
      const r = await saveClientGroup(edit.id, { name: edit.name, description: edit.description, color: edit.color });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        return void toast.error(te(r.error as "unknown"));
      }
      toast.success(tc("saved"));
      setEdit(null);
      if (edit.id) router.refresh();
      else router.push(`${PATH}?group=${r.data!.id}`);
    });
  const remove = () =>
    start(async () => {
      if (!removing) return;
      const r = await deleteClientGroup(removing.id);
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      toast.success(t("deleted", { name: removing.name }));
      setRemoving(null);
      if (removing.id === currentId) router.push(PATH);
      router.refresh();
    });
  const change = (rows: GroupClientRow[], member: boolean, clear: () => void) =>
    start(async () => {
      if (!current) return;
      const r = await setGroupMembers(current.id, rows.map((x) => x.id), member);
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      toast.success(t(member ? "addedN" : "removedN", { count: r.data!.done, name: current.name }));
      clear();
      router.refresh();
    });

  const columns = useMemo<Column<GroupClientRow>[]>(
    () => [
      {
        id: "name",
        header: tcl("lastName"),
        text: (r) => r.name,
        filter: { type: "text" },
        cell: (r) => <Link href={`/admin/clients/${r.id}`} className="font-semibold text-ink underline-offset-4 hover:text-majorelle hover:underline">{r.name || "—"}</Link>,
      },
      { id: "email", header: tcl("email"), text: (r) => r.email ?? "", filter: { type: "text" }, cell: (r) => <span dir="ltr">{r.email ?? "—"}</span> },
      { id: "phone", header: tcl("phone"), text: (r) => r.phone ?? "", filter: { type: "text" }, cell: (r) => <span dir="ltr" className="tabular">{r.phone ?? "—"}</span> },
      { id: "city", header: tcl("city"), text: (r) => r.city ?? "", filter: { type: "combobox" } },
      {
        id: "status",
        header: tc("status"),
        text: (r) => (r.status === "active" ? tc("active") : tc("deactivated")),
        filter: { type: "select", options: [{ value: tc("active"), label: tc("active") }, { value: tc("deactivated"), label: tc("deactivated") }] },
        cell: (r) => <Badge tone={r.status === "active" ? "success" : "neutral"} dot>{r.status === "active" ? tc("active") : tc("deactivated")}</Badge>,
      },
    ],
    [tcl, tc],
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel className="p-3">
        <Button className="w-full" onClick={() => open({ id: null, name: "", description: "", color: "#ff5b00" })}><Plus />{t("new")}</Button>
        {groups.length > 0 && (
          <ul className="mt-3 space-y-1">
            {groups.map((g) => (
              <li key={g.id} className={cn("flex items-center rounded-xl", g.id === currentId ? "bg-majorelle-soft" : "hover:bg-chalk")}>
                <Link href={`${PATH}?group=${g.id}`} aria-current={g.id === currentId ? "true" : undefined} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5">
                  <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{g.name}</span>
                    <span className="block text-xs text-ink-3">{t("membersCount", { count: g.members })}</span>
                  </span>
                </Link>
                <Button size="icon" variant="ghost" aria-label={`${tc("edit")} : ${g.name}`} onClick={() => open({ id: g.id, name: g.name, description: g.description ?? "", color: g.color })}><Pencil className="size-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={`${tc("remove")} : ${g.name}`} onClick={() => setRemoving(g)}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {!current ? (
        <Panel><EmptyState icon={<Users className="size-6" />} title={t("empty")} body={t("emptyBody")} /></Panel>
      ) : (
        // key : la sélection repart de zéro quand on change de groupe.
        <div key={current.id} className="min-w-0 space-y-8">
          <section>
            <h2 className="flex items-center gap-2.5 text-lg font-bold text-ink">
              <span className="size-3.5 shrink-0 rounded-full" style={{ backgroundColor: current.color }} aria-hidden />
              {t("membersOf", { name: current.name })}
            </h2>
            {current.description && <p className="mt-1 text-sm text-ink-3">{current.description}</p>}
            <div className="mt-3">
              <DataTable
                tableKey="client-group-members"
                columns={columns}
                data={members}
                exportTitle={t("membersOf", { name: current.name })}
                exportFilename="groupe-clients"
                bulkActions={(rows, clear) => (
                  <Button size="sm" variant="dangerOutline" loading={pending} onClick={() => change(rows, false, clear)}><UserMinus />{t("removeMember")}</Button>
                )}
              />
            </div>
          </section>
          <section>
            <h2 className="text-lg font-bold text-ink">{t("others")}</h2>
            <div className="mt-3">
              <DataTable
                tableKey="client-group-others"
                columns={columns}
                data={others}
                exportTitle={t("others")}
                exportFilename="autres-clients"
                bulkActions={(rows, clear) => (
                  <Button size="sm" loading={pending} onClick={() => change(rows, true, clear)}><UserPlus />{t("addMembers")}</Button>
                )}
              />
            </div>
          </section>
        </div>
      )}

      <Dialog open={Boolean(edit)} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent title={edit?.id ? t("editTitle") : t("new")} closeLabel={tc("close")}>
          {edit && (
            <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
              <Field label={t("name")} required error={err("name")}>{(f) => <Input {...f} autoFocus maxLength={120} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
              <Field label={t("description")} optionalLabel={tc("optional")} error={err("description")}>{(f) => <Textarea {...f} maxLength={500} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />}</Field>
              <Field label={t("color")}>{(f) => <Input {...f} type="color" className="w-20 cursor-pointer p-1" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} />}</Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setEdit(null)}>{tc("cancel")}</Button>
                <Button type="submit" loading={pending}>{tc("save")}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent title={t("deleteConfirm", { name: removing?.name ?? "" })} description={t("deleteBody")} closeLabel={tc("close")}>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoving(null)}>{tc("cancel")}</Button>
            <Button variant="danger" loading={pending} onClick={remove}><Trash2 />{tc("remove")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
