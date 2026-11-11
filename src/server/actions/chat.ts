"use server";

import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatConversations, chatMessages, chatReads, managerAgencies, managers, users } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";

/**
 * Messagerie.
 * - Conversation client : le client écrit à l'agence ; les administrateurs et tous les responsables d'agence
 *   peuvent lire et répondre.
 * - Conversation d'équipe : deux membres de l'équipe (ouverte depuis la liste des gestionnaires).
 * Rafraîchissement par interrogation régulière (quelques secondes), lecture suivie par personne.
 */
type Me = { id: string; role: "admin" | "manager" | "client" };

async function isClientDesk(me: Me) {
  if (me.role === "admin") return true;
  if (me.role !== "manager") return false;
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(managerAgencies)
    .innerJoin(managers, eq(managers.id, managerAgencies.managerId))
    .where(and(eq(managers.userId, me.id), eq(managerAgencies.isResponsible, true)));
  return (r?.n ?? 0) > 0;
}

async function canAccess(me: Me, conv: typeof chatConversations.$inferSelect) {
  if (conv.kind === "client") return me.role === "client" ? conv.clientId === me.id : await isClientDesk(me);
  return me.role !== "client" && Boolean(conv.pairKey?.split(":").includes(me.id));
}

async function loadConv(me: Me, id: string) {
  const [conv] = await db.select().from(chatConversations).where(eq(chatConversations.id, id)).limit(1);
  if (!conv || !(await canAccess(me, conv))) throw Object.assign(new Error("forbidden"), { code: "forbidden" });
  return conv;
}

export type ChatMessage = { id: number; mine: boolean; sender: string; staff: boolean; body: string; at: string };

async function messagesOf(me: Me, convId: string, afterId: number) {
  const rows = await db
    .select({ id: chatMessages.id, senderId: chatMessages.senderId, body: chatMessages.body, at: chatMessages.createdAt, name: users.name, role: users.role })
    .from(chatMessages)
    .innerJoin(users, eq(users.id, chatMessages.senderId))
    .where(and(eq(chatMessages.conversationId, convId), gt(chatMessages.id, afterId)))
    .orderBy(desc(chatMessages.id))
    .limit(200);
  const list = rows.reverse().map((m) => ({ id: m.id, mine: m.senderId === me.id, sender: m.name ?? "", staff: m.role !== "client", body: m.body, at: m.at.toISOString() }));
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

const bodySchema = z.string().trim().min(1).max(4000);

/** Envoi d'un message. Le client sans conversation en crée une ; l'équipe écrit dans une conversation existante. */
export async function sendChat(conversationId: string | null, body: string): Promise<ActionResult<{ id: string }>> {
  try {
    const me = (await assertRole(["client", "admin", "manager"])) as Me;
    const text = bodySchema.safeParse(body);
    if (!text.success) return { ok: false, error: "validation" };
    let convId = conversationId;
    if (!convId) {
      if (me.role !== "client") return { ok: false, error: "validation" };
      const [c] = await db.insert(chatConversations).values({ kind: "client", clientId: me.id }).onConflictDoNothing().returning({ id: chatConversations.id });
      convId = c?.id ?? (await db.select({ id: chatConversations.id }).from(chatConversations).where(eq(chatConversations.clientId, me.id)).limit(1))[0].id;
    } else await loadConv(me, convId);
    const [m] = await db.insert(chatMessages).values({ conversationId: convId, senderId: me.id, body: text.data }).returning({ id: chatMessages.id });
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

export type InboxItem = { id: string; kind: "client" | "staff"; title: string; subtitle: string; last: string; lastAt: string; unread: number; href: string | null };

/** Boîte de réception de l'équipe : conversations des clients (si habilité) et conversations privées. */
export async function chatInbox(): Promise<ActionResult<{ items: InboxItem[]; unread: number; clientDesk: boolean }>> {
  try {
    const me = (await assertRole(["admin", "manager"])) as Me;
    const desk = await isClientDesk(me);
    const res = await db.execute<{ id: string; kind: string; client_id: string | null; pair_key: string | null; last_at: string; title: string | null; phone: string | null; last: string | null; unread: number; other_id: string | null }>(sql`
      SELECT c.id, c.kind, c.client_id, c.pair_key, c.last_message_at AS last_at,
             CASE WHEN c.kind = 'client' THEN coalesce(nullif(trim(coalesce(cp.first_name,'') || ' ' || coalesce(cp.last_name,'')), ''), cu.name) ELSE ou.name END AS title,
             CASE WHEN c.kind = 'client' THEN cu.phone ELSE ou.email END AS phone,
             (SELECT m.body FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last,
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
export async function myClientUnread(): Promise<ActionResult<{ unread: number }>> {
  try {
    const me = (await assertRole(["client"])) as Me;
    const [r] = await db.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM chat_messages m JOIN chat_conversations c ON c.id = m.conversation_id
      WHERE c.client_id = ${me.id} AND m.sender_id <> ${me.id}
        AND m.id > coalesce((SELECT r.last_read_id FROM chat_reads r WHERE r.conversation_id = c.id AND r.user_id = ${me.id}), 0)`).then((x) => x.rows);
    return { ok: true, data: { unread: Number(r?.n ?? 0) } };
  } catch (err) {
    return toActionError(err);
  }
}
