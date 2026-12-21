"use client";

import { Languages, Plus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { useRouter } from "@/i18n/navigation";
import { MOROCCO_CITIES } from "@/lib/morocco-cities";
import { geoOf } from "@/lib/morocco-geo";
import {
  carCover,
  offerCover,
  offerPerDay,
  PRICING_GROUPS,
  returnFee,
  tieredDailyPrice,
  TIER_DAYS,
  type PricingGroup,
  type PricingTiers,
  type ProtectionOffer,
  type ProtectionSettings,
  type ReturnFeeSettings,
} from "@/lib/rental-pricing";
import { formatMoney } from "@/lib/utils";
import { updatePricingSettings } from "@/server/actions/pricing";

const LANGS = ["fr", "en", "es", "de", "ar", "ary", "ja", "zh", "ko"] as const;
type Num = number | string;
const n = (v: Num) => (v === "" ? 0 : Number(v));

/** Administration → Prix : paliers dégressifs, franchise et caution, offres de protection, jeune conducteur, retour. */
export function PricingForm({ initial, locale }: { initial: { tiers: PricingTiers; protection: ProtectionSettings; returnFee: ReturnFeeSettings }; locale: string }) {
  const t = useTranslations("Pricing");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tiers, setTiers] = useState<{ enabled: boolean; groups: Record<PricingGroup, Num[]> }>(initial.tiers);
  const [prot, setProt] = useState<Omit<ProtectionSettings, "offers"> & { offers: ProtectionOffer[] }>(initial.protection);
  const [ret, setRet] = useState<ReturnFeeSettings>(initial.returnFee);
  const [sample, setSample] = useState<Num>(400);
  const [sampleGroup, setSampleGroup] = useState<PricingGroup>("city");
  const [from, setFrom] = useState("Rabat");
  const [to, setTo] = useState("Marrakech");
  const [langsOpen, setLangsOpen] = useState<number | null>(null);

  const numProt = useMemo(
    () => ({ ...prot, ...Object.fromEntries(Object.entries(prot).filter(([k]) => k !== "offers").map(([k, v]) => [k, n(v as Num)])) }) as ProtectionSettings,
    [prot],
  );
  const cover = carCover({ dailyPrice: n(sample) }, numProt);
  const route = returnFee(geoOf(from), geoOf(to), { ...ret, perKm: n(ret.perKm), roadFactor: n(ret.roadFactor) });

  const setOffer = (i: number, patch: Partial<ProtectionOffer>) => setProt((p) => ({ ...p, offers: p.offers.map((o, j) => (j === i ? { ...o, ...patch } : o)) }));

  const save = () =>
    start(async () => {
      const res = await updatePricingSettings({
        tiers: { enabled: tiers.enabled, groups: Object.fromEntries(PRICING_GROUPS.map((g) => [g, tiers.groups[g].map(n)])) },
        protection: numProt,
        returnFee: { ...ret, perKm: n(ret.perKm), roadFactor: n(ret.roadFactor) },
      });
      if (res.ok) {
        toast.success(t("saved"));
        router.refresh();
      } else toast.error(res.fieldErrors?.["protection.offers"] === "duplicate" ? t("duplicateCode") : te(res.error as "unknown"));
    });

  const cell = "w-full min-w-16 rounded-lg border border-mist-2 bg-paper px-2 py-1.5 text-sm tabular outline-none focus:border-majorelle";

  return (
    <div className="space-y-6">
      {/* Paliers dégressifs */}
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">{t("tiersTitle")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-3">{t("tiersHint")}</p>
          </div>
          <Checkbox checked={tiers.enabled} onChange={(e) => setTiers((s) => ({ ...s, enabled: e.target.checked }))} label={t("tiersEnabled")} />
        </div>
        <div className="scroll-thin mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-xs font-semibold text-ink-3">
              <tr>
                <th className="px-2 py-2 text-start">{t("groupCol")}</th>
                {TIER_DAYS.map((d, i) => (
                  <th key={d} className="px-2 py-2 text-start">{i === TIER_DAYS.length - 1 ? t("daysPlus", { days: d }) : t("daysFrom", { days: d })}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {PRICING_GROUPS.map((g) => (
                <tr key={g}>
                  <td className="px-2 py-2 font-semibold text-ink">{t(`group.${g}`)}</td>
                  {TIER_DAYS.map((d, i) => (
                    <td key={d} className="px-1 py-1.5">
                      <div className="flex items-center gap-1">
                        <input
                          aria-label={`${t(`group.${g}`)} ${d}`}
                          type="number"
                          min={0}
                          max={90}
                          className={cell}
                          value={tiers.groups[g][i]}
                          onChange={(e) => setTiers((s) => ({ ...s, groups: { ...s.groups, [g]: s.groups[g].map((x, j) => (j === i ? e.target.value : x)) } }))}
                        />
                        <span className="text-ink-3">%</span>
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Aperçu */}
        <div className="mt-5 rounded-xl bg-chalk p-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t("previewPrice")}>{(f) => <Input {...f} type="number" min={1} className="w-32" value={sample} onChange={(e) => setSample(e.target.value)} />}</Field>
            <Field label={t("groupCol")}>
              {(f) => (
                <Select {...f} value={sampleGroup} onChange={(e) => setSampleGroup(e.target.value as PricingGroup)}>
                  {PRICING_GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}
                </Select>
              )}
            </Field>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2 text-xs">
            {TIER_DAYS.map((d, i) => (
              <li key={d} className="rounded-lg bg-paper px-3 py-2 tabular">
                <span className="text-ink-3">{t("daysFrom", { days: d })}</span>
                <span className="block font-bold text-ink">{formatMoney(tieredDailyPrice(n(sample), tiers.enabled ? n(tiers.groups[sampleGroup][i]) : 0), locale)} {tc("perDay")}</span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      {/* Franchise et caution calculées */}
      <Panel className="p-5">
        <h2 className="text-lg font-bold text-ink">{t("coverTitle")}</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-3">{t("coverHint")}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(["franchiseFactor", "franchiseMin", "franchiseMax", "depositFactor", "depositMin", "depositMax", "rounding"] as const).map((k) => (
            <Field key={k} label={t(k)}>{(f) => <Input {...f} type="number" min={0} value={prot[k] as Num} onChange={(e) => setProt((p) => ({ ...p, [k]: e.target.value }))} />}</Field>
          ))}
        </div>
        <p className="mt-3 text-sm text-ink-2">{t("coverPreview", { price: formatMoney(n(sample), locale), franchise: formatMoney(cover.franchise, locale), deposit: formatMoney(cover.deposit, locale) })}</p>
        <h3 className="mt-6 font-bold text-ink">{t("youngTitle")}</h3>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {(["youngFee", "youngMinDeposit", "youngYears"] as const).map((k) => (
            <Field key={k} label={t(k)}>{(f) => <Input {...f} type="number" min={0} value={prot[k] as Num} onChange={(e) => setProt((p) => ({ ...p, [k]: e.target.value }))} />}</Field>
          ))}
        </div>
      </Panel>

      {/* Offres de protection */}
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">{t("offersTitle")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-3">{t("offersHint")}</p>
          </div>
          <Button
            variant="outline"
            disabled={prot.offers.length >= 8}
            onClick={() =>
              setProt((p) => ({
                ...p,
                offers: [...p.offers, { code: `offer_${p.offers.length + 1}`, names: { fr: "" }, active: false, franchisePercent: 100, depositPercent: 100, pricePercent: 0, minPerDay: 0, maxPerDay: 0, minAge: 18 }],
              }))
            }
          >
            <Plus />
            {t("addOffer")}
          </Button>
        </div>
        <div className="mt-4 max-w-xs">
          <Field label={t("maxBilledDays")}>{(f) => <Input {...f} type="number" min={0} max={365} value={prot.maxBilledDays as Num} onChange={(e) => setProt((p) => ({ ...p, maxBilledDays: e.target.value as never }))} />}</Field>
        </div>
        <div className="scroll-thin mt-4 overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-xs font-semibold text-ink-3">
              <tr>
                <th className="px-2 py-2 text-start">{t("offerName")}</th>
                <th className="px-2 py-2 text-start">{t("offerCode")}</th>
                <th className="px-2 py-2 text-start">{t("franchisePercent")}</th>
                <th className="px-2 py-2 text-start">{t("depositPercent")}</th>
                <th className="px-2 py-2 text-start">{t("pricePercent")}</th>
                <th className="px-2 py-2 text-start">{t("minPerDay")}</th>
                <th className="px-2 py-2 text-start">{t("maxPerDay")}</th>
                <th className="px-2 py-2 text-start">{t("minAge")}</th>
                <th className="px-2 py-2 text-start">{t("active")}</th>
                <th className="px-2 py-2 text-start">{t("previewCol")}</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {prot.offers.map((o, i) => {
                const no = { ...o, franchisePercent: n(o.franchisePercent), depositPercent: n(o.depositPercent), pricePercent: n(o.pricePercent), minPerDay: n(o.minPerDay), maxPerDay: n(o.maxPerDay) };
                const oc = offerCover(no, cover);
                return (
                  <tr key={i} className={o.active ? undefined : "opacity-60"}>
                    <td className="px-1 py-1.5">
                      <div className="flex items-center gap-1">
                        <input aria-label={t("offerName")} className={cell} value={o.names.fr ?? ""} onChange={(e) => setOffer(i, { names: { ...o.names, fr: e.target.value } })} />
                        <Button size="icon" variant="ghost" aria-label={t("translations")} title={t("translations")} onClick={() => setLangsOpen(langsOpen === i ? null : i)}>
                          <Languages className="size-4" />
                        </Button>
                      </div>
                      {langsOpen === i && (
                        <div className="mt-2 grid gap-1">
                          {LANGS.slice(1).map((l) => (
                            <label key={l} className="flex items-center gap-2 text-xs text-ink-3">
                              <span className="w-8 uppercase">{l}</span>
                              <input className={cell} dir={l === "ar" || l === "ary" ? "rtl" : "ltr"} value={o.names[l] ?? ""} onChange={(e) => setOffer(i, { names: { ...o.names, [l]: e.target.value } })} />
                            </label>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-1 py-1.5"><input aria-label={t("offerCode")} dir="ltr" className={cell} value={o.code} onChange={(e) => setOffer(i, { code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} /></td>
                    {(["franchisePercent", "depositPercent", "pricePercent", "minPerDay", "maxPerDay", "minAge"] as const).map((k) => (
                      <td key={k} className="px-1 py-1.5">
                        <input aria-label={t(k)} type="number" min={0} className={cell} value={o[k] as Num} onChange={(e) => setOffer(i, { [k]: e.target.value } as never)} />
                      </td>
                    ))}
                    <td className="px-2 py-1.5"><input type="checkbox" aria-label={t("active")} className="size-4 accent-[var(--majorelle)]" checked={o.active} onChange={(e) => setOffer(i, { active: e.target.checked })} /></td>
                    <td className="px-2 py-1.5 text-xs text-ink-2 tabular">
                      {t("offerPreview", { perDay: formatMoney(offerPerDay(no, n(sample)), locale), franchise: formatMoney(oc.franchise, locale), deposit: formatMoney(oc.deposit, locale) })}
                    </td>
                    <td className="px-1 py-1.5">
                      <Button size="icon" variant="ghost" aria-label={tc("remove")} disabled={prot.offers.length <= 1} onClick={() => setProt((p) => ({ ...p, offers: p.offers.filter((_, j) => j !== i) }))}>
                        <Trash2 className="size-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Retour dans une autre ville */}
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">{t("returnTitle")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-3">{t("returnHint")}</p>
          </div>
          <Checkbox checked={ret.enabled} onChange={(e) => setRet((s) => ({ ...s, enabled: e.target.checked }))} label={t("returnEnabled")} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <Field label={t("perKm")}>{(f) => <Input {...f} type="number" min={0} step="0.5" value={ret.perKm} onChange={(e) => setRet((s) => ({ ...s, perKm: e.target.value as unknown as number }))} />}</Field>
          <Field label={t("roadFactor")}>{(f) => <Input {...f} type="number" min={1} max={3} step="0.05" value={ret.roadFactor} onChange={(e) => setRet((s) => ({ ...s, roadFactor: e.target.value as unknown as number }))} />}</Field>
          <Field label={t("from")}>
            {(f) => (
              <Select {...f} value={from} onChange={(e) => setFrom(e.target.value)}>
                {MOROCCO_CITIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            )}
          </Field>
          <Field label={t("to")}>
            {(f) => (
              <Select {...f} value={to} onChange={(e) => setTo(e.target.value)}>
                {MOROCCO_CITIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <p className="mt-3 text-sm text-ink-2">{route ? t("returnPreview", { km: route.km, fee: formatMoney(route.fee, locale) }) : t("returnNone")}</p>
      </Panel>

      <div className="sticky bottom-4 flex justify-end">
        <Button size="lg" loading={pending} onClick={save}>
          <Save />
          {tc("save")}
        </Button>
      </div>
    </div>
  );
}
