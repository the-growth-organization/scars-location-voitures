import { CalendarClock, Handshake, History, IdCard, MessagesSquare, Plus, ShieldBan, FileBadge } from "lucide-react";
import { ChatPanel } from "@/features/chat/chat-panel";
import { clientHistory } from "@/server/queries/client-space";
import { ClientHistoryList } from "@/features/account/client-history";
import { DeleteOneButton } from "@/components/delete-confirm";
import { StaffClientDocuments } from "@/features/reservations/extension-requests";
import { latestClientDocuments } from "@/server/queries/client-documents";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Badge, PageHeader } from "@/components/ui/misc";
import { Link } from "@/i18n/navigation";
import { cn, formatDateTime, initials } from "@/lib/utils";
import { clientReservations, getClient, listClients } from "@/server/queries/clients";
import { dealFormOptions, listDeals } from "@/server/queries/manager-profile";
import { RentalsTab } from "@/features/managers/rentals-tab";
import { DealsTab } from "@/features/managers/deals-tab";
import { ClientForm } from "./client-form";
import { identityDocsFrom } from "@/lib/identity-docs";
import { ClientInviteButton, ClientStatusButton } from "./client-status";
import { BlacklistActions } from "./blacklist";
import { ClientsTable, segmentTone } from "./clients-table";
import { ClientGroupsPanel } from "./client-groups";
import { listClientGroups } from "@/server/queries/client-groups";

type Base = "/admin" | "/manager";
const TABS = ["infos", "rentals", "deals", "documents", "history", "chat"] as const;
type Tab = (typeof TABS)[number];
export const parseClientTab = (v: unknown): Tab => (TABS.includes(v as Tab) ? (v as Tab) : "infos");

export async function ClientsListPage({ base }: { base: Base }) {
  const admin = base === "/admin";
  const [rows, t, groups] = await Promise.all([listClients(), getTranslations("Clients"), admin ? listClientGroups() : []]);
  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={<Button asChild><Link href={`${base}/clients/new`}><Plus />{t("new")}</Link></Button>}
      />
      {/* Les groupes sont réservés à l'administrateur. */}
      <ClientsTable rows={admin ? rows : rows.map((r) => ({ ...r, groups: [] }))} base={base} groups={groups} />
    </>
  );
}

export async function NewClientPage({ base }: { base: Base }) {
  const t = await getTranslations("Clients");
  return (
    <>
      <Link href={`${base}/clients`} className="text-sm font-medium text-ink-3 hover:text-ink">← {t("title")}</Link>
      <div className="mt-3"><PageHeader title={t("createTitle")} /></div>
      <ClientForm base={base} />
    </>
  );
}

