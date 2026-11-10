import { auth } from "@/auth";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { exportJson, exportSql, importJson } from "@/server/backup";

export const maxDuration = 60;

async function admin() {
  const session = await auth();
  return session?.user?.role === "admin" ? session.user : null;
}

/** Télécharge une sauvegarde : ?format=json (par défaut) ou ?format=sql. Administrateur uniquement. */
export async function GET(req: Request) {
  const user = await admin();
  if (!user) return new Response("Not found", { status: 404 });
  const format = new URL(req.url).searchParams.get("format") === "sql" ? "sql" : "json";
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const body = format === "sql" ? await exportSql() : JSON.stringify(await exportJson());
  await db.insert(auditLogs).values({ actorId: user.id, entity: "backup", entityId: format, action: "export" });
  return new Response(body, {
    headers: {
      "content-type": format === "sql" ? "application/sql; charset=utf-8" : "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="scar-backup-${stamp}.${format}"`,
      "cache-control": "no-store",
    },
  });
}

/** Restaure une sauvegarde JSON (fichier envoyé tel quel dans le corps). Les lignes existantes ne sont pas modifiées. */
export async function POST(req: Request) {
  const user = await admin();
  if (!user) return new Response("Not found", { status: 404 });
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    return Response.json({ ok: false, error: "backup_invalid" }, { status: 400 });
  }
  try {
    const report = await importJson(data);
    await db.insert(auditLogs).values({ actorId: user.id, entity: "backup", entityId: "json", action: "import", changes: { tables: report.tables.filter((t) => t.inserted || t.failed) } });
    return Response.json({ ok: true, report });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error && e.message === "backup_invalid" ? "backup_invalid" : "unknown" }, { status: 400 });
  }
}
