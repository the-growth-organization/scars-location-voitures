import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { TopBar } from "@/components/layout/top-bar";
import { HeaderPanels } from "./header-panels";
import { ChatDockProvider } from "@/features/chat/chat-dock";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import type { SessionUser } from "@/server/guards";
import { SideNav, type NavItem } from "./side-nav";
import { allAgencies } from "@/server/queries/fleet";

export async function BackofficeShell({ user, base, children }: { user: SessionUser; base: "/admin" | "/manager"; children: ReactNode }) {
  const t = await getTranslations("Back");
  const n = await getTranslations("Nav");
  const fleetAgencies = await allAgencies().catch(() => []);
  const admin = base === "/admin";
  const items: NavItem[] = [
    {
      href: base,
      label: t("dashboard"),
      icon: "dashboard",
      exact: true,
      also: [`${base}/stats`],
      children: [
        { href: base, label: t("overview") },
        { href: `${base}/stats`, label: t("statistics") },
      ],
    },
    // Gestionnaires : gestion par l'administrateur, consultation par les gestionnaires.
    admin
      ? {
          href: `${base}/managers`,
          label: t("managers"),
          icon: "managers",
          children: [
            { href: `${base}/managers`, label: t("list") },
            { href: `${base}/managers/stats`, label: t("statistics") },
          ],
        }
      : { href: `${base}/managers`, label: t("managers"), icon: "managers" },
    {
      href: `${base}/fleet`,
      label: t("fleet"),
      icon: "fleet",
      // Sous-menu : voitures, agences, villes, puis une entrée par agence (celles du périmètre pour un gestionnaire).
      also: [`${base}/agencies`, ...(admin ? [`${base}/cities`] : [])],
      children: [
        { href: `${base}/fleet`, label: t("allCars"), exactQuery: true },
        { href: `${base}/fleet/stats`, label: t("fleetStats") },
        { href: `${base}/agencies`, label: t("agenciesByCity") },
        { href: `${base}/agencies/stats`, label: t("agenciesStats") },
        ...(admin ? [{ href: `${base}/cities`, label: t("cities") }] : []),
        ...fleetAgencies.map((a) => ({ href: `${base}/fleet?agency=${a.id}`, label: `${a.city} · ${a.name}` })),
      ],
    },
    admin
      ? {
          href: `${base}/clients`,
          label: t("clients"),
          icon: "clients",
          also: [`${base}/client-groups`],
          children: [
            { href: `${base}/clients`, label: t("allClients") },
            { href: `${base}/client-groups`, label: t("clientGroups") },
          ],
        }
      : { href: `${base}/clients`, label: t("clients"), icon: "clients" },
    {
      href: `${base}/reservations`,
      label: t("reservations"),
      icon: "reservations",
      children: [
        { href: `${base}/reservations`, label: t("list") },
        { href: `${base}/reservations/stats`, label: t("statistics") },
      ],
    },
    ...(admin ? [{ href: `${base}/promotions`, label: t("promotions"), icon: "promotions" as const }] : []),
    { href: `${base}/messages`, label: t("messages"), icon: "messages" },
    // Campagne : emails, SMS et WhatsApp, journal des envois, modèles, passerelles et messages automatiques.
    admin
      ? {
          href: `${base}/marketing`,
          label: t("campaign"),
          icon: "marketing",
          also: [`${base}/administration`],
          children: [
            { href: `${base}/marketing`, label: t("emailCommunication") },
            { href: `${base}/marketing/phone`, label: t("phoneCampaigns") },
            { href: `${base}/administration/logs`, label: t("emailLogs") },
            { href: `${base}/administration`, label: t("emailTemplates") },
            { href: `${base}/administration/auto-messages`, label: t("autoMessages") },
            { href: `${base}/administration/gateways`, label: t("gateways") },
          ],
        }
      : { href: `${base}/marketing`, label: t("emailCommunication"), icon: "marketing" },
    ...(admin
      ? [
          { href: `${base}/site`, label: t("site"), icon: "site" as const },
          { href: `${base}/blog`, label: t("blog"), icon: "blog" as const },
          { href: `${base}/contract`, label: t("contract"), icon: "contract" as const },
          { href: `${base}/extras`, label: t("extras"), icon: "extras" as const },
          { href: `${base}/pricing`, label: t("pricing"), icon: "pricing" as const },
          {
            href: `${base}/payments`,
            label: t("payment"),
            icon: "payment" as const,
            children: [
              { href: `${base}/payments`, label: t("onlinePayment") },
              { href: `${base}/payments/history`, label: t("paymentHistory") },
            ],
          },
          { href: `${base}/seo`, label: t("seo"), icon: "seo" as const },
          { href: `${base}/security`, label: t("security"), icon: "security" as const },
          { href: `${base}/backup`, label: t("backup"), icon: "backup" as const },
        ]
      : [{ href: `${base}/profile`, label: t("profile"), icon: "profile" as const }]),
    { href: `${base}/documentation`, label: t("documentation"), icon: "documentation" },
  ];


  return (
    <ChatDockProvider base={base}>
    {/* Même bandeau que le site public (horaires, livraison, contacts) */}
    <TopBar wide />
    <div className="min-h-dvh bg-chalk lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh min-h-0 flex-col self-start overflow-hidden border-e border-mist bg-paper px-4 py-5 lg:flex">
        <Link href="/" className="px-2" title={t("viewSite")}><Logo /></Link>
        <p className="mt-1 px-2 text-xs font-medium text-ink-3">{base === "/admin" ? n("adminSpace") : n("managerSpace")}</p>
        <SideNav items={items} />
        <Link href="/" className="mt-2 shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-ink-3 hover:bg-chalk hover:text-ink">{t("viewSite")}</Link>
        {/* Version en ligne (commit du déploiement) : permet de vérifier qu'une mise à jour est bien publiée. */}
        <p className="shrink-0 px-3 text-[11px] text-ink-3" dir="ltr">v {process.env.APP_BUILD_COMMIT || "dev"}</p>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-mist bg-chalk/85 px-4 backdrop-blur-md sm:px-6">
          <div className="lg:hidden"><Link href="/"><Logo /></Link></div>
          <SideNav items={items} mobile />
          <div className="ms-auto flex items-center gap-1">
            <ThemeToggle />
            <HeaderPanels base={base} meId={user.id} />
            <UserMenu user={user} />
          </div>
          {/* La langue reste en haut à droite dans toutes les langues */}
          <div className="order-last rtl:order-first">
            <LanguageSwitcher />
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6">{children}</main>
      </div>
    </div>
    </ChatDockProvider>
  );
}
