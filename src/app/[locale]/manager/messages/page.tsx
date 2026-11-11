import { setRequestLocale } from "next-intl/server";
import { MessagesPage } from "@/features/chat/messages-page";
import { requireRole } from "@/server/guards";

export default async function Page({ params, searchParams }: PageProps<"/[locale]/manager/messages">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireRole(["manager"], "/manager/messages");
  return <MessagesPage base="/manager" meId={me.id} locale={locale} sp={await searchParams} />;
}
