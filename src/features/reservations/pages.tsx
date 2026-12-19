import { ReservationsStats, StatsDisclosure } from "@/features/stats/sections";
import { currentAgencyScope } from "@/server/agency-scope";
import { getLocale } from "next-intl/server";
import { ReservationSteps } from "./reservation-steps";
import { reservationSteps } from "@/lib/reservation-step";
import { notFound } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { and, desc, eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { carResponsibles, clientMessages, clientProfiles, managerAgencies, managers, reservationExtensions, tablePreferences } from "@/db/schema";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import { CarPhoto } from "@/components/car-photo";
import { Badge, DefinitionList, PageHeader, Panel, reservationTone } from "@/components/ui/misc";
import { canValidateReservation, getReservationForStaff, listReservationsForStaff } from "@/server/queries/reservations";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { promotionLabel } from "@/lib/promotion-label";
import { ReservationsTable } from "./reservations-table";
import { StaffSupplements } from "./staff-supplements";
import { ReservationActions } from "./reservation-actions";
import { ExtensionRequests, StaffClientDocuments } from "./extension-requests";
import { SecondDriverPanel } from "./second-driver";
import { ReservationPayments } from "@/features/payments/reservation-payments";
import { listReservationPayments } from "@/server/payments";
import { CLIENT_DOC_KINDS, latestClientDocuments } from "@/server/queries/client-documents";
import { APP_BASE_URL } from "@/server/email";
import { waNumber } from "@/lib/wa";
import { extraCost, extraName } from "@/lib/pricing";

export type DecideParams = { decide?: string; extension?: string; ret?: boolean };

type Base = "/admin" | "/manager";

export async function ReservationsListPage({ base, userId }: { base: Base; userId: string }) {
  const t = await getTranslations("Reservations");
  const [rows, [prefs]] = await Promise.all([
    listReservationsForStaff(),
    db.select().from(tablePreferences).where(and(eq(tablePreferences.userId, userId), eq(tablePreferences.tableKey, "reservations"))),
  ]);
  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button asChild>
            <Link href={`${base}/reservations/new`}><CalendarPlus />{t("newReservation")}</Link>
          </Button>
        }
      />
      <StatsDisclosure><ReservationsStats filter={{ scope: await currentAgencyScope() }} locale={await getLocale()} /></StatsDisclosure>
      <ReservationsTable rows={rows} base={base} userId={userId} isAdmin={base === "/admin"} prefs={prefs ? { visibleColumns: prefs.visibleColumns, pageSize: prefs.pageSize } : null} />
    </>
  );
}

