"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, blogPosts, blogPostTranslations, LOCALES } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { blogSlug, cleanBlogHtml } from "@/server/blog";

const tr = z.object({
  title: z.string().trim().max(200).default(""),
  excerpt: z.string().trim().max(600).default(""),
  html: z.string().max(400_000).default(""),
  metaTitle: z.string().trim().max(200).default(""),
  metaDescription: z.string().trim().max(320).default(""),
  coverAlt: z.string().trim().max(200).default(""),
});
const input = z.object({
  slug: z.string().trim().max(140).default(""),
  status: z.enum(["draft", "published"]),
  coverUrl: z.string().trim().max(1000).refine((v) => v === "" || /^https:\/\//.test(v) || v.startsWith("/uploads/"), "url").default(""),
  /** AAAA-MM-JJTHH:MM, vide = maintenant à la publication */
  publishedAt: z.string().trim().max(32).default(""),
  translations: z.record(z.enum(LOCALES), tr),
});
export type BlogPostInput = z.input<typeof input>;

/** Enregistre un article (création si id est null). Les langues sans titre ne sont pas gardées. */
export async function saveBlogPost(id: number | null, raw: unknown): Promise<ActionResult<{ id: number }>> {
  try {
    const admin = await assertRole(["admin"]);
    const p = input.safeParse(raw);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [i.path.join("."), i.message === "url" ? "url" : "invalid_format"])) };
    const langs = (Object.entries(p.data.translations) as [(typeof LOCALES)[number], z.infer<typeof tr>][]).filter(([, v]) => v?.title);
    if (!langs.length) return { ok: false, error: "validation", fieldErrors: { "translations.fr.title": "required" } };
    const firstTitle = (p.data.translations.fr?.title || langs[0][1].title) ?? "";
    const slug = blogSlug(p.data.slug || firstTitle);
    if (!slug) return { ok: false, error: "validation", fieldErrors: { slug: "required" } };
    const [taken] = await db.select({ id: blogPosts.id }).from(blogPosts).where(id ? and(eq(blogPosts.slug, slug), ne(blogPosts.id, id)) : eq(blogPosts.slug, slug)).limit(1);
    if (taken) return { ok: false, error: "validation", fieldErrors: { slug: "blog_slug_taken" } };
    const at = p.data.publishedAt ? new Date(p.data.publishedAt) : null;
    if (at && Number.isNaN(at.getTime())) return { ok: false, error: "validation", fieldErrors: { publishedAt: "invalid_format" } };

    const postId = await db.transaction(async (tx) => {
      let pid = id;
      let prevPublishedAt: Date | null = null;
      if (pid) {
        const [cur] = await tx.select({ publishedAt: blogPosts.publishedAt }).from(blogPosts).where(eq(blogPosts.id, pid)).limit(1);
        if (!cur) throw new Error("not_found");
        prevPublishedAt = cur.publishedAt;
      }
      const publishedAt = p.data.status === "published" ? (at ?? prevPublishedAt ?? new Date()) : at;
      const values = { slug, status: p.data.status, coverUrl: p.data.coverUrl, publishedAt, updatedAt: new Date() };
      if (pid) await tx.update(blogPosts).set(values).where(eq(blogPosts.id, pid));
      else [{ id: pid }] = await tx.insert(blogPosts).values({ ...values, authorId: admin.id }).returning({ id: blogPosts.id });
      await tx.delete(blogPostTranslations).where(eq(blogPostTranslations.postId, pid!));
      await tx.insert(blogPostTranslations).values(
        langs.map(([locale, v]) => ({ postId: pid!, locale, title: v.title, excerpt: v.excerpt, html: cleanBlogHtml(v.html), metaTitle: v.metaTitle, metaDescription: v.metaDescription, coverAlt: v.coverAlt })),
      );
      await tx.insert(auditLogs).values({ actorId: admin.id, entity: "blog_post", entityId: String(pid), action: id ? "update" : "create", changes: { slug, status: p.data.status, locales: langs.map(([l]) => l) } });
      return pid!;
    });
    revalidatePath("/", "layout");
    return { ok: true, data: { id: postId } };
  } catch (err) {
    if ((err as Error).message === "not_found") return { ok: false, error: "not_found" };
    return toActionError(err);
  }
}

export async function deleteBlogPost(id: number): Promise<ActionResult> {
  try {
    const admin = await assertRole(["admin"]);
    const [d] = await db.delete(blogPosts).where(eq(blogPosts.id, id)).returning({ slug: blogPosts.slug });
    if (!d) return { ok: false, error: "not_found" };
    await db.insert(auditLogs).values({ actorId: admin.id, entity: "blog_post", entityId: String(id), action: "delete", changes: { slug: d.slug } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
