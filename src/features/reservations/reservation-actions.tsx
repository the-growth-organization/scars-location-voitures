"use client";

import { Ban, BellRing, CalendarPlus, Check, CheckCheck, CheckCircle2, RotateCcw, ClipboardCheck, Download, FileSignature, KeyRound, Mail, MessageSquare, Printer, ShieldAlert, Undo2, XCircle } from "lucide-react";
import { remindClient, type ReminderKind } from "@/server/actions/client-reminders";
import { markClientPaperSigned } from "@/server/actions/contract-signature";
import { cn } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Link, useRouter } from "@/i18n/navigation";
import type { ReservationStatus } from "@/db/schema";
import { extendReservation, saveInternalNote, transitionReservation } from "@/server/actions/reservations";
import { signContract } from "@/server/actions/contract-signature";
import { InspectionDialog, type InspectionReservation } from "@/features/fleet/car-file/inspections-tab";
import { SignaturePad } from "@/components/signature-pad";
import { uploadFile } from "@/lib/upload-client";
import { downloadElementPdf } from "@/lib/pdf-capture";

export type ReservationExtras = {
  base: string;
  carId: string;
  endDate: string;
  blacklisted: string | null;
  license: { number: string; expiresOn: string };
  /** Liens WhatsApp pré-remplis (confirmation, rappel la veille, retour) ; null sans numéro */
  /** Contrat signé par l'agence et par le client */
  contractFinal: boolean;
  whatsapp: { received: string; confirm: string; reminder: string; return: string; rejected: string } | null;
  /** Pour l'état des lieux saisi avant de confirmer ou d'enregistrer le retour */
  carMileage: number;
  reservation: InspectionReservation;
  /** Contrat déjà signé par l'agence (sinon l'agent signe à la remise des clés) */
  agencySigned: boolean;
  /** Nom proposé pour la signature de l'agence */
  agentName: string;
  clientSigned: boolean;
  /** Signature du client sur le contrat imprimé */
  paperSigned: boolean;
  clientSignedOnline: boolean;
  docsComplete: boolean;
  /** Étape en cours (voir reservationSteps) */
  step: { done: boolean[]; current: number; stopped: boolean; finished: boolean };
  /** Canal pour prévenir le client */
  clientChannel: "email" | "whatsapp" | "sms" | null;
  /** Messages envoyés au client, avec leur suivi (envoyé, délivré, lu) */
  messages: SentMessage[];
};

export type SentMessage = { id: number; kind: string; channel: string; status: string; sentAt: string; deliveredAt: string | null; readAt: string | null; readVia: string | null };

/** Étape de chaque message envoyé au client. */
const MESSAGE_STEP: Record<string, number> = { received: 1, rejected: 1, cancelled: 1, confirmed: 2, contract_reminder: 2, contract_signed: 2, pickup_reminder: 3, return_reminder: 4 };

