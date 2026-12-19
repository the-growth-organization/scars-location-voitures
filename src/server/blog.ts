import "server-only";
import { and, desc, eq, isNotNull, lte } from "drizzle-orm";
import sanitizeHtml from "sanitize-html";
import { db } from "@/db";
import { blogPosts, blogPostTranslations, type LOCALES } from "@/db/schema";

type Locale = (typeof LOCALES)[number];

/** Adresse d'un article : minuscules, chiffres et tirets. */
export function blogSlug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);
}

/** Contenu d'article nettoyé : pas de script, d'iframe ni d'attribut d'événement. */
export function cleanBlogHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ["h2", "h3", "h4", "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "a", "ul", "ol", "li", "blockquote", "img", "figure", "figcaption", "table", "thead", "tbody", "tr", "td", "th", "code", "pre"],
    allowedAttributes: { a: ["href", "target", "rel"], img: ["src", "alt", "width", "height", "loading"], "*": ["style", "dir"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedStyles: { "*": { "text-align": [/^(left|right|center|justify)$/] } },
    transformTags: {
      a: (tag, attribs) => {
        const external = /^https?:\/\//.test(attribs.href ?? "");
        const attrs: Record<string, string> = external ? { ...attribs, target: "_blank", rel: "noopener" } : { href: attribs.href ?? "" };
        return { tagName: "a", attribs: attrs };
      },
      img: (tag, attribs) => ({ tagName: "img", attribs: { ...attribs, loading: "lazy" } }),
    },
  });
}

/** Texte brut (pour l'extrait et la durée de lecture). */
export const plainText = (html: string) => sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, " ").trim();
export const readingMinutes = (html: string) => Math.max(1, Math.round(plainText(html).split(" ").length / 200));

const published = () => and(eq(blogPosts.status, "published"), isNotNull(blogPosts.publishedAt), lte(blogPosts.publishedAt, new Date()));

/** Articles publiés dans une langue (repli sur le français pour les articles non traduits). */
export async function listPublishedPosts(locale: Locale) {
  const rows = await db.query.blogPosts.findMany({
    where: published(),
    orderBy: [desc(blogPosts.publishedAt)],
    with: { translations: true },
    limit: 200,
  });
  return rows
    .map((p) => {
      const tr = p.translations.find((x) => x.locale === locale) ?? p.translations.find((x) => x.locale === "fr") ?? p.translations[0];
      return tr ? { id: p.id, slug: p.slug, coverUrl: p.coverUrl, publishedAt: p.publishedAt!, locale: tr.locale, title: tr.title, excerpt: tr.excerpt || plainText(tr.html).slice(0, 220), coverAlt: tr.coverAlt, minutes: readingMinutes(tr.html) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

/** Un article publié et ses langues disponibles. */
export async function publishedPost(slug: string, locale: Locale) {
  const p = await db.query.blogPosts.findFirst({ where: and(eq(blogPosts.slug, slug), published()), with: { translations: true, author: { columns: { name: true } } } });
  if (!p) return null;
  const tr = p.translations.find((x) => x.locale === locale) ?? p.translations.find((x) => x.locale === "fr") ?? p.translations[0];
  if (!tr) return null;
  return { ...p, tr, locales: p.translations.map((x) => x.locale) };
}

/** Pour le sitemap : chaque article publié avec ses langues. */
export async function sitemapPosts() {
  const rows = await db
    .select({ slug: blogPosts.slug, updatedAt: blogPosts.updatedAt, locale: blogPostTranslations.locale })
    .from(blogPosts)
    .innerJoin(blogPostTranslations, eq(blogPostTranslations.postId, blogPosts.id))
    .where(published());
  const map = new Map<string, { slug: string; updatedAt: Date; locales: string[] }>();
  for (const r of rows) {
    const e = map.get(r.slug) ?? { slug: r.slug, updatedAt: r.updatedAt, locales: [] };
    e.locales.push(r.locale);
    map.set(r.slug, e);
  }
  return [...map.values()];
}
