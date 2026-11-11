"use client";

import { Search, User, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { chatInbox, searchChatClients, type ChatClientHit, type InboxItem } from "@/server/actions/chat";
import { teamPresence, type TeamMember } from "@/server/actions/header";

/**
 * Choisir avec qui discuter : onglet Gestionnaires (toute l'équipe, connectée ou non) et onglet Clients
 * (conversations récentes, ou recherche de n'importe quel client pour lui écrire en premier).
 * Un clic ouvre la conversation dans la messagerie (créée si besoin).
 */
export function ChatPicker({ base, meId, onPicked, className }: { base: string; meId: string; onPicked?: () => void; className?: string }) {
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
  useEffect(() => {
    if (tab !== "clients" || !q.trim()) return;
    const id = setTimeout(() => searchChatClients(q).then((r) => setHits(r.ok ? r.data! : [])), 250);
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
  const recentClients = (inbox?.items ?? []).filter((i) => i.kind === "client" && i.clientId);
  const desk = inbox?.clientDesk ?? false;
  const row = "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-start hover:bg-chalk";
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
            team
              .filter((m) => m.userId !== meId)
              .map((m) => (
                <Link key={m.id} href={`${base}/messages?to=${m.userId}`} onClick={onPicked} className={row}>
                  {avatar(m.name, m.photoUrl, m.online)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{m.name}</span>
                    <span className="block text-xs text-ink-3">{m.online ? t("online") : t("offline")}</span>
                  </span>
                  {badge(unreadOf.get(m.userId))}
                </Link>
              ))
          )
        ) : (
          <>
            <label className="m-1 mb-2 flex h-9 items-center gap-2 rounded-[10px] border border-mist-2 bg-paper px-3 focus-within:border-majorelle">
              <Search className="size-4 text-ink-3" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchClient")} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            </label>
            {q.trim()
              ? (hits ?? []).map((c) => (
                  <Link key={c.id} href={`${base}/messages?client=${c.id}`} onClick={onPicked} className={row}>
                    {avatar(c.name)}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                      <span className="block truncate text-xs text-ink-3" dir="ltr">{[c.phone, c.city].filter(Boolean).join(" · ")}</span>
                    </span>
                    {badge(unreadOf.get(c.id))}
                  </Link>
                ))
              : recentClients.map((i) => (
                  <Link key={i.id} href={`${base}/messages?c=${i.id}`} onClick={onPicked} className={row}>
                    {avatar(i.title)}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{i.title}</span>
                      <span className="block truncate text-xs text-ink-3">{i.last}</span>
                    </span>
                    {badge(i.unread)}
                  </Link>
                ))}
            {q.trim() && hits && hits.length === 0 && <p className="p-4 text-center text-sm text-ink-3">{t("noClientFound")}</p>}
            {!q.trim() && recentClients.length === 0 && <p className="p-4 text-center text-sm text-ink-3">{t("searchClientHint")}</p>}
          </>
        )}
      </div>
    </div>
  );
}
