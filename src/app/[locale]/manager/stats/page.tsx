import { redirect } from "@/i18n/navigation";

/** Les statistiques sont désormais sur le tableau de bord : l'ancienne adresse y renvoie. */
export default async function Page({ params }: PageProps<"/[locale]/manager/stats">) {
  const { locale } = await params;
  redirect({ href: "/manager", locale });
}
