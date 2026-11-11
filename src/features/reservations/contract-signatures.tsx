"use client";

import { FileUp, PenLine, Printer, Stamp, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { SignaturePad } from "@/components/signature-pad";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { uploadFile } from "@/lib/upload-client";
import { formatDateTime } from "@/lib/utils";
import { deleteMySavedSignature, markClientPaperSigned, mySavedSignature, signContract } from "@/server/actions/contract-signature";
import { cn } from "@/lib/utils";

export type SignatureView = { url: string | null; name: string | null; at: string | null };

/**
 * Bas du contrat : signature du client et signature de l'agence. Non signée : bouton « Faire signer »
 * (masqué à l'impression) ; signée : l'image, le nom du signataire et la date.
 */
export function ContractSignatures({ reservationId, client, agency, defaults, canSign, signer, cin, paperAt = null }: { reservationId: string; client: SignatureView; agency: SignatureView; defaults: { client: string; agency: string }; canSign: boolean; signer: "client" | "agency"; cin: string; /** Le client signe à la main sur le contrat imprimé */ paperAt?: string | null }) {
  const t = useTranslations("Contract");
  // Le client ne signe que son cadre, l'équipe que celui de l'agence ; l'autre cadre attend sa signature.
  return (
    <section className="mt-10 grid grid-cols-2 gap-8" style={{ breakInside: "avoid" }}>
      <SignatureBox label={t("signClient")} who="client" view={client} reservationId={reservationId} defaultName={defaults.client} canSign={canSign && signer === "client"} waiting={t("waitingClient")} cin={cin} paper={{ at: paperAt, canMark: canSign && signer === "agency" }} />
      <SignatureBox label={t("signAgency")} who="agency" view={agency} reservationId={reservationId} defaultName={defaults.agency} canSign={canSign && signer === "agency"} waiting={t("waitingAgency")} />
    </section>
  );
}

function SignatureBox({ label, who, view, reservationId, defaultName, canSign, waiting, cin: savedCin = "", paper }: { label: string; who: "client" | "agency"; view: SignatureView; reservationId: string; defaultName: string; canSign: boolean; waiting: string; cin?: string; paper?: { at: string | null; canMark: boolean } }) {
  const t = useTranslations("Contract");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  // Le n° de CIN est obligatoire sur le contrat : le client le saisit s'il manque.
  const [cin, setCin] = useState(savedCin);
  const needCin = who === "client";
  const [empty, setEmpty] = useState(true);
  const [pending, start] = useTransition();
  const wrap = useRef<HTMLDivElement>(null);
  // Agence : dessiner, réutiliser sa signature enregistrée, ou importer une image (signature tamponnée).
  const staffSide = who === "agency";
  const [mode, setMode] = useState<"draw" | "saved" | "import">("draw");
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  // Aperçu de l'image importée (adresse locale, libérée quand on en choisit une autre).
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const pickFile = (f: File | null) => {
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFile(f);
    setFilePreview(f ? URL.createObjectURL(f) : null);
  };
  const [keep, setKeep] = useState(false);
  useEffect(() => {
    if (!open || !staffSide) return;
    mySavedSignature().then((r) => {
      if (!r.ok) return;
      setSavedUrl(r.data!.url);
      if (r.data!.url) setMode("saved");
    });
  }, [open, staffSide]);
  const ready = mode === "draw" ? !empty : mode === "saved" ? Boolean(savedUrl) : Boolean(file);

  const togglePaper = (on: boolean) =>
    start(async () => {
      const r = await markClientPaperSigned(reservationId, on);
      if (!r.ok) return void toast.error(te.has(r.error as "unknown") ? te(r.error as "unknown") : te("unknown"));
      toast.success(t(on ? "paperOn" : "paperOff"));
      router.refresh();
    });

  const save = () =>
    start(async () => {
      try {
        let publicId: string | undefined;
        if (mode === "draw") {
          const canvas = wrap.current?.querySelector<HTMLCanvasElement>("canvas[data-signature]");
          const blob = canvas ? await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png")) : null;
          if (!blob) return;
          publicId = (await uploadFile(new File([blob], "signature.png", { type: "image/png" }), "document")).publicId;
        } else if (mode === "import") {
          if (!file) return;
          publicId = (await uploadFile(file, "document")).publicId;
        }
        const r = await signContract({ reservationId, who, name, publicId, useSaved: mode === "saved", saveAsMine: staffSide && keep && mode !== "saved", ...(needCin ? { idCardNumber: cin } : {}) });
        if (!r.ok) return void toast.error(te.has(r.error as "unknown") ? te(r.error as "unknown") : te("unknown"));
        toast.success(t("signed"));
        setOpen(false);
        router.refresh();
      } catch (err) {
        // Envoi de l'image (Cloudinary) : message précis si on le connaît, sinon message générique.
        const code = (err as Error).message;
        toast.error(te.has(code as "unknown") ? te(code as "unknown") : te("upload_failed"));
        console.error("[contrat] signature", err);
      }
    });

  return (
    <div>
      <p style={{ fontWeight: 700, marginBottom: 6 }}>{label}</p>
      <div style={{ border: "1px solid #bbb", borderRadius: 6, height: 120, display: "flex", alignItems: "center", justifyContent: "center", background: "#fff" }}>
        {view.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={view.url} alt={label} style={{ maxHeight: 110, maxWidth: "100%" }} />
        ) : canSign ? (
          <Button type="button" size="sm" variant="outline" className="no-print" onClick={() => setOpen(true)}>
            <PenLine />
            {t("signNow")}
          </Button>
        ) : paper?.at ? (
          // Signature à la main : le cadre reste vide à l'impression.
          <span className="no-print" style={{ fontSize: 12, color: "#888" }}>{t("paperBox")}</span>
        ) : (
          <span className="no-print" style={{ fontSize: 12, color: "#888" }}>{waiting}</span>
        )}
      </div>
      {/* Le client ne signe pas en ligne : l'agence imprime et fait signer à la main. */}
      {paper?.canMark && !view.url && (
        <div className="no-print mt-2 flex flex-wrap items-center gap-2">
          {paper.at ? (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
                <Printer />
                {t("paperPrint")}
              </Button>
              <button type="button" disabled={pending} onClick={() => togglePaper(false)} className="text-xs font-semibold text-ink-3 underline-offset-2 hover:underline">
                {t("paperUndo")}
              </button>
            </>
          ) : (
            <Button type="button" size="sm" variant="outline" loading={pending} onClick={() => togglePaper(true)}>
              <Printer />
              {t("paperMark")}
            </Button>
          )}
        </div>
      )}
      <p style={{ fontSize: 12, color: "#555", marginTop: 6 }}>
        {view.name ? `${view.name}${view.at ? ` · ${formatDateTime(view.at, locale)}` : ""}` : t("readApproved")}
      </p>
      {needCin && savedCin ? <p style={{ fontSize: 12, color: "#555" }}>{t("cinNumber")} : {savedCin}</p> : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={label} description={t("signHint")} closeLabel={t("close")}>
          <div ref={wrap} className="space-y-4">
            <Field label={t("signerName")} required>{(f) => <Input {...f} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            {needCin && (
              <Field label={t("cinNumber")} required hint={t("cinHint")}>
                {(f) => <Input {...f} dir="ltr" value={cin} onChange={(e) => setCin(e.target.value.toUpperCase())} />}
              </Field>
            )}
            {staffSide && (
              <div className="inline-flex flex-wrap rounded-xl border border-mist bg-chalk p-1 text-xs font-semibold" role="group">
                {([["draw", PenLine], ["saved", Stamp], ["import", FileUp]] as const).map(([m, Icon]) => (
                  <button key={m} type="button" aria-pressed={mode === m} disabled={m === "saved" && !savedUrl} onClick={() => setMode(m)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 disabled:opacity-40", mode === m ? "bg-paper text-majorelle shadow-sm" : "text-ink-3 hover:text-ink")}>
                    <Icon className="size-3.5" />
                    {t(`sigMode.${m}`)}
                  </button>
                ))}
              </div>
            )}
            {mode === "draw" && <SignaturePad onChange={setEmpty} />}
            {mode === "saved" && savedUrl && (
              <div className="rounded-xl border border-mist bg-white p-3 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={savedUrl} alt={t("sigMode.saved")} className="mx-auto max-h-32" />
                <button
                  type="button"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-danger hover:underline"
                  onClick={async () => {
                    if ((await deleteMySavedSignature()).ok) {
                      setSavedUrl(null);
                      setMode("draw");
                      toast.success(t("sigDeleted"));
                    }
                  }}
                >
                  <Trash2 className="size-3.5" />
                  {t("sigDelete")}
                </button>
              </div>
            )}
            {mode === "import" && (
              <div className="rounded-xl border border-dashed border-mist-2 bg-white p-4 text-center">
                {filePreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={filePreview} alt="" className="mx-auto mb-2 max-h-32" />
                ) : (
                  <p className="mb-2 text-xs text-ink-3">{t("sigImportHint")}</p>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-mist-2 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-chalk">
                  <FileUp className="size-3.5" />
                  {t("sigImportPick")}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
                </label>
              </div>
            )}
            {staffSide && mode !== "saved" && (
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="size-4 accent-majorelle" />
                {t("sigKeep")}
              </label>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t("close")}</Button>
            <Button disabled={!ready || name.trim().length < 2 || (needCin && cin.trim().length < 4)} loading={pending} onClick={save}>
              <PenLine />
              {t("saveSignature")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
