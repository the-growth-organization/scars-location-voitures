"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { PhoneInput } from "@/components/ui/phone-input";
import { CityCombobox } from "@/components/ui/city-combobox";
import { Link } from "@/i18n/navigation";
import { usePendingProgress } from "@/lib/use-pending-progress";
import { registerAction } from "@/server/actions/auth";
import { getRecaptchaToken, RecaptchaNotice, RecaptchaScript } from "@/components/recaptcha/recaptcha";

/**
 * Création d'un compte client : civilité, nom, prénom, ville, téléphone (obligatoire, case « c'est mon WhatsApp »,
 * sinon WhatsApp facultatif), email facultatif et mot de passe. Connexion ensuite par email ou téléphone.
 */
export function RegisterForm({ callbackUrl }: { callbackUrl?: string }) {
  const t = useTranslations("Auth");
  const tb = useTranslations("Booking");
  const tc = useTranslations("Common");
  const te = useTranslations("Errors");
  const e = useTranslations("Enums");
  const [v, setV] = useState({ civility: "", lastName: "", firstName: "", city: "", phone: "", whatsapp: "", email: "", password: "" });
  const [sameWa, setSameWa] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  usePendingProgress(pending);
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }));
  const fe = (k: string) => {
    const c = fields[k];
    if (!c) return undefined;
    if (c === "emailTaken" || c === "phoneTaken" || c === "passwordWeak") return t(`errors.${c}` as "errors.generic");
    return te.has(c as "required") ? te(c as "required") : te("required");
  };

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        start(async () => {
          const token = await getRecaptchaToken("register");
          const r = await registerAction({ ...v, whatsapp: sameWa ? v.phone : v.whatsapp }, token, callbackUrl);
          if (r.ok) {
            // Rechargement complet : l'en-tête affiche aussitôt le client connecté.
            window.location.assign(r.redirect);
            return;
          }
          setError(r.error);
          setFields(r.fields ?? {});
        });
      }}
    >
      <RecaptchaScript />
      {error && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{t(`errors.${error}` as "errors.generic")}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tb("civility")} required error={fe("civility")}>
          {(f) => (
            <Select {...f} value={v.civility} onChange={(x) => set("civility", x.target.value)}>
              <option value="">—</option>
              <option value="male">{e("civility.male")}</option>
              <option value="female">{e("civility.female")}</option>
            </Select>
          )}
        </Field>
        <Field label={tb("guestCity")} required error={fe("city")}>
          {(f) => <CityCombobox {...f} value={v.city} onChange={(c) => set("city", c)} />}
        </Field>
        <Field label={tb("guestLastName")} required error={fe("lastName")}>
          {(f) => <Input {...f} name="family-name" autoComplete="family-name" value={v.lastName} onChange={(x) => set("lastName", x.target.value)} />}
        </Field>
        <Field label={tb("guestFirstName")} required error={fe("firstName")}>
          {(f) => <Input {...f} name="given-name" autoComplete="given-name" value={v.firstName} onChange={(x) => set("firstName", x.target.value)} />}
        </Field>
      </div>
      <Field label={tb("guestPhone")} required error={fe("phone")}>
        {(f) => <PhoneInput {...f} value={v.phone} onChange={(x) => set("phone", x)} />}
      </Field>
      <Checkbox label={tb("phoneIsWhatsapp")} checked={sameWa} onChange={(x) => setSameWa(x.target.checked)} />
      {!sameWa && (
        <Field label={tb("guestWhatsapp")} optionalLabel={tc("optional")} error={fe("whatsapp")}>
          {(f) => <PhoneInput {...f} value={v.whatsapp} onChange={(x) => set("whatsapp", x)} />}
        </Field>
      )}
      <Field label={t("email")} optionalLabel={tc("optional")} error={fe("email")}>
        {(f) => <Input {...f} type="email" autoComplete="email" dir="ltr" value={v.email} onChange={(x) => set("email", x.target.value)} />}
      </Field>
      <Field label={t("password")} required hint={t("setPasswordBody")} error={fe("password")}>
        {(f) => <Input {...f} type="password" autoComplete="new-password" minLength={10} value={v.password} onChange={(x) => set("password", x.target.value)} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t("submitRegister")}</Button>
      <p className="pt-2 text-center text-sm text-ink-3">
        {t("haveAccount")} <Link href="/login" className="font-semibold text-majorelle hover:underline">{t("login")}</Link>
      </p>
      <RecaptchaNotice text={t("recaptchaNotice")} />
    </form>
  );
}
