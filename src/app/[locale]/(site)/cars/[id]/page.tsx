import { getMoney } from "@/server/currency";
import Image from "next/image";
import { WhatsAppLink } from "@/components/whatsapp-link";
import { absoluteUrl, siteWhatsApp } from "@/server/whatsapp";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL, shareImage } from "@/server/seo";
import { JsonLd } from "@/components/json-ld";
import { CalendarCheck2, CalendarX2, DoorOpen, Fuel, Gauge, Luggage, MapPin, Snowflake, TicketPercent, Users } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { CarArt } from "@/components/car-art";
import { getBookedRanges, getPublicCar } from "@/server/queries/cars";
import { formatDate, formatMoney, rentalDays, todayISO } from "@/lib/utils";
import { activePromoPercent, promoPrice } from "@/lib/car-promo";
import { auth } from "@/auth";
import { automaticPromotions, promotionLabel } from "@/server/promotions";
import { carCover, maxTierPercent, offerCover, offerName, offerPerDay, pricingGroupOf, tieredDailyPrice } from "@/lib/rental-pricing";
import { getPricingConfig } from "@/server/app-settings";

/** Partage d'une voiture : sa photo, marque et modèle, et « disponible, nous sommes à votre disposition ». */
export async function generateMetadata({ params }: PageProps<"/[locale]/cars/[id]">): Promise<Metadata> {
  const { locale, id } = await params;
  const car = await getPublicCar(id, locale);
  if (!car) return {};
  const t = await getTranslations({ locale, namespace: "Meta" });
  const name = `${car.brand} ${car.model}`;
  const title = t("carTitle", { car: name, year: car.year });
  const description = t("carDescription", { car: name, city: car.agency?.city ?? "", price: formatMoney(car.dailyPrice, locale) });
  const photo = car.images[0]?.url;
  const image = photo ? shareImage(photo) : "/og/dizy-cars.jpg";
  return {
    title,
    description,
    alternates: { canonical: `/${locale}/cars/${car.id}` },
    openGraph: {
      type: "website",
      siteName: "Dizy Cars",
      title: t("carShareTitle", { car: name }),
      description,
      url: `/${locale}/cars/${car.id}`,
      images: [{ url: image, width: 1200, height: 630, alt: name }],
    },
    twitter: { card: "summary_large_image", title: t("carShareTitle", { car: name }), description, images: [image] },
  };
}

