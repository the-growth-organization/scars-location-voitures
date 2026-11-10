"use client";

import { Check, Copy, Download, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { SOCIAL_ICONS } from "@/components/social-links";

type Network = "facebook" | "x" | "linkedin" | "instagram" | "tiktok";
const NETWORKS: Network[] = ["facebook", "x", "linkedin", "instagram", "tiktok"];

/**
 * Publier une voiture sur les réseaux sociaux.
 * Facebook, X et LinkedIn : fenêtre de partage du réseau avec le lien de la voiture (sa photo principale s'affiche dans l'aperçu).
 * Instagram et TikTok n'acceptent pas de lien de partage : le texte est copié et la photo téléchargée
 * (ou partagée directement depuis un téléphone), puis le réseau s'ouvre pour publier.
 */
export function CarShareButton({ url, caption: initialCaption, photo, filename }: { url: string; caption: string; photo: string | null; filename: string }) {
  const t = useTranslations("CarShare");
  const [open, setOpen] = useState(false);
  const [caption, setCaption] = useState(initialCaption);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${caption}\n${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      return true;
    } catch {
      return false;
    }
  };

  const photoFile = async () => {
    if (!photo) return null;
    try {
      const res = await fetch(photo);
      const blob = await res.blob();
      const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
      return new File([blob], `${filename}.${ext}`, { type: blob.type || "image/jpeg" });
    } catch {
      return null;
    }
  };

  const downloadPhoto = async () => {
    const f = await photoFile();
    if (!f) return void (photo && window.open(photo, "_blank", "noopener"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const publish = async (n: Network) => {
    const u = encodeURIComponent(url);
    const text = encodeURIComponent(caption);
    if (n === "facebook") return void window.open(`https://www.facebook.com/sharer/sharer.php?u=${u}`, "_blank", "noopener,width=640,height=600");
    if (n === "x") return void window.open(`https://x.com/intent/post?text=${text}&url=${u}`, "_blank", "noopener,width=640,height=600");
    if (n === "linkedin") return void window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${u}`, "_blank", "noopener,width=640,height=640");
    // Instagram / TikTok : partage natif du téléphone (photo + texte) si possible, sinon texte copié + photo téléchargée.
    const f = await photoFile();
    if (f && typeof navigator.canShare === "function" && navigator.canShare({ files: [f] })) {
      try {
        await copy();
        await navigator.share({ files: [f], text: `${caption}\n${url}` });
        return;
      } catch {
        /* partage annulé : on continue avec la méthode classique */
      }
    }
    await copy();
    await downloadPhoto();
    toast.success(t("readyToPost", { network: SOCIAL_ICONS[n].label }));
    window.open(n === "instagram" ? "https://www.instagram.com/" : "https://www.tiktok.com/upload", "_blank", "noopener");
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Share2 />
        {t("publish")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t("title")} description={t("hint")} closeLabel={t("close")}>
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="mb-3 aspect-[16/9] w-full rounded-xl object-cover" />
          )}
          <label className="mb-1 block text-xs font-semibold text-ink-3" htmlFor="share-caption">{t("caption")}</label>
          <Textarea id="share-caption" rows={4} value={caption} onChange={(e) => setCaption(e.target.value)} />
          <p className="mt-1 truncate text-xs text-ink-3" dir="ltr">{url}</p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {NETWORKS.map((n) => (
              <Button key={n} variant="outline" onClick={() => publish(n)} className="justify-start">
                <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d={SOCIAL_ICONS[n].path} /></svg>
                {SOCIAL_ICONS[n].label.replace(" (Twitter)", "")}
              </Button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-mist pt-4">
            <Button variant="ghost" size="sm" onClick={copy}>{copied ? <Check /> : <Copy />}{t("copyText")}</Button>
            {photo && <Button variant="ghost" size="sm" onClick={downloadPhoto}><Download />{t("downloadPhoto")}</Button>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
