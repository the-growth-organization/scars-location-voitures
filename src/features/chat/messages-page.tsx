import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { openClientChat, openStaffChat } from "@/server/actions/chat";
import { StaffInbox } from "./staff-inbox";

/** Messagerie de l'équipe. ?to=<compte> ouvre une conversation privée, ?client=<id> celle d'un client. */
export async function MessagesPage({ base, locale, sp }: { base: "/admin" | "/manager"; locale: string; sp: Record<string, string | string[] | undefined> }) {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const to = one("to");
  const client = one("client");
  if (to || client) {
    const r = to ? await openStaffChat(to) : await openClientChat(client!);
    if (r.ok) redirect(`/${locale}${base}/messages?c=${r.data!.id}`);
  }
  const t = await getTranslations("Chat");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <StaffInbox base={base} initial={one("c") ?? null} />
    </>
  );
}
