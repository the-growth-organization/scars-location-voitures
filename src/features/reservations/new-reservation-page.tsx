import { and, asc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { extras } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/ui/misc";
import { listAgencies } from "@/server/queries/cars";
import { inScope, listFleet } from "@/server/queries/fleet";
import { currentAgencyScope } from "@/server/agency-scope";
import { extraName } from "@/lib/pricing";
import { StaffBookingForm } from "./staff-booking-form";

/** Nouvelle réservation créée par l'administrateur ou un gestionnaire pour un client. */
export async function NewReservationPage({ base, locale }: { base: "/admin" | "/manager"; locale: string }) {
  const [t, tx, fleet, scope, agencyRows, extraRows] = await Promise.all([
    getTranslations("StaffBooking"),
    getTranslations("Extras"),
    listFleet(),
    currentAgencyScope(),
    listAgencies(),
    db.select().from(extras).where(and(eq(extras.isActive, true), eq(extras.staffOnly, false))).orderBy(asc(extras.sortOrder)),
  ]);
  const cars = fleet
    .filter((c) => c.status === "active" && inScope(c, scope))
    .map((c) => ({ id: c.id, label: `${c.brand} ${c.model} · ${c.plateNumber}`, agencyId: c.agencyId, city: c.city, dailyPrice: Number(c.dailyPrice) }));
  return (
    <>
      <Link href={`${base}/reservations`} className="text-sm font-medium text-ink-3 hover:text-ink">← {t("back")}</Link>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <StaffBookingForm
        base={base}
        cars={cars}
        agencies={agencyRows.map((a) => ({ id: a.id, label: `${a.city}, ${a.name}` }))}
        extras={extraRows.map((x) => ({ id: x.id, name: extraName(x, tx, locale), price: Number(x.pricePerDay), pricing: x.pricing }))}
      />
    </>
  );
}
