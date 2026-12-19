import { getTranslations, setRequestLocale } from "next-intl/server";
import { WhatsAppFloat } from "@/components/whatsapp-float";
import { siteWhatsApp } from "@/server/whatsapp";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { TopBar } from "@/components/layout/top-bar";
import { PasswordGate } from "@/components/password-gate";
import { auth } from "@/auth";
import { needsPassword } from "@/server/queries/password-gate";
import { ClientChatWidget } from "@/features/chat/client-chat-widget";

export default async function SiteLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  // Client connecté sans mot de passe (compte créé en réservant) : écran obligatoire pour en choisir un.
  const session = await auth();
  const gate = session?.user?.role === "client" ? await needsPassword(session.user.id).catch(() => null) : null;
  const [wa, tw] = await Promise.all([siteWhatsApp().catch(() => ""), getTranslations("WhatsApp")]);
  return (
    <>
      <TopBar />
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
      {wa && <WhatsAppFloat number={wa} label={tw("floatLabel")} template={tw("pageMessage")} />}
      {gate?.need && <PasswordGate name={gate.name ?? ""} />}
      {/* Discussion avec l'agence, pour le client connecté. */}
      {session?.user?.role === "client" && !gate?.need && <ClientChatWidget />}
    </>
  );
}
