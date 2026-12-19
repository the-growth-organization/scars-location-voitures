import { getMoney } from "@/server/currency";
import { CalendarCheck, CarFront, KeyRound, ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { auth } from "@/auth";
import { HeroSearch } from "@/components/hero-search";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { Link } from "@/i18n/navigation";
import { activePromoPercent, promoPrice } from "@/lib/car-promo";
import { rentalDays, todayISO } from "@/lib/utils";
import { listPublicCars } from "@/server/queries/cars";
import { publicSite, waLink } from "@/server/public-site";
import { getPricingTiers, getReturnFeeSettings } from "@/server/app-settings";
import { cityGeo, ourCities as getOurCities } from "@/server/cities";
import { returnFee } from "@/lib/rental-pricing";
import { pricingGroupOf, tierPercent, tieredDailyPrice } from "@/lib/rental-pricing";
import { AvailableCars } from "./available-cars";

export async function generateMetadata({ params }: PageProps<"/[locale]/reservation">) {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "Nav" }))("booking") };
}

const searchSchema = z.object({
  // Une agence, ou une ville du Maroc (livraison) : toutes les voitures disponibles sont alors proposées.
  agency: z.coerce.number().int().positive().optional().catch(undefined),
  city: z.string().trim().min(2).max(80).optional().catch(undefined),
  /** Retour dans une autre ville (frais au km) */
  returnCity: z.string().trim().min(2).max(80).optional().catch(undefined),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional().catch(undefined),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional().catch(undefined),
});

/**
 * Réservation sans compte : lieu (agence), dates et heures, puis la liste des voitures disponibles
 * (nombre, tri par nom ou par prix, prix de la location, détails ou réserver).
 */
export default async function ReservationPage({ params, searchParams }: PageProps<"/[locale]/reservation">) {
  const money = await getMoney();
  const { locale } = await params;
  setRequestLocale(locale);
  const raw = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const parsed = searchSchema.safeParse(raw);
  const q = parsed.success && parsed.data.start >= todayISO() && parsed.data.end > parsed.data.start && (parsed.data.agency || parsed.data.city) ? parsed.data : null;
  const [t, { agencies, contact }, session] = await Promise.all([getTranslations("ReservationPage"), publicSite(), auth()]);
  const agency = q?.agency ? agencies.find((a) => a.id === q.agency) : undefined;
  const city = q && !agency ? q.city : undefined;
  // Tout le parc libre sur la période : les voitures déjà dans la ville de départ d'abord, les autres y sont livrées.
  const cars = q && (agency || city) ? await listPublicCars({ start: q.start, end: q.end, limit: 300 }) : null;
  const days = q ? rentalDays(q.start, q.end) : 0;
  const [tiers, retCfg, ourCities] = await Promise.all([getPricingTiers(), getReturnFeeSettings(), getOurCities()]);
  const pickupCity = agency?.city ?? city ?? "";
  const returnCity = q?.returnCity && q.returnCity.toLowerCase() !== pickupCity.toLowerCase() ? q.returnCity : undefined;
  const ret = returnCity ? returnFee(await cityGeo(pickupCity), await cityGeo(returnCity), retCfg) : null;
  const sameCity = (c: string) => c.trim().toLowerCase() === pickupCity.trim().toLowerCase();
  /** Lien vers la réservation : l'agence choisie si la voiture y est, sinon livraison dans la ville de départ. */
  const queryFor = (car?: { agencyId: number; city: string }) =>
    q
      ? new URLSearchParams(
          Object.entries({
            agency: agency && (!car || car.agencyId === agency.id) ? String(agency.id) : undefined,
            // Voiture dans la ville de départ : prise à son agence ; sinon livrée dans la ville de départ.
            place: car ? (sameCity(car.city) ? undefined : pickupCity) : city,
            returnPlace: returnCity,
            start: q.start,
            end: q.end,
            startTime: q.startTime,
            endTime: q.endTime,
          }).filter(([, v]) => v) as [string, string][],
        ).toString()
      : "";
  const query = queryFor();
  const steps = [
    { Icon: CalendarCheck, title: t("step1"), body: t("step1Body") },
    { Icon: CarFront, title: t("step2"), body: t("step2Body") },
    { Icon: ShieldCheck, title: t("step3"), body: t("step3Body") },
    { Icon: KeyRound, title: t("step4"), body: t("step4Body") },
  ];
  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <h1 className="display-md text-4xl text-ink sm:text-5xl">{t("title")}</h1>
      <p className="mt-3 max-w-2xl text-ink-3">{t("subtitle")}</p>
      <div className="mt-8">
        <HeroSearch
          agencies={agencies.map((a) => ({ id: a.id, city: a.city, name: a.name, address: a.address, isAirport: a.isAirport }))}
          locale={locale}
          ourCities={ourCities}
          initial={q ? { agency: agency?.id, city, returnCity, start: q.start, end: q.end, startTime: q.startTime, endTime: q.endTime } : {}}
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-3 text-sm">
        {session?.user?.role === "client" && (
          <Link href="/account?tab=reservations" className="font-semibold text-majorelle hover:underline">{t("myBookings")}</Link>
        )}
        {contact.whatsapp && (
          <a href={waLink(contact.whatsapp)} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-semibold text-palm hover:underline">
            <WhatsAppIcon className="size-4" />
            {t("byWhatsapp")}
          </a>
        )}
      </div>

      {cars && q && (agency || city) ? (
        <section id="results" className="mt-12 scroll-mt-24" aria-label={t("resultsTitle")}>
          <AvailableCars
            locale={locale}
            days={days}
            query={query}
            place={agency ? `${agency.city} · ${agency.name}` : `${city} · ${t("delivery")}`}
            returnNote={ret && returnCity ? t("returnFeeIncluded", { city: returnCity, km: ret.km, fee: money(ret.fee, locale) }) : null}
            cars={cars.map((c) => {
              const promo = activePromoPercent(c, q.start);
              // Prix par jour : promotion de la voiture, puis palier dégressif atteint (même calcul qu'à la réservation).
              const perDay = tieredDailyPrice(promoPrice(c.dailyPrice, promo), tierPercent(tiers, pricingGroupOf(c), days));
              return {
                id: c.id,
                name: `${c.brand} ${c.model}`,
                year: c.year,
                category: c.category,
                transmission: c.transmission,
                fuel: c.fuel,
                seats: c.seats,
                luggage: c.luggage,
                colorHex: c.colorHex,
                cover: c.cover,
                basePrice: c.dailyPrice,
                perDay,
                promo,
                total: perDay * days + (ret?.fee ?? 0),
                inCity: sameCity(c.city),
                location: sameCity(c.city) ? `${c.city} · ${c.agencyName}` : t("deliveredTo", { city: pickupCity }),
                query: queryFor(c),
              };
            })}
          />
        </section>
      ) : (
        <ol className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ Icon, title, body }, i) => (
            <li key={title} className="rounded-[22px] border border-mist bg-paper p-6">
              <span className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-majorelle-soft text-majorelle"><Icon className="size-5" /></span>
                <span className="text-xs font-semibold text-ink-3 tabular">{String(i + 1).padStart(2, "0")}</span>
              </span>
              <h2 className="mt-4 font-bold text-ink">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-3">{body}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
