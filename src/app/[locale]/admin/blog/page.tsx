import { desc } from "drizzle-orm";
import { Plus } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { db } from "@/db";
import { blogPosts } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils";
import { requireRole } from "@/server/guards";

/** Administration → Blog : liste des articles. */
export default async function AdminBlogPage({ params }: PageProps<"/[locale]/admin/blog">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/blog");
  const t = await getTranslations("Blog");
  const posts = await db.query.blogPosts.findMany({ orderBy: [desc(blogPosts.updatedAt)], with: { translations: { columns: { locale: true, title: true } } } });
  const add = (
    <Link href="/admin/blog/new" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-majorelle px-4 text-sm font-bold text-white dark:text-[#0f1322]">
      <Plus className="size-4" />
      {t("new")}
    </Link>
  );
  return (
    <>
      <PageHeader title={t("adminTitle")} subtitle={t("adminSubtitle")} actions={add} />
      {posts.length === 0 ? (
        <EmptyState title={t("emptyAdmin")} body={t("emptyAdminBody")} action={add} />
      ) : (
        <Panel className="divide-y divide-mist">
          {posts.map((p) => {
            const title = p.translations.find((x) => x.locale === locale)?.title ?? p.translations.find((x) => x.locale === "fr")?.title ?? p.translations[0]?.title ?? p.slug;
            return (
              <Link key={p.id} href={`/admin/blog/${p.id}`} className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-chalk">
                {p.coverUrl ? <img src={p.coverUrl} alt="" className="h-12 w-20 rounded-lg object-cover" /> : <div className="h-12 w-20 rounded-lg bg-chalk" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{title}</p>
                  <p className="text-xs text-ink-3" dir="ltr">/blog/{p.slug}</p>
                </div>
                <Badge tone={p.status === "published" ? "success" : "neutral"}>{t(p.status)}</Badge>
                <span className="text-xs text-ink-3">{t("languagesCount", { count: p.translations.length })}</span>
                <span className="w-28 text-end text-xs text-ink-3">{p.publishedAt ? formatDate(p.publishedAt, locale) : "—"}</span>
              </Link>
            );
          })}
        </Panel>
      )}
    </>
  );
}
