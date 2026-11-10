import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { db } from "@/db";
import { clientProfiles } from "@/db/schema";
import { requireRole } from "@/server/guards";
import { assertReservationInScope } from "@/server/agency-scope";
import { getReservationForStaff } from "@/server/queries/reservations";
import { PrintBar } from "@/features/reservations/print-bar";
import { InspectionsAnnex } from "@/features/reservations/inspections-annex";
import { extraCost, extraName } from "@/lib/pricing";
import { promotionLabel } from "@/lib/promotion-label";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";

/**
 * Impression d'une réservation (colonne Actions de la liste) : tout ce que voit la page de la réservation
 * — client, voiture, dates et lieux, conducteur, prix — puis les états des lieux en annexe.
 */
export default async function PrintReservationPage({ params, searchParams }: PageProps<"/[locale]/print/reservation/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const user = await requireRole(["admin", "manager"], `/print/reservation/${id}`);
  try {
    await assertReservationInScope(user, id);
  } catch {
    notFound();
  }
  const r = await getReservationForStaff(id);
  if (!r) notFound();
  const [t, tb, ts, tcl, tenum, tx, profile] = await Promise.all([
    getTranslations("Reservations"),
    getTranslations("Booking"),
    getTranslations("Status"),
    getTranslations("Clients"),
    getTranslations("Enums"),
    getTranslations("Extras"),
    db.query.clientProfiles.findFirst({ where: eq(clientProfiles.userId, r.clientId) }),
  ]);
  const place = (agency: { city: string; name: string }, custom: string | null) => custom || `${agency.city}, ${agency.name}`;
  const row = (label: string, value: React.ReactNode) => (
    <tr>
      <td style={{ padding: "4px 12px 4px 0", color: "#555", width: 190, verticalAlign: "top" }}>{label}</td>
      <td style={{ padding: "4px 0", fontWeight: 600 }}>{value || "—"}</td>
    </tr>
  );
  const h2 = { fontSize: 15, fontWeight: 800, margin: "22px 0 8px", borderBottom: "2px solid #4b3fd8", paddingBottom: 4 } as const;
  const photo = r.car.images[0]?.url;
  return (
    <div className="min-h-dvh bg-mist/60 py-8 print:bg-white print:py-0">
      <style>{`@page{size:A4;margin:14mm}@media print{.no-print{display:none!important}.sheet{box-shadow:none!important;margin:0!important;padding:0!important;max-width:none!important}}`}</style>
      <PrintBar title={t("printTitle", { reference: r.reference })} back={`${user.role === "admin" ? "/admin" : "/manager"}/reservations/${id}`} filename={`reservation-${r.reference}`} autoDownload={(await searchParams).download === "1"} />
      <article id="contract-sheet" className="sheet mx-auto max-w-[794px] bg-white p-12 text-[13px] text-black shadow-[0_10px_40px_-15px_rgba(0,0,0,.35)]">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/dizy-cars-logo.png" alt="Dizy Cars" style={{ height: 48 }} />
            <h1 style={{ fontSize: 22, fontWeight: 800, marginTop: 10 }}>{t("printTitle", { reference: r.reference })}</h1>
            <p style={{ color: "#555" }}>{ts(r.status)} · {t("createdOn", { date: formatDateTime(r.createdAt.toISOString(), locale) })}</p>
          </div>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" crossOrigin="anonymous" style={{ width: 220, aspectRatio: "16/10", objectFit: "cover", borderRadius: 8 }} />
          ) : null}
        </div>

        <h2 style={h2}>{t("clientDetails")}</h2>
        <table><tbody>
          {row(tcl("civility"), profile?.civility ? tenum(`civility.${profile.civility}`) : "")}
          {row(`${tcl("lastName")} / ${tcl("firstName")}`, `${profile?.lastName ?? ""} ${profile?.firstName ?? ""}`.trim())}
          {row(tcl("email"), r.client.email)}
          {row(tcl("phone"), r.client.phone)}
          {row(tcl("whatsapp"), profile?.whatsapp)}
          {row(tcl("city"), profile?.city)}
          {row(tcl("birthDate"), profile?.birthDate ? formatDate(profile.birthDate, locale) : "")}
          {row(t("idCardNumber"), profile?.idCardNumber)}
          {row(tcl("licenseNumber"), profile?.licenseNumber ? `${profile.licenseNumber}${profile.licenseExpiresOn ? ` · ${t("validUntil", { date: formatDate(profile.licenseExpiresOn, locale) })}` : ""}` : "")}
        </tbody></table>

        <h2 style={h2}>{t("car")}</h2>
        <table><tbody>
          {row(t("car"), `${r.car.brand} ${r.car.model} ${r.car.year}`)}
          {row(t("plate"), r.car.plateNumber)}
        </tbody></table>

        <h2 style={h2}>{t("period")}</h2>
        <table><tbody>
          {row(tb("pickupAgency"), place(r.pickupAgency, r.pickupPlace))}
          {row(tb("returnAgency"), place(r.returnAgency, r.returnPlace))}
          {row(tb("startDate"), `${formatDate(r.startDate, locale)}${r.pickupTime ? ` · ${r.pickupTime.slice(0, 5)}` : ""}`)}
          {row(tb("endDate"), `${formatDate(r.endDate, locale)}${r.returnTime ? ` · ${r.returnTime.slice(0, 5)}` : ""}`)}
          {row(t("days"), String(r.days))}
        </tbody></table>

        <h2 style={h2}>{t("driver")}</h2>
        <table><tbody>
          {row(t("driver"), `${r.driverFirstName} ${r.driverLastName}`)}
          {row(tcl("phone"), r.driverPhone)}
          {row(tb("driverLicense"), r.driverLicenseNumber)}
          {row(tb("driverBirthDate"), r.driverBirthDate ? formatDate(r.driverBirthDate, locale) : "")}
          {row(t("flight"), r.flightNumber)}
          {r.clientNote ? row(t("clientNote"), r.clientNote) : null}
        </tbody></table>

        <h2 style={h2}>{tb("total")}</h2>
        <table style={{ width: "100%" }}><tbody>
          {row(tb("rental"), formatMoney(r.dailyPrice * r.days, locale))}
          {r.extras.map((x) => row(extraName(x.extra, tx, locale), formatMoney(extraCost({ price: x.unitPricePerDay, pricing: x.pricing, qty: x.quantity }, r.days), locale)))}
          {r.discountAmount > 0 ? row(`${tb("discount")}${r.promotion ? ` (${promotionLabel(r.promotion)})` : ""}`, `−${formatMoney(r.discountAmount, locale)}`) : null}
          {row(tb("total"), <span style={{ fontSize: 16, fontWeight: 800 }}>{formatMoney(r.totalPrice, locale)}</span>)}
          {r.deposit ? row(t("deposit"), formatMoney(r.deposit, locale)) : null}
        </tbody></table>

        {/* États des lieux (départ, retour) avec photos et signatures. */}
        <InspectionsAnnex reservationId={id} locale={locale} pageBreak={false} />
      </article>
    </div>
  );
}
