"use client";

import { ArrowLeft, Download, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { downloadElementPdf } from "@/lib/pdf-capture";

/** Barre au-dessus du contrat : retour, impression et téléchargement direct en PDF (masquée à l'impression). */
export function PrintBar({ title, back, filename, autoDownload = false }: { title: string; back: string; filename: string; autoDownload?: boolean }) {
  const t = useTranslations("Contract");
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const download = useCallback(async () => {
    const el = document.getElementById("contract-sheet");
    if (!el) return;
    setBusy(true);
    try {
      await downloadElementPdf(el, filename);
    } finally {
      setBusy(false);
    }
  }, [filename]);
  useEffect(() => {
    if (!autoDownload || done.current) return;
    done.current = true;
    // Laisse le temps aux images (logo, signatures) de se charger.
    const id = setTimeout(() => void download(), 900);
    return () => clearTimeout(id);
  }, [autoDownload, download]);
  return (
    <div className="no-print mx-auto mb-4 flex max-w-[794px] flex-wrap items-center justify-between gap-3 px-4 sm:px-0">
      <Link href={back} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-3 hover:text-ink">
        <ArrowLeft className="size-4 rtl:rotate-180" />
        {title}
      </Link>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => window.print()}>
          <Printer />
          {t("printOnly")}
        </Button>
        <Button loading={busy} onClick={download}>
          <Download />
          {t("downloadPdf")}
        </Button>
      </div>
    </div>
  );
}
