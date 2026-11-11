"use client";

import { ArrowLeft, ExternalLink, MessagesSquare, User, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { cn, formatDateTime } from "@/lib/utils";
import { chatInbox, chatThread, clearChat, sendChat, type ChatAttachment, type InboxItem } from "@/server/actions/chat";
import { ChatThread } from "./chat-thread";

/** Messagerie de l'équipe : conversations des clients et conversations privées, fil à droite. */
export function StaffInbox({ base, initial, embedded = false }: { base: string; initial: string | null; embedded?: boolean }) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [desk, setDesk] = useState(false);
  const [current, setCurrent] = useState<string | null>(initial);
  const [filter, setFilter] = useState<"all" | "client" | "staff">("all");

  const reload = useCallback(() => {
    chatInbox().then((r) => {
      if (!r.ok) return;
      setItems(r.data!.items);
      setDesk(r.data!.clientDesk);
    });
  }, []);
  useEffect(() => {
    reload();
    const id = setInterval(() => document.visibilityState === "visible" && reload(), 8000);
    return () => clearInterval(id);
  }, [reload]);

  const select = (id: string) => {
    setCurrent(id);
    setItems((l) => l?.map((i) => (i.id === id ? { ...i, unread: 0 } : i)) ?? l);
    if (!embedded) router.replace(`${base}/messages?c=${id}`, { scroll: false });
  };
  const load = useCallback(async (afterId: number) => {
    if (!current) return [];
    const r = await chatThread(current, afterId);
    return r.ok ? r.data!.messages : null;
  }, [current]);
  const send = useCallback(async (body: string, file?: ChatAttachment) => (current ? (await sendChat(current, body, file)).ok : false), [current]);
  const clear = useCallback(async () => (current ? (await clearChat(current)).ok : false), [current]);

  const shown = (items ?? []).filter((i) => filter === "all" || i.kind === filter);
  const active = items?.find((i) => i.id === current);

  return (
    <div className="grid h-[calc(100dvh-220px)] min-h-[480px] overflow-hidden rounded-[22px] border border-mist bg-paper md:grid-cols-[320px_1fr]">
      <aside className={cn("flex min-h-0 flex-col border-e border-mist", current && "hidden md:flex")}>
        <div className="flex gap-1 border-b border-mist p-2 text-xs font-semibold">
          {(["all", ...(desk ? (["client"] as const) : []), "staff"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("rounded-lg px-2.5 py-1.5", filter === f ? "bg-majorelle-soft text-majorelle" : "text-ink-3 hover:bg-chalk")}>
              {t(f === "all" ? "filterAll" : f === "client" ? "filterClients" : "filterTeam")}
            </button>
          ))}
        </div>
        <ul className="scroll-thin min-h-0 flex-1 divide-y divide-mist overflow-y-auto">
          {items === null ? (
            <li className="p-6 text-center text-sm text-ink-3">{t("loading")}</li>
          ) : shown.length === 0 ? (
            <li className="p-6 text-center text-sm text-ink-3">{t("inboxEmpty")}</li>
          ) : (
            shown.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => select(i.id)} className={cn("flex w-full items-start gap-3 px-3 py-3 text-start hover:bg-chalk", current === i.id && "bg-majorelle-soft/40")}>
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-mist text-ink-2">{i.kind === "client" ? <User className="size-4" /> : <Users className="size-4" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-sm text-ink", i.unread ? "font-bold" : "font-semibold")}>{i.title}</span>
                      <span className="shrink-0 text-[10px] text-ink-3">{formatDateTime(i.lastAt, locale)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-ink-3">{i.last || t(i.kind === "client" ? "kindClient" : "kindTeam")}</span>
                      {i.unread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{i.unread}</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </aside>
      <section className={cn("flex min-h-0 flex-col", !current && "hidden md:flex")}>
        {current ? (
          <>
            <div className="flex items-center gap-2 border-b border-mist px-4 py-3">
              <button type="button" className="grid size-8 place-items-center rounded-lg hover:bg-mist md:hidden" aria-label={t("back")} onClick={() => setCurrent(null)}>
                <ArrowLeft className="size-4 rtl:rotate-180" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-ink">{active?.title ?? "…"}</p>
                <p className="truncate text-xs text-ink-3" dir="ltr">{active?.subtitle}</p>
              </div>
              {active?.href && (
                <Link href={active.href} className="inline-flex items-center gap-1 text-xs font-semibold text-majorelle hover:underline">
                  {t("openClient")} <ExternalLink className="size-3.5" />
                </Link>
              )}
            </div>
            <ChatThread key={current} className="flex-1" load={load} send={send} clear={clear} onSent={reload} emptyLabel={t("threadEmpty")} />
          </>
        ) : (
          <div className="grid flex-1 place-items-center p-8 text-center text-sm text-ink-3">
            <span>
              <MessagesSquare className="mx-auto mb-3 size-10 text-ink-3/60" />
              {t("pickConversation")}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
