import { setRequestLocale } from "next-intl/server";
import { NewReservationPage } from "@/features/reservations/new-reservation-page";
import { requireRole } from "@/server/guards";

export default async function Page({ params }: PageProps<"/[locale]/manager/reservations/new">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["manager"], "/manager/reservations/new");
  return <NewReservationPage base="/manager" locale={locale} />;
}
