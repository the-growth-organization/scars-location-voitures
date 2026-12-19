/** Pièces d'identité du contrat (valeurs texte, dates au format AAAA-MM-JJ). */
export type IdentityDocsValues = {
  nationality: string;
  address: string;
  licenseIssuedOn: string;
  licenseIssuedBy: string;
  passportNumber: string;
  passportIssuedOn: string;
  passportIssuedBy: string;
  idCardIssuedOn: string;
  idCardIssuedBy: string;
};
export const EMPTY_IDENTITY_DOCS: IdentityDocsValues = {
  nationality: "",
  address: "",
  licenseIssuedOn: "",
  licenseIssuedBy: "",
  passportNumber: "",
  passportIssuedOn: "",
  passportIssuedBy: "",
  idCardIssuedOn: "",
  idCardIssuedBy: "",
};
/** Valeurs d'une fiche (null → chaîne vide). */
export function identityDocsFrom(p: Partial<Record<keyof IdentityDocsValues, string | null | undefined>> | null | undefined): IdentityDocsValues {
  const out = { ...EMPTY_IDENTITY_DOCS };
  for (const k of Object.keys(out) as (keyof IdentityDocsValues)[]) out[k] = p?.[k] ?? "";
  return out;
}
