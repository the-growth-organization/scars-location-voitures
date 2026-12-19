import { desc, eq, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { cars, clientProfiles, payments, reservations, users } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { PaymentsHistory } from "@/features/payments/payments-history";

/** Paiement → Historique des paiements : tous les paiements, totaux encaissés, filtres et export. */
export default async function PaymentsHistoryPage({ params }: PageProps<"/[locale]/admin/payments/history">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/payments/history");
  const t = await getTranslations("Payment");
  const rows = await db
    .select({
      id: payments.id,
      reference: payments.reference,
      at: sql<string>`coalesce(${payments.paidAt}, ${payments.createdAt})`,
      amount: payments.amountMad,
      method: payments.method,
      status: payments.status,
      currency: payments.currency,
      charged: payments.chargedAmount,
      reservationId: reservations.id,
      reservationRef: reservations.reference,
      car: sql<string>`${cars.brand} || ' ' || ${cars.model}`,
      plate: cars.plateNumber,
      client: sql<string>`coalesce(${clientProfiles.firstName} || ' ' || ${clientProfiles.lastName}, ${users.name}, '—')`,
      email: users.email,
    })
    .from(payments)
    .leftJoin(reservations, eq(reservations.id, payments.reservationId))
    .leftJoin(cars, eq(cars.id, reservations.carId))
    .leftJoin(users, eq(users.id, reservations.clientId))
    .leftJoin(clientProfiles, eq(clientProfiles.userId, reservations.clientId))
    .orderBy(desc(sql`coalesce(${payments.paidAt}, ${payments.createdAt})`))
    .limit(5000);
  return (
    <>
      <PageHeader title={t("historyTitle")} subtitle={t("historySubtitle")} />
      <PaymentsHistory rows={rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() }))} />
    </>
  );
}
