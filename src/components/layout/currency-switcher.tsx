"use client";

import { Popover } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { CURRENCIES, CURRENCY_COOKIE, currencyName, currencySymbol, type Currency } from "@/lib/currency";
import { startProgress } from "@/lib/progress";
import { cn } from "@/lib/utils";
import { useCurrency } from "@/components/currency-provider";

/** Choix de la devise, à côté de la langue : liste avec recherche (code, nom, symbole). */
export function CurrencySwitcher({ className }: { className?: string }) {
  const t = useTranslations("Currency");
  const locale = useLocale();
  const { currency: current } = useCurrency();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => CURRENCIES.map((c) => ({ code: c, name: currencyName(c, locale), symbol: currencySymbol(c, locale) })), [locale]);
  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((o) => [o.code, o.name, o.symbol].some((s) => s.toLowerCase().includes(q))) : all;
  }, [all, query]);

  function choose(c: Currency) {
    setOpen(false);
    setQuery("");
    if (c === current) return;
    document.cookie = `${CURRENCY_COOKIE}=${c}; path=/; max-age=31536000; samesite=lax`;
    startProgress();
    startTransition(() => router.refresh());
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = options[active];
      if (o) choose(o.code);
    }
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setActive(Math.max(0, CURRENCIES.indexOf(current)));
      }}
    >
      <Popover.Trigger
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${t("label")} : ${current}`}
        className={cn(
          "inline-flex h-10 items-center gap-1.5 rounded-full border border-mist-2 bg-paper px-3 text-sm font-semibold text-ink transition-colors hover:border-ink-3",
          pending && "opacity-60",
          className,
        )}
      >
        <span dir="ltr">{current}</span>
        <ChevronDown className="size-3.5 opacity-60" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
          className="z-50 w-72 rounded-2xl border border-mist bg-paper p-2 shadow-[0_24px_60px_-20px_rgba(20,26,46,.35)] data-[state=open]:animate-[pop-in_.16s_var(--ease-road)]"
        >
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={t("search")}
            aria-label={t("search")}
            aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${options[active].code}` : undefined}
            className="mb-1 h-9 w-full rounded-lg bg-chalk px-3 text-sm text-ink outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-majorelle/30"
          />
          <ul id={listId} role="listbox" aria-label={t("label")} className="max-h-80 overflow-auto">
            {options.map((o, i) => (
              <li
                key={o.code}
                id={`${listId}-${o.code}`}
                role="option"
                aria-selected={o.code === current}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.code)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm", i === active ? "bg-majorelle-soft text-ink" : "text-ink-2")}
              >
                <span dir="ltr" className="w-10 font-semibold text-ink">{o.code}</span>
                <span className="flex-1 truncate">{o.name}</span>
                <span dir="ltr" className="text-ink-3">{o.symbol}</span>
                {o.code === current && <Check className="size-4 text-majorelle" aria-hidden />}
              </li>
            ))}
            {!options.length && <li className="px-2.5 py-2 text-sm text-ink-3">{t("noResult")}</li>}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