/** Fiche client : Informations, Locations, Négociations / demandes. */
export async function ClientProfilePage({ base, id, tab, locale }: { base: Base; id: string; tab: Tab; locale: string }) {
  const client = await getClient(id);
  if (!client) notFound();
  const [t, c, tb, rows, all] = await Promise.all([getTranslations("Clients"), getTranslations("Common"), getTranslations("Back"), clientReservations(id), listClients()]);
  const who = (p: { name: string; role: string } | null) =>
    p ? `${p.name} (${p.role === "admin" ? tb("roleAdmin") : p.role === "manager" ? tb("roleManager") : tb("roleClient")})` : null;
  const name = `${client.firstName} ${client.lastName}`.trim() || client.email || "—";
  const row = all.find((r) => r.id === id);
  const segment = row?.segment ?? "never";
  const path = `${base}/clients/${id}`;

  let body: React.ReactNode;
  if (tab === "chat") {
    body = <ChatPanel target={{ kind: "client", clientId: id }} title={name} />;
  } else if (tab === "history") {
    body = <ClientHistoryList events={await clientHistory(id)} locale={locale} reservationsBase={`${base}/reservations`} />;
  } else if (tab === "documents") {
    body = <StaffClientDocuments docs={await latestClientDocuments(id)} />;
  } else if (tab === "rentals") {
    body = <RentalsTab rows={rows} reservationsBase={`${base}/reservations`} showHandler />;
  } else if (tab === "deals") {
    const [deals, options] = await Promise.all([listDeals({ clientId: id }), dealFormOptions()]);
    body = (
      <DealsTab
        scope={{ clientId: id }}
        deals={deals}
        options={options}
        showManager
        prefill={{ client: { id, name, email: client.email ?? null, phone: client.phone ?? null }, source: "phone" }}
      />
    );
  } else {
    const groups = base === "/admin" ? await listClientGroups() : null;
    body = (
      <>
      {groups && <ClientGroupsPanel clientId={id} groups={groups} initial={row?.groups.map((g) => g.id) ?? []} />}
      <ClientForm
        base={base}
        clientId={id}
        statusActions={
          <>
            {client.status === "active" && client.email && !client.hasAccount && <ClientInviteButton id={id} />}
            <BlacklistActions size="md" selected={[{ id, blacklisted: Boolean(client.blacklistedAt), firstName: client.firstName, lastName: client.lastName }]} />
            <ClientStatusButton id={id} name={name} status={client.status} />
            {base === "/admin" && <DeleteOneButton entity="client" id={id} name={name} listHref={`${base}/clients`} />}
          </>
        }
        initial={{
          civility: client.civility ?? "",
          firstName: client.firstName,
          lastName: client.lastName,
          email: client.email ?? "",
          phone: client.phone ?? "",
          whatsapp: client.whatsapp ?? "",
          city: client.city ?? "",
          birthDate: client.birthDate ?? "",
          licenseNumber: client.licenseNumber ?? "",
          preferredLocale: client.preferredLocale ?? "fr",
          notes: client.notes ?? "",
          idCardNumber: client.idCardNumber ?? "",
          ...identityDocsFrom(client),
        }}
      />
      </>
    );
  }

  const tabs = [
    { id: "infos" as const, label: t("tabInfo"), Icon: IdCard },
    { id: "rentals" as const, label: t("tabRentals", { count: rows.length }), Icon: CalendarClock },
    { id: "deals" as const, label: t("tabDeals"), Icon: Handshake },
    { id: "documents" as const, label: t("tabDocuments"), Icon: FileBadge },
    { id: "history" as const, label: t("tabHistory"), Icon: History },
    { id: "chat" as const, label: t("tabChat"), Icon: MessagesSquare },
  ];

  return (
    <>
      <Link href={`${base}/clients`} className="text-sm font-medium text-ink-3 hover:text-ink">← {t("title")}</Link>
      <div className="mt-3 mb-6 flex flex-wrap items-center gap-4">
        {client.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={client.image} alt="" className="size-14 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid size-14 place-items-center rounded-full bg-ink text-lg font-bold text-chalk" style={{ fontStretch: "120%" }}>{initials(client.firstName || "?", client.lastName || "")}</span>
        )}
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h1 className="display-md text-2xl text-ink sm:text-3xl">{name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone={client.status === "active" ? "success" : "neutral"} dot>{client.status === "active" ? c("active") : c("deactivated")}</Badge>
            <Badge tone={segmentTone[segment]}>{t(`seg.${segment}`)}</Badge>
            {/* Messagerie : écrire au client (administrateurs et responsables d'agence). */}
            <Link href={`${path}?tab=chat`} className="inline-flex items-center gap-1 rounded-full border border-majorelle/40 px-2.5 py-0.5 text-xs font-semibold text-majorelle hover:bg-majorelle-soft">
              <MessagesSquare className="size-3.5" />
              {t("chat")}
            </Link>
          </div>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-3">
            <div className="flex gap-1">
              <dt>{t("addedBy")} :</dt>
              <dd className="font-medium text-ink-2">{who(client.createdBy) ?? t("selfRegistered")}</dd>
            </div>
            <div className="flex gap-1">
              <dt>{t("addedOn")} :</dt>
              <dd className="font-medium text-ink-2">{formatDateTime(client.createdAt, locale)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>{t("updatedOn")} :</dt>
              <dd className="font-medium text-ink-2">
                {client.updatedAt ? formatDateTime(client.updatedAt, locale) : "—"}
                {client.updatedBy && ` · ${who(client.updatedBy)}`}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {client.blacklistedAt && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-5 py-4 text-sm text-ink">
          <ShieldBan className="mt-0.5 size-5 shrink-0 text-danger" />
          <div>
            <p className="font-bold text-danger">{t("blacklistedBanner")}</p>
            <p className="mt-1 text-ink-2">{client.blacklistReason}</p>
            <p className="mt-1 text-xs text-ink-3">{formatDateTime(client.blacklistedAt, locale)}{client.blacklistedBy ? ` · ${client.blacklistedBy.name}` : ""}</p>
          </div>
        </div>
      )}
      {client.status === "deactivated" && client.deactivationReason && (
        <div className="mb-6 rounded-2xl border border-mist-2 bg-mist/50 px-5 py-4 text-sm text-ink-2">
          <span className="font-semibold text-ink">{t("deactivationReason")} :</span> {client.deactivationReason}
        </div>
      )}

      <nav aria-label={t("title")} className="scroll-thin mb-6 flex gap-1 overflow-x-auto border-b border-mist">
        {tabs.map(({ id: tid, label, Icon }) => (
          <Link
            key={tid}
            href={tid === "infos" ? path : `${path}?tab=${tid}`}
            aria-current={tab === tid ? "page" : undefined}
            className={cn("-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors", tab === tid ? "border-majorelle text-majorelle" : "border-transparent text-ink-3 hover:text-ink")}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        ))}
      </nav>
      {body}
    </>
  );
}
