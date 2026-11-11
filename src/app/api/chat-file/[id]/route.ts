import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { chatConversations, chatMessages } from "@/db/schema";
import { canAccessConversation, type ChatMe } from "@/server/chat-access";
import { privateAttachmentUrl } from "@/server/cloudinary";
import { LOCAL_DIR, LOCAL_PREFIX, localUploadsEnabled } from "@/server/uploads";

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

/**
 * Téléchargement d'une pièce jointe de la messagerie : seuls les participants de la conversation y ont accès.
 * Le fichier est privé ; on redirige vers un lien temporaire qui le télécharge sous son nom d'origine.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/chat-file/[id]">) {
  const session = await auth();
  const user = session?.user;
  if (!user || !["admin", "manager", "client"].includes(user.role)) return new Response("Unauthorized", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  const [m] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
  if (!m?.fileId) return new Response("Not found", { status: 404 });
  const [conv] = await db.select().from(chatConversations).where(eq(chatConversations.id, m.conversationId)).limit(1);
  if (!conv || !(await canAccessConversation({ id: user.id, role: user.role } as ChatMe, conv))) return new Response("Not found", { status: 404 });
  const name = m.fileName ?? "document";
  if (m.fileId.startsWith(LOCAL_PREFIX)) {
    if (!localUploadsEnabled) return new Response("Not found", { status: 404 });
    const file = path.basename(m.fileId.slice(LOCAL_PREFIX.length));
    try {
      const buf = await readFile(path.join(LOCAL_DIR, file));
      return new Response(new Uint8Array(buf), {
        headers: {
          "content-type": TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream",
          "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
          "cache-control": "private, no-store",
        },
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }
  const url = privateAttachmentUrl(m.fileId, m.fileType ?? "image", m.fileFormat);
  if (!url) return new Response("Not found", { status: 404 });
  return Response.redirect(url, 302);
}
