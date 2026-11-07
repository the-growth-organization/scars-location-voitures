"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Champ mot de passe avec un œil : un clic affiche ou masque ce qui a été saisi. */
export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { controlClass: string }>(function PasswordInput(
  { className, controlClass, ...props },
  ref,
) {
  const t = useTranslations("Common");
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input ref={ref} {...props} type={shown ? "text" : "password"} className={cn(controlClass, "h-11 pe-11", className)} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? t("hidePassword") : t("showPassword")}
        aria-pressed={shown}
        title={shown ? t("hidePassword") : t("showPassword")}
        className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-e-[10px] text-ink-3 transition-colors hover:text-ink focus-visible:text-majorelle focus-visible:outline-none"
      >
        {shown ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
      </button>
    </div>
  );
});
