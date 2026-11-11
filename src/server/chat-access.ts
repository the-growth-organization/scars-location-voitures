import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatConversations, managerAgencies, managers } from "@/db/schema";

/** Droits de la messagerie (partagés par les actions et le téléchargement des pièces jointes). */
export type ChatMe = { id: string; role: "admin" | "manager" | "client" };

/** Peut lire et répondre aux clients : administrateur, ou responsable d'au moins une agence. */
export async function isClientDesk(me: ChatMe) {
  if (me.role === "admin") return true;
  if (me.role !== "manager") return false;
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(managerAgencies)
    .innerJoin(managers, eq(managers.id, managerAgencies.managerId))
    .where(and(eq(managers.userId, me.id), eq(managerAgencies.isResponsible, true)));
  return (r?.n ?? 0) > 0;
}

export async function canAccessConversation(me: ChatMe, conv: typeof chatConversations.$inferSelect) {
  if (conv.kind === "client") return me.role === "client" ? conv.clientId === me.id : await isClientDesk(me);
  return me.role !== "client" && Boolean(conv.pairKey?.split(":").includes(me.id));
}
