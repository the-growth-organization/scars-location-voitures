import { getTranslations } from "next-intl/server";
import { ManagersCharts } from "@/app/[locale]/admin/managers/managers-charts";
import { ChartCard, ColumnChart, Donut, MonthlyPercentChart, MonthlyRevenueChart, RankBars } from "@/components/charts/kit";
import { cn, formatMoney } from "@/lib/utils";
import { listManagersWithStats, managersDailyTrend } from "@/server/queries/managers";
import { byAgency, fleetSplit, kpis, managersRevenue, monthlyStats, pickupsByWeekday, statusSplit, topCars, type MonthStat, type StatsFilter } from "@/server/queries/stats";

/**
 * Sections de statistiques (12 derniers mois) posées sur le tableau de bord, les listes et les fiches.
 * Chaque section prépare ses données côté serveur et laisse l'affichage aux graphiques du kit.
 */
async function KpiTiles({ months, locale, show = ["revenue", "rentals", "avgBasket", "avgDays", "occupancy", "lostRate"] }: { months: MonthStat[]; locale: string; show?: string[] }) {
  const t = await getTranslations("Stats");
  const k = kpis(months);
  const all: Record<string, { label: string; value: string; sub?: string; tone?: string }> = {
    revenue: { label: t("kpi.revenue"), value: formatMoney(k.revenue, locale), sub: k.monthTrend == null ? t("kpi.thisMonth", { value: formatMoney(k.monthRevenue, locale) }) : t("kpi.trend", { value: formatMoney(k.monthRevenue, locale), percent: `${k.monthTrend > 0 ? "+" : ""}${k.monthTrend}` }), tone: k.monthTrend != null && k.monthTrend < 0 ? "text-danger" : undefined },
    rentals: { label: t("kpi.rentals"), value: k.rentals.toLocaleString(locale) },
    avgBasket: { label: t("kpi.avgBasket"), value: formatMoney(Math.round(k.avgBasket), locale) },
    avgDays: { label: t("kpi.avgDays"), value: t("kpi.days", { count: Math.round(k.avgDays * 10) / 10 }) },
    occupancy: { label: t("kpi.occupancy"), value: k.occupancy == null ? "—" : `${k.occupancy} %` },
    lostRate: { label: t("kpi.lostRate"), value: `${k.lostRate} %`, sub: t("kpi.lostHint") },
  };
  const tiles = show.map((s) => all[s]).filter(Boolean);
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", tiles.length >= 6 ? "xl:grid-cols-6" : tiles.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
      {tiles.map((x) => (
        <div key={x.label} className="rounded-2xl border border-mist bg-paper p-4">
          <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{x.label}</p>
          <p className="mt-1.5 text-xl font-extrabold text-ink tabular">{x.value}</p>
          {x.sub && <p className={cn("mt-0.5 text-xs text-ink-3", x.tone)}>{x.sub}</p>}
        </div>
      ))}
    </div>
  );
}

async function labels() {
  const [t, ts, e] = await Promise.all([getTranslations("Stats"), getTranslations("Status"), getTranslations("Enums")]);
  const weekdays = Array.from({ length: 7 }, (_, i) => t(`weekday.${i}` as "weekday.0"));
  return { t, ts, e, weekdays };
}

const STATUS_COLOR: Record<string, string> = { pending: "#eda100", confirmed: "#2a78d6", ongoing: "#6250d6", completed: "#1baf7a", cancelled: "#9aa3b5", rejected: "#e34948" };
const FLEET_COLOR: Record<string, string> = { onRoad: "#6250d6", available: "#1baf7a", maintenance: "#eda100", deactivated: "#9aa3b5" };

/** Tableau de bord : indicateurs, chiffre d'affaires, occupation, parc, agences, meilleures voitures. */
export async function DashboardStats({ filter, locale }: { filter: StatsFilter; locale: string }) {
  const [{ t }, months, fleet, agencies, cars] = await Promise.all([labels(), monthlyStats(filter), fleetSplit(filter), byAgency(filter), topCars(filter, 6)]);
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-ink">{t("title")}</h2>
      <KpiTiles months={months} locale={locale} />
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <ChartCard title={t("revenueByMonth")} hint={t("revenueByMonthHint")}><MonthlyRevenueChart data={months} /></ChartCard>
        <ChartCard title={t("fleetNow")} hint={t("fleetNowHint")}><Donut data={fleet.byStatus.filter((s) => s.key !== "deactivated").map((s) => ({ name: t(`fleet.${s.key}` as "fleet.onRoad"), value: s.n, color: FLEET_COLOR[s.key] }))} /></ChartCard>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title={t("occupancy")} hint={t("occupancyHint")}><MonthlyPercentChart data={months.map((m) => ({ month: m.month, value: m.occupancy }))} name={t("kpi.occupancy")} /></ChartCard>
        <ChartCard title={t("byAgency")} hint={t("byAgencyHint")}><RankBars data={agencies.slice(0, 6).map((a) => ({ name: a.name, value: a.revenue }))} money name={t("revenue")} /></ChartCard>
        <ChartCard title={t("topCars")} hint={t("topCarsHint")}><RankBars data={cars.map((c) => ({ name: c.name, value: c.revenue }))} money name={t("revenue")} /></ChartCard>
      </div>
    </div>
  );
}

