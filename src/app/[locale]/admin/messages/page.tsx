import { setRequestLocale } from "next-intl/server";
import { MessagesPage } from "@/features/chat/messages-page";
import { requireRole } from "@/server/guards";

export default async function Page({ params, searchParams }: PageProps<"/[locale]/admin/messages">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireRole(["admin"], "/admin/messages");
  return <MessagesPage base="/admin" meId={me.id} locale={locale} sp={await searchParams} />;
}
