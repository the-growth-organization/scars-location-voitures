"use client";

import { SquarePen } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ChatPicker } from "./chat-picker";

/** « Nouveau message » : choisir un gestionnaire ou un client (connecté ou non) et lui écrire. */
export function NewMessageButton({ base, meId }: { base: string; meId: string }) {
  const t = useTranslations("Chat");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <SquarePen />
        {t("newMessage")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t("newMessage")} description={t("newMessageHint")} closeLabel={t("close")}>
          <div className="-mx-2 h-[min(60vh,460px)] overflow-hidden rounded-xl border border-mist">
            {open && <ChatPicker base={base} meId={meId} onPicked={() => setOpen(false)} className="h-full" />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
