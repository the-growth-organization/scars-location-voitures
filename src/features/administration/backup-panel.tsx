"use client";

import { DatabaseBackup, FileCode2, FileJson, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/utils";
import type { ImportReport } from "@/server/backup";

/** Administration → Sauvegarde : export JSON / SQL et restauration d'une sauvegarde JSON. */
export function BackupPanel({ history }: { history: { at: string; action: string; format: string; by: string }[] }) {
  const t = useTranslations("Backup");
  const tc = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const word = t("confirmWord");

  const restore = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/backup", { method: "POST", headers: { "content-type": "application/json" }, body: await file.text() });
      const json = (await res.json().catch(() => ({ ok: false, error: "unknown" }))) as { ok: boolean; error?: string; report?: ImportReport };
      if (!json.ok || !json.report) return void toast.error(t(json.error === "backup_invalid" ? "invalid" : "failed"));
      setReport(json.report);
      setFile(null);
      setTyped("");
      toast.success(t("restored", { count: json.report.tables.reduce((s, x) => s + x.inserted, 0) }));
      router.refresh();
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel className="p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><DatabaseBackup className="size-5 text-majorelle" />{t("exportTitle")}</h2>
        <p className="mt-1 text-sm text-ink-3">{t("exportHint")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild><a href="/api/admin/backup?format=json" download><FileJson />{t("exportJson")}</a></Button>
          <Button asChild variant="outline"><a href="/api/admin/backup?format=sql" download><FileCode2 />{t("exportSql")}</a></Button>
        </div>
        <p className="mt-4 rounded-xl bg-saffron/10 px-4 py-3 text-xs text-ink-2">{t("sensitive")}</p>
      </Panel>
      <Panel className="p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Upload className="size-5 text-majorelle" />{t("importTitle")}</h2>
        <p className="mt-1 text-sm text-ink-3">{t("importHint")}</p>
        <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => input.current?.click()}><Upload />{t("chooseFile")}</Button>
          {file && <span className="truncate text-sm text-ink-2">{file.name} · {(file.size / 1024).toFixed(0)} Ko</span>}
        </div>
        <p className="mt-3 text-xs text-ink-3">{t("sqlRestore")}</p>
      </Panel>
      <Panel className="p-6 lg:col-span-2">
        <h2 className="mb-3 text-base font-bold text-ink">{t("history")}</h2>
        {history.length ? (
          <ul className="divide-y divide-mist text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium text-ink">{t(h.action === "import" ? "didImport" : "didExport", { format: h.format.toUpperCase() })}</span>
                <span className="text-ink-3">{h.by} · {formatDateTime(h.at, locale)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{t("noHistory")}</p>
        )}
      </Panel>

      <Dialog open={Boolean(file)} onOpenChange={(o) => !o && !busy && setFile(null)}>
        <DialogContent title={t("confirmTitle")} description={t("confirmBody", { name: file?.name ?? "" })} closeLabel={tc("close")}>
          <label className="mb-1 block text-sm text-ink-2" htmlFor="backup-word">{t("typeToConfirm", { word })}</label>
          <Input id="backup-word" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => setFile(null)}>{tc("cancel")}</Button>
            <Button loading={busy} disabled={typed.trim().toUpperCase() !== word.toUpperCase()} onClick={restore}><Upload />{t("restore")}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(report)} onOpenChange={(o) => !o && setReport(null)}>
        <DialogContent title={t("reportTitle")} closeLabel={tc("close")} className="max-w-xl">
          <ul className="scroll-thin max-h-[60vh] divide-y divide-mist overflow-y-auto text-sm">
            {report?.tables.map((x) => (
              <li key={x.name} className="flex justify-between gap-3 py-1.5">
                <span className="font-mono text-xs text-ink-2">{x.name}</span>
                <span className="text-xs text-ink-3">{t("reportLine", { inserted: x.inserted, received: x.received, failed: x.failed })}</span>
              </li>
            ))}
          </ul>
          {report?.unknown.length ? <p className="mt-3 text-xs text-ink-3">{t("unknownTables", { names: report.unknown.join(", ") })}</p> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
