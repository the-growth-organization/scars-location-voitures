import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { and, asc, eq } from "drizzle-orm";
import { auth, socialProviders } from "@/auth";
import { db } from "@/db";
import { clientProfiles, extras, users } from "@/db/schema";
import { CarArt } from "@/components/car-art";
import { RichText } from "@/components/rich-text";
import { getBookedRanges, getPublicCar, listAgencies } from "@/server/queries/cars";
import { assignedPromotions, promotionLabel } from "@/server/promotions";
import { getBookingSettings, getPricingConfig } from "@/server/app-settings";
import { cityRows } from "@/server/cities";
import { carCover, offerCover, offerName, offerPerDay, pricingGroupOf, TIER_DAYS } from "@/lib/rental-pricing";
import { getSiteSettings, pageText } from "@/server/site-settings";
import { defaultPageText } from "@/lib/site-page-defaults";
import { BookingForm } from "./booking-form";
import { extraName } from "@/lib/pricing";
import { todayISO } from "@/lib/utils";
import { PROMO_COOKIE } from "@/lib/promo-cookie";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const isDate = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
const isTime = (v?: string) => Boolean(v && /^\d{2}:\d{2}$/.test(v));

/**
 * Réserver une voiture : détails, lieu et dates, chauffeur, suppléments, caution et total, conditions de location ;
 * l'identification (réseaux sociaux, email et mot de passe, ou nouvelle fiche) n'est demandée qu'au clic sur Réserver.
 */
