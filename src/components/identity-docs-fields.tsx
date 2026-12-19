"use client";

import { useTranslations } from "next-intl";
import { Field, Input } from "@/components/ui/field";

import type { IdentityDocsValues } from "@/lib/identity-docs";

/**
 * Champs du contrat papier : nationalité, adresse permanente, permis / passeport / CIN « délivré le … par … ».
 * À placer dans une grille à deux colonnes. Tous facultatifs.
 */
export function IdentityDocsFields({
  value,
  onChange,
  disabled,
  errors = {},
  prefix = "",
  optionalLabel,
  only,
}: {
  value: IdentityDocsValues;
  onChange: (k: keyof IdentityDocsValues, v: string) => void;
  disabled?: boolean;
  errors?: Record<string, string>;
  prefix?: string;
  optionalLabel?: string;
  /** Limiter aux champs indiqués (ex. dates de délivrance seulement, à la réservation) */
  only?: (keyof IdentityDocsValues)[];
}) {
  const t = useTranslations("Identity");
  const te = useTranslations("Errors");
  const show = (k: keyof IdentityDocsValues) => !only || only.includes(k);
  const err = (k: string) => (errors[prefix + k] ? te(errors[prefix + k] as "required") : undefined);
  const text = (k: keyof IdentityDocsValues, ltr = false, wide = false) =>
    show(k) && (
      <Field key={k} label={t(k)} optionalLabel={optionalLabel} error={err(k)} className={wide ? "sm:col-span-2" : undefined}>
        {(p) => <Input {...p} disabled={disabled} dir={ltr ? "ltr" : undefined} value={value[k]} onChange={(x) => onChange(k, x.target.value)} />}
      </Field>
    );
  const day = (k: keyof IdentityDocsValues) =>
    show(k) && (
      <Field key={k} label={t(k)} optionalLabel={optionalLabel} error={err(k)}>
        {(p) => <Input {...p} disabled={disabled} type="date" max={new Date().toISOString().slice(0, 10)} value={value[k]} onChange={(x) => onChange(k, x.target.value)} />}
      </Field>
    );
  return (
    <>
      {text("nationality")}
      {text("address", false, true)}
      {day("licenseIssuedOn")}
      {text("licenseIssuedBy")}
      {text("passportNumber", true)}
      {day("passportIssuedOn")}
      {text("passportIssuedBy")}
      {day("idCardIssuedOn")}
      {text("idCardIssuedBy")}
    </>
  );
}
