"use client";

import { KeyRound, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { setOwnPassword } from "@/server/actions/profile-password";
import { signOutAction } from "@/server/actions/auth";

/**
 * Client connecté sans mot de passe (compte créé à la réservation) : il doit en choisir un avant de continuer.
 * Pas d'écran pour les connexions Google, Facebook…
 */
export function PasswordGate({ name }: { name: string }) {
  const t = useTranslations("PasswordGate");
  const ta = useTranslations("Auth");
  const te = useTranslations("Errors");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pw-gate-title" className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-ink/70 p-4 backdrop-blur-sm">
      <form
        noValidate
        className="w-full max-w-md rounded-[22px] border border-mist bg-paper p-6 shadow-2xl sm:p-8"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (pw !== confirm) return setError(t("mismatch"));
          start(async () => {
            const r = await setOwnPassword(pw, confirm);
            if (!r.ok) return setError(r.error === "passwordWeak" ? ta("errors.passwordWeak") : r.error === "mismatch" ? t("mismatch") : te(r.error as "unknown"));
            window.location.reload();
          });
        }}
      >
        <span className="grid size-12 place-items-center rounded-2xl bg-majorelle/10 text-majorelle"><KeyRound className="size-6" /></span>
        <h2 id="pw-gate-title" className="mt-4 text-2xl font-extrabold text-ink">{t("title", { name })}</h2>
        <p className="mt-2 text-sm text-ink-2">{t("body")}</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</p>}
        <div className="mt-5 space-y-4">
          <Field label={ta("password")} required hint={ta("setPasswordBody")}>
            {(f) => <Input {...f} type="password" autoComplete="new-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />}
          </Field>
          <Field label={t("confirm")} required>
            {(f) => <Input {...f} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
          </Field>
        </div>
        <Button type="submit" size="lg" className="mt-6 w-full" loading={pending} disabled={!pw || !confirm}>{t("save")}</Button>
        <button type="button" onClick={() => start(() => signOutAction())} className="mx-auto mt-4 flex items-center gap-1.5 text-sm font-medium text-ink-3 hover:text-ink">
          <LogOut className="size-4" />
          {t("logout")}
        </button>
      </form>
    </div>
  );
}
