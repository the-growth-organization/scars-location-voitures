"use client";

import { PenLine } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { SignaturePad } from "@/components/signature-pad";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { uploadFile } from "@/lib/upload-client";
import { formatDateTime } from "@/lib/utils";
import { signContract } from "@/server/actions/contract-signature";

export type SignatureView = { url: string | null; name: string | null; at: string | null };

/**
 * Bas du contrat : signature du client et signature de l'agence. Non signée : bouton « Faire signer »
 * (masqué à l'impression) ; signée : l'image, le nom du signataire et la date.
 */
export function ContractSignatures({ reservationId, client, agency, defaults, canSign, signer, cin }: { reservationId: string; client: SignatureView; agency: SignatureView; defaults: { client: string; agency: string }; canSign: boolean; signer: "client" | "agency"; cin: string }) {
  const t = useTranslations("Contract");
  // Le client ne signe que son cadre, l'équipe que celui de l'agence ; l'autre cadre attend sa signature.
  return (
    <section className="mt-10 grid grid-cols-2 gap-8" style={{ breakInside: "avoid" }}>
      <SignatureBox label={t("signClient")} who="client" view={client} reservationId={reservationId} defaultName={defaults.client} canSign={canSign && signer === "client"} waiting={t("waitingClient")} cin={cin} />
      <SignatureBox label={t("signAgency")} who="agency" view={agency} reservationId={reservationId} defaultName={defaults.agency} canSign={canSign && signer === "agency"} waiting={t("waitingAgency")} />
    </section>
  );
}

function SignatureBox({ label, who, view, reservationId, defaultName, canSign, waiting, cin: savedCin = "" }: { label: string; who: "client" | "agency"; view: SignatureView; reservationId: string; defaultName: string; canSign: boolean; waiting: string; cin?: string }) {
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

  const save = () =>
    start(async () => {
      const canvas = wrap.current?.querySelector<HTMLCanvasElement>("canvas[data-signature]");
      const blob = canvas ? await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png")) : null;
      if (!blob) return;
      try {
        const up = await uploadFile(new File([blob], "signature.png", { type: "image/png" }), "document");
        const r = await signContract({ reservationId, who, name, publicId: up.publicId, ...(needCin ? { idCardNumber: cin } : {}) });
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
        ) : (
          <span className="no-print" style={{ fontSize: 12, color: "#888" }}>{waiting}</span>
        )}
      </div>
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
            <SignaturePad onChange={setEmpty} />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t("close")}</Button>
            <Button disabled={empty || name.trim().length < 2 || (needCin && cin.trim().length < 4)} loading={pending} onClick={save}>
              <PenLine />
              {t("saveSignature")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
