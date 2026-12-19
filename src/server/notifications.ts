import { phoneNotifySafe } from "@/server/phone-notify";
import { startTracking } from "@/server/message-tracking";
import "server-only";
import { extraName } from "@/lib/pricing";
import { and, eq, inArray, sql } from "drizzle-orm";
import { createTranslator } from "next-intl";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { agencies, carManagers, cars, clientProfiles, managerAgencies, managers, marketingCampaigns, marketingRecipients, promotions, reservations, users } from "@/db/schema";
import { formatDate, formatMoney } from "@/lib/utils";
import { APP_BASE_URL, emailButton, sendSimpleEmail, sendTemplate } from "@/server/email";
import { isLocale, type Locale } from "@/i18n/config";

/** Libellés (carrosserie, options, boutons…) dans la langue du destinataire. */
async function tr(locale: string | null | undefined) {
  const l: Locale = isLocale(locale ?? "") ? (locale as Locale) : "fr";
  const messages = (await import(`../messages/${l}.json`)).default;
  return {
    locale: l,
    e: createTranslator({ locale: l, messages, namespace: "Enums" }),
    x: createTranslator({ locale: l, messages, namespace: "Extras" }),
    m: createTranslator({ locale: l, messages, namespace: "Email" }),
    date: (d: string) => formatDate(d, l),
    money: (n: number) => formatMoney(n, l),
  };
}

type Staff = { email: string; name: string; role: "admin" | "manager"; locale: string | null };

/** Administrateurs actifs + gestionnaires actifs associés à la voiture (tous s'il n'y en a aucun). */
async function staffFor(carId: string | null): Promise<{ staff: Staff[]; associated: string[] }> {
  const admins = await db
    .select({ email: users.email, name: users.name, locale: users.preferredLocale })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")));
  const linked = carId
    ? await db.select({ id: carManagers.managerId }).from(carManagers).where(eq(carManagers.carId, carId))
    : [];
  const mgrs = await db
    .select({ email: users.email, first: managers.firstName, last: managers.lastName, locale: users.preferredLocale })
    .from(managers)
    .innerJoin(users, eq(users.id, managers.userId))
    .where(and(eq(managers.status, "active"), ...(linked.length ? [inArray(managers.id, linked.map((l) => l.id))] : [])));
  return {
    staff: [
      ...admins.filter((a) => a.email).map((a) => ({ email: a.email!, name: a.name ?? "Admin", role: "admin" as const, locale: a.locale })),
      ...mgrs.filter((m) => m.email).map((m) => ({ email: m.email!, name: m.first, role: "manager" as const, locale: m.locale })),
    ],
    associated: linked.length ? mgrs.map((m) => `${m.first} ${m.last}`) : [],
  };
}

/** Invitation d'un nouveau gestionnaire (modèle "Invitation gestionnaire", dans la langue de l'administrateur). */
export async function notifyManagerInvite(managerId: string, token: string, locale: string) {
  const { e, m: tm, date, locale: l } = await tr(locale);
  const m = await db.query.managers.findFirst({ where: eq(managers.id, managerId), with: { user: { columns: { email: true } } } });
  if (!m?.user.email) return;
  const link = `${APP_BASE_URL}/${l}/set-password?token=${token}`;
  await sendTemplate("manager_invite", [
    {
      to: m.user.email,
      locale: l,
      vars: {
        civilite: e(`civility.${m.civility}`),
        prenom: m.firstName,
        nom: m.lastName,
        email: m.user.email,
        telephone: m.phone,
        ville: m.city,
        type_contrat: e(`contract.${m.contractType}`),
        date_debut: date(m.workStartDate),
        lien_invitation: link,
        bouton_invitation: emailButton(tm("tplBtnInvite"), link),
      },
    },
  ]);
}

