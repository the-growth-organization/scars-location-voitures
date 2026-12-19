"use client";

import { ExternalLink, ImagePlus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { HtmlEditor } from "@/components/html-editor";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { localeMeta, locales, type Locale } from "@/i18n/config";
import { ACCEPT_IMAGES, uploadFile } from "@/lib/upload-client";
import { cn } from "@/lib/utils";
import { deleteBlogPost, saveBlogPost } from "@/server/actions/blog";

type Tr = { title: string; excerpt: string; html: string; metaTitle: string; metaDescription: string; coverAlt: string };
export type BlogEditorInitial = { id: number | null; slug: string; status: "draft" | "published"; coverUrl: string; publishedAt: string; translations: Partial<Record<Locale, Tr>> };
const EMPTY: Tr = { title: "", excerpt: "", html: "", metaTitle: "", metaDescription: "", coverAlt: "" };

/** Administration → Blog : un article, une adresse commune, un onglet par langue. */
export function BlogEditor({ initial }: { initial: BlogEditorInitial }) {
  const t = useTranslations("Blog");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [lang, setLang] = useState<Locale>("fr");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const cur = v.translations[lang] ?? EMPTY;
  const setTr = (k: keyof Tr, x: string) => setV((s) => ({ ...s, translations: { ...s.translations, [lang]: { ...(s.translations[lang] ?? EMPTY), [k]: x } } }));
  const err = (k: string) => (errors[k] ? te(errors[k] as "required") : undefined);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const up = await uploadFile(f, "car");
      setV((s) => ({ ...s, coverUrl: up.url }));
    } catch (e) {
      toast.error(te(((e as Error).message as "unknown") || "unknown"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = () =>
    start(async () => {
      setErrors({});
      const r = await saveBlogPost(v.id, v);
      if (!r.ok) {
        if (r.fieldErrors) {
          setErrors(r.fieldErrors);
          const k = Object.keys(r.fieldErrors).find((x) => x.startsWith("translations."));
          if (k) setLang(k.split(".")[1] as Locale);
        }
        toast.error(te((r.fieldErrors && Object.values(r.fieldErrors)[0]) || (r.error as "unknown")));
        return;
      }
      toast.success(tc("saved"));
      if (!v.id) router.replace(`/admin/blog/${r.data!.id}`);
      else router.refresh();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("languages")}>
          {locales.map((l) => {
            const filled = Boolean(v.translations[l]?.title);
            return (
              <button
                key={l}
                type="button"
                role="tab"
                aria-selected={lang === l}
                onClick={() => setLang(l)}
                className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors", lang === l ? "border-majorelle bg-majorelle text-white dark:text-[#0f1322]" : filled ? "border-palm/40 bg-palm/10 text-ink" : "border-mist text-ink-3 hover:bg-chalk")}
              >
                {localeMeta[l].native}
                {filled && lang !== l && <span className="ms-1 text-palm">•</span>}
              </button>
            );
          })}
        </div>
        <Panel className="space-y-4 p-6" dir={localeMeta[lang].dir}>
          <Field label={t("postTitle")} required={lang === "fr"} error={err(`translations.${lang}.title`)}>
            {(f) => <Input {...f} value={cur.title} maxLength={200} onChange={(e) => setTr("title", e.target.value)} />}
          </Field>
          <Field label={t("excerpt")} hint={t("excerptHint")}>
            {(f) => <Textarea {...f} rows={3} value={cur.excerpt} maxLength={600} onChange={(e) => setTr("excerpt", e.target.value)} />}
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink">{t("content")}</p>
            <HtmlEditor key={lang} value={cur.html} onChange={(h) => setTr("html", h)} dir={localeMeta[lang].dir} minHeight={420} />
          </div>
        </Panel>
        <Panel className="space-y-4 p-6" dir={localeMeta[lang].dir}>
          <h2 className="font-bold text-ink">{t("seoTitle")}</h2>
          <Field label={t("metaTitle")} hint={t("metaTitleHint", { count: cur.metaTitle.length })}>
            {(f) => <Input {...f} value={cur.metaTitle} maxLength={200} placeholder={cur.title} onChange={(e) => setTr("metaTitle", e.target.value)} />}
          </Field>
          <Field label={t("metaDescription")} hint={t("metaDescriptionHint", { count: cur.metaDescription.length })}>
            {(f) => <Textarea {...f} rows={2} value={cur.metaDescription} maxLength={320} placeholder={cur.excerpt} onChange={(e) => setTr("metaDescription", e.target.value)} />}
          </Field>
          <Field label={t("coverAlt")}>
            {(f) => <Input {...f} value={cur.coverAlt} maxLength={200} onChange={(e) => setTr("coverAlt", e.target.value)} />}
          </Field>
        </Panel>
      </div>
      <div className="space-y-4">
        <Panel className="space-y-4 p-5">
          <Field label={t("status")}>
            {(f) => (
              <Select {...f} value={v.status} onChange={(e) => setV((s) => ({ ...s, status: e.target.value as "draft" | "published" }))}>
                <option value="draft">{t("draft")}</option>
                <option value="published">{t("published")}</option>
              </Select>
            )}
          </Field>
          <Field label={t("publishedAt")} hint={t("publishedAtHint")} error={err("publishedAt")}>
            {(f) => <Input {...f} type="datetime-local" value={v.publishedAt} onChange={(e) => setV((s) => ({ ...s, publishedAt: e.target.value }))} />}
          </Field>
          <Field label={t("slug")} hint={t("slugHint")} error={err("slug")}>
            {(f) => <Input {...f} dir="ltr" value={v.slug} maxLength={140} placeholder="location-voiture-rabat" onChange={(e) => setV((s) => ({ ...s, slug: e.target.value }))} />}
          </Field>
          <Button className="w-full" loading={pending} onClick={save}>
            <Save />
            {tc("save")}
          </Button>
          {v.id && v.status === "published" && (
            <a href={`/${lang}/blog/${v.slug}`} target="_blank" rel="noopener" className="flex items-center justify-center gap-1.5 text-sm font-semibold text-majorelle hover:underline">
              <ExternalLink className="size-4" />
              {t("view")}
            </a>
          )}
        </Panel>
        <Panel className="space-y-3 p-5">
          <p className="text-sm font-semibold text-ink">{t("cover")}</p>
          <div className="aspect-[1200/630] overflow-hidden rounded-xl border border-mist bg-chalk">
            {v.coverUrl ? <img src={v.coverUrl} alt="" className="size-full object-cover" /> : <p className="grid h-full place-items-center p-4 text-center text-xs text-ink-3">{t("coverHint")}</p>}
          </div>
          <input ref={fileRef} type="file" accept={ACCEPT_IMAGES} className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" loading={uploading} onClick={() => fileRef.current?.click()}>
              <ImagePlus />
              {v.coverUrl ? t("changeCover") : t("addCover")}
            </Button>
            {v.coverUrl && (
              <Button size="sm" variant="ghost" onClick={() => setV((s) => ({ ...s, coverUrl: "" }))}>
                <Trash2 />
                {tc("remove")}
              </Button>
            )}
          </div>
        </Panel>
        {v.id && (
          <Button
            variant="ghost"
            className="w-full text-danger"
            onClick={() => {
              if (!window.confirm(t("deleteConfirm"))) return;
              start(async () => {
                const r = await deleteBlogPost(v.id!);
                if (!r.ok) return void toast.error(te(r.error as "unknown"));
                router.replace("/admin/blog");
              });
            }}
          >
            <Trash2 />
            {t("delete")}
          </Button>
        )}
        <p className="text-xs text-ink-3"><Badge tone="info">{Object.values(v.translations).filter((x) => x?.title).length}/9</Badge> {t("translatedHint")}</p>
      </div>
    </div>
  );
}
