"use client";

import { Download, Eraser, Loader2, Paperclip, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn, formatDateTime } from "@/lib/utils";
import { ACCEPT_DOCS, uploadFile } from "@/lib/upload-client";
import type { ChatAttachment, ChatMessage } from "@/server/actions/chat";

function size(n: number | null) {
  if (!n) return "";
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`;
}

/**
 * Fil de messages (client ou équipe) : charge les nouveaux messages toutes les quelques secondes,
 * défile en bas, envoie avec Entrée (Maj+Entrée pour un retour à la ligne).
 */
export function ChatThread({
  load,
  send,
  clear,
  everyMs = 4000,
  emptyLabel,
  className,
  onSent,
}: {
  /** Messages après afterId */
  load: (afterId: number) => Promise<ChatMessage[] | null>;
  send: (body: string, file?: ChatAttachment) => Promise<boolean>;
  /** Efface l'historique (pour soi) ; absent : pas de bouton */
  clear?: () => Promise<boolean>;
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
  const [confirmClear, setConfirmClear] = useState(false);
  const te = useTranslations("Errors");
  const fileInput = useRef<HTMLInputElement>(null);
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

  // Document joint : envoyé en privé, puis le message porte un lien de téléchargement.
  const attach = async (file: File) => {
    if (sending) return;
    setSending(true);
    try {
      const up = await uploadFile(file, "document");
      if (await send(text.trim(), { publicId: up.publicId, name: file.name, resourceType: up.resourceType === "raw" ? "raw" : "image" })) {
        setText("");
        onSent?.();
        await refresh();
      } else toast.error(t("sendFailed"));
    } catch (err) {
      const code = (err as Error).message;
      toast.error(te.has(code as "unknown") ? te(code as "unknown") : t("sendFailed"));
    } finally {
      setSending(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const doClear = async () => {
    setConfirmClear(false);
    if (clear && (await clear())) {
      setMessages([]);
      toast.success(t("cleared"));
    } else toast.error(t("sendFailed"));
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {clear && messages.length > 0 && (
        <div className="flex items-center justify-end gap-2 border-b border-mist px-3 py-1.5 text-xs">
          {confirmClear ? (
            <>
              <span className="text-ink-3">{t("clearConfirm")}</span>
              <button type="button" onClick={() => void doClear()} className="rounded-lg bg-danger px-2 py-1 font-semibold text-white">{t("clearYes")}</button>
              <button type="button" onClick={() => setConfirmClear(false)} className="rounded-lg px-2 py-1 font-semibold text-ink-3 hover:bg-mist">{t("clearNo")}</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-ink-3 hover:bg-mist hover:text-ink">
              <Eraser className="size-3.5" />
              {t("clear")}
            </button>
          )}
        </div>
      )}
      <div ref={box} className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-3">{emptyLabel}</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] rounded-2xl px-3.5 py-2 text-sm", m.mine ? "rounded-ee-md bg-majorelle text-white dark:text-[#0f1322]" : "rounded-es-md bg-mist text-ink")}>
                {!m.mine && <p className="mb-0.5 text-[11px] font-semibold opacity-80">{m.sender}</p>}
                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                {m.file && (
                  <a
                    href={m.file.url}
                    download={m.file.name}
                    className={cn("mt-1 flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold underline-offset-2 hover:underline", m.mine ? "bg-white/15" : "bg-paper")}
                    title={t("download")}
                  >
                    <Download className="size-4 shrink-0" />
                    <span className="min-w-0 truncate">{m.file.name}</span>
                    {m.file.size ? <span className="shrink-0 font-normal opacity-75">{size(m.file.size)}</span> : null}
                  </a>
                )}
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
        <input ref={fileInput} type="file" accept={ACCEPT_DOCS} className="hidden" onChange={(e) => e.target.files?.[0] && void attach(e.target.files[0])} />
        <button type="button" disabled={sending} onClick={() => fileInput.current?.click()} aria-label={t("attach")} title={t("attachHint")} className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-mist hover:text-ink disabled:opacity-50">
          {sending ? <Loader2 className="size-4 animate-spin" /> : <Paperclip className="size-4" />}
        </button>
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
