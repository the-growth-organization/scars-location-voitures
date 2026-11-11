"use client";

import { ChevronDown, ChevronUp, Maximize2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { chatThread, clearChat, openClientChat, openStaffChat, sendChat, type ChatAttachment } from "@/server/actions/chat";
import { ChatThread } from "./chat-thread";

/**
 * Fenêtres de discussion en bas à droite (comme LinkedIn) : un clic sur une personne ouvre sa conversation
 * dans une petite fenêtre, sans quitter la page. Trois fenêtres au plus ; chacune se réduit ou se ferme.
 */
export type DockTarget = { kind: "staff"; userId: string; title: string } | { kind: "client"; clientId: string; title: string } | { kind: "conv"; id: string; title: string };
type DockWindow = { conv: string; title: string; min: boolean };

const DockContext = createContext<{ open: (t: DockTarget) => void } | null>(null);
export const useChatDock = () => useContext(DockContext);

export function ChatDockProvider({ base, children }: { base: string; children: ReactNode }) {
  const t = useTranslations("Chat");
  const te = useTranslations("Errors");
  const [wins, setWins] = useState<DockWindow[]>([]);

  const open = useCallback(
    async (target: DockTarget) => {
      let conv: string;
      if (target.kind === "conv") conv = target.id;
      else {
        const r = target.kind === "staff" ? await openStaffChat(target.userId) : await openClientChat(target.clientId);
        if (!r.ok) return void toast.error(te.has(r.error as "unknown") ? te(r.error as "unknown") : t("loadFailed"));
        conv = r.data!.id;
      }
      const id = conv;
      setWins((w) => {
        const rest = w.filter((x) => x.conv !== id);
        // La plus récente à droite ; trois fenêtres au plus.
        return [...rest, { conv: id, title: target.title, min: false }].slice(-3);
      });
    },
    [t, te],
  );
  const value = useMemo(() => ({ open: (x: DockTarget) => void open(x) }), [open]);

  return (
    <DockContext.Provider value={value}>
      {children}
      {wins.length > 0 && (
        <div className="no-print pointer-events-none fixed end-4 bottom-0 z-40 flex items-end gap-3">
          {wins.map((w) => (
            <DockWindowView
              key={w.conv}
              win={w}
              base={base}
              onToggle={() => setWins((all) => all.map((x) => (x.conv === w.conv ? { ...x, min: !x.min } : x)))}
              onClose={() => setWins((all) => all.filter((x) => x.conv !== w.conv))}
            />
          ))}
        </div>
      )}
    </DockContext.Provider>
  );
}

function DockWindowView({ win, base, onToggle, onClose }: { win: DockWindow; base: string; onToggle: () => void; onClose: () => void }) {
  const t = useTranslations("Chat");
  const load = useCallback(async (afterId: number) => {
    const r = await chatThread(win.conv, afterId);
    return r.ok ? r.data!.messages : null;
  }, [win.conv]);
  const send = useCallback(async (body: string, file?: ChatAttachment) => (await sendChat(win.conv, body, file)).ok, [win.conv]);
  const clear = useCallback(async () => (await clearChat(win.conv)).ok, [win.conv]);
  return (
    <section
      aria-label={win.title}
      className={cn("pointer-events-auto flex w-[min(92vw,330px)] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-mist bg-paper shadow-[0_-10px_40px_-15px_rgba(20,26,46,.45)]", win.min ? "h-12" : "h-[min(70dvh,460px)]")}
    >
      <header className="flex h-12 shrink-0 items-center gap-1 bg-majorelle ps-4 pe-1.5 text-white dark:text-[#0f1322]">
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 truncate text-start text-sm font-bold">{win.title}</button>
        <Link href={`${base}/messages?c=${win.conv}`} title={t("openFull")} aria-label={t("openFull")} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
          <Maximize2 className="size-4" />
        </Link>
        <button type="button" onClick={onToggle} title={t(win.min ? "expand" : "minimize")} aria-label={t(win.min ? "expand" : "minimize")} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
          {win.min ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
        <button type="button" onClick={onClose} title={t("close")} aria-label={t("close")} className="grid size-8 place-items-center rounded-full hover:bg-white/15">
          <X className="size-4" />
        </button>
      </header>
      {!win.min && <ChatThread className="min-h-0 flex-1" load={load} send={send} clear={clear} emptyLabel={t("threadEmpty")} />}
    </section>
  );
}