export async function ReservationDetailPage({ base, id, locale, openPickup = false, from = {} }: { base: Base; id: string; locale: string; openPickup?: boolean; from?: DecideParams }) {
  const r = await getReservationForStaff(id);
  if (!r) notFound();
  const session = await auth();
  const canValidate = session?.user ? await canValidateReservation(session.user, r.id) : false;
  // Responsables de l'agence de départ (0, 1 ou plusieurs).
  const heads = await db
    .select({ firstName: managers.firstName, lastName: managers.lastName })
    .from(managerAgencies)
    .innerJoin(managers, eq(managers.id, managerAgencies.managerId))
    .where(and(eq(managerAgencies.agencyId, r.pickupAgency.id), eq(managerAgencies.isResponsible, true)));
  // … et responsables de la voiture.
  const carHeads = await db
    .select({ firstName: managers.firstName, lastName: managers.lastName })
    .from(carResponsibles)
    .innerJoin(managers, eq(managers.id, carResponsibles.managerId))
    .where(eq(carResponsibles.carId, r.car.id));
  const names = [...new Set([...heads, ...carHeads].map((h) => `${h.firstName} ${h.lastName}`))];
  const responsible = names.length ? names.join(", ") : null;
  const [t, ts, tb, tx, te, tf] = await Promise.all([
    getTranslations("Reservations"),
    getTranslations("Status"),
    getTranslations("Booking"),
    getTranslations("Extras"),
    getTranslations("Errors"),
    getTranslations("Fleet"),
  ]);
  const [tcl, tenum, tid] = await Promise.all([getTranslations("Clients"), getTranslations("Enums"), getTranslations("Identity")]);
  // Client : liste noire, permis connu, numéro WhatsApp pour les messages pré-remplis (dans la langue de la réservation).
  const profile = await db.query.clientProfiles.findFirst({ where: eq(clientProfiles.userId, r.clientId) });
  const payRows = await listReservationPayments(r.id);
  const tw = await getTranslations({ locale: r.locale, namespace: "WhatsApp" });
  const [extensionRows, docs] = await Promise.all([
    db.select().from(reservationExtensions).where(eq(reservationExtensions.reservationId, r.id)).orderBy(desc(reservationExtensions.createdAt)),
    latestClientDocuments(r.clientId),
  ]);
  const at = (d: string, time: string | null) => `${formatDate(d, locale)}${time ? ` ${time.slice(0, 5)}` : ""}`;
  const taClient = await getTranslations({ locale: r.locale, namespace: "Account" });
  const missingDocs = CLIENT_DOC_KINDS.filter((k) => !docs[k]).map((k) => taClient(`doc.${k}`));
  const phone = waNumber(profile?.whatsapp || r.driverPhone || r.client.phone || "");
  const vars = {
    name: r.driverFirstName,
    reference: r.reference,
    car: `${r.car.brand} ${r.car.model}`,
    start: `${formatDate(r.startDate, r.locale)}${r.pickupTime ? ` ${r.pickupTime.slice(0, 5)}` : ""}`,
    end: `${formatDate(r.endDate, r.locale)}${r.returnTime ? ` ${r.returnTime.slice(0, 5)}` : ""}`,
    agency: r.pickupPlace ?? `${r.pickupAgency.name}, ${r.pickupAgency.city} (${r.pickupAgency.address})`,
    returnAgency: r.returnPlace ?? `${r.returnAgency.name}, ${r.returnAgency.city} (${r.returnAgency.address})`,
    total: formatMoney(r.totalPrice, r.locale),
    // Documents encore à fournir : le client peut les envoyer en réponse ou les déposer sur sa réservation.
    docs: missingDocs.length ? tw("docsMissing", { list: missingDocs.join(", ") }) : tw("docsOk"),
    link: `${APP_BASE_URL}/${r.locale}/account/reservations/${r.id}`,
    // En tête du message : WhatsApp affiche l'aperçu de ce lien, donc la photo principale de la voiture.
    carLink: `${APP_BASE_URL}/${r.locale}/cars/${r.car.id}`,
  };
  const wa = (text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  const more = {
    base,
    carId: r.car.id,
    endDate: r.endDate,
    blacklisted: profile?.blacklistedAt ? (profile.blacklistReason ?? "") || "—" : null,
    license: { number: r.driverLicenseNumber ?? profile?.licenseNumber ?? "", expiresOn: r.driverLicenseExpiresOn ?? profile?.licenseExpiresOn ?? "" },
    carMileage: r.car.mileage,
    reservation: { id: r.id, reference: r.reference, status: r.status, startDate: r.startDate, endDate: r.endDate, name: `${r.driverFirstName} ${r.driverLastName}` },
    agencySigned: Boolean(r.contractAgencySignature),
    contractFinal: Boolean(r.contractAgencySignature && r.contractClientSignature),
    // Le client signe à la main sur le contrat imprimé (pas de signature en ligne).
    paperSigned: Boolean(r.contractClientPaperAt),
    clientSignedOnline: Boolean(r.contractClientSignature),
    clientSigned: Boolean(r.contractClientSignature || r.contractClientPaperAt),
    // Messages envoyés au client (email, SMS, WhatsApp) et leur suivi de lecture.
    messages: (await db.select().from(clientMessages).where(eq(clientMessages.reservationId, r.id)).orderBy(desc(clientMessages.sentAt)).limit(60)).map((x) => ({
      id: x.id,
      kind: x.kind,
      channel: x.channel,
      status: x.status,
      sentAt: x.sentAt.toISOString(),
      deliveredAt: x.deliveredAt?.toISOString() ?? null,
      readAt: x.readAt?.toISOString() ?? null,
      readVia: x.readVia,
    })),
    docsComplete: missingDocs.length === 0,
    // Étape en cours : seules ses actions sont actives, les autres sont grisées.
    step: reservationSteps({ status: r.status, clientSigned: Boolean(r.contractClientSignature || r.contractClientPaperAt), agencySigned: Boolean(r.contractAgencySignature), docsComplete: missingDocs.length === 0, pickedUpAt: r.pickedUpAt, returnedAt: r.returnedAt }, "staff"),
    // Canal pour prévenir le client : email, sinon WhatsApp, sinon SMS.
    clientChannel: (r.client.email ? "email" : profile?.whatsapp ? "whatsapp" : r.client.phone || r.driverPhone ? "sms" : null) as "email" | "whatsapp" | "sms" | null,
    agentName: session?.user?.name ?? "",
    whatsapp: phone
      ? {
          received: wa(tw("received", vars)),
          confirm: wa(tw("confirm", vars)),
          reminder: wa(tw("reminder", vars)),
          return: wa(tw("return", vars)),
          // Refus : motif et lien vers les autres voitures disponibles aux mêmes dates.
          rejected: wa(tw("rejected", { ...vars, reason: r.cancelReason || "—", alternatives: `${APP_BASE_URL}/${r.locale}/cars?start=${r.startDate}&end=${r.endDate}&dispo=1` })),
        }
      : null,
  };
  const timeline = [
    { label: t("createdAt"), at: r.createdAt },
    { label: ts("confirmed"), at: r.confirmedAt },
    { label: t("markPickedUp"), at: r.pickedUpAt },
    { label: t("licenseVerified"), at: r.licenseCheckedAt },
    { label: t("markReturned"), at: r.returnedAt },
    { label: t("extendedOn", { from: r.originalEndDate ? formatDate(r.originalEndDate, locale) : "" }), at: r.extendedAt },
    { label: r.status === "rejected" ? ts("rejected") : ts("cancelled"), at: r.cancelledAt },
  ].filter((x) => x.at);

  return (
    <>
      <Link href={`${base}/reservations`} className="text-sm font-medium text-ink-3 hover:text-ink">← {t("title")}</Link>
      <PageHeader
        title={<span dir="ltr" className="font-mono">{r.reference}</span>}
        subtitle={<Badge tone={reservationTone[r.status]} dot>{ts(r.status)}</Badge>}
      />
      <div className="mb-4">
        <ReservationSteps
          side="staff"
          locale={locale}
          data={{ status: r.status, createdAt: r.createdAt, confirmedAt: r.confirmedAt, cancelledAt: r.cancelledAt, clientSigned: Boolean(r.contractClientSignature || r.contractClientPaperAt), agencySigned: Boolean(r.contractAgencySignature), docsComplete: missingDocs.length === 0, pickedUpAt: r.pickedUpAt, returnedAt: r.returnedAt }}
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div id="reservation-sheet" className="space-y-4">
          <Panel className="grid gap-6 p-6 sm:grid-cols-[200px_1fr]">
            <CarPhoto url={r.car.images[0]?.url} category={r.car.category} color={r.car.colorHex} alt={`${r.car.brand} ${r.car.model}`} />
            <DefinitionList
              items={[
                { label: t("car"), value: <Link href={`${base}/fleet/${r.car.id}`} className="hover:text-majorelle">{r.car.brand} {r.car.model}</Link> },
                { label: tf("plateNumber"), value: <span dir="ltr" className="font-mono text-sm">{r.car.plateNumber}</span> },
                { label: t("period"), value: `${at(r.startDate, r.pickupTime)} – ${at(r.endDate, r.returnTime)}` },
                { label: tb("needDriver"), value: r.withDriver ? tb("yesDriver") : tb("noDriver") },
                { label: tb("rental"), value: `${r.days} × ${formatMoney(r.dailyPrice, locale)}` },
                { label: tb("pickupAgency"), value: r.pickupPlace ? `${r.pickupPlace} (${tb("delivery")})` : `${r.pickupAgency.city}, ${r.pickupAgency.name}` },
                { label: tb("returnAgency"), value: r.returnPlace ? `${r.returnPlace} (${tb("delivery")})` : `${r.returnAgency.city}, ${r.returnAgency.name}` },
              ]}
            />
          </Panel>
          <Panel className="p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-ink">{t("clientDetails")}</h2>
              <Link href={`${base}/clients/${r.clientId}`} className="text-sm font-semibold text-majorelle hover:underline">{t("openClient")}</Link>
            </div>
            <DefinitionList
              items={[
                { label: tcl("civility"), value: profile?.civility ? tenum(`civility.${profile.civility}`) : "—" },
                { label: tcl("lastName"), value: profile?.lastName ?? "—" },
                { label: tcl("firstName"), value: profile?.firstName ?? "—" },
                { label: tcl("email"), value: r.client.email ? <a href={`mailto:${r.client.email}`} dir="ltr" className="hover:text-majorelle">{r.client.email}</a> : "—" },
                { label: tcl("phone"), value: r.client.phone ? <a href={`tel:${r.client.phone}`} dir="ltr" className="hover:text-majorelle">{r.client.phone}</a> : "—" },
                { label: tcl("whatsapp"), value: profile?.whatsapp ? <a href={`https://wa.me/${waNumber(profile.whatsapp)}`} target="_blank" rel="noopener noreferrer" dir="ltr" className="hover:text-majorelle">{profile.whatsapp}</a> : "—" },
                { label: tcl("city"), value: profile?.city ?? "—" },
                { label: tcl("birthDate"), value: profile?.birthDate ? formatDate(profile.birthDate, locale) : "—" },
                { label: tid("nationality"), value: profile?.nationality ?? "—" },
                { label: tid("address"), value: profile?.address ?? "—" },
                { label: tid("passport"), value: profile?.passportNumber ? <span dir="ltr">{profile.passportNumber}</span> : "—" },
                { label: t("idCardNumber"), value: profile?.idCardNumber ? <span dir="ltr">{profile.idCardNumber}</span> : "—" },
                { label: tcl("licenseNumber"), value: profile?.licenseNumber ? <span dir="ltr">{profile.licenseNumber}{profile.licenseExpiresOn ? ` · ${t("validUntil", { date: formatDate(profile.licenseExpiresOn, locale) })}` : ""}</span> : "—" },
                { label: t("clientSince"), value: formatDate(r.client.createdAt.toISOString().slice(0, 10), locale) },
                { label: t("clientAccount"), value: r.client.passwordHash ? t("accountPassword") : t("accountNoPassword") },
              ]}
            />
          </Panel>
          <Panel className="p-6">
            <h2 className="mb-5 font-bold text-ink">{t("driver")}</h2>
            <DefinitionList
              items={[
                { label: tb("driverFirstName"), value: `${r.driverFirstName} ${r.driverLastName}` },
                { label: tb("driverPhone"), value: <a href={`tel:${r.driverPhone}`} dir="ltr" className="hover:text-majorelle">{r.driverPhone}</a> },
                {
                  label: t("license"),
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span dir="ltr">{r.driverLicenseNumber ?? "—"}</span>
                      {r.driverLicenseExpiresOn && <span className="text-xs text-ink-3">{t("validUntil", { date: formatDate(r.driverLicenseExpiresOn, locale) })}</span>}
                      {r.licenseCheckedAt ? <Badge tone="success">{t("licenseVerified")}</Badge> : <Badge tone="warning">{t("licenseNotVerified")}</Badge>}
                    </span>
                  ),
                },
                { label: tb("driverBirthDate"), value: formatDate(r.driverBirthDate, locale) },
                { label: t("flight"), value: r.flightNumber ?? "—" },
              ]}
            />
            {r.clientNote && (
              <div className="mt-5 rounded-xl bg-chalk p-4">
                <p className="text-xs font-semibold text-ink-3">{t("clientNote")}</p>
                <p className="mt-1 text-sm text-ink-2">{r.clientNote}</p>
              </div>
            )}
          </Panel>
          <Panel className="p-6">
            <SecondDriverPanel reservationId={r.id} driver={r.secondDriver ?? null} locale={locale} />
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel className="p-6">
            <dl className="space-y-2.5 text-sm tabular">
              <div className="flex justify-between"><dt className="text-ink-2">{tb("rental")}</dt><dd className="font-semibold text-ink">{formatMoney(r.dailyPrice * r.days, locale)}</dd></div>
              {r.withDriver && (
                <div className="flex justify-between"><dt className="text-ink-2">{tb("driverService")}</dt><dd className="font-semibold text-ink">{r.driverTotal > 0 ? formatMoney(r.driverTotal, locale) : tb("onQuote")}</dd></div>
              )}
              {r.extras.map((x) => (
                <div key={x.extraId} className="flex justify-between">
                  <dt className="text-ink-2">{extraName(x.extra, tx, locale)}{x.pricing === "once" ? <span className="text-xs text-ink-3"> · {tb("once")}</span> : null}</dt>
                  <dd className="font-semibold text-ink">{formatMoney(extraCost({ price: x.unitPricePerDay, pricing: x.pricing, qty: x.quantity }, r.days), locale)}</dd>
                </div>
              ))}
              {r.discountAmount > 0 && (
                <div className="flex justify-between text-palm"><dt>{tb("discount")}{r.promotion ? <span dir="ltr"> ({promotionLabel(r.promotion)})</span> : null}</dt><dd className="font-semibold">−{formatMoney(r.discountAmount, locale)}</dd></div>
              )}
              <div className="flex items-baseline justify-between border-t border-mist pt-3">
                <dt className="font-bold text-ink">{tb("total")}</dt>
                <dd className="text-2xl font-extrabold text-ink" style={{ fontStretch: "112%" }}>{formatMoney(r.totalPrice, locale)}</dd>
              </div>
            </dl>
            {r.status === "pending" && canValidate && (
              <StaffSupplements
                id={r.id}
                current={Object.fromEntries(r.extras.filter((x) => x.extra.code === "delivery" || x.extra.code === "collection").map((x) => [x.extra.code, Number(x.unitPricePerDay) * x.quantity]))}
              />
            )}
            <div className="mt-6">
              <ReservationActions id={r.id} status={r.status} internalNote={r.internalNote} canValidate={canValidate} responsible={responsible} more={more} openPickup={openPickup} openReturn={Boolean(from.ret)} decide={from.decide === "confirm" || from.decide === "reject" ? from.decide : null} />
            </div>
          </Panel>
          <Panel className="p-6">
            <ReservationPayments
              reservationId={r.id}
              total={r.totalPrice}
              paid={payRows.filter((p) => p.status === "paid").reduce((a, p) => a + p.amountMad, 0)}
              rows={payRows.map((p) => ({ ...p, paidAt: p.paidAt?.toISOString() ?? null, createdAt: p.createdAt.toISOString() }))}
            />
          </Panel>
          {extensionRows.length > 0 && (
            <Panel className="p-6">
              <ExtensionRequests
                canValidate={canValidate}
                focus={from.extension && (from.decide === "accept" || from.decide === "refuse") ? { id: from.extension, decide: from.decide } : null}
                rows={extensionRows.map((x) => ({ id: x.id, fromEndDate: x.fromEndDate, requestedEndDate: x.requestedEndDate, status: x.status, note: x.note, reason: x.reason, createdAt: x.createdAt.toISOString() }))}
              />
            </Panel>
          )}
          <Panel className="p-6">
            <StaffClientDocuments docs={docs} />
          </Panel>
          <Panel className="p-6">
            <h2 className="mb-4 font-bold text-ink">{t("timeline")}</h2>
            <ol className="space-y-3 border-s border-mist-2 ps-5">
              {timeline.map((x) => (
                <li key={x.label} className="relative">
                  <span className="absolute -start-[25px] top-1.5 size-2.5 rounded-full bg-majorelle ring-4 ring-paper" aria-hidden />
                  <p className="text-sm font-semibold text-ink">{x.label}</p>
                  <p className="text-xs text-ink-3">{formatDateTime(x.at, locale)}</p>
                </li>
              ))}
            </ol>
            {r.handler && <p className="mt-4 text-sm text-ink-3">{t("handledBy")} : <span className="font-semibold text-ink">{r.handler.name ?? r.handler.email}</span></p>}
            {r.cancelReason && <p className="mt-2 text-sm text-danger">{r.cancelReason === "car_unavailable" ? te("car_unavailable") : r.cancelReason}</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}

