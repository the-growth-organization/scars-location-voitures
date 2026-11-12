"use client";

import { ImagePlus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { ACCEPT_IMAGES, uploadFile } from "@/lib/upload-client";
import { updateHeroPhoto } from "@/server/actions/admin-settings";
import type { HeroPhoto } from "@/server/app-settings";

/**
 * Site public → photo du décor de l'accueil : une vraie photo de Rabat derrière la voiture qui roule
 * (idéalement la tour Mohammed VI et le Grand Théâtre dans la même vue). Sans photo : le décor dessiné.
 */
export function HeroPhotoForm({ initial }: { initial: HeroPhoto }) {
  const t = useTranslations("HeroPhoto");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const up = await uploadFile(f, "car");
      setV((x) => ({ ...x, url: up.url }));
    } catch (err) {
      toast.error(te(((err as Error).message as "unknown") || "unknown"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const save = (next = v) =>
    start(async () => {
      const r = await updateHeroPhoto(next);
      if (!r.ok) return void toast.error(te(r.error as "unknown"));
      toast.success(t("saved"));
      router.refresh();
    });

  return (
    <Panel className="mb-6 p-5">
      <h2 className="font-bold text-ink">{t("title")}</h2>
      <p className="mt-0.5 text-sm text-ink-3">{t("hint")}</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* Aperçu : bande comme sur l'accueil, avec le cadrage choisi */}
        <div className="relative h-40 overflow-hidden rounded-xl border border-mist bg-chalk">
          {v.url ? (
            <div className="absolute inset-0 bg-cover" style={{ backgroundImage: `url("${v.url}")`, backgroundPosition: `${v.focus}% 60%` }} />
          ) : (
            <p className="grid h-full place-items-center px-6 text-center text-sm text-ink-3">{t("none")}</p>
          )}
        </div>
        <div className="space-y-3">
          <input ref={fileRef} type="file" accept={ACCEPT_IMAGES} className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" loading={uploading} onClick={() => fileRef.current?.click()}>
              <ImagePlus />
              {v.url ? t("change") : t("upload")}
            </Button>
            {v.url && (
              <Button variant="ghost" onClick={() => { const next = { ...v, url: "", credit: "" }; setV(next); save(next); }}>
                <Trash2 />
                {t("remove")}
              </Button>
            )}
          </div>
          <Field label={t("credit")} hint={t("creditHint")}>
            {(f) => <Input {...f} value={v.credit} maxLength={200} placeholder="Photo : Prénom Nom, CC BY-SA 4.0, Wikimedia Commons" onChange={(e) => setV((x) => ({ ...x, credit: e.target.value }))} />}
          </Field>
          {v.url && (
            <Field label={t("focus")} hint={t("focusHint")}>
              {(f) => <input {...f} type="range" min={0} max={100} value={v.focus} onChange={(e) => setV((x) => ({ ...x, focus: Number(e.target.value) }))} className="w-full accent-majorelle" />}
            </Field>
          )}
          <Button disabled={!dirty} loading={pending} onClick={() => save()}>
            <Save />
            {t("save")}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
