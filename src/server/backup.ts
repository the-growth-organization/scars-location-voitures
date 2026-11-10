import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Sauvegarde et restauration des données du site (toutes les tables du schéma public).
 * - JSON : { format: "scar-backup", version, createdAt, tables: { table: [lignes] } }
 * - SQL : une instruction INSERT … ON CONFLICT DO NOTHING par table, rejouable avec psql.
 * La restauration ajoute les lignes absentes (ON CONFLICT DO NOTHING) sans écraser les lignes existantes.
 */
export const BACKUP_FORMAT = "scar-backup";
export const BACKUP_VERSION = 1;

/** Tables triées pour que les tables référencées passent avant celles qui les référencent. */
export async function backupTables(): Promise<string[]> {
  const t = await db.execute<{ name: string }>(sql`
    SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`);
  const fk = await db.execute<{ child: string; parent: string }>(sql`
    SELECT cl.relname AS child, pr.relname AS parent FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid JOIN pg_class pr ON pr.oid = co.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE co.contype = 'f' AND n.nspname = 'public' AND cl.relname <> pr.relname`);
  const names = t.rows.map((r) => r.name);
  const deps = new Map(names.map((n) => [n, new Set<string>()]));
  for (const r of fk.rows) deps.get(r.child)?.add(r.parent);
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (n: string, stack: Set<string>) => {
    if (seen.has(n) || stack.has(n)) return;
    stack.add(n);
    for (const p of deps.get(n) ?? []) visit(p, stack);
    stack.delete(n);
    seen.add(n);
    out.push(n);
  };
  for (const n of names) visit(n, new Set());
  return out;
}

const ident = (n: string) => `"${n.replace(/"/g, '""')}"`;

export async function exportJson() {
  const tables: Record<string, unknown[]> = {};
  for (const name of await backupTables()) {
    const r = await db.execute<{ rows: unknown[] | null }>(sql.raw(`SELECT coalesce(json_agg(t), '[]'::json) AS rows FROM ${ident(name)} t`));
    tables[name] = r.rows[0]?.rows ?? [];
  }
  const mig = await db.execute<{ hash: string; created_at: string }>(sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1`).catch(() => ({ rows: [] as { hash: string; created_at: string }[] }));
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date().toISOString(), lastMigration: mig.rows[0]?.created_at ?? null, tables };
}

export async function exportSql() {
  const data = await exportJson();
  const lines = [
    `-- Sauvegarde SCar / Dizy Cars — ${data.createdAt}`,
    `-- Restauration : psql "$DATABASE_URL" -f ce-fichier.sql (les lignes déjà présentes sont ignorées)`,
    "BEGIN;",
  ];
  for (const [name, rows] of Object.entries(data.tables)) {
    if (!rows.length) continue;
    const json = JSON.stringify(rows).replace(/'/g, "''");
    lines.push(`INSERT INTO ${ident(name)} SELECT * FROM json_populate_recordset(NULL::${ident(name)}, '${json}'::json) ON CONFLICT DO NOTHING;`);
  }
  lines.push(...(await sequenceResets()), "COMMIT;", "");
  return lines.join("\n");
}

/** setval des séquences (colonnes serial / identity) au maximum des valeurs présentes. */
async function sequenceResets() {
  const r = await db.execute<{ tbl: string; col: string; seq: string }>(sql`
    SELECT c.relname AS tbl, a.attname AS col, pg_get_serial_sequence(quote_ident(c.relname), a.attname) AS seq
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
      AND pg_get_serial_sequence(quote_ident(c.relname), a.attname) IS NOT NULL`);
  return r.rows.map((x) => `SELECT setval('${x.seq}', GREATEST((SELECT coalesce(max(${ident(x.col)}), 0) FROM ${ident(x.tbl)}), 1));`);
}

export type ImportReport = { tables: { name: string; received: number; inserted: number; failed: number }[]; unknown: string[] };

/**
 * Restaure une sauvegarde JSON : pour chaque table connue, insère les lignes absentes.
 * Si l'insertion groupée échoue (clé étrangère vers une ligne manquante…), les lignes sont reprises une à une.
 */
export async function importJson(input: unknown): Promise<ImportReport> {
  const data = input as { format?: string; tables?: Record<string, unknown> };
  if (!data || data.format !== BACKUP_FORMAT || typeof data.tables !== "object" || !data.tables) throw new Error("backup_invalid");
  const order = await backupTables();
  const unknown = Object.keys(data.tables).filter((n) => !order.includes(n));
  const report: ImportReport = { tables: [], unknown };
  await db.transaction(async (tx) => {
    for (const name of order) {
      const rows = data.tables![name];
      if (!Array.isArray(rows) || !rows.length) continue;
      const count = async () => Number((await tx.execute<{ n: number }>(sql.raw(`SELECT count(*)::int AS n FROM ${ident(name)}`))).rows[0].n);
      const before = await count();
      let failed = 0;
      const insert = (list: unknown[]) => tx.execute(sql`INSERT INTO ${sql.raw(ident(name))} SELECT * FROM json_populate_recordset(NULL::${sql.raw(ident(name))}, ${JSON.stringify(list)}::json) ON CONFLICT DO NOTHING`);
      try {
        await tx.transaction(async (sp) => {
          void sp;
          await insert(rows);
        });
      } catch {
        for (const row of rows) {
          try {
            await tx.transaction(async () => {
              await insert([row]);
            });
          } catch {
            failed++;
          }
        }
      }
      report.tables.push({ name, received: rows.length, inserted: (await count()) - before, failed });
    }
    for (const q of await sequenceResets()) await tx.execute(sql.raw(q));
  });
  return report;
}
