import { and, eq, isNull } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/ui/misc";
import { db } from "@/db";
import { agencies } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { cityRows } from "@/server/cities";
import { CitiesManager } from "@/features/cities/cities-manager";

/** Parc → Villes : « Nos villes » et leur ordre, coordonnées (frais de retour), aéroports et agences aéroport. */
export default async function CitiesPage({ params }: PageProps<"/[locale]/admin/cities">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole(["admin"], "/admin/cities");
  const [t, rows, ag] = await Promise.all([
    getTranslations("Cities"),
    cityRows(),
    db.select({ city: agencies.city, isAirport: agencies.isAirport }).from(agencies).where(and(eq(agencies.isActive, true), isNull(agencies.deletedAt))),
  ]);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <CitiesManager
        rows={rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, featured: c.featured, lat: c.lat, lng: c.lng, airportCode: c.airportCode ?? "" }))}
        agencyCities={[...new Set(ag.map((a) => a.city))]}
        airportCities={[...new Set(ag.filter((a) => a.isAirport).map((a) => a.city))]}
      />
    </>
  );
}
