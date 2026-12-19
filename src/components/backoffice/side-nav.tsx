"use client";

import { ChevronDown, Newspaper, Wallet, BookOpen, Building2, FileSignature, PackagePlus, CalendarRange, Globe, Megaphone, CarFront, CircleUserRound, Contact, LayoutGrid, Mails, Menu, ShieldCheck, UsersRound, SearchCheck, DatabaseBackup, MessagesSquare, TicketPercent, Calculator } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ICONS = { dashboard: LayoutGrid, managers: UsersRound, fleet: CarFront, reservations: CalendarRange, profile: CircleUserRound, security: ShieldCheck, administration: Mails, clients: Contact, agencies: Building2, marketing: Megaphone, site: Globe, documentation: BookOpen, contract: FileSignature, extras: PackagePlus, seo: SearchCheck, backup: DatabaseBackup, messages: MessagesSquare, promotions: TicketPercent, pricing: Calculator, payment: Wallet, blog: Newspaper };
export type NavChild = { href: string; label: string; exactQuery?: boolean };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean; children?: NavChild[]; /** Autres adresses qui activent l'entrée */ also?: string[] };

export function SideNav({ items, mobile }: { items: NavItem[]; mobile?: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams();
  // Sous-menu : actif si l'adresse et le paramètre « agency » correspondent.
  const childActive = (c: NavChild) => {
    const [path, qs] = c.href.split("?");
    if (pathname !== path) return false;
    const want = new URLSearchParams(qs ?? "").get("agency");
    return (search.get("agency") ?? null) === want;
  };
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const isActive = (i: NavItem) => (i.exact ? pathname === i.href : under(i.href)) || Boolean(i.also?.some(under));

  // Sous-menus repliables : ouverts quand la rubrique est active, ou à la demande (mémorisé dans le navigateur).
  const [open, setOpen] = useState<string[]>([]);
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        setOpen(JSON.parse(localStorage.getItem("dizy-nav-open") ?? "[]"));
      } catch {}
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  const toggle = (href: string) =>
    setOpen((cur) => {
      const next = cur.includes(href) ? cur.filter((x) => x !== href) : [...cur, href];
      try {
        localStorage.setItem("dizy-nav-open", JSON.stringify(next));
      } catch {}
      return next;
    });

  if (mobile) {
    return (
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="grid size-10 place-items-center rounded-lg text-ink hover:bg-mist lg:hidden" aria-label="Menu">
          <Menu className="size-5" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="start" sideOffset={8} className="scroll-thin z-50 max-h-[calc(100dvh-80px)] w-[min(86vw,300px)] overflow-y-auto rounded-2xl border border-mist bg-paper p-1.5 shadow-xl">
            {items.map((i) => {
              const Icon = ICONS[i.icon];
              return (
                <div key={i.href}>
                  <DropdownMenu.Item asChild>
                    <Link href={i.href} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-chalk", isActive(i) ? "font-semibold text-majorelle" : "text-ink-2")}>
                      <Icon className="size-4" />
                      {i.label}
                    </Link>
                  </DropdownMenu.Item>
                  {i.children?.map((c) => (
                    <DropdownMenu.Item key={c.href} asChild>
                      <Link href={c.href} className={cn("ms-7 flex items-center rounded-lg px-3 py-1.5 text-[13px] outline-none data-[highlighted]:bg-chalk", childActive(c) ? "font-semibold text-majorelle" : "text-ink-3")}>
                        {c.label}
                      </Link>
                    </DropdownMenu.Item>
                  ))}
                </div>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    );
  }

  return (
    // Menu plus haut que l'écran : il défile seul (molette, pavé, doigt), sans faire défiler la page.
    <nav className="scroll-thin -mx-2 mt-8 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-2 pb-2" aria-label="Navigation">
      {items.map((i) => {
        const Icon = ICONS[i.icon];
        const active = isActive(i);
        return (
          <div key={i.href}>
          <div className="relative flex items-center">
          <Link
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex flex-1 items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium transition-colors",
              i.children && "pe-9",
              active ? "bg-majorelle-soft text-majorelle" : "text-ink-2 hover:bg-chalk hover:text-ink",
            )}
          >
            {active && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-majorelle" aria-hidden />}
            <Icon className="size-[18px]" />
            {i.label}
          </Link>
          {i.children && !active && (
            <button
              type="button"
              onClick={() => toggle(i.href)}
              aria-expanded={open.includes(i.href)}
              aria-label={i.label}
              className="absolute end-1 grid size-7 place-items-center rounded-md text-ink-3 hover:bg-mist hover:text-ink"
            >
              <ChevronDown className={cn("size-4 transition-transform", open.includes(i.href) && "rotate-180")} />
            </button>
          )}
          </div>
          {i.children && (active || open.includes(i.href)) && (
            <ul className="mt-0.5 mb-1 ms-[1.35rem] space-y-0.5 border-s border-mist ps-2">
              {i.children.map((c) => {
                const on = childActive(c);
                return (
                  <li key={c.href}>
                    <Link
                      href={c.href}
                      aria-current={on ? "page" : undefined}
                      className={cn("block truncate rounded-lg px-2.5 py-1.5 text-[13px] transition-colors", on ? "bg-majorelle-soft font-semibold text-majorelle" : "text-ink-3 hover:bg-chalk hover:text-ink")}
                    >
                      {c.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          </div>
        );
      })}
    </nav>
  );
}
