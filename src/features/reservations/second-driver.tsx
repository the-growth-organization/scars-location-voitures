"use client";

import { Pencil, Trash2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { PhoneInput } from "@/components/ui/phone-input";
import { IdentityDocsFields } from "@/components/identity-docs-fields";
import { identityDocsFrom, type IdentityDocsValues } from "@/lib/identity-docs";
import { useRouter } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils";
import { saveSecondDriver } from "@/server/actions/reservations";
import type { SecondDriver } from "@/db/schema";

type Values = IdentityDocsValues & { firstName: string; lastName: string; birthDate: string; phone: string; licenseNumber: string; idCardNumber: string };

function from(d: SecondDriver | null): Values {
  return {
    firstName: d?.firstName ?? "",
    lastName: d?.lastName ?? "",
    birthDate: d?.birthDate ?? "",
    phone: d?.phone ?? "",
    licenseNumber: d?.licenseNumber ?? "",
    idCardNumber: d?.idCardNumber ?? "",
    ...identityDocsFrom(d),
  };
}

/** Deuxième conducteur du contrat : affichage et saisie (dialogue). */
export function SecondDriverPanel({ reservationId, driver, locale }: { reservationId: string; driver: SecondDriver | null; locale: string }) {
  const t = useTranslations("Identity");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Values>(from(driver));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof Values, x: string) => setV((s) => ({ ...s, [k]: x }));
  const err = (k: string) => (errors[k] ? te(errors[k] as "required") : undefined);
  const day = (d?: string | null) => (d ? formatDate(d, locale) : "");
  const doc = (n?: string | null, on?: string | null, by?: string | null) =>
    n ? [n, on && t("issuedOnShort", { date: day(on) }), by && t("issuedByShort", { place: by })].filter(Boolean).join(" · ") : "—";

  function save(value: Values | null) {
    setErrors({});
    start(async () => {
      const r = await saveSecondDriver(reservationId, value);
      if (!r.ok) {
        if (r.fieldErrors) setErrors(r.fieldErrors as Record<string, string>);
        toast.error(te(r.error as "unknown"));
        return;
      }
      toast.success(tc("saved"));
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-ink">{t("secondDriver")}</h2>
        <div className="flex gap-2">
          {driver && (
            <Button size="sm" variant="ghost" loading={pending} onClick={() => save(null)}>
              <Trash2 />
              {tc("remove")}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => { setV(from(driver)); setOpen(true); }}>
            {driver ? <Pencil /> : <UserPlus />}
            {driver ? tc("edit") : t("addSecondDriver")}
          </Button>
        </div>
      </div>
      {driver ? (
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {[
            [t("fullName"), `${driver.firstName} ${driver.lastName}`],
            [t("nationality"), driver.nationality || "—"],
            [t("birthDate"), day(driver.birthDate) || "—"],
            [t("phone"), driver.phone || "—"],
            [t("address"), driver.address || "—"],
            [t("license"), doc(driver.licenseNumber, driver.licenseIssuedOn, driver.licenseIssuedBy)],
            [t("passport"), doc(driver.passportNumber, driver.passportIssuedOn, driver.passportIssuedBy)],
            [t("idCard"), doc(driver.idCardNumber, driver.idCardIssuedOn, driver.idCardIssuedBy)],
          ].map(([k, x]) => (
            <div key={k}>
              <dt className="text-xs font-semibold text-ink-3">{k}</dt>
              <dd className="mt-0.5 text-ink-2">{x}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-ink-3">{t("noSecondDriver")}</p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t("secondDriver")} description={t("secondDriverHint")} closeLabel={tc("close")} className="max-w-2xl">
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              save(v);
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            <Field label={t("lastName")} required error={err("lastName")}>{(p) => <Input {...p} value={v.lastName} onChange={(x) => set("lastName", x.target.value)} />}</Field>
            <Field label={t("firstName")} required error={err("firstName")}>{(p) => <Input {...p} value={v.firstName} onChange={(x) => set("firstName", x.target.value)} />}</Field>
            <Field label={t("birthDate")} optionalLabel={tc("optional")} error={err("birthDate")}>{(p) => <Input {...p} type="date" value={v.birthDate} onChange={(x) => set("birthDate", x.target.value)} />}</Field>
            <Field label={t("phone")} optionalLabel={tc("optional")} error={err("phone")}>{(p) => <PhoneInput {...p} value={v.phone} onChange={(x) => set("phone", x)} />}</Field>
            <Field label={t("licenseNumber")} optionalLabel={tc("optional")} error={err("licenseNumber")}>{(p) => <Input {...p} dir="ltr" value={v.licenseNumber} onChange={(x) => set("licenseNumber", x.target.value)} />}</Field>
            <Field label={t("idCardNumber")} optionalLabel={tc("optional")} error={err("idCardNumber")}>{(p) => <Input {...p} dir="ltr" value={v.idCardNumber} onChange={(x) => set("idCardNumber", x.target.value)} />}</Field>
            <IdentityDocsFields value={v} onChange={(k, x) => set(k, x)} errors={errors} optionalLabel={tc("optional")} />
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <Button type="submit" loading={pending}>{tc("save")}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
