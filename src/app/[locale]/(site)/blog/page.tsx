import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Clock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { formatDate } from "@/lib/utils";
import { listPublishedPosts } from "@/server/blog";
import { SITE_URL } from "@/server/seo";
import type { Locale } from "@/i18n/config";

export async function generateMetadata({ params }: PageProps<"/[locale]/blog">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Blog" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: `/${locale}/blog`, languages: Object.fromEntries(routing.locales.map((l) => [l === "ary" ? "ar-MA" : l, `/${l}/blog`])) },
  };
}

/** Blog : conseils et guides, dans la langue du visiteur (repli sur le français). */
export default async function BlogPage({ params }: PageProps<"/[locale]/blog">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, posts] = await Promise.all([getTranslations("Blog"), listPublishedPosts(locale as Locale)]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <p className="text-sm font-semibold tracking-wide text-majorelle uppercase">{t("eyebrow")}</p>
      <h1 className="display mt-3 text-[clamp(2.2rem,4.5vw,3.6rem)] text-ink">{t("title")}</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-ink-2">{t("subtitle")}</p>
      {posts.length === 0 ? (
        <p className="mt-12 rounded-2xl border border-mist bg-paper p-8 text-center text-ink-3">{t("empty")}</p>
      ) : (
        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p, i) => (
            <li key={p.id} className={i === 0 ? "sm:col-span-2 lg:col-span-3" : ""}>
              <Link href={`/blog/${p.slug}`} className="group block h-full overflow-hidden rounded-2xl border border-mist bg-paper transition-shadow hover:shadow-lg">
                <div className={i === 0 ? "grid lg:grid-cols-[1.3fr_1fr]" : ""}>
                  <div className="aspect-[1200/630] overflow-hidden bg-chalk">
                    {p.coverUrl && <img src={p.coverUrl} alt={p.coverAlt} loading={i === 0 ? "eager" : "lazy"} className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />}
                  </div>
                  <div className="p-6" lang={p.locale !== locale ? p.locale : undefined}>
                    <p className="flex items-center gap-2 text-xs text-ink-3">
                      <time dateTime={p.publishedAt.toISOString()}>{formatDate(p.publishedAt, locale)}</time>·<Clock className="size-3.5" />
                      {t("minutes", { count: p.minutes })}
                    </p>
                    <h2 className={`mt-2 font-bold text-ink group-hover:text-majorelle ${i === 0 ? "text-2xl" : "text-lg"}`}>{p.title}</h2>
                    <p className="mt-2 line-clamp-3 text-sm text-ink-2">{p.excerpt}</p>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Blog", name: t("title"), url: `${SITE_URL}/${locale}/blog`, inLanguage: locale === "ary" ? "ar-MA" : locale }).replace(/</g, "\\u003c") }} />
    </div>
  );
}
