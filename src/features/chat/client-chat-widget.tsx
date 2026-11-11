"use client";

import { MessageCircle, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { myClientChat, myClientUnread, sendChat } from "@/server/actions/chat";
import { ChatThread } from "./chat-thread";

/** Bulle de discussion du client connecté : il écrit à l'agence, l'équipe lui répond ici. */
export function ClientChatWidget() {
  const t = useTranslations("Chat");
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const conv = useRef<string | null>(null);

  useEffect(() => {
    if (open) return;
    const tick = () => myClientUnread().then((r) => r.ok && setUnread(r.data!.unread));
    tick();
    const id = setInterval(() => document.visibilityState === "visible" && tick(), 30_000);
    return () => clearInterval(id);
  }, [open]);

  const load = useCallback(async (afterId: number) => {
    const r = await myClientChat(afterId);
    if (!r.ok) return null;
    conv.current = r.data!.id;
    setUnread(0);
    return r.data!.messages;
  }, []);
  const send = useCallback(async (body: string) => {
    const r = await sendChat(conv.current, body);
    if (r.ok) conv.current = r.data!.id;
    return r.ok;
  }, []);

  return (
    <div className="no-print fixed bottom-4 end-4 z-40">
      {open && (
        <div role="dialog" aria-label={t("clientTitle")} className="mb-3 flex h-[min(70dvh,520px)] w-[min(92vw,360px)] flex-col overflow-hidden rounded-2xl border border-mist bg-paper shadow-[0_20px_60px_-20px_rgba(20,26,46,.45)]">
          <div className="flex items-center justify-between border-b border-mist bg-majorelle px-4 py-3 text-white dark:text-[#0f1322]">
            <div>
              <p className="text-sm font-bold">{t("clientTitle")}</p>
              <p className="text-xs opacity-85">{t("clientHint")}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t("close")} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
              <X className="size-4" />
            </button>
          </div>
          <ChatThread className="flex-1" load={load} send={send} emptyLabel={t("clientEmpty")} />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("clientTitle")}
        className="relative ms-auto grid size-14 place-items-center rounded-full bg-majorelle text-white shadow-lg transition-transform hover:scale-105 dark:text-[#0f1322]"
      >
        {open ? <X className="size-6" /> : <MessageCircle className="size-6" />}
        {!open && unread > 0 && <span className="absolute -end-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{unread}</span>}
      </button>
    </div>
  );
}
