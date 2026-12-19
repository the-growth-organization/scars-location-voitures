import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { requireRole } from "@/server/guards";
import { BlogEditor } from "@/features/blog/blog-editor";

export default async function NewBlogPostPage({ params }: PageProps<"/[locale]/admin/blog/new">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/blog/new");
  const t = await getTranslations("Blog");
  return (
    <>
      <PageHeader title={t("new")} />
      <BlogEditor initial={{ id: null, slug: "", status: "draft", coverUrl: "", publishedAt: "", translations: {} }} />
    </>
  );
}
