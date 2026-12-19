import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { blogPosts } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { BlogEditor, type BlogEditorInitial } from "@/features/blog/blog-editor";

/** Date locale (Maroc) au format du champ datetime-local. */
const toLocalInput = (d: Date | null) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");

export default async function EditBlogPostPage({ params }: PageProps<"/[locale]/admin/blog/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], `/admin/blog/${id}`);
  if (!/^\d+$/.test(id)) notFound();
  const p = await db.query.blogPosts.findFirst({ where: eq(blogPosts.id, Number(id)), with: { translations: true } });
  if (!p) notFound();
  const t = await getTranslations("Blog");
  const initial: BlogEditorInitial = {
    id: p.id,
    slug: p.slug,
    status: p.status,
    coverUrl: p.coverUrl,
    publishedAt: toLocalInput(p.publishedAt),
    translations: Object.fromEntries(p.translations.map((x) => [x.locale, { title: x.title, excerpt: x.excerpt, html: x.html, metaTitle: x.metaTitle, metaDescription: x.metaDescription, coverAlt: x.coverAlt }])),
  };
  const title = p.translations.find((x) => x.locale === "fr")?.title ?? p.translations[0]?.title ?? p.slug;
  return (
    <>
      <PageHeader title={title} subtitle={t("editSubtitle")} />
      <BlogEditor initial={initial} />
    </>
  );
}
