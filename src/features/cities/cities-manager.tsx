"use client";

import { ArrowDown, ArrowUp, Download, ExternalLink, Pencil, Plane, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CityCombobox } from "@/components/ui/city-combobox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Badge, EmptyState, Panel } from "@/components/ui/misc";
import { Link, useRouter } from "@/i18n/navigation";
import { geoOf } from "@/lib/morocco-geo";
import { createAirportAgencies, deleteCity, importAgencyCities, reorderCities, saveCity } from "@/server/actions/cities";

type Row = { id: number; name: string; slug: string; featured: boolean; lat: number | null; lng: number | null; airportCode: string };
type Form = { id: number | null; name: string; featured: boolean; lat: string; lng: string; airportCode: string };

export function CitiesManager({ rows, agencyCities, airportCities }: { rows: Row[]; agencyCities: string[]; airportCities: string[] }) {
  const t = useTranslations("Cities");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const err = (k: string) => (errors[k] ? (errors[k] === "duplicate" ? t("duplicate") : te(errors[k] as "required")) : undefined);
  const featured = rows.filter((r) => r.featured);
  const missingAirports = agencyCities.filter((c) => (rows.find((r) => r.name === c)?.airportCode || geoOf(c)?.airport) && !airportCities.includes(c));

  function run<T>(fn: () => Promise<{ ok: boolean; error?: string; data?: T }>, ok: (d: T | undefined) => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.error(te((r.error ?? "unknown") as "unknown"));
        return;
      }
      ok(r.data);
      router.refresh();
    });
  }

  function move(id: number, dir: -1 | 1) {
    const ids = featured.map((r) => r.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(() => reorderCities([...ids, ...rows.filter((r) => !r.featured).map((r) => r.id)]), () => {});
  }

  function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!form) return;
    setErrors({});
    start(async () => {
      const r = await saveCity(form.id, form);
      if (!r.ok) {
        if (r.fieldErrors) setErrors(r.fieldErrors as Record<string, string>);
        toast.error(te(r.error as "unknown"));
        return;
      }
      toast.success(tc("saved"));
      setForm(null);
      router.refresh();
    });
  }

  function pickCity(name: string) {
    const g = geoOf(name);
    setForm((f) => (f ? { ...f, name, lat: f.lat || (g ? String(g.lat) : ""), lng: f.lng || (g ? String(g.lng) : ""), airportCode: f.airportCode || g?.airport || "" } : f));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => { setErrors({}); setForm({ id: null, name: "", featured: true, lat: "", lng: "", airportCode: "" }); }}>
          <Plus />
          {t("add")}
        </Button>
        <Button variant="outline" loading={pending} onClick={() => run(importAgencyCities, (d) => toast.success(t("imported", { count: d?.added ?? 0 })))}>
          <Download />
          {t("importAgencies")}
        </Button>
        <Button
          variant="outline"
          loading={pending}
          disabled={!missingAirports.length}
          title={missingAirports.length ? missingAirports.join(", ") : t("airportsDone")}
          onClick={() => {
            if (!window.confirm(t("airportsConfirm", { cities: missingAirports.join(", ") }))) return;
            run(createAirportAgencies, (d) => toast.success(t("airportsCreated", { count: d?.created.length ?? 0 })));
          }}
        >
          <Plane />
          {t("createAirports", { count: missingAirports.length })}
        </Button>
      </div>

      <Panel className="overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState title={t("empty")} body={t("emptyHint")} />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-chalk text-start text-xs font-semibold text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start">{t("order")}</th>
                <th className="px-4 py-3 text-start">{t("city")}</th>
                <th className="px-4 py-3 text-start">{t("coordinates")}</th>
                <th className="px-4 py-3 text-start">{t("airport")}</th>
                <th className="px-4 py-3 text-start">{t("ourCities")}</th>
                <th className="px-4 py-3 text-end">{tc("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {[...featured, ...rows.filter((r) => !r.featured)].map((r) => {
                const fi = featured.findIndex((f) => f.id === r.id);
                return (
                  <tr key={r.id} className="border-t border-mist">
                    <td className="px-4 py-3">
                      {r.featured ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="w-5 tabular text-ink-3">{fi + 1}</span>
                          <button type="button" aria-label={t("up")} disabled={pending || fi === 0} onClick={() => move(r.id, -1)} className="rounded p-1 text-ink-3 hover:text-ink disabled:opacity-30"><ArrowUp className="size-4" /></button>
                          <button type="button" aria-label={t("down")} disabled={pending || fi === featured.length - 1} onClick={() => move(r.id, 1)} className="rounded p-1 text-ink-3 hover:text-ink disabled:opacity-30"><ArrowDown className="size-4" /></button>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      <Link href={`/city/${r.slug}`} target="_blank" className="inline-flex items-center gap-1 hover:text-majorelle">
                        {r.name}
                        <ExternalLink className="size-3.5" />
                      </Link>
                    </td>
                    <td className="px-4 py-3 tabular text-ink-2" dir="ltr">{r.lat != null && r.lng != null ? `${r.lat.toFixed(3)}, ${r.lng.toFixed(3)}` : "—"}</td>
                    <td className="px-4 py-3">
                      {r.airportCode ? (
                        <span className="inline-flex items-center gap-1.5">
                          ✈ {r.airportCode}
                          {airportCities.includes(r.name) ? <Badge tone="success">{t("airportAgency")}</Badge> : null}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">{r.featured ? <Badge tone="info">{tc("yes")}</Badge> : <Badge tone="neutral">{tc("no")}</Badge>}</td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => { setErrors({}); setForm({ id: r.id, name: r.name, featured: r.featured, lat: r.lat == null ? "" : String(r.lat), lng: r.lng == null ? "" : String(r.lng), airportCode: r.airportCode }); }}>
                        <Pencil />
                        {tc("edit")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={pending}
                        onClick={() => {
                          if (window.confirm(t("deleteConfirm", { city: r.name }))) run(() => deleteCity(r.id), () => toast.success(tc("saved")));
                        }}
                      >
                        <Trash2 />
                        {tc("remove")}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
      <p className="text-sm text-ink-3">{t("footHint")}</p>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent title={form?.id ? t("edit") : t("add")} description={t("formHint")} closeLabel={tc("close")}>
          {form && (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <Field label={t("city")} required error={err("name")} className="sm:col-span-2">
                {(p) => <CityCombobox {...p} value={form.name} onChange={pickCity} />}
              </Field>
              <Field label={t("lat")} optionalLabel={tc("optional")} error={err("lat")}>{(p) => <Input {...p} dir="ltr" inputMode="decimal" value={form.lat} onChange={(x) => set("lat", x.target.value)} />}</Field>
              <Field label={t("lng")} optionalLabel={tc("optional")} error={err("lng")}>{(p) => <Input {...p} dir="ltr" inputMode="decimal" value={form.lng} onChange={(x) => set("lng", x.target.value)} />}</Field>
              <Field label={t("airportCode")} hint={t("airportCodeHint")} optionalLabel={tc("optional")} error={err("airportCode")}>
                {(p) => <Input {...p} dir="ltr" maxLength={3} value={form.airportCode} onChange={(x) => set("airportCode", x.target.value.toUpperCase())} />}
              </Field>
              <div className="flex items-end pb-2">
                <Checkbox checked={form.featured} onChange={(x) => set("featured", x.target.checked)} label={t("featured")} />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setForm(null)}>{tc("cancel")}</Button>
                <Button type="submit" loading={pending}>{tc("save")}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
