"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useChartTheme } from "@/components/charts/use-chart-theme";
import { intlLocale } from "@/i18n/config";
import { cn, formatMoney } from "@/lib/utils";

/**
 * Graphiques partagés (tableau de bord, listes, fiches) : même style, mêmes couleurs, clair et sombre.
 * Données préparées côté serveur (src/server/queries/stats.ts) ; ici seulement l'affichage.
 */
export function ChartCard({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-mist bg-paper p-5", className)}>
      <h2 className="font-bold text-ink">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Tip({ active, payload, label, money }: { active?: boolean; payload?: { name?: string | number; value?: number | string; color?: string; payload?: { fill?: string } }[]; label?: ReactNode; money?: (v: number) => string }) {
  const locale = useLocale();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-mist bg-paper px-3 py-2 text-xs shadow-lg">
      {label != null && <p className="mb-1 font-semibold text-ink">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-ink-2">
          <span className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
          <span className="flex-1">{p.name}</span>
          <span className="font-semibold text-ink tabular">{typeof p.value === "string" ? p.value : money ? money(Number(p.value)) : Number(p.value).toLocaleString(locale)}</span>
        </p>
      ))}
    </div>
  );
}

const monthName = (m: string, locale: string) => new Intl.DateTimeFormat(intlLocale(locale), { month: "short" }).format(new Date(`${m}-15T12:00:00`));
const compact = (n: number, locale: string) => new Intl.NumberFormat(intlLocale(locale), { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** 12 mois : chiffre d'affaires (barres) et nombre de locations (courbe, axe de droite). */
export function MonthlyRevenueChart({ data }: { data: { month: string; revenue: number; rentals: number }[] }) {
  const t = useTranslations("Stats");
  const locale = useLocale();
  const theme = useChartTheme();
  const rows = useMemo(() => data.map((d) => ({ ...d, name: monthName(d.month, locale) })), [data, locale]);
  const axis = { stroke: theme.axis, fontSize: 12, tickLine: false, axisLine: false } as const;
  const money = (v: number) => formatMoney(v, locale);
  return (
    <div className="h-64" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 0, left: -6, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={theme.grid} />
          <XAxis dataKey="name" {...axis} />
          <YAxis yAxisId="l" {...axis} tickFormatter={(v) => compact(Number(v), locale)} />
          <YAxis yAxisId="r" orientation="right" allowDecimals={false} {...axis} />
          <Tooltip cursor={{ fill: theme.grid, opacity: 0.4 }} content={({ active, payload, label }) => (
            <Tip active={active} label={label} payload={payload?.map((p) => ({ name: p.name, value: p.value as number, color: p.color }))} money={undefined} />
          )} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: theme.text }}>{v}</span>} />
          <Bar isAnimationActive={false} yAxisId="l" dataKey="revenue" name={t("revenue")} fill={theme.series[0]} radius={[4, 4, 0, 0]} maxBarSize={36} />
          <Line isAnimationActive={false} yAxisId="r" dataKey="rentals" name={t("rentals")} stroke={theme.series[1]} strokeWidth={2} dot={{ r: 3 }} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
      <span className="sr-only">{rows.map((r) => `${r.name} ${money(r.revenue)} ${r.rentals}`).join(", ")}</span>
    </div>
  );
}

