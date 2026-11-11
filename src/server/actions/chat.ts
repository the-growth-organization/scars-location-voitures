"use server";

import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatConversations, chatMessages, chatReads, users } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { canAccessConversation, isClientDesk, type ChatMe } from "@/server/chat-access";
import { verifyUpload } from "@/server/uploads";

/**
 * Messagerie.
 * - Conversation client : le client écrit à l'agence ; les administrateurs et tous les responsables d'agence
 *   peuvent lire et répondre.
 * - Conversation d'équipe : deux membres de l'équipe (ouverte depuis la liste des gestionnaires).
 * Rafraîchissement par interrogation régulière (quelques secondes), lecture suivie par personne.
 */
type Me = ChatMe;

async function loadConv(me: Me, id: string) {
  const [conv] = await db.select().from(chatConversations).where(eq(chatConversations.id, id)).limit(1);
  if (!conv || !(await canAccessConversation(me, conv))) throw Object.assign(new Error("forbidden"), { code: "forbidden" });
  return conv;
}

/** file : pièce jointe, téléchargée par /api/chat-file/<id> (accès vérifié). */
export type ChatMessage = { id: number; mine: boolean; sender: string; staff: boolean; body: string; at: string; file: { name: string; size: number | null; url: string } | null };

async function messagesOf(me: Me, convId: string, afterId: number) {
  // Historique effacé par cette personne : seuls les messages suivants s'affichent pour elle.
  const [read] = await db.select({ cleared: chatReads.clearedId }).from(chatReads).where(and(eq(chatReads.conversationId, convId), eq(chatReads.userId, me.id))).limit(1);
  const from = Math.max(afterId, read?.cleared ?? 0);
  const rows = await db
    .select({ id: chatMessages.id, senderId: chatMessages.senderId, body: chatMessages.body, at: chatMessages.createdAt, name: users.name, role: users.role, fileId: chatMessages.fileId, fileName: chatMessages.fileName, fileSize: chatMessages.fileSize })
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.senderId))
    .where(and(eq(chatMessages.conversationId, convId), gt(chatMessages.id, from)))
    .orderBy(desc(chatMessages.id))
    .limit(200);
  const list: ChatMessage[] = rows.reverse().map((m) => ({
    id: m.id,
    mine: m.senderId === me.id,
    sender: m.name ?? "",
    staff: m.role !== "client",
    body: m.body,
    at: m.at.toISOString(),
    file: m.fileId ? { name: m.fileName ?? "document", size: m.fileSize, url: `/api/chat-file/${m.id}` } : null,
  }));
  // Lu jusqu'au dernier message affiché.
  const last = list.at(-1)?.id;
  if (last)
    await db
      .insert(chatReads)
      .values({ conversationId: convId, userId: me.id, lastReadId: last })
      .onConflictDoUpdate({ target: [chatReads.conversationId, chatReads.userId], set: { lastReadId: sql`GREATEST(${chatReads.lastReadId}, ${last})` } });
  return list;
}

/** Client : sa conversation avec l'agence (créée au premier message). */
export async function myClientChat(afterId = 0): Promise<ActionResult<{ id: string | null; messages: ChatMessage[] }>> {
  try {
    const me = (await assertRole(["client"])) as Me;
    const [conv] = await db.select().from(chatConversations).where(eq(chatConversations.clientId, me.id)).limit(1);
    if (!conv) return { ok: true, data: { id: null, messages: [] } };
    return { ok: true, data: { id: conv.id, messages: await messagesOf(me, conv.id, afterId) } };
  } catch (err) {
    return toActionError(err);
  }
}

const bodySchema = z.string().trim().max(4000);
const fileSchema = z.object({ publicId: z.string().min(1).max(300), name: z.string().trim().min(1).max(255), resourceType: z.enum(["image", "raw"]) }).optional();
export type ChatAttachment = z.infer<typeof fileSchema>;

/**
 * Envoi d'un message, avec ou sans document joint (image ou PDF déjà envoyé en privé).
 * Le client sans conversation en crée une ; l'équipe écrit dans une conversation existante.
 */