/** Invitation d'un client ajouté par l'équipe (modèle "Invitation client", dans la langue du client). */
export async function notifyClientInvite(clientId: string, token: string, actorName: string, next?: string) {
  const [c] = await db
    .select({ email: users.email, locale: users.preferredLocale, civility: clientProfiles.civility, first: clientProfiles.firstName, last: clientProfiles.lastName })
    .from(users)
    .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
    .where(eq(users.id, clientId))
    .limit(1);
  if (!c?.email) return { sent: 0, failed: 0, skipped: 1 };
  const { e, m, locale } = await tr(c.locale);
  // next : page ouverte après le choix du mot de passe (sa réservation).
  const link = `${APP_BASE_URL}/${locale}/set-password?token=${token}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  return sendTemplate("client_invite", [
    {
      to: c.email,
      locale,
      vars: {
        civilite: c.civility ? e(`civility.${c.civility}`) : "",
        prenom: c.first ?? "",
        nom: c.last ?? "",
        email: c.email,
        ajoute_par: actorName,
        lien_invitation: link,
        bouton_invitation: emailButton(m("tplBtnClientInvite"), link),
      },
    },
  ]);
}

/** Nouveau mot de passe choisi par l'administrateur : envoyé au gestionnaire (modèle "Nouveau mot de passe"). */
export async function notifyManagerPasswordSet(managerId: string, password: string, actorLabel: string) {
  const m = await db.query.managers.findFirst({ where: eq(managers.id, managerId), with: { user: { columns: { email: true, preferredLocale: true } } } });
  if (!m?.user.email) return { sent: 0, failed: 0, skipped: 1 };
  const { e, m: tm, locale } = await tr(m.user.preferredLocale);
  const link = `${APP_BASE_URL}/${locale}/login`;
  return sendTemplate("manager_password_set", [
    {
      to: m.user.email,
      locale,
      vars: {
        civilite: e(`civility.${m.civility}`),
        prenom: m.firstName,
        nom: m.lastName,
        email: m.user.email,
        mot_de_passe: password,
        modifie_par: actorLabel,
        lien_connexion: link,
        bouton_connexion: emailButton(tm("tplBtnLogin"), link),
      },
    },
  ]);
}

/** Nouvelle voiture : prévient l'administrateur et tous les gestionnaires actifs, chacun dans sa langue. */
export async function notifyCarCreated(carId: string, actorName: string) {
  const car = await db.query.cars.findFirst({ where: (c, { eq: q }) => q(c.id, carId), with: { agency: true } });
  if (!car) return;
  const all = await staffFor(null);
  const { associated } = await staffFor(carId);
  const recipients = [];
  for (const s of all.staff) {
    const { e, m, money, locale } = await tr(s.locale);
    const link = `${APP_BASE_URL}/${locale}/${s.role === "admin" ? "admin" : "manager"}/fleet/${car.id}`;
    recipients.push({
      to: s.email,
      locale,
      vars: {
        marque: car.brand,
        modele: car.model,
        annee: String(car.year),
        carrosserie: e(`category.${car.category}`),
        motorisation: e(`fuel.${car.fuel}`),
        transmission: e(`transmission.${car.transmission}`),
        immatriculation: car.plateNumber,
        couleur: car.colorName,
        prix_jour: money(car.dailyPrice),
        agence: `${car.agency.city}, ${car.agency.name}`,
        gestionnaires: associated.length ? associated.join(", ") : m("tplAllManagers"),
        ajoute_par: actorName,
        lien_voiture: link,
        bouton_voiture: emailButton(m("tplBtnCar"), link),
      },
    });
  }
  await sendTemplate("car_created", recipients);
}

/** Nouvelle réservation : le client (dans la langue de sa réservation), l'administrateur et les gestionnaires de la voiture. */
export async function notifyReservationCreated(reservationId: string) {
  const r = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: { car: true, client: true, pickupAgency: true, returnAgency: true, promotion: true, extras: { with: { extra: true } } },
  });
  if (!r) return;
  const varsFor = async (locale: string | null) => {
    const { e, x, m, date, money, locale: l } = await tr(locale);
    return {
      l,
      m,
      vars: {
        reference: r.reference,
        client_nom: `${r.driverFirstName} ${r.driverLastName}`,
        client_email: r.client.email ?? "",
        client_telephone: r.driverPhone,
        marque: r.car.brand,
        modele: r.car.model,
        annee: String(r.car.year),
        carrosserie: e(`category.${r.car.category}`),
        motorisation: e(`fuel.${r.car.fuel}`),
        transmission: e(`transmission.${r.car.transmission}`),
        immatriculation: r.car.plateNumber,
        date_debut: date(r.startDate),
        date_fin: date(r.endDate),
        jours: String(r.days),
        prix_jour: money(r.dailyPrice),
        options: r.extras.length ? r.extras.map((o) => extraName(o.extra, x, l)).join(", ") : m("tplNone"),
        code_promo: r.promotion?.code ?? "",
        remise: money(r.discountAmount ?? 0),
        total: money(r.totalPrice),
        caution: money(r.deposit),
        agence_depart: r.pickupPlace ?? `${r.pickupAgency.city}, ${r.pickupAgency.name}`,
        agence_retour: r.returnPlace ?? `${r.returnAgency.city}, ${r.returnAgency.name}`,
        numero_vol: r.flightNumber ?? "",
      },
    };
  };
  const recipients = [];
  const c = await varsFor(r.locale);
  // Équipe : administrateur, responsables et gestionnaires de l'agence, gestionnaires et responsables de la voiture.
  const team = await reservationTeam(r.id);
  const clientLink = `${APP_BASE_URL}/${c.l}/account/reservations/${r.id}`;
  const trackId = r.client.email ? await startTracking({ reservationId: r.id, kind: "received", channel: "email", to: r.client.email }) : null;
  recipients.push({ to: r.client.email, locale: c.l, trackId, vars: { ...c.vars, destinataire: r.driverFirstName, lien_reservation: clientLink, bouton_reservation: emailButton(c.m("tplBtnBooking"), clientLink) } });
  for (const s of team) {
    const v = await varsFor(s.locale);
    const link = `${APP_BASE_URL}/${v.l}/${s.role === "admin" ? "admin" : "manager"}/reservations/${r.id}`;
    // Ceux qui décident : deux boutons, accepter ou refuser (la fiche s'ouvre sur la décision). Les autres : voir la réservation.
    const buttons = s.can_decide
      ? `${emailButton(v.m("tplBtnAccept"), `${link}?decide=confirm`)} ${emailButton(v.m("tplBtnRefuse"), `${link}?decide=reject`)}`
      : emailButton(v.m("tplBtnBooking"), link);
    recipients.push({ to: s.email, locale: v.l, vars: { ...v.vars, destinataire: s.name, lien_reservation: link, bouton_reservation: buttons } });
  }
  await sendTemplate("reservation_created", recipients);
}

/** Gestionnaires actifs d'une agence : ses responsables et les gestionnaires qui y sont rattachés. */
export async function agencyStaff(agencyId: number) {
  const [agency] = await db.select().from(agencies).where(eq(agencies.id, agencyId)).limit(1);
  if (!agency) return { agency: null, staff: [] as { managerId: string; email: string; first: string; locale: string | null }[] };
  const members = await db.select({ id: managerAgencies.managerId }).from(managerAgencies).where(eq(managerAgencies.agencyId, agencyId));
  // L'administrateur appartient à toutes les agences.
  const admins = await db.select({ id: managers.id }).from(managers).innerJoin(users, eq(users.id, managers.userId)).where(eq(users.role, "admin"));
  // Les responsables sont des membres (manager_agencies.is_responsible).
  const ids = [...new Set([...members.map((m) => m.id), ...admins.map((m) => m.id)])];
  const rows = ids.length
    ? await db
        .select({ managerId: managers.id, email: users.email, first: managers.firstName, locale: users.preferredLocale })
        .from(managers)
        .innerJoin(users, eq(users.id, managers.userId))
        .where(and(inArray(managers.id, ids), eq(managers.status, "active"), eq(users.status, "active")))
    : [];
  return { agency, staff: rows.filter((r) => r.email).map((r) => ({ ...r, email: r.email! })) };
}

/** Voiture(s) associée(s) à une agence : tous les gestionnaires de l'agence sont prévenus (modèle « Voiture associée à une agence »). */
export async function notifyCarsJoinedAgency(carIds: string[], agencyId: number, actorLabel: string, exceptUserEmail?: string | null) {
  if (!carIds.length) return { sent: 0, failed: 0, skipped: 0 };
  const { agency, staff } = await agencyStaff(agencyId);
  if (!agency) return { sent: 0, failed: 0, skipped: 0 };
  const list = await db.select({ brand: cars.brand, model: cars.model, plate: cars.plateNumber }).from(cars).where(inArray(cars.id, carIds));
  const label = list.map((c) => `${c.brand} ${c.model} (${c.plate})`).join(", ");
  const recipients = [];
  for (const s of staff) {
    if (exceptUserEmail && s.email.toLowerCase() === exceptUserEmail.toLowerCase()) continue;
    const { m, locale } = await tr(s.locale);
    const link = `${APP_BASE_URL}/${locale}/manager/agencies/${agency.id}?tab=cars`;
    recipients.push({
      to: s.email,
      locale,
      vars: {
        destinataire: s.first,
        agence: `${agency.city}, ${agency.name}`,
        nombre_voitures: String(list.length),
        voitures: label,
        ajoute_par: actorLabel,
        lien_agence: link,
        bouton_agence: emailButton(m("tplBtnAgency"), link),
      },
    });
  }
  return sendTemplate("car_agency_assigned", recipients);
}

/** Gestionnaire rattaché à une ou plusieurs agences : les gestionnaires de chacune sont prévenus (modèle « Nouveau gestionnaire d'agence »). */
export async function notifyManagerJoinedAgencies(managerId: string, agencyIds: number[], actorLabel: string) {
  const out = { sent: 0, failed: 0, skipped: 0 };
  const [mgr] = await db
    .select({ civility: managers.civility, first: managers.firstName, last: managers.lastName, phone: managers.phone, email: users.email })
    .from(managers)
    .innerJoin(users, eq(users.id, managers.userId))
    .where(eq(managers.id, managerId))
    .limit(1);
  if (!mgr) return out;
  for (const agencyId of agencyIds) {
    const { agency, staff } = await agencyStaff(agencyId);
    if (!agency) continue;
    const recipients = [];
    for (const s of staff) {
      if (s.managerId === managerId) continue;
      const { e, m, locale } = await tr(s.locale);
      const link = `${APP_BASE_URL}/${locale}/manager/agencies/${agency.id}?tab=managers`;
      recipients.push({
        to: s.email,
        locale,
        vars: {
          destinataire: s.first,
          civilite: e(`civility.${mgr.civility}`),
          prenom: mgr.first,
          nom: mgr.last,
          email: mgr.email ?? "",
          telephone: mgr.phone,
          agence: `${agency.city}, ${agency.name}`,
          ajoute_par: actorLabel,
          lien_agence: link,
          bouton_agence: emailButton(m("tplBtnAgency"), link),
        },
      });
    }
    const r = await sendTemplate("manager_agency_joined", recipients);
    out.sent += r.sent;
    out.failed += r.failed;
    out.skipped += r.skipped;
  }
  return out;
}

/** Variables de l'email marketing pour un destinataire (aussi utilisées par l'aperçu). */
export async function marketingVars(
  r: { civility: "male" | "female" | null; first: string; last: string; locale: string | null },
  c: { message: string | null; code: string; percent: number; endsOn: string | null; minDays: number },
  link: string,
) {
  const { e, m, date, locale } = await tr(r.locale);
  return {
    locale,
    vars: {
      civilite: r.civility ? e(`civility.${r.civility}`) : "",
      prenom: r.first,
      nom: r.last,
      message: c.message ?? "",
      code_promo: c.code,
      remise: `${c.percent} %`,
      date_fin: c.endsOn ? date(c.endsOn) : "—",
      jours_min: String(c.minDays),
      lien_promo: link,
      bouton_promo: emailButton(m("tplBtnPromo"), link),
    },
  };
}

/**
 * Envoie la campagne à ses destinataires (modèle « Email marketing : code de réduction »), chacun dans sa langue.
 * Le bouton de l'email ouvre /api/promo/<jeton> : le code est alors attribué au client.
 */
export async function sendMarketingCampaign(campaignId: number) {
  const [c] = await db
    .select({ id: marketingCampaigns.id, message: marketingCampaigns.message, code: promotions.code, value: promotions.value, endsOn: promotions.endsOn, minDays: promotions.minDays })
    .from(marketingCampaigns)
    .innerJoin(promotions, eq(promotions.id, marketingCampaigns.promotionId))
    .where(eq(marketingCampaigns.id, campaignId))
    .limit(1);
  if (!c) return { sent: 0, failed: 0, skipped: 0 };
  const list = await db
    .select({
      clientId: marketingRecipients.clientId,
      token: marketingRecipients.token,
      email: marketingRecipients.email,
      locale: users.preferredLocale,
      civility: clientProfiles.civility,
      first: clientProfiles.firstName,
      last: clientProfiles.lastName,
      name: users.name,
    })
    .from(marketingRecipients)
    .innerJoin(users, eq(users.id, marketingRecipients.clientId))
    .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
    .where(eq(marketingRecipients.campaignId, campaignId));
  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const r of list) {
    const [first, ...rest] = (r.name ?? "").split(" ");
    const loc = isLocale(r.locale ?? "") ? r.locale! : "fr";
    const link = `${APP_BASE_URL}/api/promo/${r.token}?l=${loc}`;
    const { locale, vars } = await marketingVars(
      { civility: r.civility, first: r.first ?? first ?? "", last: r.last ?? rest.join(" "), locale: r.locale },
      { message: c.message, code: c.code, percent: c.value, endsOn: c.endsOn, minDays: c.minDays },
      link,
    );
    const res = await sendTemplate("marketing_promotion", [{ to: r.email, locale, vars }]).catch(() => ({ sent: 0, failed: 1, skipped: 0 }));
    out.sent += res.sent;
    out.failed += res.failed;
    out.skipped += res.skipped;
    await db
      .update(marketingRecipients)
      .set(res.sent ? { sentAt: new Date() } : { failed: res.failed > 0 })
      .where(and(eq(marketingRecipients.campaignId, campaignId), eq(marketingRecipients.clientId, r.clientId)));
  }
  await db.update(marketingCampaigns).set({ sentCount: out.sent, failedCount: out.failed }).where(eq(marketingCampaigns.id, campaignId));
  return out;
}

/** Qui accepte ou refuse une réservation : l'administrateur, les responsables de l'agence de la voiture et ceux de la voiture. */
export async function reservationDeciders(reservationId: string) {
  return (await reservationTeam(reservationId)).filter((u) => u.can_decide);
}

/**
 * Équipe concernée par une réservation : administrateurs, responsables de l'agence de la voiture,
 * tous les gestionnaires de cette agence, gestionnaires affectés à la voiture et responsables de la voiture.
 * can_decide : peut accepter ou refuser (administrateur, responsable d'agence, responsable de la voiture).
 */
export async function reservationTeam(reservationId: string) {
  const res = await db.execute<{ email: string; name: string; role: "admin" | "manager"; locale: string | null; can_decide: boolean }>(sql`
    WITH r AS (SELECT r.car_id, c.agency_id FROM reservations r JOIN cars c ON c.id = r.car_id WHERE r.id = ${reservationId}),
    deciders AS (
      SELECT ma.manager_id FROM manager_agencies ma, r WHERE ma.agency_id = r.agency_id AND ma.is_responsible
      UNION SELECT cr.manager_id FROM car_responsibles cr, r WHERE cr.car_id = r.car_id
    ),
    watchers AS (
      SELECT ma.manager_id FROM manager_agencies ma, r WHERE ma.agency_id = r.agency_id
      UNION SELECT cm.manager_id FROM car_managers cm, r WHERE cm.car_id = r.car_id
    )
    SELECT DISTINCT ON (lower(u.email)) u.email, COALESCE(m.first_name, u.name, 'Admin') AS name, u.role, u.preferred_locale AS locale,
      (u.role = 'admin' OR m.id IN (SELECT manager_id FROM deciders)) AS can_decide
    FROM users u LEFT JOIN managers m ON m.user_id = u.id
    WHERE u.status = 'active' AND u.deleted_at IS NULL AND u.email IS NOT NULL
      AND (m.id IS NULL OR m.status = 'active')
      AND (u.role = 'admin' OR m.id IN (SELECT manager_id FROM deciders) OR m.id IN (SELECT manager_id FROM watchers))
    ORDER BY lower(u.email), (u.role = 'admin' OR m.id IN (SELECT manager_id FROM deciders)) DESC`);
  return res.rows;
}

/** Demande de prolongation du client : emails à l'équipe qui décide, avec les boutons accepter / refuser. */
export async function notifyExtensionRequest(reservationId: string, extensionId: string, requestedEnd: string) {
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true } });
  if (!r) return;
  for (const s of await reservationDeciders(reservationId)) {
    const { m, date, locale: l } = await tr(s.locale);
    const link = `${APP_BASE_URL}/${l}/${s.role === "admin" ? "admin" : "manager"}/reservations/${r.id}`;
    await sendSimpleEmail("extension_request", s.email, l, m("extSubject", { ref: r.reference }), m("extTitle"), m("extBody", { client: `${r.driverFirstName} ${r.driverLastName}`, car: `${r.car.brand} ${r.car.model}`, from: date(r.endDate), to: date(requestedEnd) }), [
      { label: m("tplBtnAccept"), href: `${link}?extension=${extensionId}&decide=accept` },
      { label: m("tplBtnRefuse"), href: `${link}?extension=${extensionId}&decide=refuse` },
    ]).catch((e) => console.error("[email] prolongation", e));
  }
}

/** Réponse à la demande de prolongation, envoyée au client. */
export async function notifyExtensionDecision(reservationId: string, accepted: boolean, requestedEnd: string, reason?: string | null) {
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true, client: true } });
  if (!r) return;
  await phoneNotifySafe(reservationId, accepted ? "extension_accepted" : "extension_refused", reason);
  if (!r.client.email) return;
  const { m, date, locale: l } = await tr(r.locale);
  await sendSimpleEmail(
    "extension_decision",
    r.client.email,
    l,
    m(accepted ? "extAcceptedSubject" : "extRefusedSubject", { ref: r.reference }),
    m(accepted ? "extAcceptedTitle" : "extRefusedTitle"),
    m(accepted ? "extAcceptedBody" : "extRefusedBody", { car: `${r.car.brand} ${r.car.model}`, to: date(requestedEnd) }) + (reason ? `\n${reason}` : ""),
    [{ label: m("tplBtnBooking"), href: `${APP_BASE_URL}/${l}/account/reservations/${r.id}` }],
  ).catch((e) => console.error("[email] décision prolongation", e));
}

/* ───────────── Comptes clients : inscription, désactivation, réactivation, suppression ───────────── */

/** Nouveau client : email de bienvenue au client, et avis aux administrateurs. */
export async function notifyClientRegistered(userId: string, source: "register" | "booking" | "social" | "staff") {
  const [c] = await db
    .select({ email: users.email, phone: users.phone, name: users.name, locale: users.preferredLocale, first: clientProfiles.firstName, city: clientProfiles.city })
    .from(users)
    .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!c) return;
  const name = c.first ?? c.name?.split(" ")[0] ?? "";
  if (c.email && source !== "staff") {
    const { m, locale } = await tr(c.locale);
    await sendSimpleEmail("client_registered", c.email, locale, m("welcomeSubject"), m("welcomeTitle", { name }), m("welcomeBody"), [
      { label: m("btnMyAccount"), href: `${APP_BASE_URL}/${locale}/account` },
    ]);
  }
  const admins = await db
    .select({ email: users.email, locale: users.preferredLocale })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active"), sql`${users.deletedAt} IS NULL`));
  for (const a of admins) {
    if (!a.email) continue;
    const { m, locale } = await tr(a.locale);
    await sendSimpleEmail(
      "client_registered",
      a.email,
      locale,
      m("newClientSubject", { name: c.name ?? "" }),
      m("newClientTitle"),
      m("newClientBody", { name: c.name ?? "", contact: [c.phone, c.email].filter(Boolean).join(" · "), city: c.city ?? "—", source: m(`source.${source}`) }),
      [{ label: m("btnClient"), href: `${APP_BASE_URL}/${locale}/admin/clients/${userId}` }],
    );
  }
}

/** Compte client désactivé, réactivé ou supprimé : le client est prévenu (s'il a un email). */
export async function notifyClientStatus(userId: string, kind: "deactivated" | "reactivated" | "deleted", reason?: string | null) {
  const [c] = await db
    .select({ email: users.email, name: users.name, locale: users.preferredLocale, first: clientProfiles.firstName })
    .from(users)
    .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!c?.email) return;
  const { m, locale } = await tr(c.locale);
  const name = c.first ?? c.name?.split(" ")[0] ?? "";
  const body = m(`client_${kind}Body`) + (reason && kind === "deactivated" ? `\n\n${m("labelReason")} ${reason}` : "");
  await sendSimpleEmail(
    `client_${kind}`,
    c.email,
    locale,
    m(`client_${kind}Subject`),
    m(`client_${kind}Title`, { name }),
    body,
    kind === "reactivated" ? [{ label: m("btnMyAccount"), href: `${APP_BASE_URL}/${locale}/account` }] : [],
  );
}

/* ───────────── Voitures : modification des données ───────────── */

/** Équipe d'une voiture : administrateurs, gestionnaires et responsables de son agence, gestionnaires et responsables de la voiture. */
export async function carTeam(carId: string) {
  const res = await db.execute<{ email: string; role: "admin" | "manager"; locale: string | null }>(sql`
    WITH c AS (SELECT id, agency_id FROM cars WHERE id = ${carId}),
    ids AS (
      SELECT ma.manager_id FROM manager_agencies ma, c WHERE ma.agency_id = c.agency_id
      UNION SELECT cm.manager_id FROM car_managers cm, c WHERE cm.car_id = c.id
      UNION SELECT cr.manager_id FROM car_responsibles cr, c WHERE cr.car_id = c.id
    )
    SELECT DISTINCT ON (lower(u.email)) u.email, u.role, u.preferred_locale AS locale
    FROM users u LEFT JOIN managers m ON m.user_id = u.id
    WHERE u.status = 'active' AND u.deleted_at IS NULL AND u.email IS NOT NULL AND (m.id IS NULL OR m.status = 'active')
      AND (u.role = 'admin' OR m.id IN (SELECT manager_id FROM ids))
    ORDER BY lower(u.email)`);
  return res.rows;
}

/** Données d'une voiture modifiées : liste des champs changés (ancienne → nouvelle valeur), à l'équipe de la voiture. */
export async function notifyCarUpdated(carId: string, changes: { field: string; from: string; to: string }[], actorLabel: string, exceptEmail?: string | null) {
  if (!changes.length) return;
  const car = await db.query.cars.findFirst({ where: (c, { eq: q }) => q(c.id, carId) });
  if (!car) return;
  for (const s of await carTeam(carId)) {
    if (exceptEmail && s.email.toLowerCase() === exceptEmail.toLowerCase()) continue;
    const { m, locale } = await tr(s.locale);
    const lines = changes.map((c) => `• ${m(`carField.${c.field}`)} : ${c.from || "—"} → ${c.to || "—"}`).join("\n");
    const link = `${APP_BASE_URL}/${locale}/${s.role === "admin" ? "admin" : "manager"}/fleet/${car.id}`;
    await sendSimpleEmail(
      "car_updated",
      s.email,
      locale,
      m("carUpdatedSubject", { car: `${car.brand} ${car.model}`, plate: car.plateNumber }),
      m("carUpdatedTitle", { car: `${car.brand} ${car.model}` }),
      `${m("carUpdatedBody", { actor: actorLabel, plate: car.plateNumber })}\n\n${lines}`,
      [{ label: m("tplBtnCar"), href: link }],
    );
  }
}

/**
 * Contrat co-signé (agence et client) : le contrat final part au client et à l'équipe de la réservation
 * (administrateur, responsables et gestionnaires de l'agence ou de la voiture), avec le lien de téléchargement en PDF.
 */
export async function notifyContractSigned(reservationId: string) {
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true, client: true } });
  if (!r) return;
  const vars = { ref: r.reference, car: `${r.car.brand} ${r.car.model}`, client: `${r.driverFirstName} ${r.driverLastName}` };
  if (r.client.email) {
    const { m, locale: l } = await tr(r.locale);
    const trackId = await startTracking({ reservationId: r.id, kind: "contract_signed", channel: "email", to: r.client.email });
    await sendSimpleEmail("contract_signed", r.client.email, l, m("contractSignedSubject", vars), m("contractSignedTitle"), m("contractSignedBody", vars), [
      { label: m("contractSignedCta"), href: `${APP_BASE_URL}/${l}/contract/${r.id}?download=1` },
    ], trackId).catch((e) => console.error("[email] contrat co-signé", e));
  }
  // WhatsApp ou SMS : clients sans email, ou tous selon Messages automatiques.
  await phoneNotifySafe(reservationId, "contract_signed");
  for (const s of await reservationTeam(reservationId)) {
    const { m, locale: l } = await tr(s.locale);
    await sendSimpleEmail("contract_signed", s.email, l, m("contractSignedSubject", vars), m("contractSignedTitle"), m("contractSignedStaffBody", vars), [
      { label: m("contractSignedCta"), href: `${APP_BASE_URL}/${l}/contract/${r.id}?download=1` },
      { label: m("tplBtnBooking"), href: `${APP_BASE_URL}/${l}/${s.role === "admin" ? "admin" : "manager"}/reservations/${r.id}` },
    ]).catch((e) => console.error("[email] contrat co-signé", e));
  }
}

/** Paiement en ligne reçu : email au client (s'il est activé) et WhatsApp / SMS selon Messages automatiques. */
export async function notifyPaymentReceived(reservationId: string, amountMad: number, paymentRef: string) {
  const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true, client: true } });
  if (!r) return;
  const l = r.locale;
  const amount = formatMoney(amountMad, l);
  await phoneNotifySafe(reservationId, "payment_received", null, amount);
  if (!r.client.email) return;
  const t = await getTranslations({ locale: l, namespace: "AutoMessage" });
  const trackId = await startTracking({ reservationId, kind: "payment_received", channel: "email", to: r.client.email });
  await sendSimpleEmail(
    "payment_received",
    r.client.email,
    l,
    t("payment.subject", { ref: r.reference }),
    t("payment.title"),
    t("payment.body", { name: r.driverFirstName, amount, ref: r.reference, payment: paymentRef, car: `${r.car.brand} ${r.car.model}` }),
    [{ label: t("payment.cta"), href: `${APP_BASE_URL}/${l}/account/reservations/${r.id}` }],
    trackId,
  ).catch((e) => console.error("[email] paiement reçu", e));
}
