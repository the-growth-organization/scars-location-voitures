"use client";

import { AlertTriangle, CheckCircle2, ExternalLink, FileCode2, Map, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/utils";
import { generateSitemap } from "@/server/actions/admin-settings";

export function SeoPanel({
  siteUrl,
  generatedAt,
  count,
  pages,
  missingCars,
  share,
}: {
  siteUrl: string;
  generatedAt: string | null;
  count: number;
  pages: string[];
  missingCars: number;
  share: { title: string; description: string; image: string };
}) {
  const t = useTranslations("SeoAdmin");
  const te = useTranslations("Errors");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const host = siteUrl.replace(/^https?:\/\//, "");

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Panel className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-majorelle/10 text-majorelle"><Map className="size-5" /></span>
            <div>
              <h2 className="font-bold text-ink">{t("sitemapTitle")}</h2>
              <p className="text-sm text-ink-3">
                {generatedAt ? t("generatedOn", { date: formatDateTime(generatedAt, locale), count }) : t("neverGenerated")}
              </p>
            </div>
          </div>
          <Button
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await generateSitemap();
                if (!r.ok) return void toast.error(te(r.error as "unknown"));
                toast.success(t("generated", { count: r.data!.count }));
                router.refresh();
              })
            }
          >
            <RefreshCw />
            {t("generate")}
          </Button>
        </div>
        {missingCars > 0 && (
          <p className="mt-5 flex items-start gap-2 rounded-xl bg-saffron/15 px-4 py-3 text-sm font-medium text-saffron-ink">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {t("missingCars", { count: missingCars })}
          </p>
        )}
        {generatedAt && missingCars === 0 && (
          <p className="mt-5 flex items-center gap-2 text-sm font-medium text-palm"><CheckCircle2 className="size-4" />{t("upToDate")}</p>
        )}
        <p className="mt-5 text-sm text-ink-2">{t("sitemapHint")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/sitemap.xml" target="_blank" rel="noopener"><FileCode2 />sitemap.xml</a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/robots.txt" target="_blank" rel="noopener"><FileCode2 />robots.txt</a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer"><ExternalLink />{t("searchConsole")}</a>
          </Button>
        </div>
        {pages.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-semibold text-ink">{t("pagesList", { count: pages.length })}</summary>
            <ul className="scroll-thin mt-3 max-h-72 space-y-1 overflow-y-auto font-mono text-xs text-ink-2">
              {pages.map((p) => <li key={p}>{`/{langue}${p === "/" ? "" : p}`}</li>)}
            </ul>
          </details>
        )}
      </Panel>

      <Panel className="p-6">
        <h2 className="font-bold text-ink">{t("shareTitle")}</h2>
        <p className="mt-1 mb-4 text-sm text-ink-3">{t("shareHint")}</p>
        {/* Aperçu façon WhatsApp */}
        <div className="overflow-hidden rounded-xl border border-mist bg-chalk">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={share.image} alt="" className="aspect-[1200/630] w-full object-cover" />
          <div className="space-y-1 p-3">
            <p className="text-sm font-bold text-ink">{share.title}</p>
            <p className="line-clamp-2 text-xs text-ink-2">{share.description}</p>
            <p className="text-xs text-ink-3">{host}</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-2">{t("carShareHint")}</p>
      </Panel>
    </div>
  );
}
