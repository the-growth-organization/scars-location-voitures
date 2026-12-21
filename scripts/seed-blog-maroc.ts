/**
 * Importe les 5 articles « Maroc » du blog (scripts/blog/maroc) dans la base, dans les 9 langues.
 *
 *   npm run blog:maroc                 → simulation : affiche ce qui serait fait, n'écrit rien
 *   npm run blog:maroc -- --write    → crée les articles en BROUILLON (à relire dans Admin → Blog)
 *   npm run blog:maroc -- --write --publish   → crée les articles directement publiés
 *   ... --update                                    → remplace aussi le texte d'un article déjà importé (même adresse)
 *
 * La base visée est celle de DATABASE_URL (.env.local puis .env), comme le site : vérifiez l'hôte affiché.
 */
import "./load-env";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import sanitizeHtml from "sanitize-html";
import * as schema from "../src/db/schema";
import { blogPosts, blogPostTranslations, LOCALES } from "../src/db/schema";
import { articles } from "./blog/maroc";
import type { Article, BlogLocale } from "./blog/maroc/types";

const args = new Set(process.argv.slice(2));
const write = args.has("--write");
const publish = args.has("--publish");
const update = args.has("--update");

/** Mêmes règles que cleanBlogHtml (src/server/blog.ts), qui ne peut pas être importé hors de Next.js (server-only). */
const clean = (html: string) =>
  sanitizeHtml(html, {
    allowedTags: ["h2", "h3", "h4", "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "a", "ul", "ol", "li", "blockquote", "img", "figure", "figcaption", "table", "thead", "tbody", "tr", "td", "th", "code", "pre"],
    allowedAttributes: { a: ["href", "target", "rel"], img: ["src", "alt", "width", "height", "loading"], "*": ["style", "dir"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedStyles: { "*": { "text-align": [/^(left|right|center|justify)$/] } },
  });

/** Crédit de la photo de couverture : [« Photo », « recadrée », « domaine public »]. */
const CREDIT: Record<BlogLocale, [string, string, string]> = {
  fr: ["Photo", "recadrée", "domaine public"],
  en: ["Photo", "cropped", "public domain"],
  es: ["Foto", "recortada", "dominio público"],
  de: ["Foto", "zugeschnitten", "gemeinfrei"],
  ar: ["الصورة", "تم اقتصاصها", "ملك عام"],
  ary: ["التصويرة", "مقصوصة", "ملك عام"],
  ja: ["写真", "トリミング済み", "パブリックドメイン"],
  zh: ["图片", "已裁剪", "公有领域"],
  ko: ["사진", "일부 자름", "퍼블릭 도메인"],
};
const photoCredit = (photo: Article["photo"], l: BlogLocale) => {
  if (!photo) return "";
  const [label, cropped, publicDomain] = CREDIT[l];
  const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  const license = photo.licenseUrl ? link(photo.licenseUrl, photo.license) : publicDomain;
  return `\n<p><em>${label} : ${link(photo.source, `${photo.author} / Wikimedia Commons`)}, ${license}, ${cropped}</em></p>`;
};

/** « cloudinary:dossier/image.jpg » → adresse complète. Le nom du compte vient de l'environnement : Netlify refuse le déploiement s'il est écrit dans le dépôt. */
const coverUrl = (url: string) => {
  if (!url.startsWith("cloudinary:")) return url;
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud) throw new Error("CLOUDINARY_CLOUD_NAME manquant");
  return `https://res.cloudinary.com/${cloud}/image/upload/${url.slice(11)}`;
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant");
  const host = new URL(url).host;
  console.log(`Base : ${host}`);
  console.log(write ? `Mode : écriture (${publish ? "publié" : "brouillon"}${update ? ", mise à jour des articles existants" : ""})` : "Mode : simulation (ajoutez --write pour écrire)");

  // Contrôle du contenu avant toute écriture : 9 langues, champs obligatoires, longueurs de la base.
  for (const a of articles) {
    for (const l of LOCALES) {
      const t = a.translations[l];
      if (!t?.title || !t.html) throw new Error(`${a.slug} : langue ${l} manquante`);
      if (t.title.length > 200 || t.metaTitle.length > 200 || t.coverAlt.length > 200) throw new Error(`${a.slug} (${l}) : titre trop long`);
      if (t.metaDescription.length > 320) throw new Error(`${a.slug} (${l}) : meta description trop longue`);
      if (t.excerpt.length > 600) throw new Error(`${a.slug} (${l}) : extrait trop long`);
    }
  }

  const isLocal = /localhost|127\.0\.0\.1|\/var\/run/.test(url);
  const pool = new Pool({ connectionString: url, max: 2, ssl: isLocal ? undefined : { rejectUnauthorized: true } });
  const db = drizzle(pool, { schema, casing: "snake_case" });
  try {
    // Dates échelonnées d'une minute : le premier article de la liste apparaît en tête du blog.
    const base = Date.now();
    for (const [i, a] of articles.entries()) {
      const [existing] = await db.select({ id: blogPosts.id }).from(blogPosts).where(eq(blogPosts.slug, a.slug)).limit(1);
      if (existing && !update) {
        console.log(`= ${a.slug} existe déjà (id ${existing.id}), ignoré`);
        continue;
      }
      console.log(`${existing ? "~" : "+"} ${a.slug} : ${LOCALES.length} langues`);
      if (!write) continue;
      const publishedAt = publish ? new Date(base - i * 60_000) : null;
      await db.transaction(async (tx) => {
        let id = existing?.id;
        if (id) await tx.update(blogPosts).set({ coverUrl: coverUrl(a.coverUrl), updatedAt: new Date(), ...(publish ? { status: "published" as const, publishedAt } : {}) }).where(eq(blogPosts.id, id));
        else [{ id }] = await tx.insert(blogPosts).values({ slug: a.slug, status: publish ? "published" : "draft", coverUrl: coverUrl(a.coverUrl), publishedAt }).returning({ id: blogPosts.id });
        await tx.delete(blogPostTranslations).where(eq(blogPostTranslations.postId, id!));
        await tx.insert(blogPostTranslations).values(
          LOCALES.map((l) => {
            const t = a.translations[l];
            return { postId: id!, locale: l, title: t.title, excerpt: t.excerpt, html: clean(t.html.replaceAll("{L}", l).trim() + photoCredit(a.photo, l)), metaTitle: t.metaTitle, metaDescription: t.metaDescription, coverAlt: t.coverAlt };
          }),
        );
      });
    }
    console.log(write ? "Terminé." : "Simulation terminée : rien n'a été écrit.");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
