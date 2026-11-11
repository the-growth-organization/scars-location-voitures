import { History, Mails } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { listCampaigns, listCommunications, managerAudience, marketingAudience } from "@/server/queries/marketing";
import { CampaignsTable } from "./campaigns-table";
import { CommunicationsTable } from "./communications-table";
import { MarketingComposer } from "./marketing-composer";

/**
 * Communication par emails : email libre aux clients (et aux gestionnaires pour l'administrateur) ou promotion,
 * puis les emails envoyés et les campagnes de promotion.
 */
export async function MarketingPage({ admin = false }: { admin?: boolean }) {
  const [t, audience, managers, mails, campaigns] = await Promise.all([
    getTranslations("Marketing"),
    marketingAudience(),
    admin ? managerAudience() : Promise.resolve(undefined),
    listCommunications(),
    listCampaigns(),
  ]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <MarketingComposer audience={audience} managers={managers} />
      <h2 className="mt-10 mb-3 flex items-center gap-2 text-lg font-bold text-ink">
        <Mails className="size-5 text-ink-3" />
        {t("sentMailsTitle")}
      </h2>
      {mails.length ? <CommunicationsTable rows={mails} /> : <Panel><EmptyState icon={<Mails />} title={t("noMail")} body={t("noMailBody")} /></Panel>}
      <h2 className="mt-10 mb-3 flex items-center gap-2 text-lg font-bold text-ink">
        <History className="size-5 text-ink-3" />
        {t("historyTitle")}
      </h2>
      {campaigns.length ? <CampaignsTable rows={campaigns} /> : <Panel><EmptyState icon={<History />} title={t("noCampaign")} body={t("noCampaignBody")} /></Panel>}
    </>
  );
}
