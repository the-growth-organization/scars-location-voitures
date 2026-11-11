"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Badge } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/utils";
import type { CommunicationRow } from "@/server/queries/marketing";

/** Emails envoyés depuis « Communication par emails » : objet, destinataires, envoyés, auteur. */
export function CommunicationsTable({ rows }: { rows: CommunicationRow[] }) {
  const t = useTranslations("Marketing");
  const locale = useLocale();
  const columns = useMemo<Column<CommunicationRow>[]>(
    () => [
      { id: "createdAt", header: t("colDate"), text: (r) => formatDateTime(r.createdAt, locale), sortValue: (r) => r.createdAt, minWidth: 160 },
      {
        id: "subject",
        header: t("subject"),
        text: (r) => r.subject,
        filter: { type: "text" },
        minWidth: 240,
        cell: (r) => (
          <span className="block max-w-md">
            <span className="block font-semibold text-ink">{r.subject}</span>
            <span className="line-clamp-2 text-xs text-ink-3">{r.message}</span>
          </span>
        ),
      },
      { id: "audience", header: t("colAudience"), text: (r) => t(r.audience === "managers" ? "toManagers" : "toClients"), filter: { type: "text" } },
      { id: "sent", header: t("colSent"), text: (r) => `${r.sent} / ${r.recipients}`, sortValue: (r) => r.sent, align: "end", cell: (r) => <span className="tabular">{r.sent} / {r.recipients}{r.failed > 0 && <Badge tone="danger" className="ms-1.5">{r.failed}</Badge>}</span> },
      { id: "author", header: t("colAuthor"), text: (r) => r.author ?? "—", filter: { type: "text" } },
    ],
    [t, locale],
  );
  return <DataTable tableKey="email-communications" columns={columns} data={rows} initialPrefs={null} exportTitle={t("sentMailsTitle")} exportFilename="emails-envoyes" />;
}