export default async function CarPage({ params, searchParams }: PageProps<"/[locale]/cars/[id]">) {
  const money = await getMoney();
  const { locale, id } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const car = await getPublicCar(id, locale);
  if (!car) notFound();
  const [tb, t, e, c, tp, booked, pricing] = await Promise.all([getTranslations("Booking"), getTranslations("Cars"), getTranslations("Enums"), getTranslations("Common"), getTranslations("Pricing"), getBookedRanges(car.id), getPricingConfig()]);
  const cover = carCover(car, pricing.protection);
  const offers = pricing.protection.offers.filter((o) => o.active);
  const bestTier = maxTierPercent(pricing.tiers, pricingGroupOf(car));

  const start = typeof sp.start === "string" ? sp.start : undefined;
  const end = typeof sp.end === "string" ? sp.end : undefined;
  const hasDates = Boolean(start && end && end > start);
  const conflict = hasDates && booked.some((b) => b.start < end! && b.end > start!);
  // Promotions qui s'appliqueront d'elles-mêmes à la réservation (tous, cette voiture, ce client ou son groupe).
  const session = await auth();
  const isDay = (d?: string) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") && !Number.isNaN(Date.parse(d!));
  const autoPromos = await automaticPromotions({
    carId: car.id,
    clientId: session?.user?.role === "client" ? session.user.id : null,
    ...(hasDates && isDay(start) && isDay(end) ? { startDate: start, days: rentalDays(start!, end!) } : {}),
  });
  const promo = activePromoPercent(car, hasDates ? start! : todayISO());
  // Les choix de la recherche (agence, dates, heures) suivent jusqu'à la réservation.
  const carry = new URLSearchParams(
    Object.entries({ agency: sp.agency, start: sp.start, end: sp.end, startTime: sp.startTime, endTime: sp.endTime }).filter(([, v]) => typeof v === "string" && v) as [string, string][],
  ).toString();
  const bookHref = `/book/${car.id}${carry ? `?${carry}` : ""}`;
  const th = await getTranslations("Home");
  const [wa, tw] = await Promise.all([siteWhatsApp().catch(() => ""), getTranslations("WhatsApp")]);

  const specs = [
    { icon: Users, label: t("seatsN", { count: car.seats }) },
    { icon: DoorOpen, label: t("doorsN", { count: car.doors }) },
    { icon: Luggage, label: t("luggageN", { count: car.luggage }) },
    { icon: Gauge, label: e(`transmission.${car.transmission}`) },
    { icon: Fuel, label: e(`fuel.${car.fuel}`) },
    ...(car.airConditioning ? [{ icon: Snowflake, label: t("airConditioning") }] : []),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: `${car.brand} ${car.model} ${car.year}`,
          brand: { "@type": "Brand", name: car.brand },
          model: car.model,
          ...(car.images[0] ? { image: car.images.map((i) => i.url) } : {}),
          ...(car.description ? { description: car.description } : {}),
          offers: {
            "@type": "Offer",
            price: String(promoPrice(car.dailyPrice, promo)),
            priceCurrency: "MAD",
            availability: "https://schema.org/InStock",
            url: `${SITE_URL}/${locale}/cars/${car.id}`,
          },
        }}
      />
      <Link href="/cars" className="text-sm font-medium text-ink-3 hover:text-ink">← {t("title")}</Link>
      <div className="mt-4 grid gap-10 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <div className="relative aspect-[16/9] overflow-hidden rounded-[26px] bg-gradient-to-b from-paper to-mist/70">
            {car.images[0] ? (
              <Image src={car.images[0].url} alt={`${car.brand} ${car.model}`} fill priority sizes="(min-width:1024px) 60vw, 100vw" className="object-cover" />
            ) : (
              <CarArt category={car.category} color={car.colorHex} title={`${car.brand} ${car.model}`} className="absolute inset-x-[6%] bottom-[6%] w-[88%]" />
            )}
          </div>
          {car.images.length > 1 && (
            <div className="mt-3 grid grid-cols-4 gap-3">
              {car.images.slice(1, 5).map((img) => (
                <div key={img.id} className="relative aspect-[4/3] overflow-hidden rounded-xl">
                  <Image src={img.url} alt="" fill sizes="15vw" className="object-cover" />
                </div>
              ))}
            </div>
          )}
          <section className="mt-10">
            <h2 className="text-xl font-bold text-ink">{t("specs")}</h2>
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {specs.map((s) => (
                <li key={s.label} className="flex items-center gap-3 rounded-xl border border-mist bg-paper px-4 py-3 text-sm font-medium text-ink-2">
                  <s.icon className="size-4 text-majorelle" aria-hidden />
                  {s.label}
                </li>
              ))}
            </ul>
          </section>
          {car.description && (
            <section className="mt-10">
              <h2 className="text-xl font-bold text-ink">{t("description")}</h2>
              <p className="mt-3 max-w-[68ch] leading-relaxed text-ink-2">{car.description}</p>
            </section>
          )}
        </div>

        <aside className="h-fit rounded-[26px] border border-mist bg-paper p-6 lg:sticky lg:top-24">
          <p className="text-sm font-semibold text-ink-3">{e(`category.${car.category}`)}</p>
          <h1 className="display-md mt-1 text-3xl text-ink">{car.brand} {car.model}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-3">
            <MapPin className="size-4" aria-hidden />
            {car.agency.city}, {car.agency.name}
          </p>
          <p className="mt-6 tabular">
            {promo && <span className="me-2 text-lg text-ink-3 line-through">{money(car.dailyPrice, locale)}</span>}
            <span className={`text-4xl font-extrabold ${promo ? "text-saffron-ink" : "text-ink"}`} style={{ fontStretch: "115%" }}>{money(promoPrice(car.dailyPrice, promo), locale)}</span>
            <span className="ms-1.5 text-ink-3">{c("perDay")}</span>
          </p>
          {promo && (
            <p className="mt-2 inline-flex rounded-full bg-saffron px-3 py-1 text-xs font-extrabold text-[#141a2e]">
              -{promo} %{car.promoEndsOn ? ` · ${t("promoUntil", { date: formatDate(car.promoEndsOn, locale) })}` : ""}
            </p>
          )}
          {autoPromos.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {autoPromos.slice(0, 3).map((x) => (
                <li key={x.id} className="flex items-start gap-2 text-sm font-medium text-palm">
                  <TicketPercent className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {x.label} <span dir="ltr">{promotionLabel(x)}</span>
                    {x.minDays > 1 && <span className="font-normal text-ink-3"> ({th("couponMinDays", { days: x.minDays })})</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {bestTier > 0 && (
            <p className="mt-2 text-sm text-ink-2">
              {tp("fromPrice", { price: money(tieredDailyPrice(promoPrice(car.dailyPrice, promo), bestTier), locale) })}
            </p>
          )}
          <dl className="mt-5 space-y-2 border-t border-mist pt-5 text-sm">
            <div className="flex justify-between"><dt className="text-ink-3">{t("year")}</dt><dd className="font-semibold text-ink">{car.year}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">{t("deposit")}</dt><dd className="font-semibold text-ink">{money(cover.deposit, locale)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">{tp("franchise")}</dt><dd className="font-semibold text-ink">{money(cover.franchise, locale)}</dd></div>
          </dl>
          {offers.length > 1 && (
            <div className="mt-5 border-t border-mist pt-5">
              <p className="text-sm font-bold text-ink">{tp("offersTitle")}</p>
              {pricing.protection.maxBilledDays > 0 && <p className="mt-1 text-xs text-ink-3">{tb("protectionCap", { days: pricing.protection.maxBilledDays })}</p>}
              <ul className="mt-2 space-y-1.5 text-xs">
                {offers.map((o) => {
                  const oc = offerCover(o, cover);
                  const perDay = offerPerDay(o, car.dailyPrice);
                  return (
                    <li key={o.code} className="flex items-start justify-between gap-3 rounded-lg bg-chalk px-3 py-2">
                      <span>
                        <span className="font-semibold text-ink">{offerName(o, locale)}</span>
                        <span className="block text-ink-3">{tp("offerCover", { franchise: money(oc.franchise, locale), deposit: money(oc.deposit, locale) })}</span>
                      </span>
                      <span className="shrink-0 font-semibold text-ink tabular">{perDay ? `+${money(perDay, locale)} ${c("perDay")}` : tp("included")}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {hasDates && (
            <p className={`mt-5 flex items-start gap-2 rounded-xl px-3.5 py-3 text-sm font-medium ${conflict ? "bg-danger-soft text-danger" : "bg-palm-soft text-palm"}`}>
              {conflict ? <CalendarX2 className="mt-0.5 size-4 shrink-0" /> : <CalendarCheck2 className="mt-0.5 size-4 shrink-0" />}
              <span>
                {conflict ? t("unavailable") : t("available")}
                <span className="block text-xs opacity-80">{formatDate(start, locale)} – {formatDate(end, locale)}</span>
              </span>
            </p>
          )}
          <Link href={bookHref} className="mt-6 flex h-13 items-center justify-center rounded-xl bg-majorelle py-3.5 text-[15px] font-bold text-white transition-colors hover:bg-majorelle-deep dark:text-[#0f1322]">
            {t("book")}
          </Link>
          <WhatsAppLink
            number={wa}
            label={tw("askOnWhatsApp")}
            className="mt-3 flex w-full rounded-xl py-3"
            text={
              start && end
                ? tw("carDatesMessage", { car: `${car.brand} ${car.model}`, start: formatDate(start, locale), end: formatDate(end, locale), url: absoluteUrl(locale, `/cars/${car.id}`) })
                : tw("carMessage", { car: `${car.brand} ${car.model}`, url: absoluteUrl(locale, `/cars/${car.id}`) })
            }
          />
        </aside>
      </div>
    </div>
  );
}