/** Liste des agences : chiffre d'affaires, locations et voitures par agence. */
export async function AgenciesStats({ filter, locale }: { filter: StatsFilter; locale: string }) {
  const [{ t }, months, agencies] = await Promise.all([labels(), monthlyStats(filter), byAgency(filter)]);
  return (
    <div className="mb-6 space-y-4">
      <KpiTiles months={months} locale={locale} show={["revenue", "rentals", "occupancy", "lostRate"]} />
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title={t("byAgency")} hint={t("byAgencyHint")}><RankBars data={agencies.map((a) => ({ name: a.name, value: a.revenue }))} money name={t("revenue")} /></ChartCard>
        <ChartCard title={t("rentalsByAgency")} hint={t("rentalsByAgencyHint")}><RankBars data={agencies.map((a) => ({ name: a.name, value: a.rentals }))} name={t("rentals")} /></ChartCard>
        <ChartCard title={t("carsByAgency")}><Donut data={agencies.filter((a) => a.cars).map((a) => ({ name: a.name, value: a.cars }))} /></ChartCard>
      </div>
    </div>
  );
}

/** Gestionnaires : locations par période, cumul sur 30 jours et chiffre d'affaires traité par chacun. */
export async function ManagersStats() {
  const [{ t }, managers, trend, rows] = await Promise.all([labels(), listManagersWithStats(), managersDailyTrend(30), managersRevenue()]);
  // Seuls les champs utiles aux graphiques partent vers le navigateur.
  const series = managers.map(({ id, firstName, lastName, status, rentalsDay, rentalsWeek, rentalsMonth, rentalsYear }) => ({ id, firstName, lastName, status, rentalsDay, rentalsWeek, rentalsMonth, rentalsYear }));
  return (
    <div className="space-y-4">
      <ManagersCharts managers={series} trend={trend} />
      <ChartCard title={t("revenueByManager")} hint={t("revenueByManagerHint")}><RankBars data={rows.map((r) => ({ name: r.name, value: r.revenue }))} money name={t("revenue")} /></ChartCard>
    </div>
  );
}

/** Liste des réservations : volume mois par mois, états, jours de départ. */
export async function ReservationsStats({ filter, locale }: { filter: StatsFilter; locale: string }) {
  const [{ t, ts, weekdays }, months, split, dow] = await Promise.all([labels(), monthlyStats(filter), statusSplit(filter), pickupsByWeekday(filter)]);
  return (
    <div className="mb-6 space-y-4">
      <KpiTiles months={months} locale={locale} show={["rentals", "revenue", "avgBasket", "avgDays", "lostRate", "occupancy"]} />
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <ChartCard title={t("revenueByMonth")} hint={t("revenueByMonthHint")}><MonthlyRevenueChart data={months} /></ChartCard>
        <ChartCard title={t("byStatus")} hint={t("byStatusHint")}><Donut data={split.map((s) => ({ name: ts(s.status as "pending"), value: s.n, color: STATUS_COLOR[s.status] }))} /></ChartCard>
      </div>
      <ChartCard title={t("byWeekday")} hint={t("byWeekdayHint")}><ColumnChart data={dow.map((d) => ({ name: weekdays[d.dow], value: d.n }))} name={t("rentals")} /></ChartCard>
    </div>
  );
}

/** Parc automobile : état des voitures, catégories, occupation et meilleures voitures. */
export async function FleetStats({ filter, locale }: { filter: StatsFilter; locale: string }) {
  const [{ t, e }, months, fleet, cars] = await Promise.all([labels(), monthlyStats(filter), fleetSplit(filter), topCars(filter, 8)]);
  return (
    <div className="mb-6 space-y-4">
      <KpiTiles months={months} locale={locale} show={["occupancy", "revenue", "rentals", "avgDays"]} />
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title={t("fleetNow")} hint={t("fleetNowHint")}><Donut data={fleet.byStatus.map((s) => ({ name: t(`fleet.${s.key}` as "fleet.onRoad"), value: s.n, color: FLEET_COLOR[s.key] }))} /></ChartCard>
        <ChartCard title={t("byCategory")}><Donut data={fleet.byCategory.map((c) => ({ name: e(`category.${c.category}` as "category.sedan"), value: c.n }))} /></ChartCard>
        <ChartCard title={t("occupancy")} hint={t("occupancyHint")}><MonthlyPercentChart data={months.map((m) => ({ month: m.month, value: m.occupancy }))} name={t("kpi.occupancy")} /></ChartCard>
      </div>
      <ChartCard title={t("topCars")} hint={t("topCarsHint")}><RankBars data={cars.map((c) => ({ name: c.name, value: c.revenue }))} money name={t("revenue")} /></ChartCard>
    </div>
  );
}

