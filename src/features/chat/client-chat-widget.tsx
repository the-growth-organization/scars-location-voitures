"use client";

import { MessageCircle, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBrowserNotify, useNotifyPermission, type BrowserNote } from "@/lib/browser-notify";
import { clearChat, myClientChat, myClientUnread, sendChat, type ChatAttachment } from "@/server/actions/chat";
import { ChatThread } from "./chat-thread";

/** Bulle de discussion du client connecté : il écrit à l'agence, l'équipe lui répond ici. */
export function ClientChatWidget() {
  const t = useTranslations("Chat");
  const [open, setOpen] = useState(false);
  const locale = useLocale();
  const [unread, setUnread] = useState(0);
  const [latest, setLatest] = useState<{ id: number; text: string } | null>(null);
  const [perm, ask] = useNotifyPermission();
  const conv = useRef<string | null>(null);

  useEffect(() => {
    if (open) return;
    const tick = () =>
      myClientUnread().then((r) => {
        if (!r.ok) return;
        setUnread(r.data!.unread);
        setLatest(r.data!.unread ? { id: r.data!.lastId, text: r.data!.last } : null);
      });
    tick();
    // Continue en arrière-plan : la réponse de l'agence s'affiche en notification du navigateur.
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [open]);
  const notes = useMemo<BrowserNote[] | null>(() => (latest ? [{ key: `cc-${latest.id}`, title: t("clientTitle"), body: latest.text, href: "/account?tab=messages" }] : []), [latest, t]);
  useBrowserNotify(notes, "client-chat", locale);

  const load = useCallback(async (afterId: number) => {
    const r = await myClientChat(afterId);
    if (!r.ok) return null;
    conv.current = r.data!.id;
    setUnread(0);
    return r.data!.messages;
  }, []);
  const send = useCallback(async (body: string, file?: ChatAttachment) => {
    const r = await sendChat(conv.current, body, file);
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
          {perm === "default" && (
            <button type="button" onClick={() => void ask()} className="border-b border-mist bg-majorelle-soft/50 px-4 py-2 text-start text-xs font-semibold text-majorelle hover:bg-majorelle-soft">
              {t("enablePush")}
            </button>
          )}
          <ChatThread className="flex-1" load={load} send={send} clear={async () => (await clearChat(conv.current)).ok} emptyLabel={t("clientEmpty")} />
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
