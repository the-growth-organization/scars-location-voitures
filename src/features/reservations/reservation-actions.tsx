"use client";

import { Ban, CalendarPlus, CheckCircle2, ClipboardCheck, Download, FileSignature, KeyRound, Printer, ShieldAlert, Undo2, XCircle } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { whatsappAccessLink } from "@/server/actions/client-access";
import { useTranslations } from "next-intl";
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
};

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

  const buttons: { action: Action; label: string; icon: typeof Ban; variant: "primary" | "dangerOutline" | "success" | "outline"; ask?: boolean }[] = [];
  if (status === "pending" && canValidate) {
    buttons.push({ action: "confirm", label: t("confirm"), icon: CheckCircle2, variant: "primary" });
    buttons.push({ action: "reject", label: t("reject"), icon: XCircle, variant: "dangerOutline", ask: true });
  }
  if (status === "confirmed") {
    buttons.push({ action: "pickup", label: t("markPickedUp"), icon: KeyRound, variant: "primary" });
    buttons.push({ action: "cancel", label: t("cancel"), icon: Ban, variant: "dangerOutline", ask: true });
  }
  if (status === "ongoing") buttons.push({ action: "return", label: t("markReturned"), icon: Undo2, variant: "success" });

  return (
    <div className="space-y-5">
      {status === "pending" && !canValidate && (
        <p className="rounded-xl bg-saffron/15 px-4 py-3 text-sm text-saffron-ink">{responsible ? t("awaitingValidationBy", { name: responsible }) : t("awaitingValidation")}</p>
      )}
      {fromEmail === "confirm" && <p className="rounded-xl bg-majorelle/10 px-4 py-3 text-sm font-medium text-majorelle">{t("decideFromEmail")}</p>}
      {buttons.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {buttons.map((b) => (
            <Button key={b.action} variant={b.variant} className={fromEmail === b.action ? "ring-4 ring-majorelle/30" : undefined} loading={pending && !asking} onClick={() =>
                b.action === "pickup" ? setLicenseOpen(true) : b.action === "confirm" ? setInspecting("departure") : b.action === "return" ? setInspecting("return") : b.ask ? setAsking(b.action) : run(b.action)
              }>
              <b.icon />
              {b.label}
            </Button>
          ))}
        </div>
      )}
      {more.blacklisted && (
        <p className="flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <span><span className="font-semibold">{t("blacklistedClient")}</span> {more.blacklisted}</span>
        </p>
      )}
      {/* Contrat, états des lieux, prolongation */}
      <div className="flex flex-wrap gap-2">
        {/* Contrat : à signer par l'agence, puis à consulter ; une fois co-signé, seul le PDF co-signé reste. */}
        {!more.contractFinal && (
          <Button asChild size="sm" variant={more.agencySigned ? "outline" : "primary"}>
            <Link href={`/contract/${id}`} target="_blank" rel="noopener"><FileSignature />{t(more.agencySigned ? "contractView" : "contractSign")}</Link>
          </Button>
        )}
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
        {(status === "confirmed" || status === "ongoing") && (
          <Button asChild size="sm" variant="outline">
            <Link href={`${more.base}/fleet/${more.carId}?tab=inspections&new=departure&reservation=${id}`}><ClipboardCheck />{t("inspectionDeparture")}</Link>
          </Button>
        )}
        {(status === "ongoing" || status === "completed") && (
          <Button asChild size="sm" variant="outline">
            <Link href={`${more.base}/fleet/${more.carId}?tab=inspections&new=return&reservation=${id}`}><ClipboardCheck />{t("inspectionReturn")}</Link>
          </Button>
        )}
        {(status === "confirmed" || status === "ongoing") && (
          <Button size="sm" variant="outline" onClick={() => setExtendOpen(true)}><CalendarPlus />{t("extend")}</Button>
        )}
      </div>
      {more.whatsapp && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">{t("whatsappTitle")}</p>
          <div className="flex flex-wrap gap-2">
            {(status === "rejected" ? (["rejected"] as const) : (["received", "confirm", "reminder", "return"] as const)).map((k) => (
              <a
                key={k}
                href={more.whatsapp![k]}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-3 text-[13px] font-semibold text-[#128C4B] hover:bg-[#25D366]/20 dark:text-[#5BE38E]"
              >
                <WhatsAppIcon className="size-4" />
                {t(`wa.${k}`)}
              </a>
            ))}
            {status !== "rejected" && status !== "cancelled" && (
              <WaAccessButton id={id} purpose="access" label={t("wa.access")} />
            )}
            {(status === "confirmed" || status === "ongoing" || status === "completed") && (
              <WaAccessButton id={id} purpose="contract" label={t("wa.contract")} />
            )}
          </div>
        </div>
      )}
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

/** Lien d'accès personnel (48 h, usage unique) envoyé par WhatsApp : réservation ou contrat à signer. */
function WaAccessButton({ id, purpose, label }: { id: string; purpose: "access" | "contract"; label: string }) {
  const te = useTranslations("Errors");
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        // Fenêtre ouverte tout de suite (sinon bloquée par le navigateur), puis dirigée vers WhatsApp.
        const w = window.open("about:blank", "_blank");
        setBusy(true);
        try {
          const r = await whatsappAccessLink(id, purpose);
          if (!r.ok) {
            w?.close();
            return void toast.error(te(r.error as "unknown"));
          }
          if (w) w.location.href = r.data!.url;
          else window.location.href = r.data!.url;
        } finally {
          setBusy(false);
        }
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#25D366]/40 bg-white px-3 text-[13px] font-semibold text-[#128C4B] hover:bg-[#25D366]/10 disabled:opacity-60 dark:bg-transparent dark:text-[#5BE38E]"
    >
      {purpose === "contract" ? <FileSignature className="size-4" /> : <KeyRound className="size-4" />}
      {label}
    </button>
  );
}
