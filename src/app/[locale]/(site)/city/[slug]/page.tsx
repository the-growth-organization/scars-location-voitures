import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin, Plane } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CarCard } from "@/components/car-card";
import { HeroSearch } from "@/components/hero-search";
import { JsonLd } from "@/components/json-ld";
import { routing } from "@/i18n/routing";
import { citySlug } from "@/lib/morocco-geo";
import { cityFromSlug, cityGeo, ourCities } from "@/server/cities";
import { listPublicCars } from "@/server/queries/cars";
import { publicSite } from "@/server/public-site";
import { SITE_URL } from "@/server/seo";

const norm = (s: string) => s.trim().toLowerCase();

export async function generateMetadata({ params }: PageProps<"/[locale]/city/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const city = await cityFromSlug(slug);
  if (!city) return {};
  const t = await getTranslations({ locale, namespace: "CityPage" });
  return {
    title: t("metaTitle", { city }),
    description: t("metaDescription", { city }),
    alternates: { canonical: `/${locale}/city/${slug}`, languages: Object.fromEntries(routing.locales.map((l) => [l, `/${l}/city/${slug}`])) },
  };
}

/**
 * Page SEO d'une ville : tout le parc y est proposé. Les voitures garées dans la ville affichent leur agence et passent
 * en premier ; les autres sont « Livrées à {ville} ».
 */
export default async function CityPage({ params }: PageProps<"/[locale]/city/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const city = await cityFromSlug(slug);
  if (!city) notFound();
  if (citySlug(city) !== slug) notFound();
  const [t, { agencies }, cars, cities, geo] = await Promise.all([
    getTranslations("CityPage"),
    publicSite(),
    listPublicCars({ sort: "price_asc", limit: 300 }),
    ourCities(),
    cityGeo(city),
  ]);
  const here = agencies.filter((a) => norm(a.city) === norm(city));
  const local = cars.filter((c) => norm(c.city) === norm(city));
  const others = cars.filter((c) => norm(c.city) !== norm(city));
  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AutoRental",
          name: `Dizy Cars ${city}`,
          url: `${SITE_URL}/${locale}/city/${slug}`,
          areaServed: city,
          ...(geo ? { geo: { "@type": "GeoCoordinates", latitude: geo.lat, longitude: geo.lng } } : {}),
        }}
      />
      <h1 className="display-md text-4xl text-ink sm:text-5xl">{t("title", { city })}</h1>
      <p className="mt-3 max-w-2xl text-ink-3">{here.length ? t("subtitleAgencies", { city, count: here.length }) : t("subtitleDelivery", { city })}</p>
      {here.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2 text-sm">
          {here.map((a) => (
            <li key={a.id} className="inline-flex items-center gap-1.5 rounded-full bg-chalk px-3 py-1.5 text-ink-2">
              {a.isAirport ? <Plane className="size-4 text-majorelle" /> : <MapPin className="size-4 text-majorelle" />}
              {a.name} · {a.address}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-8">
        <HeroSearch
          agencies={agencies.map((a) => ({ id: a.id, city: a.city, name: a.name, address: a.address, isAirport: a.isAirport }))}
          ourCities={cities}
          locale={locale}
          initial={here[0] ? { agency: here[0].id } : { city }}
        />
      </div>
      <section className="mt-12" aria-label={t("fleetTitle", { city })}>
        <h2 className="text-2xl font-bold text-ink">{t("fleetTitle", { city })}</h2>
        <p className="mt-1 text-sm text-ink-3">{t("fleetCount", { count: cars.length })}</p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {local.map((car) => <CarCard key={car.id} car={car} locale={locale} />)}
          {others.map((car) => <CarCard key={car.id} car={car} locale={locale} deliveredTo={city} query={`place=${encodeURIComponent(city)}`} />)}
        </div>
      </section>
    </div>
  );
}