/** Courbe d'un pourcentage mois par mois (taux d'occupation). */
export function MonthlyPercentChart({ data, name }: { data: { month: string; value: number | null }[]; name: string }) {
  const locale = useLocale();
  const theme = useChartTheme();
  const rows = useMemo(() => data.map((d) => ({ name: monthName(d.month, locale), value: d.value })), [data, locale]);
  const axis = { stroke: theme.axis, fontSize: 12, tickLine: false, axisLine: false } as const;
  return (
    <div className="h-56" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={theme.grid} />
          <XAxis dataKey="name" {...axis} />
          <YAxis domain={[0, 100]} {...axis} tickFormatter={(v) => `${v}%`} />
          <Tooltip content={({ active, payload, label }) => <Tip active={active} label={label} payload={payload?.map((p) => ({ name, value: `${p.value} %`, color: theme.series[2] }))} />} />
          <Line isAnimationActive={false} dataKey="value" name={name} stroke={theme.series[2]} strokeWidth={2.5} dot={{ r: 3 }} type="monotone" connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Barres horizontales (classement) : valeurs en dirhams ou en nombre. */
export function RankBars({ data, money = false, name }: { data: { name: string; value: number }[]; money?: boolean; name: string }) {
  const locale = useLocale();
  const theme = useChartTheme();
  const fmt = (v: number) => (money ? formatMoney(v, locale) : v.toLocaleString(locale));
  if (!data.length) return <Empty />;
  return (
    <div style={{ height: Math.max(120, data.length * 38) }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: money ? 96 : 40, left: 0, bottom: 0 }} barCategoryGap="22%">
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={140} stroke={theme.axis} fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} />
          <Tooltip cursor={{ fill: theme.grid, opacity: 0.4 }} content={({ active, payload, label }) => <Tip active={active} label={label} payload={payload?.map((p) => ({ name, value: p.value as number, color: theme.single }))} money={money ? (v) => formatMoney(v, locale) : undefined} />} />
          <Bar isAnimationActive={false} dataKey="value" fill={theme.single} radius={[0, 4, 4, 0]} label={{ position: "right", fill: theme.text, fontSize: 12, formatter: (v: unknown) => fmt(Number(v)) }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Colonnes simples (jours de la semaine, catégories…). */
export function ColumnChart({ data, name }: { data: { name: string; value: number }[]; name: string }) {
  const theme = useChartTheme();
  const axis = { stroke: theme.axis, fontSize: 12, tickLine: false, axisLine: false } as const;
  if (!data.some((d) => d.value)) return <Empty />;
  return (
    <div className="h-56" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 16, right: 8, left: -18, bottom: 0 }} barCategoryGap="25%">
          <CartesianGrid vertical={false} stroke={theme.grid} />
          <XAxis dataKey="name" {...axis} interval={0} />
          <YAxis allowDecimals={false} {...axis} />
          <Tooltip cursor={{ fill: theme.grid, opacity: 0.4 }} content={({ active, payload, label }) => <Tip active={active} label={label} payload={payload?.map((p) => ({ name, value: p.value as number, color: theme.single }))} />} />
          <Bar isAnimationActive={false} dataKey="value" fill={theme.single} radius={[4, 4, 0, 0]} maxBarSize={44} label={{ position: "top", fill: theme.text, fontSize: 12 }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Anneau de répartition, avec la légende et les valeurs à côté. */
export function Donut({ data }: { data: { name: string; value: number; color?: string }[] }) {
  const locale = useLocale();
  const theme = useChartTheme();
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) return <Empty />;
  const rows = data.map((d, i) => ({ ...d, fill: d.color ?? theme.series[i % theme.series.length] }));
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative size-40 shrink-0" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie isAnimationActive={false} data={rows} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={1.5} stroke={theme.surface} strokeWidth={2}>
              {rows.map((r) => <Cell key={r.name} fill={r.fill} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => <Tip active={active} payload={payload?.map((p) => ({ name: p.name, value: p.value as number, color: (p.payload as { fill?: string })?.fill }))} />} />
          </PieChart>
        </ResponsiveContainer>
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-xl font-extrabold text-ink tabular">{total.toLocaleString(locale)}</span>
      </div>
      <ul className="min-w-[10rem] flex-1 space-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.fill }} />
            <span className="flex-1 truncate text-ink-2">{r.name}</span>
            <span className="font-semibold text-ink tabular">{r.value.toLocaleString(locale)}</span>
            <span className="w-10 text-end text-xs text-ink-3 tabular">{Math.round((r.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Empty() {
  const t = useTranslations("Stats");
  return <p className="py-10 text-center text-sm text-ink-3">{t("noData")}</p>;
}
