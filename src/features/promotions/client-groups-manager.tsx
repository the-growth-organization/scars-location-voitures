"use client";

import { Pencil, Plus, Trash2, UserMinus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { EmptyState, Panel } from "@/components/ui/misc";
import { ClientPicker } from "@/features/clients/client-picker";
import { useRouter } from "@/i18n/navigation";
import { deleteClientGroup, saveClientGroup, setGroupMember } from "@/server/actions/promotions";

type Member = { id: string; name: string; email: string | null; phone: string | null };
type Group = { id: number; name: string; description: string; members: Member[] };

/** Groupes de clients : nom, description, membres (ajout par recherche, retrait). */
export function ClientGroupsManager({ groups }: { groups: Group[] }) {
  const t = useTranslations("ClientGroups");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [edit, setEdit] = useState<{ id: number | null; name: string; description: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.error(te((r.error ?? "unknown") as "unknown"));
        return;
      }
      done?.();
      router.refresh();
    });

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEdit({ id: null, name: "", description: "" })}><Plus />{t("new")}</Button>
      </div>
      {groups.length === 0 ? (
        <EmptyState icon={<Users className="size-6" />} title={t("empty")} body={t("emptyBody")} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <Panel key={g.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-ink">{g.name}</h2>
                  {g.description && <p className="mt-0.5 text-sm text-ink-3">{g.description}</p>}
                  <p className="mt-1 text-xs text-ink-3">{t("membersCount", { count: g.members.length })}</p>
                </div>
                <div className="flex">
                  <Button size="icon" variant="ghost" aria-label={tc("edit")} onClick={() => setEdit({ id: g.id, name: g.name, description: g.description })}><Pencil className="size-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label={tc("remove")} onClick={() => window.confirm(t("deleteConfirm", { name: g.name })) && run(() => deleteClientGroup(g.id))}><Trash2 className="size-4" /></Button>
                </div>
              </div>
              <div className="mt-4">
                <ClientPicker value={null} allowCreate={false} onChange={(c) => c && run(() => setGroupMember(g.id, c.id, true), () => toast.success(t("added", { name: c.name })))} />
              </div>
              <ul className="mt-3 divide-y divide-mist text-sm">
                {g.members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium text-ink">{m.name}</span>
                      <span className="block text-xs text-ink-3" dir="ltr">{[m.email, m.phone].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Button size="icon" variant="ghost" aria-label={t("removeMember")} onClick={() => run(() => setGroupMember(g.id, m.id, false))}><UserMinus className="size-4" /></Button>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}
      <Dialog open={Boolean(edit)} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent title={edit?.id ? t("editTitle") : t("new")} closeLabel={tc("close")}>
          {edit && (
            <div className="space-y-4">
              <Field label={t("name")} required>{(f) => <Input {...f} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
              <Field label={t("description")} optionalLabel={tc("optional")}>{(f) => <Textarea {...f} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />}</Field>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setEdit(null)}>{tc("cancel")}</Button>
                <Button loading={pending} onClick={() => run(() => saveClientGroup(edit.id, { name: edit.name, description: edit.description }), () => setEdit(null))}>{tc("save")}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
