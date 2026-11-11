"use client";

import { DropdownMenu } from "radix-ui";
import { Bell, CalendarPlus, CarFront, CircleCheck, Droplets, Handshake, KeyRound, Repeat, Settings2, ShieldCheck, Stamp, TriangleAlert, UserPlus, UsersRound, Wrench, ClipboardList, CheckCheck, BellRing, MessagesSquare } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { ChatPicker } from "@/features/chat/chat-picker";
import { useBrowserNotify, useNotifyPermission, type BrowserNote } from "@/lib/browser-notify";
import { intlLocale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { chatInbox } from "@/server/actions/chat";
import { alerts, markAlertsSeen, markNotificationsSeen, notifications, teamPresence, onlineClients, type AlertItem, type NotificationItem, type OnlineClient, type TeamMember } from "@/server/actions/header";

/**
 * Recharge les données toutes les minutes, et au retour sur l'onglet. background : continue aussi
 * onglet caché (notifications du navigateur pour ce qui arrive pendant qu'on travaille ailleurs).
 */
function usePolling<T>(load: () => Promise<T | null>, everyMs = 60_000, background = false) {
  const [data, setData] = useState<T | null>(null);
  const refresh = useCallback(() => {
    load().then((d) => d !== null && setData(d));
  }, [load]);
  useEffect(() => {
    refresh();
    const id = setInterval(() => (background || document.visibilityState === "visible") && refresh(), everyMs);
    const onVis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, everyMs, background]);
  return [data, refresh, setData] as const;
}

const trigger =
  "relative inline-grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mist/70 hover:text-ink data-[state=open]:bg-mist data-[state=open]:text-ink [&_svg]:size-5";
const panel = "z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-mist bg-paper shadow-[0_20px_60px_-20px_rgba(20,26,46,.35)]";

function Count({ n, tone = "danger" }: { n: number; tone?: "danger" | "warning" }) {
  if (!n) return null;
  return (
    <span className={cn("absolute -end-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-chalk tabular", tone === "danger" ? "bg-danger" : "bg-saffron text-ink")}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

function ago(iso: string, locale: string) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const abs = Math.abs(s);
  if (abs < 60) return rtf.format(Math.round(s), "second");
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

/** Équipe : administrateur et gestionnaires, point vert = connecté, gris = déconnecté. */
/** Messagerie : bulle avec le nombre de non lus ; deux onglets (gestionnaires, clients) pour écrire à n'importe qui. */
function ChatMenu({ base, meId }: { base: string; meId: string }) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => {
    const r = await chatInbox();
    return r.ok ? r.data! : null;
  }, []);
  const [inbox] = usePolling(load, 20_000, true);
  const unread = inbox?.unread ?? 0;
  // Nouveau message reçu : notification du navigateur (une par conversation et par message).
  const notes = useMemo<BrowserNote[] | null>(
    () => inbox?.items.filter((i) => i.unread > 0).map((i) => ({ key: `chat-${i.id}-${i.lastAt}`, title: t("newMessageFrom", { name: i.title }), body: i.last || t("attachment"), href: `${base}/messages?c=${i.id}` })) ?? null,
    [inbox, t, base],
  );
  useBrowserNotify(notes, "chat", locale);
  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger className={trigger} aria-label={t("unreadCount", { count: unread })} title={t("title")}>
        <MessagesSquare />
        <Count n={unread} tone="danger" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className={cn(panel, "flex h-[min(70vh,520px)] flex-col")}>
          <div className="flex items-center justify-between border-b border-mist px-4 py-3">
            <p className="text-sm font-bold text-ink">{t("title")}</p>
            <Link href={`${base}/messages`} onClick={() => setOpen(false)} className="text-xs font-semibold text-majorelle hover:underline">{t("openAll")}</Link>
          </div>
          {open && <ChatPicker base={base} meId={meId} onPicked={() => setOpen(false)} className="min-h-0 flex-1" />}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Personnes connectées : onglet Gestionnaires (équipe, point vert = connecté) et onglet Clients (connectés en ce moment). */
function PeopleMenu({ base }: { base: string }) {
  const t = useTranslations("HeaderPanels");
  const locale = useLocale();
  const [tab, setTab] = useState<"team" | "clients">("team");
  const loadTeam = useCallback(async () => {
    const r = await teamPresence();
    return r.ok ? r.data! : null;
  }, []);
  const loadClients = useCallback(async () => {
    const r = await onlineClients();
    return r.ok ? r.data! : null;
  }, []);
  const [team] = usePolling<TeamMember[]>(loadTeam);
  const [clients] = usePolling<OnlineClient[]>(loadClients);
  const online = team?.filter((m) => m.online).length ?? 0;
  const nClients = clients?.length ?? 0;
  const avatar = (name: string, photo: string | null, on: boolean, tone: string) => (
    <span className="relative shrink-0">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="size-9 rounded-full object-cover" />
      ) : (
        <span className={cn("grid size-9 place-items-center rounded-full text-xs font-bold", tone)}>{name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</span>
      )}
      <span className={cn("absolute -end-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-paper", on ? "bg-palm" : "bg-mist-2")} aria-hidden />
    </span>
  );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={trigger} aria-label={t("connected")} title={t("connected")}>
        <UsersRound />
        {online + nClients > 0 && <span className="absolute -end-0.5 -top-0.5 grid min-w-4.5 place-items-center rounded-full bg-palm px-1 text-[10px] font-bold text-white ring-2 ring-chalk">{online + nClients}</span>}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className={panel}>
          <div className="flex gap-1 border-b border-mist p-2 text-xs font-semibold" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "team"} onClick={(e) => { e.preventDefault(); setTab("team"); }} className={cn("rounded-lg px-3 py-1.5", tab === "team" ? "bg-majorelle-soft text-majorelle" : "text-ink-3 hover:bg-chalk")}>
              {t("tabTeam", { count: online, total: team?.length ?? 0 })}
            </button>
            <button type="button" role="tab" aria-selected={tab === "clients"} onClick={(e) => { e.preventDefault(); setTab("clients"); }} className={cn("rounded-lg px-3 py-1.5", tab === "clients" ? "bg-majorelle-soft text-majorelle" : "text-ink-3 hover:bg-chalk")}>
              {t("tabClients", { count: nClients })}
            </button>
          </div>
          <div className="scroll-thin max-h-[60vh] overflow-y-auto p-1.5">
            {tab === "team" ? (
              <>
                {(team ?? []).map((m) => {
                  const row = (
                    <>
                      {avatar(m.name, m.photoUrl, m.online, "bg-majorelle-soft text-majorelle")}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{m.name}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {m.role === "admin" ? t("roleAdmin") : t("roleManager")} · {m.online ? t("online") : m.lastSeen ? t("lastSeen", { when: ago(m.lastSeen, locale) }) : t("offline")}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <DropdownMenu.Item key={m.id} asChild>
                      <Link href={`${base}/managers/${m.id}`} className="flex items-center gap-3 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-chalk">{row}</Link>
                    </DropdownMenu.Item>
                  );
                })}
                {team && team.length === 0 && <p className="px-3 py-6 text-center text-sm text-ink-3">{t("noTeam")}</p>}
              </>
            ) : (
              <>
                {(clients ?? []).map((c) => (
                  <DropdownMenu.Item key={c.id} asChild>
                    <Link href={`${base}/clients/${c.id}`} className="flex items-center gap-3 rounded-xl px-2.5 py-2 outline-none data-[highlighted]:bg-chalk">
                      {avatar(c.name, c.photoUrl, true, "bg-palm-soft text-palm")}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                        <span className="block truncate text-xs text-ink-3">{[c.city, t("activeAgo", { when: ago(c.lastSeen, locale) })].filter(Boolean).join(" · ")}</span>
                      </span>
                    </Link>
                  </DropdownMenu.Item>
                ))}
                {clients && nClients === 0 && <p className="px-3 py-6 text-center text-sm text-ink-3">{t("noClientsOnline")}</p>}
              </>
            )}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const N_ICON: Record<NotificationItem["kind"], React.ReactNode> = {
  booking: <CalendarPlus />,
  rental: <KeyRound />,
  available: <CircleCheck />,
  extension: <Repeat />,
  manager: <UserPlus />,
  deal: <Handshake />,
  car: <CarFront />,
};

/** Notifications : événements récents, avec le nombre de non lus. */
function NotificationsMenu() {
  const t = useTranslations("HeaderPanels");
  const locale = useLocale();
  const load = useCallback(async () => {
    const r = await notifications();
    return r.ok ? r.data! : null;
  }, []);
  const [data, , setData] = usePolling(load, 30_000, true);
  const unread = data?.unread ?? 0;
  const notes = useMemo<BrowserNote[] | null>(
    () => data?.items.filter((n) => n.unread).map((n) => ({ key: `n-${n.key}`, title: t("notifications"), body: t(`n.${n.kind}`, { who: n.who, what: n.what }), href: n.href })) ?? null,
    [data, t],
  );
  useBrowserNotify(notes, "notifications", locale);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={trigger} aria-label={t("notificationsCount", { count: unread })} title={t("notifications")}>
        <Bell />
        <Count n={unread} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className={panel}>
          <div className="flex items-center justify-between border-b border-mist px-4 py-3">
            <p className="text-sm font-bold text-ink">{t("notifications")}</p>
            <span className="flex items-center gap-2">
              {unread > 0 && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">{t("unread", { count: unread })}</span>}
              {/* Tout lu : les notifications restent non lues tant qu'on ne le demande pas. */}
              {unread > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    void markNotificationsSeen((data?.items ?? []).map((i) => i.key), true);
                    setData((d) => (d ? { unread: 0, items: d.items.map((i) => ({ ...i, unread: false })) } : d));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-majorelle hover:bg-majorelle-soft"
                >
                  <CheckCheck className="size-3.5" />
                  {t("markAllRead")}
                </button>
              )}
            </span>
          </div>
          <NotifyPrompt />
          <div className="scroll-thin max-h-[65vh] overflow-y-auto p-1.5">
            {(data?.items ?? []).map((n) => (
              <DropdownMenu.Item key={n.key} asChild>
                <Link
                  href={n.href}
                  onClick={() => {
                    // Clic sur une notification : lue, le compteur baisse.
                    if (!n.unread) return;
                    void markNotificationsSeen([n.key], false);
                    setData((d) => (d ? { unread: Math.max(0, d.unread - 1), items: d.items.map((i) => (i.key === n.key ? { ...i, unread: false } : i)) } : d));
                  }}
                  className={cn("flex items-start gap-3 rounded-xl px-2.5 py-2.5 outline-none data-[highlighted]:bg-chalk", n.unread && "bg-majorelle-soft/40")}
                >
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-mist text-ink-2 [&_svg]:size-4">{N_ICON[n.kind]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] leading-snug text-ink">{t(`n.${n.kind}`, { who: n.who, what: n.what })}</span>
                    <span className="mt-0.5 block text-xs text-ink-3">{ago(n.at, locale)}</span>
                  </span>
                  {n.unread && <span className="mt-2 size-2 shrink-0 rounded-full bg-majorelle" aria-label={t("new")} />}
                </Link>
              </DropdownMenu.Item>
            ))}
            {data && data.items.length === 0 && <p className="px-3 py-8 text-center text-sm text-ink-3">{t("noNotifications")}</p>}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const A_ICON: Record<AlertItem["kind"], React.ReactNode> = {
  available: <CircleCheck className="text-palm" />,
  repair: <Wrench className="text-saffron-ink" />,
  insurance: <ShieldCheck className="text-danger" />,
  oil_change: <Droplets className="text-danger" />,
  vignette: <Stamp className="text-danger" />,
  technical_inspection: <ClipboardList className="text-danger" />,
  reminder: <BellRing className="text-majorelle" />,
};

/** Alertes : voitures disponibles, en réparation, et échéances (assurance, vidange, vignette, visite technique). */
function AlertsMenu({ base }: { base: string }) {
  const t = useTranslations("HeaderPanels");
  const locale = useLocale();
  const load = useCallback(async () => {
    const r = await alerts();
    return r.ok ? r.data! : null;
  }, []);
  const [data, , setData] = usePolling(load, 60_000, true);
  const items = data?.items ?? [];
  const unread = items.filter((a) => a.unread);
  const urgent = unread.filter((a) => !["available", "repair"].includes(a.kind)).length;
  // Un clic sur une alerte la marque comme lue (le compteur baisse) ; « Tout lu » les marque toutes.
  const markRead = (keys: string[]) => {
    if (!keys.length) return;
    void markAlertsSeen(keys);
    setData((d) => (d ? { ...d, items: d.items.map((i) => (keys.includes(i.key) ? { ...i, unread: false } : i)) } : d));
  };
  const detail = (a: AlertItem) => {
    if (a.kind === "available") return t("a.available");
    if (a.kind === "repair") return t("a.repair");
    const parts: string[] = [];
    if (a.days != null) parts.push(a.days < 0 ? t("a.expired", { count: -a.days }) : a.days === 0 ? t("a.today") : t("a.inDays", { count: a.days }));
    if (a.km != null) parts.push(a.km < 0 ? t("a.kmOver", { km: (-a.km).toLocaleString(locale) }) : t("a.kmLeft", { km: a.km.toLocaleString(locale) }));
    return `${t(`a.${a.kind}`)} · ${parts.join(" · ")}`;
  };
  const notes = useMemo<BrowserNote[] | null>(
    () => data?.items.filter((a) => a.unread).map((a) => ({ key: `a-${a.key}`, title: `${t("alerts")} · ${a.car}`, body: detail(a), href: a.href })) ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, t],
  );
  useBrowserNotify(notes, "alerts", locale);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={trigger} aria-label={t("alertsCount", { count: unread.length })} title={t("alerts")}>
        <TriangleAlert />
        <Count n={unread.length} tone={urgent ? "danger" : "warning"} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className={panel}>
          <div className="flex items-center justify-between border-b border-mist px-4 py-3">
            <p className="text-sm font-bold text-ink">{t("alerts")}</p>
            <span className="flex items-center gap-1">
              {unread.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    markRead(unread.map((a) => a.key));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-majorelle hover:bg-majorelle-soft"
                >
                  <CheckCheck className="size-3.5" />
                  {t("markAllRead")}
                </button>
              )}
              {base === "/admin" && (
                <DropdownMenu.Item asChild>
                  <Link href="/admin/alerts" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-majorelle outline-none data-[highlighted]:bg-majorelle-soft">
                    <Settings2 className="size-3.5" />
                    {t("configure")}
                  </Link>
                </DropdownMenu.Item>
              )}
            </span>
          </div>
          <NotifyPrompt />
          <div className="scroll-thin max-h-[65vh] overflow-y-auto p-1.5">
            {items.map((a) => (
              <DropdownMenu.Item key={a.key} asChild>
                <Link href={a.href} onClick={() => markRead([a.key])} className={cn("flex items-start gap-3 rounded-xl px-2.5 py-2.5 outline-none data-[highlighted]:bg-chalk", a.unread && "bg-majorelle-soft/40")}>
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-mist [&_svg]:size-4">{A_ICON[a.kind]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">{a.car}{a.plate ? <span className="font-normal text-ink-3" dir={a.kind === "reminder" ? undefined : "ltr"}> · {a.plate}</span> : null}</span>
                    <span className={cn("block text-xs", (a.days ?? 1) < 0 || (a.km ?? 1) < 0 ? "font-semibold text-danger" : "text-ink-3")}>{detail(a)}</span>
                  </span>
                </Link>
              </DropdownMenu.Item>
            ))}
            {data && items.length === 0 && <p className="px-3 py-8 text-center text-sm text-ink-3">{t("noAlerts")}</p>}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Autorisation des notifications du navigateur : un seul clic, puis tout s'affiche dans le système. */
function NotifyPrompt() {
  const t = useTranslations("HeaderPanels");
  const [perm, ask] = useNotifyPermission();
  if (perm === "granted" || perm === "unsupported") return null;
  return (
    <div className="flex items-center gap-2 border-b border-mist bg-majorelle-soft/50 px-4 py-2.5 text-xs text-ink-2">
      <BellRing className="size-4 shrink-0 text-majorelle" />
      {perm === "denied" ? (
        <span>{t("pushDenied")}</span>
      ) : (
        <>
          <span className="flex-1">{t("pushHint")}</span>
          <button type="button" onClick={(e) => { e.preventDefault(); void ask(); }} className="shrink-0 rounded-lg bg-majorelle px-2.5 py-1 font-semibold text-white dark:text-[#0f1322]">
            {t("pushEnable")}
          </button>
        </>
      )}
    </div>
  );
}

/** En haut à droite, à gauche du compte : alertes, notifications, équipe. */
export function HeaderPanels({ base, meId }: { base: "/admin" | "/manager"; meId: string }) {
  return (
    <>
      <AlertsMenu base={base} />
      <NotificationsMenu />
      <ChatMenu base={base} meId={meId} />
      <PeopleMenu base={base} />
    </>
  );
}
