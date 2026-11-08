import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Ce client doit-il choisir un mot de passe ? (pas de mot de passe et pas de connexion par réseau social) */
export async function needsPassword(userId: string) {
  const r = await db.execute<{ need: boolean; name: string | null }>(sql`
    SELECT (u.password_hash IS NULL AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = u.id)) AS need,
           COALESCE(p.first_name, split_part(u.name, ' ', 1)) AS name
    FROM users u LEFT JOIN client_profiles p ON p.user_id = u.id
    WHERE u.id = ${userId} AND u.role = 'client'`);
  return r.rows[0] ?? { need: false, name: null };
}
