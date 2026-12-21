import { DashboardStats, ManagersStats } from "@/features/stats/sections";
import { ManagersCharts } from "@/app/[locale]/admin/managers/managers-charts";
import { listManagersWithStats, managersDailyTrend } from "@/server/queries/managers";
import { agencyScope } from "@/server/agency-scope";
import { ArrowDownToLine, ArrowUpFromLine, ShieldAlert } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge, PageHeader, Panel, reservationTone } from "@/components/ui/misc";
import { dashboardStats, todayMovements } from "@/server/queries/reservations";
import { formatDate, formatMoney } from "@/lib/utils";
import type { SessionUser } from "@/server/guards";

export async function Dashboard({ base, user, locale }: { base: "/admin" | "/manager"; user: SessionUser; locale: string }) {
  const [t, ts, stats, moves] = await Promise.all([getTranslations("Back"), getTranslations("Status"), dashboardStats(), todayMovements()]);
  const kpis = [
    { label: t("kpiPending"), value: stats.pending, href: `${base}/reservations`, accent: stats.pending > 0 },
    { label: t("kpiOnRoad"), value: stats.on_road, href: `${base}/reservations` },
    { label: t("kpiActiveCars"), value: stats.active_cars, href: `${base}/fleet` },
    base === "/admin"
      ? { label: t("kpiActiveManagers"), value: stats.active_managers, href: "/admin/managers" }
      : null,
    { label: t("kpiRevenue"), value: formatMoney(stats.revenue, locale), href: `${base}/reservations` },
  ].filter(Boolean) as { label: string; value: string | number; href: string; accent?: boolean }[];

  const movement = (title: string, Icon: typeof ArrowUpFromLine, rows: typeof moves.departures) => (
    <Panel className="p-5">
      <h2 className="mb-4 flex items-center gap-2 font-bold text-ink"><Icon className="size-4 text-majorelle" />{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">{t("nothingToday")}</p>
      ) : (
        <ul className="divide-y divide-mist">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`${base}/reservations/${r.id}`} className="flex items-center gap-3 py-2.5 hover:text-majorelle">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{r.car}</span>
                  <span className="text-xs text-ink-3">{r.driver}, {r.city}</span>
                </span>
                <Badge tone={reservationTone[r.status]}>{ts(r.status)}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );

  // Rappel tant que l'administrateur n'a pas activé la double authentification.
  const [sec] =
    base === "/admin" ? await db.select({ on: users.totpEnabledAt }).from(users).where(eq(users.id, user.id)).limit(1) : [{ on: new Date() }];
  const tsec = await getTranslations("Security");

  return (
    <>
      <PageHeader title={t("dashboard")} subtitle={`${t("signedInAs")} ${user.name ?? user.email}`} />
      {!sec?.on && (
        <Link href="/admin/security" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-saffron/50 bg-saffron/10 px-5 py-4 hover:border-saffron">
          <ShieldAlert className="size-5 shrink-0 text-saffron-ink" />
          <span className="min-w-[min(100%,16rem)] flex-1">
            <span className="block text-sm font-semibold text-ink">{tsec("bannerTitle")}</span>
            <span className="text-sm text-ink-2">{tsec("bannerBody")}</span>
          </span>
          <span className="text-sm font-semibold text-majorelle">{tsec("enable")} →</span>
        </Link>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className={`rounded-2xl border p-5 transition-colors hover:border-mist-2 ${k.accent ? "border-saffron/60 bg-saffron/10" : "border-mist bg-paper"}`}>
            <p className="text-xs font-medium text-ink-3">{k.label}</p>
            <p className="mt-2 text-[clamp(1.4rem,2.1vw,1.875rem)] leading-tight font-extrabold break-words text-ink tabular" style={{ fontStretch: "112%" }}>{k.value}</p>
          </Link>
        ))}
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[1.4fr_1fr_1fr]">
        <Panel className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-bold text-ink">{t("latestRequests")}</h2>
            <Link href={`${base}/reservations`} className="text-sm font-semibold text-majorelle hover:underline">{t("openAll")}</Link>
          </div>
          {moves.pending.length === 0 ? (
            <p className="text-sm text-ink-3">{t("noRequests")}</p>
          ) : (
            <ul className="divide-y divide-mist">
              {moves.pending.map((r) => (
                <li key={r.id}>
                  <Link href={`${base}/reservations/${r.id}`} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{r.car}</span>
                      <span className="text-xs text-ink-3">{r.driver}, {formatDate(r.startDate, locale)} – {formatDate(r.endDate, locale)}</span>
                    </span>
                    <span className="text-sm font-bold text-ink tabular">{formatMoney(r.totalPrice, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {movement(t("todayDepartures"), ArrowUpFromLine, moves.departures)}
        {movement(t("todayReturns"), ArrowDownToLine, moves.returns)}
      </div>
      {/* Graphiques et indicateurs des 12 derniers mois (périmètre du gestionnaire). */}
      <div className="mt-8">
        <DashboardStats filter={{ scope: await agencyScope(user) }} locale={locale} />
      </div>
      {/* Administrateur : statistiques des gestionnaires (anciennement sur la page Gestionnaires). */}
      {base === "/admin" && <ManagersSection locale={locale} />}
    </>
  );
}

/** Statistiques des gestionnaires : activité, tendance sur 30 jours, chiffre d'affaires et locations traitées (12 mois). */
async function ManagersSection({ locale }: { locale: string }) {
  const [t, rows, trend] = await Promise.all([getTranslations("Back"), listManagersWithStats(), managersDailyTrend(30)]);
  return (
    <section className="mt-8 space-y-4">
      <h2 className="text-lg font-bold text-ink">{t("managers")}</h2>
      <ManagersCharts managers={rows} trend={trend} />
      <ManagersStats locale={locale} />
    </section>
  );
}
