import "server-only";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientGroups } from "@/db/schema";

/** Groupes de clients avec leur nombre de membres (clients non supprimés). */
export async function listClientGroups() {
  return db
    .select({
      id: clientGroups.id,
      name: clientGroups.name,
      description: clientGroups.description,
      color: clientGroups.color,
      members: sql<number>`(SELECT count(*)::int FROM client_group_members m JOIN users u ON u.id = m.client_id AND u.deleted_at IS NULL WHERE m.group_id = client_groups.id)`,
    })
    .from(clientGroups)
    .orderBy(asc(clientGroups.name));
}
export type ClientGroupRow = Awaited<ReturnType<typeof listClientGroups>>[number];

/** Tous les clients, avec leur appartenance au groupe choisi (page des groupes). */
export async function clientsForGroup(groupId: number) {
  const res = await db.execute<{ id: string; name: string | null; email: string | null; phone: string | null; city: string | null; status: "active" | "deactivated"; member: boolean }>(sql`
    SELECT u.id, COALESCE(NULLIF(trim(coalesce(p.last_name, '') || ' ' || coalesce(p.first_name, '')), ''), u.name) AS name,
           u.email, u.phone, p.city, u.status, (m.client_id IS NOT NULL) AS member
    FROM users u
    LEFT JOIN client_profiles p ON p.user_id = u.id
    LEFT JOIN client_group_members m ON m.client_id = u.id AND m.group_id = ${groupId}
    WHERE u.role = 'client' AND u.deleted_at IS NULL
    ORDER BY name
  `);
  return res.rows.map((r) => ({ id: r.id, name: r.name ?? "", email: r.email, phone: r.phone, city: r.city, status: r.status, member: r.member }));
}
export type GroupClientRow = Awaited<ReturnType<typeof clientsForGroup>>[number];