/** Fiche d'un gestionnaire (onglet Statistiques) : locations qu'il a traitées. */
export async function ManagerStats({ userId, locale }: { userId: string; locale: string }) {
  const filter = { handledBy: userId };
  const [{ t, ts }, months, split, cars] = await Promise.all([labels(), monthlyStats(filter), statusSplit(filter), topCars(filter, 6)]);
  return (
    <div className="space-y-4">
      <KpiTiles months={months} locale={locale} show={["revenue", "rentals", "avgBasket", "avgDays"]} />
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <ChartCard title={t("revenueByMonth")} hint={t("managerHint")}><MonthlyRevenueChart data={months} /></ChartCard>
        <ChartCard title={t("byStatus")} hint={t("byStatusHint")}><Donut data={split.map((s) => ({ name: ts(s.status as "pending"), value: s.n, color: STATUS_COLOR[s.status] }))} /></ChartCard>
      </div>
      <ChartCard title={t("topCars")} hint={t("managerHint")}><RankBars data={cars.map((c) => ({ name: c.name, value: c.revenue }))} money name={t("revenue")} /></ChartCard>
    </div>
  );
}

/** Fiche d'une voiture (onglet Statistiques) : chiffre d'affaires et occupation mois par mois, jours de départ. */
export async function CarStatsCharts({ carId }: { carId: string }) {
  const filter = { carId };
  const [{ t, weekdays }, months, dow] = await Promise.all([labels(), monthlyStats(filter), pickupsByWeekday(filter)]);
  return (
    <div className="space-y-4">
      {/* Le chiffre d'affaires par mois est juste au-dessus (graphique des locations de la voiture). */}
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title={t("occupancy")} hint={t("carOccupancyHint")}><MonthlyPercentChart data={months.map((m) => ({ month: m.month, value: m.occupancy }))} name={t("kpi.occupancy")} /></ChartCard>
        <ChartCard title={t("byWeekday")} hint={t("byWeekdayHint")}><ColumnChart data={dow.map((d) => ({ name: weekdays[d.dow], value: d.n }))} name={t("rentals")} /></ChartCard>
      </div>
    </div>
  );
}

/** Fiche d'une agence (onglet Statistiques). */
export async function AgencyStatsCharts({ agencyId, locale }: { agencyId: number; locale: string }) {
  const filter = { agencyId };
  const [{ t, ts }, months, fleet, split, cars] = await Promise.all([labels(), monthlyStats(filter), fleetSplit(filter), statusSplit(filter), topCars(filter, 6)]);
  return (
    <div className="space-y-4">
      <KpiTiles months={months} locale={locale} />
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <ChartCard title={t("revenueByMonth")} hint={t("revenueByMonthHint")}><MonthlyRevenueChart data={months} /></ChartCard>
        <ChartCard title={t("fleetNow")} hint={t("fleetNowHint")}><Donut data={fleet.byStatus.filter((s) => s.key !== "deactivated").map((s) => ({ name: t(`fleet.${s.key}` as "fleet.onRoad"), value: s.n, color: FLEET_COLOR[s.key] }))} /></ChartCard>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title={t("occupancy")} hint={t("occupancyHint")}><MonthlyPercentChart data={months.map((m) => ({ month: m.month, value: m.occupancy }))} name={t("kpi.occupancy")} /></ChartCard>
        <ChartCard title={t("byStatus")} hint={t("byStatusHint")}><Donut data={split.map((s) => ({ name: ts(s.status as "pending"), value: s.n, color: STATUS_COLOR[s.status] }))} /></ChartCard>
        <ChartCard title={t("topCars")} hint={t("topCarsHint")}><RankBars data={cars.map((c) => ({ name: c.name, value: c.revenue }))} money name={t("revenue")} /></ChartCard>
      </div>
    </div>
  );
}

/** Statistiques repliables au-dessus d'une liste (ouvertes par défaut). */
export async function StatsDisclosure({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("Stats");
  return (
    <details open className="group mb-6">
      <summary className="mb-3 inline-flex cursor-pointer list-none items-center gap-2 rounded-lg px-1 text-sm font-bold text-ink select-none hover:text-majorelle">
        <span className="transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90">›</span>
        {t("title")}
      </summary>
      {children}
    </details>
  );
}
