"use client";

import { MessagesSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { chatThread, clearChat, myClientChat, openClientChat, openStaffChat, sendChat, type ChatAttachment } from "@/server/actions/chat";
import { ChatThread } from "./chat-thread";

/**
 * Onglet « Discussion » d'une fiche : la conversation avec ce gestionnaire, avec ce client,
 * ou (espace client) avec l'agence. L'historique est gardé ; chacun peut effacer le sien.
 */
export function ChatPanel({ target, title }: { target: { kind: "staff"; userId: string } | { kind: "client"; clientId: string } | { kind: "me" }; title?: string }) {
  const t = useTranslations("Chat");
  const [conv, setConv] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const convRef = useRef<string | null>(null);
  const targetKey = target.kind === "staff" ? target.userId : target.kind === "client" ? target.clientId : "me";

  useEffect(() => {
    if (target.kind === "me") return;
    const open = target.kind === "staff" ? openStaffChat(target.userId) : openClientChat(target.clientId);
    open.then((r) => {
      if (r.ok) {
        convRef.current = r.data!.id;
        setConv(r.data!.id);
      } else setError(r.error);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  const load = useCallback(async (afterId: number) => {
    if (target.kind === "me") {
      const r = await myClientChat(afterId);
      if (!r.ok) return null;
      convRef.current = r.data!.id;
      return r.data!.messages;
    }
    if (!convRef.current) return [];
    const r = await chatThread(convRef.current, afterId);
    return r.ok ? r.data!.messages : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, conv]);
  const send = useCallback(async (body: string, file?: ChatAttachment) => {
    const r = await sendChat(convRef.current, body, file);
    if (r.ok) convRef.current = r.data!.id;
    return r.ok;
  }, []);
  const clear = useCallback(async () => (await clearChat(convRef.current)).ok, []);

  if (error) return <p className="rounded-2xl border border-mist bg-paper p-6 text-sm text-ink-3">{t(error === "forbidden" ? "noAccess" : "loadFailed")}</p>;
  const ready = target.kind === "me" || conv;
  return (
    <section className="flex h-[min(70dvh,640px)] min-h-[420px] flex-col overflow-hidden rounded-[22px] border border-mist bg-paper">
      <div className="flex items-center gap-2 border-b border-mist px-4 py-3">
        <MessagesSquare className="size-4 text-majorelle" />
        <p className="font-bold text-ink">{title ?? t("title")}</p>
      </div>
      {ready ? (
        <ChatThread key={conv ?? "me"} className="min-h-0 flex-1" load={load} send={send} clear={clear} emptyLabel={target.kind === "me" ? t("clientEmpty") : t("threadEmpty")} />
      ) : (
        <p className="p-6 text-center text-sm text-ink-3">{t("loading")}</p>
      )}
    </section>
  );
}