/** Envoyé ✓, délivré ✓✓, lu ✓✓ bleu (email ouvert, WhatsApp lu ou lien cliqué). */
function MessageStatus({ m }: { m: SentMessage }) {
  const t = useTranslations("Reservations");
  const locale = useLocale();
  const at = (iso: string) => new Date(iso).toLocaleString(locale, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const ChannelIcon = m.channel === "email" ? Mail : m.channel === "whatsapp" ? WhatsAppIcon : MessageSquare;
  const state = m.readAt ? "read" : m.status === "failed" ? "failed" : m.status === "skipped" ? "skipped" : m.deliveredAt ? "delivered" : m.status === "manual" ? "manual" : "sent";
  const title = [t(`msgKind.${m.kind}` as "msgKind.received"), t(`channel.${m.channel}` as "channel.email"), `${t("msg.sent")} ${at(m.sentAt)}`, m.deliveredAt ? `${t("msg.delivered")} ${at(m.deliveredAt)}` : null, m.readAt ? `${t("msg.read")} ${at(m.readAt)} (${t(`msg.via.${m.readVia ?? "pixel"}` as "msg.via.pixel")})` : null].filter(Boolean).join(" · ");
  return (
    <li title={title} className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium", state === "read" ? "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-300" : state === "failed" ? "border-danger/40 bg-danger-soft text-danger" : "border-mist bg-paper text-ink-2")}>
      <ChannelIcon className="size-3.5" />
      <span>{t(`msgKind.${m.kind}` as "msgKind.received")}</span>
      {state === "read" || state === "delivered" ? <CheckCheck className={cn("size-3.5", state === "read" ? "text-sky-500" : "text-ink-3")} /> : state === "failed" ? <XCircle className="size-3.5" /> : state === "sent" || state === "manual" ? <Check className="size-3.5 text-ink-3" /> : null}
      <span className="text-ink-3">{t(`msg.${state}` as "msg.sent")} · {at(m.readAt ?? m.deliveredAt ?? m.sentAt)}</span>
    </li>
  );
}

type Action = "confirm" | "reject" | "pickup" | "return" | "cancel";

export function ReservationActions({
  id,
  status,
  internalNote,
  canValidate,
  responsible,
  more,
  openPickup = false,
  openReturn = false,
  decide = null,
}: {
  /** Ouvre l'état des lieux de retour (depuis la liste) */
  openReturn?: boolean;
  /** Arrivée depuis l'email (bouton Accepter ou Refuser) */
  decide?: "confirm" | "reject" | null;
  id: string;
  status: ReservationStatus;
  internalNote: string | null;
  canValidate: boolean;
  responsible: string | null;
  more: ReservationExtras;
  /** Ouvre la vérification du permis à l'arrivée (depuis la liste) */
  openPickup?: boolean;
}) {
  const t = useTranslations("Reservations");
  const tst = useTranslations("Steps");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const fromEmail = status === "pending" && canValidate ? decide : null;
  const [asking, setAsking] = useState<Action | null>(fromEmail === "reject" ? "reject" : null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState(internalNote ?? "");
  const [licenseOpen, setLicenseOpen] = useState(openPickup && status === "confirmed");
  const [extendOpen, setExtendOpen] = useState(false);
  // État des lieux obligatoire : de départ avant de confirmer, de retour avant d'enregistrer la restitution.
  const [inspecting, setInspecting] = useState<"departure" | "return" | null>(
    fromEmail === "confirm" ? "departure" : openReturn && status === "ongoing" ? "return" : null,
  );
  const [pdfBusy, setPdfBusy] = useState(false);

  const run = (action: Action, opts: { reason?: string; license?: unknown } = {}) =>
    start(async () => {
      const res = await transitionReservation(id, action, opts);
      if (res.ok) {
        toast.success(t("updated"));
        setAsking(null);
        setReason("");
        setLicenseOpen(false);
        router.refresh();
      } else toast.error(te(res.error as "unknown"));
    });

  // Prévenir le client par son canal (email, sinon WhatsApp, sinon SMS).
  const [reminding, setReminding] = useState<ReminderKind | null>(null);
  const [paperBusy, setPaperBusy] = useState(false);
  const locale = useLocale();
  // Revenir à une étape précédente le temps de refaire une action, puis retourner à l'étape en cours.
  const [revisit, setRevisit] = useState<number | null>(null);
  const remind = async (kind: ReminderKind) => {
    setReminding(kind);
    try {
      const r = await remindClient(id, kind);
      if (!r.ok) return void toast.error(te.has(r.error as "unknown") ? te(r.error as "unknown") : te("unknown"));
      if (r.data!.waLink) window.open(r.data!.waLink, "_blank", "noopener");
      else toast.success(t("remindSent", { channel: t(`channel.${r.data!.channel}`) }));
      router.refresh();
    } finally {
      setReminding(null);
    }
  };
  const ChannelIcon = more.clientChannel === "email" ? Mail : more.clientChannel === "whatsapp" ? WhatsAppIcon : MessageSquare;
  const remindAction = (kind: ReminderKind, label: string) => ({
    id: kind,
    label: more.clientChannel ? `${label} (${t(`channel.${more.clientChannel}`)})` : label,
    icon: more.clientChannel ? ChannelIcon : BellRing,
    disabled: !more.clientChannel,
    busy: reminding === kind,
    onClick: () => void remind(kind),
  });
  type StepAction = { id: string; label: string; icon: React.ComponentType<{ className?: string }>; variant?: "primary" | "dangerOutline" | "success" | "outline"; href?: string; newTab?: boolean; disabled?: boolean; busy?: boolean; onClick?: () => void };
  const stepGroups: { step: number; key: "validation" | "contract" | "pickup" | "return"; actions: StepAction[] }[] = [
    {
      step: 1,
      key: "validation",
      actions: [
        { id: "confirm", label: t("confirm"), icon: CheckCircle2, variant: "primary", disabled: !canValidate || status !== "pending", busy: pending && !asking, onClick: () => setInspecting("departure") },
        { id: "reject", label: t("reject"), icon: XCircle, variant: "dangerOutline", disabled: !canValidate || status !== "pending", onClick: () => setAsking("reject") },
        remindAction("received", t("remind.received")),
      ],
    },
    {
      step: 2,
      key: "contract",
      actions: [
        { id: "sign", label: t(more.agencySigned ? "contractView" : "contractSign"), icon: FileSignature, variant: more.agencySigned ? "outline" : "primary", href: `/contract/${id}`, newTab: true },
        ...(!more.clientSigned || !more.docsComplete ? [remindAction("contract_reminder", t("remind.contract"))] : []),
        // Le client ne signe pas en ligne : l'agence signe, imprime, et il signe à la main en agence.
        ...(!more.clientSignedOnline
          ? [
              {
                id: "paper",
                label: t(more.paperSigned ? "paperDone" : "paperMark"),
                icon: Printer,
                busy: paperBusy,
                onClick: async () => {
                  setPaperBusy(true);
                  const r = await markClientPaperSigned(id, !more.paperSigned);
                  setPaperBusy(false);
                  if (!r.ok) return void toast.error(te.has(r.error as "unknown") ? te(r.error as "unknown") : te("unknown"));
                  if (!more.paperSigned) window.open(`/${locale}/contract/${id}`, "_blank", "noopener");
                  router.refresh();
                },
              } satisfies StepAction,
            ]
          : []),
      ],
    },
    {
      step: 3,
      key: "pickup",
      actions: [
        { id: "pickup", label: t("markPickedUp"), icon: KeyRound, variant: "primary", disabled: status !== "confirmed", busy: pending && !asking, onClick: () => setLicenseOpen(true) },
        { id: "inspection-departure", label: t("inspectionDeparture"), icon: ClipboardCheck, href: `${more.base}/fleet/${more.carId}?tab=inspections&new=departure&reservation=${id}` },
        remindAction("pickup_reminder", t("remind.pickup")),
      ],
    },
    {
      step: 4,
      key: "return",
      actions: [
        { id: "return", label: t("markReturned"), icon: Undo2, variant: "success", disabled: status !== "ongoing", busy: pending && !asking, onClick: () => setInspecting("return") },
        { id: "inspection-return", label: t("inspectionReturn"), icon: ClipboardCheck, href: `${more.base}/fleet/${more.carId}?tab=inspections&new=return&reservation=${id}` },
        { id: "extend", label: t("extend"), icon: CalendarPlus, onClick: () => setExtendOpen(true) },
        remindAction("return_reminder", t("remind.return")),
      ],
    },
  ];

  return (
    <div className="space-y-5">
      {status === "pending" && !canValidate && (
        <p className="rounded-xl bg-saffron/15 px-4 py-3 text-sm text-saffron-ink">{responsible ? t("awaitingValidationBy", { name: responsible }) : t("awaitingValidation")}</p>
      )}
      {fromEmail === "confirm" && <p className="rounded-xl bg-majorelle/10 px-4 py-3 text-sm font-medium text-majorelle">{t("decideFromEmail")}</p>}
      {more.blacklisted && (
        <p className="flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span><span className="font-semibold">{t("blacklistedClient")}</span> {more.blacklisted}</span>
        </p>
      )}
      {/* Actions par étape : seules celles de l'étape en cours (ou d'une étape sautée) sont actives. */}
      <ol className="space-y-2">
        {stepGroups.map((g) => {
          const state = more.step.stopped ? "off" : g.step === more.step.current ? "current" : more.step.done[g.step] ? "done" : g.step < more.step.current ? "missed" : "off";
          const reopened = revisit === g.step;
          const active = state === "current" || state === "missed" || reopened;
          const canReopen = !active && g.step < more.step.current && !more.step.stopped;
          const sent = more.messages.filter((m) => MESSAGE_STEP[m.kind] === g.step);
          return (
            <li
              key={g.step}
              className={cn(
                "rounded-2xl border p-3",
                state === "current" || reopened ? "border-majorelle/50 bg-majorelle-soft/30" : state === "missed" ? "border-saffron/50 bg-saffron/10" : "border-mist",
              )}
            >
              <p className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wide text-ink-2 uppercase">
                <span className={cn("grid size-5 place-items-center rounded-full text-[11px] text-white", state === "done" ? "bg-palm" : state === "current" ? "bg-majorelle" : state === "missed" ? "bg-saffron" : "bg-mist-2")}>
                  {state === "done" ? <Check className="size-3" /> : g.step + 1}
                </span>
                {tst(`staff.${g.key}`)}
                {state === "done" && <span className="font-medium normal-case text-palm">· {tst("done")}</span>}
                {state === "missed" && <span className="font-medium normal-case text-saffron-ink">· {tst("missed")}</span>}
                {canReopen && (
                  <button type="button" onClick={() => setRevisit(g.step)} className="ms-auto inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold normal-case text-majorelle hover:bg-majorelle-soft">
                    <RotateCcw className="size-3" />
                    {t("reopenStep")}
                  </button>
                )}
                {reopened && (
                  <button type="button" onClick={() => setRevisit(null)} className="ms-auto inline-flex items-center gap-1 rounded-lg bg-majorelle px-2 py-0.5 text-[11px] font-semibold normal-case text-white dark:text-[#0f1322]">
                    {t("backToCurrent", { n: Math.min(more.step.current, 4) + 1 })}
                  </button>
                )}
              </p>
              <div className={cn("flex flex-wrap gap-2", !active && "opacity-60")}>
                {g.actions.map((x) => (
                  <span key={x.id} title={active ? undefined : t("stepOnly", { n: g.step + 1 })}>
                    {x.href && active ? (
                      <Button asChild size="sm" variant={x.variant ?? "outline"}>
                        <Link href={x.href} target={x.newTab ? "_blank" : undefined} rel={x.newTab ? "noopener" : undefined}><x.icon />{x.label}</Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant={x.variant ?? "outline"} disabled={!active || x.disabled} loading={x.busy} className={fromEmail && x.id === fromEmail ? "ring-4 ring-majorelle/30" : undefined} onClick={x.onClick}>
                        <x.icon />
                        {x.label}
                      </Button>
                    )}
                  </span>
                ))}
              </div>
              {sent.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t("sentMessages")}>
                  {sent.slice(0, 4).map((m) => <MessageStatus key={m.id} m={m} />)}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {/* Documents : toujours disponibles. */}
      <div className="flex flex-wrap gap-2">
        {more.contractFinal ? (
          <Button asChild size="sm" className="bg-palm text-white hover:bg-palm/90">
            <Link href={`/contract/${id}?download=1`} target="_blank" rel="noopener"><FileSignature />{t("contractFinal")}</Link>
          </Button>
        ) : (
          <Button asChild size="sm" variant="outline">
            <Link href={`/contract/${id}?download=1`} target="_blank" rel="noopener"><Download />{t("contractPdf")}</Link>
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          loading={pdfBusy}
          onClick={async () => {
            const el = document.getElementById("reservation-sheet");
            if (!el) return;
            setPdfBusy(true);
            try {
              await downloadElementPdf(el, `reservation-${more.reservation.reference}`);
            } finally {
              setPdfBusy(false);
            }
          }}
        >
          <Download />
          {t("reservationPdf")}
        </Button>
        {status === "confirmed" && (
          <Button size="sm" variant="dangerOutline" onClick={() => setAsking("cancel")}><Ban />{t("cancel")}</Button>
        )}
      </div>
      <div>
        <Field label={t("internalNote")}>{(p) => <Textarea {...p} value={note} onChange={(x) => setNote(x.target.value)} rows={3} />}</Field>
        <div className="mt-2 flex justify-end">
          <Button
            variant="outline"
            size="sm"
            disabled={note === (internalNote ?? "")}
            onClick={() => start(async () => {
              const r = await saveInternalNote(id, note);
              if (r.ok) { toast.success(tc("saved")); router.refresh(); } else toast.error(te(r.error as "unknown"));
            })}
          >
            {tc("save")}
          </Button>
        </div>
      </div>

      <LicenseDialog
        open={licenseOpen}
        onOpenChange={setLicenseOpen}
        initial={more.license}
        endDate={more.endDate}
        blocked={Boolean(more.blacklisted)}
        pending={pending}
        agencySigned={more.agencySigned}
        agentName={more.agentName}
        onConfirm={(license, agencySignature) =>
          start(async () => {
            // Remise des clés : l'agent signe le contrat au nom de l'agence, puis le client est invité à le signer.
            if (agencySignature) {
              try {
                const up = await uploadFile(new File([agencySignature.blob], "signature.png", { type: "image/png" }), "document");
                const s = await signContract({ reservationId: id, who: "agency", name: agencySignature.name, publicId: up.publicId });
                if (!s.ok && s.error !== "already_signed") return void toast.error(te(s.error as "unknown"));
              } catch (err) {
                return void toast.error(te(((err as Error).message as "unknown") || "unknown"));
              }
            }
            const res = await transitionReservation(id, "pickup", { license });
            if (!res.ok) return void toast.error(te(res.error as "unknown"));
            toast.success(t("pickedUpSigned"));
            setLicenseOpen(false);
            router.refresh();
          })
        }
      />
      {inspecting && (
        <InspectionDialog
          carId={more.carId}
          kind={inspecting}
          reservationId={id}
          reservations={[more.reservation]}
          currentMileage={more.carMileage}
          lock
          title={inspecting === "departure" ? t("confirmInspectionTitle") : t("returnInspectionTitle")}
          submitLabel={inspecting === "departure" ? t("confirmInspectionSubmit") : t("returnInspectionSubmit")}
          onClose={() => setInspecting(null)}
          onSaved={async () => {
            const next = inspecting === "departure" ? "confirm" : "return";
            setInspecting(null);
            run(next);
          }}
        />
      )}
      <ExtendDialog open={extendOpen} onOpenChange={setExtendOpen} id={id} endDate={more.endDate} />
      <Dialog open={asking !== null} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent title={asking === "reject" ? t("rejectTitle") : t("cancel")} closeLabel={tc("close")}>
          <Field label={t("reasonLabel")} required>{(p) => <Textarea {...p} autoFocus value={reason} onChange={(x) => setReason(x.target.value)} />}</Field>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAsking(null)}>{tc("back")}</Button>
            <Button variant="danger" disabled={reason.trim().length < 3} loading={pending} onClick={() => asking && run(asking, { reason })}>
              {asking === "reject" ? t("reject") : t("cancel")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const NEXT_STATUS: Record<Action, ReservationStatus> = { confirm: "confirmed", reject: "rejected", pickup: "ongoing", return: "completed", cancel: "cancelled" };

/** Actions rapides dans la colonne du tableau ; la ligne affiche le nouvel état tout de suite (onDone). */
export function ReservationRowActions({ id, status, canValidate, onDone, detailHref, endDate }: { id: string; status: ReservationStatus; canValidate: boolean; onDone: (next: ReservationStatus) => void; detailHref: string; endDate: string }) {
  const t = useTranslations("Reservations");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [extending, setExtending] = useState(false);

  const run = (action: Action, opts: { reason?: string } = {}) =>
    start(async () => {
      const res = await transitionReservation(id, action, opts);
      if (res.ok) {
        toast.success(t("updated"));
        onDone(NEXT_STATUS[action]);
        setAsking(null);
        setReason("");
        router.refresh();
      } else toast.error(te(res.error as "unknown"));
    });

  const items: { action: Action; label: string; icon: typeof Ban; tone: string; ask?: boolean }[] = [];
  if (status === "pending" && canValidate) {
    items.push({ action: "confirm", label: t("confirm"), icon: CheckCircle2, tone: "text-palm hover:bg-palm-soft" });
    items.push({ action: "reject", label: t("reject"), icon: XCircle, tone: "text-ink-3 hover:bg-danger-soft hover:text-danger", ask: true });
  }
  if (status === "confirmed") {
    items.push({ action: "pickup", label: t("markPickedUp"), icon: KeyRound, tone: "text-majorelle hover:bg-majorelle-soft" });
    items.push({ action: "cancel", label: t("cancel"), icon: Ban, tone: "text-ink-3 hover:bg-danger-soft hover:text-danger", ask: true });
  }
  if (status === "ongoing") items.push({ action: "return", label: t("markReturned"), icon: Undo2, tone: "text-palm hover:bg-palm-soft" });
  const canExtend = status === "confirmed" || status === "ongoing";


  return (
    <div className="flex items-center justify-end gap-1">
      {items.map((b) => (
        <button
          key={b.action}
          type="button"
          disabled={pending}
          // La remise des clés passe par la vérification du permis, sur la fiche de la réservation.
          // Remise des clés (permis + signature), confirmation et retour (état des lieux) se font sur la fiche.
          onClick={() =>
            b.action === "pickup"
              ? router.push(`${detailHref}?pickup=1`)
              : b.action === "confirm"
                ? router.push(`${detailHref}?decide=confirm`)
                : b.action === "return"
                  ? router.push(`${detailHref}?return=1`)
                  : b.ask
                    ? setAsking(b.action)
                    : run(b.action)
          }
          title={b.label}
          aria-label={b.label}
          className={`grid size-8 place-items-center rounded-lg disabled:opacity-50 ${b.tone}`}
        >
          <b.icon className="size-4" />
        </button>
      ))}
      {/* Impression complète de la réservation (détails et états des lieux). */}
      <Link href={`/print/reservation/${id}`} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()} title={t("printReservation")} aria-label={t("printReservation")} className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-mist">
        <Printer className="size-4" />
      </Link>
      {canExtend && (
        <button type="button" onClick={() => setExtending(true)} title={t("extend")} aria-label={t("extend")} className="grid size-8 place-items-center rounded-lg text-majorelle hover:bg-majorelle-soft">
          <CalendarPlus className="size-4" />
        </button>
      )}
      <ExtendDialog open={extending} onOpenChange={setExtending} id={id} endDate={endDate} />
      <Dialog open={asking !== null} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent title={asking === "reject" ? t("rejectTitle") : t("cancel")} closeLabel={tc("close")}>
          <Field label={t("reasonLabel")} required>
            {(p) => <Textarea {...p} autoFocus value={reason} onChange={(x) => setReason(x.target.value)} />}
          </Field>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAsking(null)}>{tc("cancel")}</Button>
            <Button variant="danger" disabled={reason.trim().length < 3} loading={pending} onClick={() => asking && run(asking, { reason })}>
              {asking === "reject" ? t("reject") : t("cancel")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Remise des clés : le permis est vérifié (numéro, validité jusqu'au retour, original présenté). */
function LicenseDialog({
  open,
  onOpenChange,
  initial,
  endDate,
  blocked,
  pending,
  onConfirm,
  agencySigned,
  agentName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial: { number: string; expiresOn: string };
  endDate: string;
  blocked: boolean;
  pending: boolean;
  agencySigned: boolean;
  agentName: string;
  onConfirm: (license: { number: string; expiresOn: string; checked: true }, agencySignature: { blob: Blob; name: string } | null) => void;
}) {
  const t = useTranslations("Reservations");
  const tc = useTranslations("Common");
  const [num, setNum] = useState(initial.number);
  const [exp, setExp] = useState(initial.expiresOn);
  const [checked, setChecked] = useState(false);
  const [signer, setSigner] = useState(agentName);
  const [sigEmpty, setSigEmpty] = useState(true);
  const sigRef = useRef<HTMLDivElement>(null);
  const expired = Boolean(exp) && exp < endDate;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("licenseTitle")} description={t("licenseBody")} closeLabel={tc("close")}>
        {blocked ? (
          <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{t("licenseBlacklisted")}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("licenseNumber")} required>{(p) => <Input {...p} dir="ltr" value={num} onChange={(x) => setNum(x.target.value)} />}</Field>
            <Field label={t("licenseExpires")} required error={expired ? t("licenseExpiredBefore") : undefined}>
              {(p) => <Input {...p} type="date" value={exp} onChange={(x) => setExp(x.target.value)} />}
            </Field>
            <Checkbox className="sm:col-span-2" checked={checked} onChange={(x) => setChecked(x.target.checked)} label={t("licenseChecked")} />
            {!agencySigned && (
              <div ref={sigRef} className="space-y-2 border-t border-mist pt-4 sm:col-span-2">
                <p className="text-sm font-semibold text-ink">{t("agencySignTitle")}</p>
                <p className="text-xs text-ink-3">{t("agencySignHint")}</p>
                <Field label={t("agencySigner")} required>{(p) => <Input {...p} value={signer} onChange={(x) => setSigner(x.target.value)} />}</Field>
                <SignaturePad onChange={setSigEmpty} />
              </div>
            )}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tc("cancel")}</Button>
          <Button
            disabled={blocked || !checked || num.trim().length < 3 || !exp || expired || (!agencySigned && (sigEmpty || signer.trim().length < 2))}
            loading={pending}
            onClick={async () => {
              let sig: { blob: Blob; name: string } | null = null;
              if (!agencySigned) {
                const canvas = sigRef.current?.querySelector<HTMLCanvasElement>("canvas[data-signature]");
                const blob = canvas ? await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png")) : null;
                if (blob) sig = { blob, name: signer.trim() };
              }
              onConfirm({ number: num.trim(), expiresOn: exp, checked: true }, sig);
            }}
          >
            <KeyRound />
            {t("markPickedUp")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Prolongation : nouvelle date de retour, prix recalculé. */
function ExtendDialog({ open, onOpenChange, id, endDate }: { open: boolean; onOpenChange: (o: boolean) => void; id: string; endDate: string }) {
  const t = useTranslations("Reservations");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [date, setDate] = useState("");
  const [pending, start] = useTransition();
  const min = new Date(new Date(`${endDate}T12:00:00`).getTime() + 86_400_000).toISOString().slice(0, 10);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("extendTitle")} description={t("extendBody")} closeLabel={tc("close")}>
        <Field label={t("newEndDate")} required>{(p) => <Input {...p} type="date" min={min} value={date} onChange={(x) => setDate(x.target.value)} />}</Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tc("cancel")}</Button>
          <Button
            disabled={!date || date < min}
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await extendReservation(id, date);
                if (!r.ok) return void toast.error(te(r.error as "unknown"));
                toast.success(t("extended", { days: r.data!.days }));
                onOpenChange(false);
                router.refresh();
              })
            }
          >
            <CalendarPlus />
            {t("extend")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