export default async function BookPage({ params, searchParams }: PageProps<"/[locale]/book/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const car = await getPublicCar(id, locale);
  if (!car) notFound();
  const session = await auth();
  const [t, tx, e] = await Promise.all([getTranslations("Booking"), getTranslations("Extras"), getTranslations("Enums")]);

  const startRaw = one(sp.start);
  const start = isDate(startRaw) && startRaw! >= todayISO() ? startRaw! : todayISO(1);
  const endRaw = one(sp.end);
  const end = isDate(endRaw) && endRaw! > start ? endRaw! : todayISO(4);

  // L'équipe (administrateur, gestionnaires) ne réserve pas avec son compte depuis le site public.
  if (session?.user && session.user.role !== "client") {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-20 text-center">
        <CarArt category={car.category} color={car.colorHex} className="w-72" />
        <h1 className="display-md mt-6 text-3xl text-ink">{t("title", { car: `${car.brand} ${car.model}` })}</h1>
        <p className="mt-4 text-ink-2">{t("staffCannotBook")}</p>
      </div>
    );
  }

  const client = session?.user?.role === "client" ? session.user : null;
  const [agencyRows, extraRows, booked, profile, promos, booking, site, pricing, cityList] = await Promise.all([
    listAgencies(),
    db.select().from(extras).where(and(eq(extras.isActive, true), eq(extras.staffOnly, false))).orderBy(asc(extras.sortOrder), asc(extras.id)),
    getBookedRanges(car.id),
    client
      ? db
          .select({
            civility: clientProfiles.civility,
            first: clientProfiles.firstName,
            last: clientProfiles.lastName,
            city: clientProfiles.city,
            whatsapp: clientProfiles.whatsapp,
            idCard: clientProfiles.idCardNumber,
            license: clientProfiles.licenseNumber,
            idCardIssuedOn: clientProfiles.idCardIssuedOn,
            licenseIssuedOn: clientProfiles.licenseIssuedOn,
            phone: users.phone,
            name: users.name,
          })
          .from(users)
          .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
          .where(eq(users.id, client.id))
          .limit(1)
          .then((r) => r[0])
      : null,
    client ? assignedPromotions(client.id) : [],
    getBookingSettings(),
    getSiteSettings(),
    getPricingConfig(),
    cityRows(),
  ]);
  const cover = carCover(car, pricing.protection);
  const group = pricingGroupOf(car);
  const [first, ...rest] = (profile?.name ?? client?.name ?? "").split(" ");
  // Code reçu par email (campagne) : appliqué automatiquement.
  const cookieCode = (await cookies()).get(PROMO_COOKIE)?.value;
  const suggestedPromo = one(sp.promo) ?? promos[0]?.code ?? cookieCode;
  const agencyParam = Number(one(sp.agency));
  // Lieu de départ par défaut : l'agence de la voiture.
  const pickup = agencyRows.some((a) => a.id === car.agencyId) ? car.agencyId : (agencyRows.find((a) => a.id === agencyParam)?.id ?? car.agencyId);
  const chosenExtras = (one(sp.extras) ?? "").split(",").map(Number).filter((n) => extraRows.some((x) => x.id === n));
  const terms = pageText(site, "terms", locale) ?? defaultPageText("terms", locale);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="display-md text-3xl text-ink sm:text-4xl">{t("title", { car: `${car.brand} ${car.model}` })}</h1>
      <BookingForm
        car={{
          id: car.id,
          name: `${car.brand} ${car.model}`,
          year: car.year,
          category: car.category,
          categoryLabel: e(`category.${car.category}`),
          specs: [
            t("specSeats", { count: car.seats }),
            t("specDoors", { count: car.doors }),
            e(`transmission.${car.transmission}`),
            e(`fuel.${car.fuel}`),
            t("specBags", { count: car.luggage }),
            ...(car.airConditioning ? [t("specAc")] : []),
          ],
          colorHex: car.colorHex,
          dailyPrice: car.dailyPrice,
          promoPercent: car.promoPercent,
          promoStartsOn: car.promoStartsOn,
          promoEndsOn: car.promoEndsOn,
          deposit: cover.deposit,
          franchise: cover.franchise,
          images: car.images.map((i) => i.url),
          description: car.description,
        }}
        agencies={agencyRows.map((a) => ({ id: a.id, label: `${a.city} · ${a.name}`, address: a.address, city: a.city }))}
        pricing={{
          tiers: pricing.tiers.enabled ? TIER_DAYS.map((d, i) => ({ days: d, percent: pricing.tiers.groups[group][i] ?? 0 })) : [],
          offers: pricing.protection.offers
            .filter((o) => o.active)
            .map((o) => ({ code: o.code, name: offerName(o, locale), perDay: offerPerDay(o, car.dailyPrice), minAge: o.minAge, ...offerCover(o, cover) })),
          maxBilledDays: pricing.protection.maxBilledDays,
          youngFee: pricing.protection.youngFee,
          youngMinDeposit: pricing.protection.youngMinDeposit,
          youngYears: pricing.protection.youngYears,
          returnFee: pricing.returnFee,
          cityGeo: Object.fromEntries(cityList.filter((c) => c.lat != null && c.lng != null).map((c) => [c.name, { lat: c.lat!, lng: c.lng! }])),
        }}
        extras={extraRows.map((x) => ({ id: x.id, name: extraName(x, tx, locale), price: x.pricePerDay, pricing: x.pricing }))}
        driverPricePerDay={booking.driverPricePerDay}
        idsRequired={booking.idsAtBooking}
        booked={booked}
        initial={{
          startDate: start,
          endDate: end,
          pickupTime: isTime(one(sp.startTime)) ? one(sp.startTime)! : "",
          returnTime: isTime(one(sp.endTime)) ? one(sp.endTime)! : "",
          pickupAgencyId: pickup,
          returnAgencyId: pickup,
          // Ville de livraison choisie dans la recherche (toutes les villes du Maroc).
          pickupPlace: (one(sp.place) ?? "").slice(0, 80),
          returnPlace: (one(sp.returnPlace) ?? "").slice(0, 80),
          extras: chosenExtras,
          withDriver: one(sp.driver) === "1",
          acceptTerms: one(sp.terms) === "1",
        }}
        profile={
          client
            ? {
                civility: profile?.civility ?? "",
                firstName: profile?.first ?? first ?? "",
                lastName: profile?.last ?? rest.join(" "),
                city: profile?.city ?? "",
                phone: profile?.phone ?? "",
                whatsapp: profile?.whatsapp ?? "",
                idCardNumber: profile?.idCard ?? "",
                licenseNumber: profile?.license ?? "",
                idCardIssuedOn: profile?.idCardIssuedOn ?? "",
                licenseIssuedOn: profile?.licenseIssuedOn ?? "",
              }
            : null
        }
        suggestedPromo={suggestedPromo}
        assignedPromos={promos.map((x) => ({ code: x.code, name: x.label, label: promotionLabel(x) }))}
        socialEnabled={socialProviders}
        terms={<RichText text={terms} />}
        locale={locale}
      />
    </div>
  );
}
