import { redirect } from "@/i18n/navigation";

/** Les statistiques des gestionnaires sont sur le tableau de bord : l'ancienne adresse y renvoie. */
export default async function Page({ params }: PageProps<"/[locale]/admin/managers/stats">) {
  const { locale } = await params;
  redirect({ href: "/admin", locale });
}
