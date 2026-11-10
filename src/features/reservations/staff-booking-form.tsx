"use client";

import { CalendarPlus, UserPlus, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Panel } from "@/components/ui/misc";
import { PhoneInput } from "@/components/ui/phone-input";
import { SuggestCombobox } from "@/components/ui/city-combobox";
import { useRouter } from "@/i18n/navigation";
import { MOROCCO_CITIES } from "@/lib/morocco-cities";
import { cn, formatMoney, rentalDays, todayISO } from "@/lib/utils";
import { createStaffReservation } from "@/server/actions/reservations";
import { ClientPicker } from "@/features/clients/client-picker";
import type { ClientOption } from "@/server/queries/clients";

type Car = { id: string; label: string; agencyId: number; city: string; dailyPrice: number };
type Extra = { id: number; name: string; price: number; pricing: "per_day" | "once" };

/**
 * Réservation saisie par l'équipe : client existant ou nouveau (email facultatif), voiture du périmètre,
 * lieux (agence de la voiture par défaut, ou livraison dans une ville), dates, suppléments.
 */
export function StaffBookingForm({ base, cars, agencies, extras }: { base: string; cars: Car[]; agencies: { id: number; label: string }[]; extras: Extra[] }) {
  const t = useTranslations("StaffBooking");
  const tb = useTranslations("Booking");
  const tcl = useTranslations("Clients");
  const tenum = useTranslations("Enums");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const tcity = useTranslations("Cities");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [client, setClient] = useState<ClientOption | null>(null);
  const [nc, setNc] = useState({ civility: "", lastName: "", firstName: "", city: "", phone: "", whatsapp: "", whatsappDifferent: false, email: "" });
  const [v, setV] = useState({
    carId: "",
    pickupAgencyId: 0,
    returnAgencyId: 0,
    pickupPlace: "",
    returnPlace: "",
    diffReturn: false,
    startDate: todayISO(),
    endDate: "",
    pickupTime: "",
    returnTime: "",
    extras: [] as number[],
    diffDriver: false,
    driverFirstName: "",
    driverLastName: "",
    driverPhone: "",
    driverLicenseNumber: "",
    flightNumber: "",
    clientNote: "",
  });
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));
  const err = (k: string) => (errors[k] ? te(errors[k] as "required") : undefined);
  const car = cars.find((c) => c.id === v.carId);
  const cityOptions = useMemo(() => [...MOROCCO_CITIES], []);
  const comboLabels = { search: tcity("search"), choose: tcity("choose"), noResult: tcity("noResult") };

  const days = v.startDate && v.endDate && v.endDate > v.startDate ? rentalDays(v.startDate, v.endDate) : 0;
  const extrasTotal = extras.filter((x) => v.extras.includes(x.id)).reduce((s, x) => s + (x.pricing === "per_day" ? x.price * days : x.price), 0);
  const total = car && days ? car.dailyPrice * days + extrasTotal : 0;

  const submit = () =>
    start(async () => {
      setErrors({});
      const clientInput =
        mode === "existing"
          ? client
            ? { id: client.id }
            : null
          : { new: { civility: nc.civility, lastName: nc.lastName, firstName: nc.firstName, city: nc.city, phone: nc.phone, whatsapp: nc.whatsappDifferent && nc.whatsapp ? nc.whatsapp : nc.phone, email: nc.email } };
      if (!clientInput) return setErrors({ client: "required" });
      const returnAgencyId = v.diffReturn ? v.returnAgencyId : v.pickupAgencyId;
      const res = await createStaffReservation(
        {
          carId: v.carId,
          startDate: v.startDate,
          endDate: v.endDate,
          pickupAgencyId: v.pickupAgencyId,
          returnAgencyId,
          pickupPlace: v.pickupPlace,
          returnPlace: v.diffReturn ? v.returnPlace : v.pickupPlace,
          pickupTime: v.pickupTime,
          returnTime: v.returnTime,
          extras: v.extras,
          withDriver: false,
          driverFirstName: v.diffDriver ? v.driverFirstName : "",
          driverLastName: v.diffDriver ? v.driverLastName : "",
          driverPhone: v.diffDriver ? v.driverPhone : "",
          driverLicenseNumber: v.diffDriver ? v.driverLicenseNumber : "",
          flightNumber: v.flightNumber,
          clientNote: v.clientNote,
        },
        clientInput,
      );
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        return void toast.error(te(res.error as "unknown"));
      }
      toast.success(t(res.data!.emailed ? "createdEmailed" : "createdNoEmail", { reference: res.data!.reference }));
      router.push(`${base}/reservations/${res.data!.id}`);
    });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="grid gap-4 xl:grid-cols-[1.4fr_1fr]"
    >
      <div className="space-y-4">
        <Panel className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold text-ink">{t("client")}</h2>
            <div role="tablist" className="inline-flex rounded-xl bg-mist/60 p-1 text-sm font-semibold">
              {(["existing", "new"] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5", mode === m ? "bg-paper text-ink shadow-sm" : "text-ink-3 hover:text-ink")}>
                  {m === "existing" ? <Users className="size-4" /> : <UserPlus className="size-4" />}
                  {t(m === "existing" ? "existingClient" : "newClient")}
                </button>
              ))}
            </div>
          </div>
          {mode === "existing" ? (
            <Field label={t("searchClient")} required error={err("client")}>
              {(f) => <ClientPicker id={f.id} value={client} onChange={setClient} allowCreate={false} invalid={Boolean(errors.client)} />}
            </Field>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tcl("civility")} required error={err("client.civility")}>
                {(f) => (
                  <Select {...f} value={nc.civility} onChange={(e) => setNc((s) => ({ ...s, civility: e.target.value }))}>
                    <option value="">—</option>
                    <option value="male">{tenum("civility.male")}</option>
                    <option value="female">{tenum("civility.female")}</option>
                  </Select>
                )}
              </Field>
              <Field label={tcl("city")} required error={err("client.city")}>
                {(f) => <SuggestCombobox {...f} free options={cityOptions} labels={comboLabels} value={nc.city} onChange={(x) => setNc((s) => ({ ...s, city: x }))} />}
              </Field>
              <Field label={tcl("lastName")} required error={err("client.lastName")}>
                {(f) => <Input {...f} value={nc.lastName} onChange={(e) => setNc((s) => ({ ...s, lastName: e.target.value }))} />}
              </Field>
              <Field label={tcl("firstName")} required error={err("client.firstName")}>
                {(f) => <Input {...f} value={nc.firstName} onChange={(e) => setNc((s) => ({ ...s, firstName: e.target.value }))} />}
              </Field>
              <Field label={tcl("phone")} required error={err("client.phone")}>
                {(f) => <PhoneInput {...f} value={nc.phone} onChange={(x) => setNc((s) => ({ ...s, phone: x }))} />}
              </Field>
              <Field label={tcl("email")} optionalLabel={tb("emailRecommended")} error={err("client.email")} hint={t("emailHint")}>
                {(f) => <Input {...f} type="email" dir="ltr" value={nc.email} onChange={(e) => setNc((s) => ({ ...s, email: e.target.value }))} />}
              </Field>
              <div className="sm:col-span-2">
                <Checkbox checked={nc.whatsappDifferent} onChange={(e) => setNc((s) => ({ ...s, whatsappDifferent: e.target.checked }))} label={tb("whatsappDifferent")} />
              </div>
              {nc.whatsappDifferent && (
                <Field label={tcl("whatsapp")} required error={err("client.whatsapp")}>
                  {(f) => <PhoneInput {...f} value={nc.whatsapp} onChange={(x) => setNc((s) => ({ ...s, whatsapp: x }))} />}
                </Field>
              )}
            </div>
          )}
        </Panel>

        <Panel className="p-6">
          <h2 className="mb-4 font-bold text-ink">{t("rental")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("car")} required error={err("carId")} className="sm:col-span-2">
              {(f) => (
                <Select
                  {...f}
                  value={v.carId}
                  onChange={(e) => {
                    const c = cars.find((x) => x.id === e.target.value);
                    setV((s) => ({ ...s, carId: e.target.value, pickupAgencyId: c?.agencyId ?? 0, returnAgencyId: c?.agencyId ?? 0 }));
                  }}
                >
                  <option value="">—</option>
                  {cars.map((c) => (
                    <option key={c.id} value={c.id}>{c.label} — {c.city} · {formatMoney(c.dailyPrice, locale)}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={tb("pickupAgency")} required error={err("pickupAgencyId")}>
              {(f) => (
                <Select {...f} value={v.pickupAgencyId || ""} onChange={(e) => set("pickupAgencyId", Number(e.target.value))}>
                  <option value="">—</option>
                  {agencies.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </Select>
              )}
            </Field>
            <Field label={t("deliveryCity")} optionalLabel={tc("optional")} hint={t("deliveryHint")}>
              {(f) => <SuggestCombobox {...f} free options={cityOptions} labels={comboLabels} value={v.pickupPlace} onChange={(x) => set("pickupPlace", x)} />}
            </Field>
            <div className="sm:col-span-2">
              <Checkbox checked={v.diffReturn} onChange={(e) => setV((s) => ({ ...s, diffReturn: e.target.checked, returnAgencyId: s.pickupAgencyId, returnPlace: s.pickupPlace }))} label={tb("differentReturn")} />
            </div>
            {v.diffReturn && (
              <>
                <Field label={tb("returnAgency")} required error={err("returnAgencyId")}>
                  {(f) => (
                    <Select {...f} value={v.returnAgencyId || ""} onChange={(e) => set("returnAgencyId", Number(e.target.value))}>
                      <option value="">—</option>
                      {agencies.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label={t("returnCity")} optionalLabel={tc("optional")}>
                  {(f) => <SuggestCombobox {...f} free options={cityOptions} labels={comboLabels} value={v.returnPlace} onChange={(x) => set("returnPlace", x)} />}
                </Field>
              </>
            )}
            <Field label={tb("startDate")} required error={err("startDate")}>
              {(f) => <Input {...f} type="date" min={todayISO()} value={v.startDate} onChange={(e) => set("startDate", e.target.value)} />}
            </Field>
            <Field label={t("pickupTime")} optionalLabel={tc("optional")} error={err("pickupTime")}>
              {(f) => <Input {...f} type="time" value={v.pickupTime} onChange={(e) => set("pickupTime", e.target.value)} />}
            </Field>
            <Field label={tb("endDate")} required error={err("endDate")}>
              {(f) => <Input {...f} type="date" min={v.startDate || todayISO()} value={v.endDate} onChange={(e) => set("endDate", e.target.value)} />}
            </Field>
            <Field label={t("returnTime")} optionalLabel={tc("optional")} error={err("returnTime")}>
              {(f) => <Input {...f} type="time" value={v.returnTime} onChange={(e) => set("returnTime", e.target.value)} />}
            </Field>
          </div>
        </Panel>

        <Panel className="p-6">
          <h2 className="mb-4 font-bold text-ink">{t("driver")}</h2>
          <Checkbox checked={v.diffDriver} onChange={(e) => set("diffDriver", e.target.checked)} label={t("driverDifferent")} />
          {v.diffDriver && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label={tcl("lastName")} required error={err("driverLastName")}>{(f) => <Input {...f} value={v.driverLastName} onChange={(e) => set("driverLastName", e.target.value)} />}</Field>
              <Field label={tcl("firstName")} required error={err("driverFirstName")}>{(f) => <Input {...f} value={v.driverFirstName} onChange={(e) => set("driverFirstName", e.target.value)} />}</Field>
              <Field label={tcl("phone")} required error={err("driverPhone")}>{(f) => <PhoneInput {...f} value={v.driverPhone} onChange={(x) => set("driverPhone", x)} />}</Field>
              <Field label={tcl("licenseNumber")} optionalLabel={tc("optional")}>{(f) => <Input {...f} dir="ltr" value={v.driverLicenseNumber} onChange={(e) => set("driverLicenseNumber", e.target.value)} />}</Field>
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label={tb("flightNumber")} optionalLabel={tc("optional")}>{(f) => <Input {...f} dir="ltr" value={v.flightNumber} onChange={(e) => set("flightNumber", e.target.value)} />}</Field>
            <Field label={t("note")} optionalLabel={tc("optional")} className="sm:col-span-2">{(f) => <Textarea {...f} rows={2} value={v.clientNote} onChange={(e) => set("clientNote", e.target.value)} />}</Field>
          </div>
        </Panel>
      </div>

      <div className="space-y-4">
        {extras.length > 0 && (
          <Panel className="p-6">
            <h2 className="mb-3 font-bold text-ink">{tb("extrasTitle")}</h2>
            <div className="space-y-2">
              {extras.map((x) => (
                <Checkbox
                  key={x.id}
                  checked={v.extras.includes(x.id)}
                  onChange={(e) => set("extras", e.target.checked ? [...v.extras, x.id] : v.extras.filter((id) => id !== x.id))}
                  label={`${x.name} · ${formatMoney(x.price, locale)}${x.pricing === "per_day" ? ` / ${t("perDay")}` : ""}`}
                />
              ))}
            </div>
          </Panel>
        )}
        <Panel className="p-6">
          <dl className="space-y-2 text-sm tabular">
            <div className="flex justify-between"><dt className="text-ink-2">{t("days")}</dt><dd className="font-semibold text-ink">{days || "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">{tb("rental")}</dt><dd className="font-semibold text-ink">{car && days ? formatMoney(car.dailyPrice * days, locale) : "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">{tb("extrasTitle")}</dt><dd className="font-semibold text-ink">{formatMoney(extrasTotal, locale)}</dd></div>
            <div className="flex justify-between border-t border-mist pt-2 text-base"><dt className="font-bold text-ink">{t("estimate")}</dt><dd className="font-extrabold text-ink">{total ? formatMoney(total, locale) : "—"}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-ink-3">{t("estimateHint")}</p>
          <Button type="submit" size="lg" className="mt-5 w-full" loading={pending}>
            <CalendarPlus />
            {t("create")}
          </Button>
        </Panel>
      </div>
    </form>
  );
}
