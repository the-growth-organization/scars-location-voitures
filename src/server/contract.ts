import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { carInspections, clientProfiles } from "@/db/schema";
import { checkBox, fillContract, fuelGauge, type ContractVariable } from "@/lib/contract";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { extraName } from "@/lib/pricing";
import { getContractSettings } from "@/server/app-settings";
import { getReservationForStaff } from "@/server/queries/reservations";
import { getSiteSettings } from "@/server/site-settings";
import { documentViewUrl } from "@/server/uploads";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Contrat d'une réservation : en-tête et corps du modèle, variables remplacées avec les données réelles. */
export async function renderContract(reservationId: string, locale: string) {
  const r = await getReservationForStaff(reservationId);
  if (!r) return null;
  const [settings, site, profile, inspections, e] = await Promise.all([
    getContractSettings(),
    getSiteSettings(),
    db.query.clientProfiles.findFirst({ where: eq(clientProfiles.userId, r.clientId) }),
    db.select().from(carInspections).where(and(eq(carInspections.reservationId, r.id))).orderBy(desc(carInspections.createdAt)),
    getTranslations({ locale, namespace: "Enums" }),
  ]);
  const tx = await getTranslations({ locale, namespace: "Extras" });
  const tb = await getTranslations({ locale, namespace: "Booking" });
  const withTime = (d: string, t: string | null) => `${formatDate(d, locale)}${t ? ` ${t.slice(0, 5)}` : ""}`;
  const dep = inspections.find((i) => i.kind === "departure");
  const ret = inspections.find((i) => i.kind === "return");
  const money = (n: number) => formatMoney(n, locale);
  const civ = profile?.civility ? e(`civility.${profile.civility}`) : "";
  const day = (d?: string | null) => (d ? formatDate(d, locale) : "");
  const d2 = r.secondDriver;
  const agencySig = r.contractAgencySignature ? documentViewUrl(r.contractAgencySignature, "image", "png") : null;
  const clientSig = r.contractClientSignature ? documentViewUrl(r.contractClientSignature, "image", "png") : null;
  const sig = clientSig ?? (dep?.signaturePublicId ? documentViewUrl(dep.signaturePublicId, "image", "png") : null);
  const v: Partial<Record<ContractVariable, string>> = {
    company_address: site.contact.address,
    company_phone: site.contact.phone,
    company_email: site.contact.email,
    company_whatsapp: site.contact.whatsapp,
    agency_name: r.pickupAgency.name,
    agency_address: r.pickupAgency.address,
    agency_phone: r.pickupAgency.phone ?? "",
    client_civility: civ,
    client_last_name: profile?.lastName ?? r.driverLastName,
    client_first_name: profile?.firstName ?? r.driverFirstName,
    client_full_name: `${r.driverFirstName} ${r.driverLastName}`,
    client_phone: r.driverPhone || r.client.phone || "",
    client_email: r.client.email ?? "",
    client_city: profile?.city ?? "",
    client_birth_date: r.driverBirthDate ? formatDate(r.driverBirthDate, locale) : profile?.birthDate ? formatDate(profile.birthDate, locale) : "",
    client_id_number: profile?.idCardNumber ?? "",
    client_license_number: r.driverLicenseNumber ?? profile?.licenseNumber ?? "",
    client_nationality: profile?.nationality ?? "",
    client_address: profile?.address ?? "",
    client_license_issued_on: day(profile?.licenseIssuedOn),
    client_license_issued_by: profile?.licenseIssuedBy ?? "",
    client_passport_number: profile?.passportNumber ?? "",
    client_passport_issued_on: day(profile?.passportIssuedOn),
    client_passport_issued_by: profile?.passportIssuedBy ?? "",
    client_id_issued_on: day(profile?.idCardIssuedOn),
    client_id_issued_by: profile?.idCardIssuedBy ?? "",
    driver2_last_name: d2?.lastName ?? "",
    driver2_first_name: d2?.firstName ?? "",
    driver2_nationality: d2?.nationality ?? "",
    driver2_birth_date: day(d2?.birthDate),
    driver2_address: d2?.address ?? "",
    driver2_phone: d2?.phone ?? "",
    driver2_license_number: d2?.licenseNumber ?? "",
    driver2_license_issued_on: day(d2?.licenseIssuedOn),
    driver2_license_issued_by: d2?.licenseIssuedBy ?? "",
    driver2_passport_number: d2?.passportNumber ?? "",
    driver2_passport_issued_on: day(d2?.passportIssuedOn),
    driver2_passport_issued_by: d2?.passportIssuedBy ?? "",
    driver2_id_number: d2?.idCardNumber ?? "",
    driver2_id_issued_on: day(d2?.idCardIssuedOn),
    driver2_id_issued_by: d2?.idCardIssuedBy ?? "",
    client_license_expires_on: r.driverLicenseExpiresOn ? formatDate(r.driverLicenseExpiresOn, locale) : profile?.licenseExpiresOn ? formatDate(profile.licenseExpiresOn, locale) : "",
    car_brand: r.car.brand,
    car_model: r.car.model,
    car_year: String(r.car.year),
    car_plate: r.car.plateNumber,
    car_color: r.car.colorName,
    car_vin: r.car.vin ?? "",
    car_fuel: e(`fuel.${r.car.fuel}`),
    car_transmission: e(`transmission.${r.car.transmission}`),
    car_category: e(`category.${r.car.category}`),
    reservation_reference: r.reference,
    start_date: withTime(r.startDate, r.pickupTime),
    end_date: withTime(r.endDate, r.returnTime),
    days: String(r.days),
    pickup_agency: r.pickupPlace ?? `${r.pickupAgency.name}, ${r.pickupAgency.city}`,
    return_agency: r.returnPlace ?? `${r.returnAgency.name}, ${r.returnAgency.city}`,
    daily_price: money(r.dailyPrice),
    extras: [...(r.withDriver ? [tb("driverService")] : []), ...r.extras.map((x) => extraName(x.extra, tx, locale))].join(", ") || "—",
    extras_total: money(r.extrasTotal + (r.driverTotal ?? 0)),
    // Avec une promotion : « (CODE) : -150,00 MAD » (le modèle écrit déjà « Remise » devant).
    discount: r.discountAmount > 0 ? `${r.promotion ? `(${r.promotion.code}) : ` : ""}-${money(r.discountAmount)}` : money(0),
    total_price: money(r.totalPrice),
    deposit: r.deposit != null ? money(r.deposit) : "",
    start_day: formatDate(r.startDate, locale),
    start_time: r.pickupTime ? r.pickupTime.slice(0, 5) : "",
    end_day: formatDate(r.endDate, locale),
    end_time: r.returnTime ? r.returnTime.slice(0, 5) : "",
    // Prolongation : nouvelle date de retour (date initiale entre parenthèses).
    extension: r.originalEndDate && r.originalEndDate !== r.endDate ? `${formatDate(r.endDate, locale)} (${formatDate(r.originalEndDate, locale)})` : "",
    returned_at: r.returnedAt ? formatDateTime(r.returnedAt, locale) : "",
    return_fee: money(r.returnFee ?? 0),
    protection: r.protectionName ?? "",
    franchise: r.franchise != null ? money(r.franchise) : "",
    young_driver_fee: money(r.youngDriverFee ?? 0),
    departure_fuel_gauge: fuelGauge(dep?.fuelEighths),
    return_fuel_gauge: fuelGauge(ret?.fuelEighths),
    fuel_petrol_box: checkBox(r.car.fuel === "petrol" || r.car.fuel === "hybrid"),
    fuel_diesel_box: checkBox(r.car.fuel === "diesel"),
    agency_signature_img: agencySig ? `<img src="${esc(agencySig)}" alt="" style="height:70px">` : "",
    departure_mileage: dep ? `${dep.mileage.toLocaleString(locale)} km` : "",
    departure_fuel: dep ? `${dep.fuelEighths}/8` : "",
    departure_damages: dep?.damages ?? (dep ? "—" : ""),
    return_mileage: ret ? `${ret.mileage.toLocaleString(locale)} km` : "",
    return_fuel: ret ? `${ret.fuelEighths}/8` : "",
    return_damages: ret?.damages ?? (ret ? "—" : ""),
    client_signature_img: sig ? `<img src="${esc(sig)}" alt="" style="height:70px">` : "",
    today: formatDate(new Date(), locale),
    // Logo choisi dans Administration → Contrat, sinon celui du site (toujours visible, y compris dans le PDF).
    company_logo_img: `<img src="${esc(settings.logoUrl || "/brand/dizy-cars-logo.png")}" alt="" crossorigin="anonymous" style="max-height:64px">`,
  };
  // Un en-tête personnalisé sans {company_logo_img} affiche quand même le logo en tête.
  const header = settings.headerHtml.includes("{company_logo_img}") ? settings.headerHtml : `<div style="margin-bottom:8px">{company_logo_img}</div>${settings.headerHtml}`;
  return { reference: r.reference, header: fillContract(header, v), body: fillContract(settings.bodyHtml, v) };
}
