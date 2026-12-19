import { asc, desc, isNull, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { cars, clientGroups, promotions } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { PromotionsManager } from "@/features/promotions/promotions-manager";

/** Administration → Promotions : codes promo et promotions automatiques (tous, voiture, groupe, client). */
export default async function PromotionsPage({ params }: PageProps<"/[locale]/admin/promotions">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/promotions");
  const [t, rows, carRows, groups] = await Promise.all([
    getTranslations("Promotions"),
    db
      .select({
        p: promotions,
        uses: sql<number>`(SELECT count(*)::int FROM reservations r WHERE r.promotion_id = ${promotions.id} AND r.status NOT IN ('cancelled','rejected'))`,
        carLabel: sql<string | null>`(SELECT c.brand || ' ' || c.model || ' · ' || c.plate_number FROM cars c WHERE c.id = ${promotions.carId})`,
        clientLabel: sql<string | null>`(SELECT coalesce(cp.first_name || ' ' || cp.last_name, u.name, u.email) FROM users u LEFT JOIN client_profiles cp ON cp.user_id = u.id WHERE u.id = ${promotions.clientId})`,
      })
      .from(promotions)
      .where(isNull(promotions.deletedAt))
      .orderBy(desc(promotions.createdAt)),
    db.select({ id: cars.id, brand: cars.brand, model: cars.model, plate: cars.plateNumber }).from(cars).where(isNull(cars.deletedAt)).orderBy(asc(cars.brand), asc(cars.model)),
    db.select({ id: clientGroups.id, name: clientGroups.name }).from(clientGroups).where(isNull(clientGroups.deletedAt)).orderBy(asc(clientGroups.name)),
  ]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <PromotionsManager
        locale={locale}
        rows={rows.map(({ p, uses, carLabel, clientLabel }) => ({ ...p, uses, carLabel, clientLabel }))}
        cars={carRows.map((c) => ({ id: c.id, label: `${c.brand} ${c.model} · ${c.plate}` }))}
        groups={groups}
      />
    </>
  );
}
