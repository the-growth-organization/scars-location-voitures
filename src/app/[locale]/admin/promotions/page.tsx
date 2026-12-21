import { asc, desc, isNull, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { cars, promotions } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { listClientGroups } from "@/server/queries/client-groups";
import { PromotionsManager } from "@/features/promotions/promotions-manager";

/** Administration → Promotions : codes promo et promotions automatiques (tous, voiture, groupe, client). */
export default async function PromotionsPage({ params }: PageProps<"/[locale]/admin/promotions">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/promotions");
  const [t, rows, carRows, groups] = await Promise.all([
    getTranslations("Promotions"),
    // Colonnes écrites avec leur table : dans une sous-requête, Drizzle les abrégerait en "id", qui désignerait alors r.id.
    db
      .select({
        p: promotions,
        uses: sql<number>`(SELECT count(*)::int FROM reservations r WHERE r.promotion_id = promotions.id AND r.status NOT IN ('cancelled','rejected'))`,
        carLabel: sql<string | null>`(SELECT c.brand || ' ' || c.model || ' · ' || c.plate_number FROM cars c WHERE c.id = promotions.car_id)`,
        groupLabel: sql<string | null>`(SELECT g.name FROM client_groups g WHERE g.id = promotions.group_id)`,
        clientLabel: sql<string | null>`(SELECT coalesce(cp.first_name || ' ' || cp.last_name, u.name, u.email) FROM users u LEFT JOIN client_profiles cp ON cp.user_id = u.id WHERE u.id = promotions.client_id)`,
      })
      .from(promotions)
      .where(isNull(promotions.deletedAt))
      .orderBy(desc(promotions.createdAt)),
    db.select({ id: cars.id, brand: cars.brand, model: cars.model, plate: cars.plateNumber }).from(cars).where(isNull(cars.deletedAt)).orderBy(asc(cars.brand), asc(cars.model)),
    listClientGroups(),
  ]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <PromotionsManager
        rows={rows.map(({ p, uses, carLabel, groupLabel, clientLabel }) => ({
          id: String(p.id),
          code: p.code,
          label: p.label,
          kind: p.kind,
          value: p.value,
          minDays: p.minDays,
          startsOn: p.startsOn,
          endsOn: p.endsOn,
          isActive: p.isActive,
          restricted: p.restricted,
          target: p.target,
          carId: p.carId,
          groupId: p.groupId,
          clientId: p.clientId,
          showOnHome: p.showOnHome,
          uses,
          targetName: carLabel ?? groupLabel ?? clientLabel,
        }))}
        cars={carRows.map((c) => ({ id: c.id, label: `${c.brand} ${c.model} · ${c.plate}` }))}
        groups={groups.map((g) => ({ id: g.id, name: g.name }))}
      />
    </>
  );
}
