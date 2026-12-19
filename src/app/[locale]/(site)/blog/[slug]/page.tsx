import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft, Clock } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { Link } from "@/i18n/navigation";
import { localeMeta, type Locale } from "@/i18n/config";
import { formatDate } from "@/lib/utils";
import { plainText, publishedPost, readingMinutes } from "@/server/blog";
import { SITE_URL, shareImage } from "@/server/seo";
import { publicSite } from "@/server/public-site";

const hreflang = (l: string) => (l === "ary" ? "ar-MA" : l);

export async function generateMetadata({ params }: PageProps<"/[locale]/blog/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await publishedPost(slug, locale as Locale);
  if (!p) return {};
  const title = p.tr.metaTitle || p.tr.title;
  const description = p.tr.metaDescription || p.tr.excerpt || plainText(p.tr.html).slice(0, 160);
  // Article non traduit : la version d'origine est l'adresse canonique.
  const canonical = `/${p.tr.locale}/blog/${slug}`;
  return {
    title,
    description,
    alternates: { canonical, languages: { ...Object.fromEntries(p.locales.map((l) => [hreflang(l), `/${l}/blog/${slug}`])), ...(p.locales.includes("fr") ? { "x-default": `/fr/blog/${slug}` } : {}) } },
    openGraph: { type: "article", title, description, publishedTime: p.publishedAt?.toISOString(), modifiedTime: p.updatedAt.toISOString(), images: p.coverUrl ? [{ url: shareImage(p.coverUrl), width: 1200, height: 630, alt: p.tr.coverAlt }] : undefined },
    twitter: { card: p.coverUrl ? "summary_large_image" : "summary" },
  };
}

export default async function BlogPostPage({ params }: PageProps<"/[locale]/blog/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const p = await publishedPost(slug, locale as Locale);
  if (!p) notFound();
  const [t, { contact }] = await Promise.all([getTranslations("Blog"), publicSite()]);
  const fallback = p.tr.locale !== locale;
  const url = `${SITE_URL}/${p.tr.locale}/blog/${slug}`;
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6" lang={fallback ? p.tr.locale : undefined} dir={fallback ? localeMeta[p.tr.locale as Locale].dir : undefined}>
      <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-majorelle">
        <ArrowLeft className="size-4 rtl:rotate-180" />
        {t("back")}
      </Link>
      {fallback && <p className="mt-4 rounded-xl bg-chalk px-4 py-2 text-sm text-ink-3">{t("notTranslated")}</p>}
      <h1 className="display mt-6 text-[clamp(2rem,4vw,3.1rem)] leading-tight text-ink">{p.tr.title}</h1>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-3">
        <time dateTime={p.publishedAt!.toISOString()}>{formatDate(p.publishedAt!, locale)}</time>·<Clock className="size-4" />
        {t("minutes", { count: readingMinutes(p.tr.html) })}
      </p>
      {p.coverUrl && <img src={p.coverUrl} alt={p.tr.coverAlt} className="mt-8 aspect-[1200/630] w-full rounded-2xl object-cover" />}
      {p.tr.excerpt && <p className="mt-8 text-xl leading-relaxed text-ink">{p.tr.excerpt}</p>}
      <div className="blog-content mt-8" dangerouslySetInnerHTML={{ __html: p.tr.html }} />
      <div className="mt-12 rounded-2xl bg-majorelle-soft p-6 text-center">
        <p className="text-lg font-bold text-ink">{t("ctaTitle")}</p>
        <Link href="/reservation" className="mt-4 inline-flex h-11 items-center rounded-full bg-majorelle px-6 font-bold text-white dark:text-[#0f1322]">{t("ctaButton")}</Link>
      </div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: p.tr.title,
          description: p.tr.metaDescription || p.tr.excerpt,
          image: p.coverUrl ? [shareImage(p.coverUrl)] : undefined,
          datePublished: p.publishedAt!.toISOString(),
          dateModified: p.updatedAt.toISOString(),
          inLanguage: hreflang(p.tr.locale),
          mainEntityOfPage: url,
          url,
          author: { "@type": "Organization", name: "Dizy Cars" },
          publisher: { "@type": "Organization", name: "Dizy Cars", url: SITE_URL, ...(contact.phone ? { telephone: contact.phone } : {}) },
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Dizy Cars", item: `${SITE_URL}/${locale}` },
            { "@type": "ListItem", position: 2, name: t("title"), item: `${SITE_URL}/${locale}/blog` },
            { "@type": "ListItem", position: 3, name: p.tr.title, item: url },
          ],
        }}
      />
    </article>
  );
}
