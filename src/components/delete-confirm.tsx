"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { deletePhrase, type DeleteEntity } from "@/lib/delete-phrase";
import type { ActionResult } from "@/server/guards";
import { deleteAgencies, deleteCars, deleteClients, deleteManagers, deleteReservations } from "@/server/actions/deletions";

/**
 * Bouton « Supprimer » d'une ou plusieurs fiches : la fenêtre demande de taper la phrase exacte
 * (« Delete Agency », « Delete Clients »…) avant d'activer la suppression.
 */
export function DeleteButton({
  entity,
  names,
  run,
  onDone,
  size = "sm",
  redirectTo,
  iconOnly = false,
}: {
  /** Bouton icône (colonne Actions d'un tableau) */
  iconOnly?: boolean;
  entity: DeleteEntity;
  /** Noms des fiches à supprimer (affichés dans la fenêtre) */
  names: string[];
  run: (typed: string) => Promise<ActionResult<{ done: number }>>;
  onDone?: () => void;
  size?: "sm" | "md";
  /** Après suppression d'une fiche ouverte : retour à la liste */
  redirectTo?: string;
}) {
  const t = useTranslations("Delete");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const count = names.length;
  const phrase = deletePhrase(entity, count);
  const ok = typed.trim() === phrase;

  return (
    // Les clics dans la fenêtre ne doivent pas ouvrir la ligne du tableau (les événements du portail remontent).
    <span className="contents" onClick={(e) => e.stopPropagation()}>
      {iconOnly ? (
        <button
          type="button"
          title={t("delete")}
          aria-label={t("delete")}
          onClick={(e) => {
            e.stopPropagation();
            setTyped("");
            setOpen(true);
          }}
          className="grid size-8 place-items-center rounded-lg text-danger hover:bg-danger-soft"
        >
          <Trash2 className="size-4" />
        </button>
      ) : (
        <Button size={size} variant="dangerOutline" onClick={() => { setTyped(""); setOpen(true); }}>
          <Trash2 />
          {count > 1 ? t("deleteN", { count }) : t("delete")}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t(`title.${entity}`, { count })} closeLabel={t("cancel")}>
          <p className="text-sm text-ink-2">{t(`body.${entity}`, { count })}</p>
          <ul className="scroll-thin mt-3 max-h-36 overflow-y-auto rounded-xl bg-chalk px-4 py-2 text-sm font-medium text-ink">
            {names.map((n, i) => <li key={`${n}-${i}`} className="py-0.5">{n}</li>)}
          </ul>
          <label className="mt-4 block text-sm text-ink-2">
            {t.rich("typePhrase", { phrase, b: (c) => <code className="rounded bg-danger-soft px-1.5 py-0.5 font-mono font-bold text-danger">{c}</code> })}
            <Input className="mt-2" autoFocus dir="ltr" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={phrase} aria-invalid={typed.length > 0 && !ok} />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              disabled={!ok}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await run(typed);
                  if (!r.ok) {
                    const n = r.fieldErrors?.count;
                    return void toast.error(te.has(r.error as "unknown") ? te(r.error as "unknown", { count: Number(n ?? 0) }) : te("unknown"));
                  }
                  toast.success(t("done", { count: r.data!.done }));
                  setOpen(false);
                  onDone?.();
                  if (redirectTo) router.push(redirectTo);
                  else router.refresh();
                })
              }
            >
              <Trash2 />
              {phrase}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </span>
  );
}

/** Suppression depuis la fiche d'une agence, d'un gestionnaire ou d'un client (retour à la liste ensuite). */
export function DeleteOneButton({ entity, id, name, listHref }: { entity: DeleteEntity; id: string; name: string; listHref: string }) {
  const run = async (typed: string) => {
    if (entity === "agency") return deleteAgencies([Number(id)], typed);
    if (entity === "manager") return deleteManagers([id], typed);
    if (entity === "car") return deleteCars([id], typed);
    if (entity === "reservation") return deleteReservations([id], typed);
    return deleteClients([id], typed);
  };
  return <DeleteButton entity={entity} names={[name]} run={run} size="md" redirectTo={listHref} />;
}
