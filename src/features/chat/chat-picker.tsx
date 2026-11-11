"use client";

import { Search, User, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useChatDock, type DockTarget } from "./chat-dock";
import { cn } from "@/lib/utils";
import { chatInbox, searchChatClients, type ChatClientHit, type InboxItem } from "@/server/actions/chat";
import { teamPresence, type TeamMember } from "@/server/actions/header";

/**
 * Choisir avec qui discuter : onglet Gestionnaires (toute l'équipe, connectée ou non) et onglet Clients
 * (conversations récentes, ou recherche de n'importe quel client pour lui écrire en premier).
 * Un clic ouvre la conversation dans la messagerie (créée si besoin).
 */
export function ChatPicker({ base, meId, onPicked, className, dock = false }: { base: string; meId: string; onPicked?: () => void; className?: string; /** Ouvre la conversation dans une fenêtre en bas à droite */ dock?: boolean }) {
  const chatDock = useChatDock();
  const row = "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start hover:bg-chalk";
  // Une personne : fenêtre de discussion en bas à droite (dock), sinon la page Messages.
  const Pick = ({ href, target, children }: { href: string; target: DockTarget; children: React.ReactNode }) =>
    dock && chatDock ? (
      <button type="button" onClick={() => { chatDock.open(target); onPicked?.(); }} className={row}>{children}</button>
    ) : (
      <Link href={href} onClick={onPicked} className={row}>{children}</Link>
    );
  const t = useTranslations("Chat");
  const [tab, setTab] = useState<"team" | "clients">("team");
  const [team, setTeam] = useState<TeamMember[] | null>(null);
  const [inbox, setInbox] = useState<{ items: InboxItem[]; clientDesk: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ChatClientHit[] | null>(null);

  useEffect(() => {
    teamPresence().then((r) => r.ok && setTeam(r.data!));
    chatInbox().then((r) => r.ok && setInbox(r.data!));
  }, []);
  // Recherche dès le premier caractère ; sans recherche, les 10 derniers clients connectés.
  useEffect(() => {
    if (tab !== "clients") return;
    const id = setTimeout(() => searchChatClients(q).then((r) => setHits(r.ok ? r.data! : [])), q ? 150 : 0);
    return () => clearTimeout(id);
  }, [q, tab]);

  const unreadOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of inbox?.items ?? []) {
      const key = i.kind === "staff" ? i.otherId : i.clientId;
      if (key) m.set(key, (m.get(key) ?? 0) + i.unread);
    }
    return m;
  }, [inbox]);
  // Clients qui attendent une réponse : toujours en tête (sans recherche).
  const waiting = (inbox?.items ?? []).filter((i) => i.kind === "client" && i.clientId && i.unread > 0);
  const shownHits = (hits ?? []).filter((c) => q.trim() || !waiting.some((w) => w.clientId === c.id)).sort((a, b) => Number(b.online) - Number(a.online));
  const sortedTeam = (team ?? []).filter((m) => m.userId !== meId).sort((a, b) => Number(b.online) - Number(a.online));
  const section = (label: string) => <p className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">{label}</p>;
  const desk = inbox?.clientDesk ?? false;
  const badge = (n: number | undefined) => (n ? <span className="grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{n}</span> : null);
  const avatar = (name: string, photo?: string | null, online?: boolean) => (
    <span className="relative shrink-0">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="size-9 rounded-full object-cover" />
      ) : (
        <span className="grid size-9 place-items-center rounded-full bg-majorelle-soft text-xs font-bold text-majorelle">{name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</span>
      )}
      {online !== undefined && <span className={cn("absolute -end-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-paper", online ? "bg-palm" : "bg-mist-2")} aria-hidden />}
    </span>
  );

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex gap-1 border-b border-mist p-2 text-xs font-semibold" role="tablist">
        {(["team", ...(desk ? (["clients"] as const) : [])] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5", tab === k ? "bg-majorelle-soft text-majorelle" : "text-ink-3 hover:bg-chalk")}>
            {k === "team" ? <Users className="size-3.5" /> : <User className="size-3.5" />}
            {t(k === "team" ? "tabTeam" : "tabClients")}
          </button>
        ))}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-1.5">
        {tab === "team" ? (
          team === null ? (
            <p className="p-4 text-center text-sm text-ink-3">{t("loading")}</p>
          ) : (
            sortedTeam.map((m, i) => (
                <div key={m.id}>
                {i === 0 && m.online && section(t("onlineNow"))}
                {!m.online && (i === 0 || sortedTeam[i - 1].online) && section(t("offlineSection"))}
                <Pick href={`${base}/messages?to=${m.userId}`} target={{ kind: "staff", userId: m.userId, title: m.name }}>
                  {avatar(m.name, m.photoUrl, m.online)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{m.name}</span>
                    <span className="block text-xs text-ink-3">{m.online ? t("online") : t("offline")}</span>
                  </span>
                  {badge(unreadOf.get(m.userId))}
                </Pick>
                </div>
              ))
          )
        ) : (
          <>
            <label className="m-1 mb-2 flex h-9 items-center gap-2 rounded-[10px] border border-mist-2 bg-paper px-3 focus-within:border-majorelle">
              <Search className="size-4 text-ink-3" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchClient")} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            </label>
            {!q.trim() && waiting.length > 0 && section(t("waitingReply"))}
            {!q.trim() &&
              waiting.map((i) => (
                <Pick key={i.id} href={`${base}/messages?c=${i.id}`} target={{ kind: "conv", id: i.id, title: i.title }}>
                  {avatar(i.title)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{i.title}</span>
                    <span className="block truncate text-xs text-ink-3">{i.last}</span>
                  </span>
                  {badge(i.unread)}
                </Pick>
              ))}
            {!q.trim() && shownHits.length > 0 && section(shownHits.some((c) => c.online) ? t("onlineAndRecent") : t("lastConnected"))}
            {shownHits.map((c) => (
              <Pick key={c.id} href={`${base}/messages?client=${c.id}`} target={{ kind: "client", clientId: c.id, title: c.name }}>
                {avatar(c.name, null, c.online)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                  <span className="block truncate text-xs text-ink-3" dir="auto">{[c.online ? t("online") : c.lastSeen ? t("seenOn", { date: new Date(c.lastSeen).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }) }) : null, c.phone, c.city].filter(Boolean).join(" · ")}</span>
                </span>
                {badge(unreadOf.get(c.id))}
              </Pick>
            ))}
            {hits && shownHits.length === 0 && (q.trim() || waiting.length === 0) && <p className="p-4 text-center text-sm text-ink-3">{t(q.trim() ? "noClientFound" : "searchClientHint")}</p>}
          </>
        )}
      </div>
    </div>
  );
}