export async function sendChat(conversationId: string | null, body: string, attachment?: ChatAttachment): Promise<ActionResult<{ id: string }>> {
  try {
    const me = (await assertRole(["client", "admin", "manager"])) as Me;
    const text = bodySchema.safeParse(body);
    const att = fileSchema.safeParse(attachment);
    if (!text.success || !att.success || (!text.data && !att.data)) return { ok: false, error: "validation" };
    let file: { fileId: string; fileName: string; fileSize: number; fileType: string; fileFormat: string | null } | null = null;
    if (att.data) {
      try {
        const v = await verifyUpload(att.data.publicId, "document", att.data.resourceType);
        file = { fileId: v.publicId, fileName: att.data.name.replace(/[\\/\r\n]/g, "_"), fileSize: v.bytes, fileType: att.data.resourceType, fileFormat: v.format };
      } catch (e) {
        console.error("[chat] pièce jointe introuvable", e);
        return { ok: false, error: "upload_failed" };
      }
    }
    let convId = conversationId;
    if (!convId) {
      if (me.role !== "client") return { ok: false, error: "validation" };
      const [c] = await db.insert(chatConversations).values({ kind: "client", clientId: me.id }).onConflictDoNothing().returning({ id: chatConversations.id });
      convId = c?.id ?? (await db.select({ id: chatConversations.id }).from(chatConversations).where(eq(chatConversations.clientId, me.id)).limit(1))[0].id;
    } else await loadConv(me, convId);
    const [m] = await db.insert(chatMessages).values({ conversationId: convId, senderId: me.id, body: text.data, ...(file ?? {}) }).returning({ id: chatMessages.id });
    await db.update(chatConversations).set({ lastMessageAt: new Date() }).where(eq(chatConversations.id, convId));
    await db
      .insert(chatReads)
      .values({ conversationId: convId, userId: me.id, lastReadId: m.id })
      .onConflictDoUpdate({ target: [chatReads.conversationId, chatReads.userId], set: { lastReadId: m.id } });
    return { ok: true, data: { id: convId } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Messages d'une conversation (nouveaux après afterId), marqués lus. */
export async function chatThread(conversationId: string, afterId = 0): Promise<ActionResult<{ messages: ChatMessage[] }>> {
  try {
    const me = (await assertRole(["client", "admin", "manager"])) as Me;
    await loadConv(me, conversationId);
    return { ok: true, data: { messages: await messagesOf(me, conversationId, afterId) } };
  } catch (err) {
    return toActionError(err);
  }
}

export type InboxItem = { id: string; kind: "client" | "staff"; title: string; subtitle: string; last: string; lastAt: string; unread: number; href: string | null; otherId: string | null; clientId: string | null };

/** Boîte de réception de l'équipe : conversations des clients (si habilité) et conversations privées. */
export async function chatInbox(): Promise<ActionResult<{ items: InboxItem[]; unread: number; clientDesk: boolean }>> {
  try {
    const me = (await assertRole(["admin", "manager"])) as Me;
    const desk = await isClientDesk(me);
    const res = await db.execute<{ id: string; kind: string; client_id: string | null; pair_key: string | null; last_at: string; title: string | null; phone: string | null; last: string | null; unread: number; other_id: string | null }>(sql`
      SELECT c.id, c.kind, c.client_id, c.pair_key, c.last_message_at AS last_at,
             CASE WHEN c.kind = 'client' THEN coalesce(nullif(trim(coalesce(cp.first_name,'') || ' ' || coalesce(cp.last_name,'')), ''), cu.name) ELSE ou.name END AS title,
             CASE WHEN c.kind = 'client' THEN cu.phone ELSE ou.email END AS phone,
             (SELECT coalesce(nullif(m.body, ''), '📎 ' || m.file_name) FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last,
             (SELECT count(*)::int FROM chat_messages m WHERE m.conversation_id = c.id AND m.sender_id <> ${me.id}
                AND m.id > coalesce((SELECT r.last_read_id FROM chat_reads r WHERE r.conversation_id = c.id AND r.user_id = ${me.id}), 0)) AS unread,
             CASE WHEN c.kind = 'staff' THEN ou.id END AS other_id
      FROM chat_conversations c
      LEFT JOIN users cu ON cu.id = c.client_id
      LEFT JOIN client_profiles cp ON cp.user_id = c.client_id
      LEFT JOIN users ou ON c.kind = 'staff' AND ou.id::text = (SELECT x FROM unnest(string_to_array(c.pair_key, ':')) x WHERE x <> ${me.id} LIMIT 1)
      WHERE (c.kind = 'client' AND ${desk})
         OR (c.kind = 'staff' AND ${me.id} = ANY(string_to_array(c.pair_key, ':')))
      ORDER BY c.last_message_at DESC
      LIMIT 200`);
    const base = me.role === "admin" ? "/admin" : "/manager";
    const items: InboxItem[] = res.rows.map((r) => ({
      id: r.id,
      kind: r.kind === "client" ? "client" : "staff",
      title: r.title ?? "—",
      subtitle: r.phone ?? "",
      last: r.last ?? "",
      lastAt: new Date(r.last_at).toISOString(),
      unread: Number(r.unread),
      href: r.kind === "client" && r.client_id ? `${base}/clients/${r.client_id}` : null,
      otherId: r.other_id,
      clientId: r.client_id,
    }));
    return { ok: true, data: { items, unread: items.reduce((s, i) => s + i.unread, 0), clientDesk: desk } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Ouvre (ou crée) la conversation privée avec un autre membre de l'équipe. */
export async function openStaffChat(otherUserId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const me = (await assertRole(["admin", "manager"])) as Me;
    if (!z.string().uuid().safeParse(otherUserId).success || otherUserId === me.id) return { ok: false, error: "validation" };
    const [other] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, otherUserId), ne(users.role, "client"), isNull(users.deletedAt))).limit(1);
    if (!other) return { ok: false, error: "not_found" };
    const pairKey = [me.id, other.id].sort().join(":");
    await db.insert(chatConversations).values({ kind: "staff", pairKey }).onConflictDoNothing();
    const [c] = await db.select({ id: chatConversations.id }).from(chatConversations).where(eq(chatConversations.pairKey, pairKey)).limit(1);
    return { ok: true, data: { id: c.id } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Ouvre la conversation d'un client depuis l'équipe (créée si besoin, pour écrire en premier). */
export async function openClientChat(clientId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const me = (await assertRole(["admin", "manager"])) as Me;
    if (!(await isClientDesk(me))) return { ok: false, error: "forbidden" };
    const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, clientId), eq(users.role, "client"))).limit(1);
    if (!u) return { ok: false, error: "not_found" };
    await db.insert(chatConversations).values({ kind: "client", clientId }).onConflictDoNothing();
    const [c] = await db.select({ id: chatConversations.id }).from(chatConversations).where(eq(chatConversations.clientId, clientId)).limit(1);
    return { ok: true, data: { id: c.id } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Nombre de messages non lus du client connecté (bulle du site). */
export async function myClientUnread(): Promise<ActionResult<{ unread: number; lastId: number; last: string }>> {
  try {
    const me = (await assertRole(["client"])) as Me;
    const [r] = await db.execute<{ n: number; last_id: number | null; last: string | null }>(sql`
      SELECT count(*)::int AS n, max(m.id) AS last_id,
             (array_agg(coalesce(nullif(m.body, ''), '📎 ' || m.file_name) ORDER BY m.id DESC))[1] AS last
      FROM chat_messages m JOIN chat_conversations c ON c.id = m.conversation_id
      WHERE c.client_id = ${me.id} AND m.sender_id <> ${me.id}
        AND m.id > coalesce((SELECT r.last_read_id FROM chat_reads r WHERE r.conversation_id = c.id AND r.user_id = ${me.id}), 0)`).then((x) => x.rows);
    return { ok: true, data: { unread: Number(r?.n ?? 0), lastId: Number(r?.last_id ?? 0), last: r?.last ?? "" } };
  } catch (err) {
    return toActionError(err);
  }
}

/** Efface l'historique d'une conversation pour soi (les autres participants gardent le leur). */
export async function clearChat(conversationId: string | null): Promise<ActionResult> {
  try {
    const me = (await assertRole(["client", "admin", "manager"])) as Me;
    let convId = conversationId;
    if (!convId && me.role === "client") convId = (await db.select({ id: chatConversations.id }).from(chatConversations).where(eq(chatConversations.clientId, me.id)).limit(1))[0]?.id ?? null;
    if (!convId) return { ok: true };
    await loadConv(me, convId);
    const [last] = await db.select({ id: sql<number>`coalesce(max(${chatMessages.id}), 0)::int` }).from(chatMessages).where(eq(chatMessages.conversationId, convId));
    const upTo = last?.id ?? 0;
    await db
      .insert(chatReads)
      .values({ conversationId: convId, userId: me.id, lastReadId: upTo, clearedId: upTo })
      .onConflictDoUpdate({ target: [chatReads.conversationId, chatReads.userId], set: { clearedId: upTo, lastReadId: sql`GREATEST(${chatReads.lastReadId}, ${upTo})` } });
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export type ChatClientHit = { id: string; name: string; phone: string | null; city: string | null; lastSeen: string | null; online: boolean };

/** Recherche d'un client (nom, téléphone, email) pour lui écrire, même s'il n'est pas connecté. */
export async function searchChatClients(q: string): Promise<ActionResult<ChatClientHit[]>> {
  try {
    const me = (await assertRole(["admin", "manager"])) as Me;
    if (!(await isClientDesk(me))) return { ok: false, error: "forbidden" };
    const term = `%${q.trim().slice(0, 60).replace(/[%_]/g, "")}%`;
    const res = await db.execute<{ id: string; name: string | null; phone: string | null; city: string | null; last_seen_at: string | null }>(sql`
      SELECT u.id, COALESCE(NULLIF(trim(coalesce(cp.first_name,'') || ' ' || coalesce(cp.last_name,'')), ''), u.name, u.phone, u.email) AS name, u.phone, cp.city, u.last_seen_at
      FROM users u LEFT JOIN client_profiles cp ON cp.user_id = u.id
      WHERE u.role = 'client' AND u.deleted_at IS NULL
        AND (${q.trim() === ""} OR (coalesce(cp.first_name,'') || ' ' || coalesce(cp.last_name,'') || ' ' || coalesce(u.name,'') || ' ' || coalesce(u.email,'') || ' ' || coalesce(u.phone,'')) ILIKE ${term})
      ORDER BY u.last_seen_at DESC NULLS LAST
      LIMIT ${q.trim() ? 20 : 10}`);
    // Sans recherche : les 10 derniers clients connectés (ceux connectés en ce moment en premier).
    const now = Date.now();
    return {
      ok: true,
      data: res.rows.map((r) => ({ id: r.id, name: r.name ?? "—", phone: r.phone, city: r.city, lastSeen: r.last_seen_at ? new Date(r.last_seen_at).toISOString() : null, online: Boolean(r.last_seen_at && now - new Date(r.last_seen_at).getTime() < 5 * 60_000) })),
    };
  } catch (err) {
    return toActionError(err);
  }
}
