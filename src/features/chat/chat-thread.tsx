"use client";

import { Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn, formatDateTime } from "@/lib/utils";
import type { ChatMessage } from "@/server/actions/chat";

/**
 * Fil de messages (client ou équipe) : charge les nouveaux messages toutes les quelques secondes,
 * défile en bas, envoie avec Entrée (Maj+Entrée pour un retour à la ligne).
 */
export function ChatThread({
  load,
  send,
  everyMs = 4000,
  emptyLabel,
  className,
  onSent,
}: {
  /** Messages après afterId */
  load: (afterId: number) => Promise<ChatMessage[] | null>;
  send: (body: string) => Promise<boolean>;
  everyMs?: number;
  emptyLabel: string;
  className?: string;
  onSent?: () => void;
}) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const list = await load(lastId.current);
    if (!list?.length) return;
    lastId.current = list[list.length - 1].id;
    setMessages((m) => [...m, ...list.filter((x) => !m.some((y) => y.id === x.id))]);
  }, [load]);

  // Le composant est remonté (key) à chaque changement de conversation : pas de remise à zéro ici.
  useEffect(() => {
    void refresh();
    const id = setInterval(() => document.visibilityState === "visible" && void refresh(), everyMs);
    return () => clearInterval(id);
  }, [refresh, everyMs]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [messages.length]);

  const submit = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      if (await send(body)) {
        setText("");
        onSent?.();
        await refresh();
      } else toast.error(t("sendFailed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div ref={box} className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-3">{emptyLabel}</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-2xl px-3.5 py-2 text-sm", m.mine ? "rounded-ee-md bg-majorelle text-white dark:text-[#0f1322]" : "rounded-es-md bg-mist text-ink")}>
                {!m.mine && <p className="mb-0.5 text-[11px] font-semibold opacity-80">{m.sender}</p>}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={cn("mt-1 text-[10px]", m.mine ? "text-white/75 dark:text-[#0f1322]/70" : "text-ink-3")}>{formatDateTime(m.at, locale)}</p>
              </div>
            </div>
          ))
        )}
      </div>
      <form
        className="flex items-end gap-2 border-t border-mist p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={1}
          maxLength={4000}
          aria-label={t("placeholder")}
          placeholder={t("placeholder")}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-mist-2 bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-majorelle"
        />
        <button type="submit" disabled={!text.trim() || sending} aria-label={t("send")} title={t("send")} className="grid size-10 shrink-0 place-items-center rounded-xl bg-majorelle text-white disabled:opacity-50 dark:text-[#0f1322]">
          <Send className="size-4" />
        </button>
      </form>
    </div>
  );
}
