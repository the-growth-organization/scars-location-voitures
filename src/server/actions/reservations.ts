"use server";

import { verifyRecaptcha } from "@/server/recaptcha";
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db";
import { agencies, auditLogs, cars, clientProfiles, clientPromotions, reservationExtensions, reservationExtras, reservations, users, type ReservationStatus, type SecondDriver, carInspections } from "@/db/schema";
import { bookingProfileSchema, guestClientSchema, reservationSchema, secondDriverSchema } from "@/lib/validation";
import { auth, signIn } from "@/auth";
import { mintBookingToken } from "@/server/booking-token";
import { getBookingSettings, getProtectionSettings } from "@/server/app-settings";
import { protectionExtension } from "@/lib/rental-pricing";
import { extraName } from "@/lib/pricing";
import { getSiteSettings } from "@/server/site-settings";
import { CLIENT_DOC_KINDS, latestClientDocuments } from "@/server/queries/client-documents";
import { issuePasswordToken } from "@/server/tokens";
import { canValidateReservation } from "@/server/queries/reservations";
import { formatDate, formatMoney, rentalDays, todayISO } from "@/lib/utils";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { assertCarsInScope, assertReservationInScope } from "@/server/agency-scope";
import { APP_BASE_URL, sendReservationEmail } from "@/server/email";
import { phoneNotifySafe } from "@/server/phone-notify";
import { startTracking } from "@/server/message-tracking";
import { notifyClientInvite, notifyClientRegistered, notifyExtensionDecision, notifyExtensionRequest, notifyReservationCreated } from "@/server/notifications";
import { isLocale } from "@/i18n/config";
import { promotionLabel } from "@/server/promotions";
import { serverQuote } from "@/server/rental-quote";

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? "_");
    if (!out[k]) out[k] = i.message;
  }
  return out;
}

/**
 * Email de suivi au client, dans la langue de sa réservation : tous les détails, le lien vers sa réservation,
 * et à la confirmation les lieux de départ et de retour à vérifier et les documents qu'il doit encore fournir.
 */
async function notify(reservationId: string, kind: "received" | "confirmed" | "rejected" | "cancelled", reason?: string | null) {
  const r = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: { car: true, client: true, pickupAgency: true, returnAgency: true, extras: { with: { extra: true } } },
  });
  if (!r) return;
  const l = r.locale;
  const [tb, tx, ta, site, docs] = await Promise.all([
    getTranslations({ locale: l, namespace: "Booking" }),
    getTranslations({ locale: l, namespace: "Extras" }),
    getTranslations({ locale: l, namespace: "Account" }),
    getSiteSettings(),
    latestClientDocuments(r.clientId),
  ]);
  const at = (d: string, time: string | null) => `${formatDate(d, l)}${time ? ` ${time.slice(0, 5)}` : ""}`;
  const missing = CLIENT_DOC_KINDS.filter((k) => !docs[k]).map((k) => ta(`doc.${k}`));
  // Suivi de lecture de l'email (affiché à l'étape concernée de la réservation).
  const trackId = r.client.email ? await startTracking({ reservationId: r.id, kind, channel: "email", to: r.client.email }) : null;
  await sendReservationEmail(kind, {
    trackId,
    to: r.client.email,
    locale: l,
    id: r.id,
    reference: r.reference,
    car: `${r.car.brand} ${r.car.model}`,
    start: at(r.startDate, r.pickupTime),
    end: at(r.endDate, r.returnTime),
    pickup: r.pickupPlace ?? `${r.pickupAgency.city}, ${r.pickupAgency.name}`,
    pickupAddress: r.pickupPlace ? tb("placeHint") : r.pickupAgency.address,
    returnAgency: r.returnPlace ?? `${r.returnAgency.city}, ${r.returnAgency.name}`,
    returnAddress: r.returnPlace ? tb("placeHint") : r.returnAgency.address,
    driver: r.withDriver ? tb("yesDriver") : null,
    extras: r.extras.map((x) => extraName(x.extra, tx, l)).join(", ") || null,
    total: formatMoney(r.totalPrice, l),
    deposit: formatMoney(r.deposit, l),
    reason,
    alternatives: kind === "rejected" ? `${APP_BASE_URL}/${l}/cars?start=${r.startDate}&end=${r.endDate}&dispo=1` : undefined,
    missingDocs: missing,
    replyTo: r.pickupAgency.managerEmail || site.contact.email || null,
  }).catch((e) => console.error("[email]", e));
  // WhatsApp (ou SMS) automatique : clients sans email, ou tous selon Messages automatiques.
  await phoneNotifySafe(r.id, kind, reason);
}

/* ───────────────────────── Côté client ───────────────────────── */

/**
 * Client sans compte : on retrouve sa fiche (même email ou même téléphone, compte sans mot de passe
 * ni connexion sociale) ou on la crée avec le minimum demandé. Un compte protégé par un mot de passe
 * ou une connexion sociale demande de se connecter d'abord.
 */
async function guestClient(input: unknown, locale: string): Promise<{ ok: true; id: string; created: boolean; email: string | null } | { ok: false; error: string; fieldErrors?: Record<string, string> }> {
  const parsed = guestClientSchema.safeParse(input);
  if (!parsed.success) {
    const fe = fieldErrors(parsed.error.issues);
    return { ok: false, error: "validation", fieldErrors: Object.fromEntries(Object.entries(fe).map(([k, v]) => [`guest.${k}`, v])) };
  }
  const g = parsed.data;
  const protectedAccount = (id: string) =>
    db.execute<{ n: number }>(sql`SELECT (SELECT count(*)::int FROM accounts a WHERE a.user_id = ${id}) AS n`).then((r) => (r.rows[0]?.n ?? 0) > 0);
  const findBy = async (where: SQL) => (await db.select({ id: users.id, role: users.role, status: users.status, passwordHash: users.passwordHash, email: users.email }).from(users).where(where).limit(1))[0];
  const existing = g.email ? await findBy(eq(users.email, g.email)) : await findBy(and(eq(users.phone, g.phone), eq(users.role, "client"))!);
  if (existing) {
    if (existing.role !== "client" || existing.status !== "active" || existing.passwordHash || (await protectedAccount(existing.id)))
      return { ok: false, error: "account_exists" };
    // Fiche existante : elle n'est pas modifiée (le conducteur saisi figure sur la réservation).
    await db.insert(clientProfiles).values({ userId: existing.id, civility: g.civility, firstName: g.firstName, lastName: g.lastName, city: g.city, whatsapp: g.whatsapp, idCardNumber: g.idCardNumber, licenseNumber: g.licenseNumber, licenseIssuedOn: g.licenseIssuedOn, idCardIssuedOn: g.idCardIssuedOn }).onConflictDoNothing();
    return { ok: true, id: existing.id, created: false, email: existing.email };
  }
  const id = await db.transaction(async (tx) => {
    const [u] = await tx
      .insert(users)
      .values({ role: "client", name: `${g.firstName} ${g.lastName}`, email: g.email, phone: g.phone, preferredLocale: isLocale(locale) ? locale : "fr" })
      .returning({ id: users.id });
    await tx.insert(clientProfiles).values({ userId: u.id, civility: g.civility, firstName: g.firstName, lastName: g.lastName, city: g.city, whatsapp: g.whatsapp, idCardNumber: g.idCardNumber, licenseNumber: g.licenseNumber, licenseIssuedOn: g.licenseIssuedOn, idCardIssuedOn: g.idCardIssuedOn });
    await tx.insert(auditLogs).values({ actorId: u.id, entity: "client", entityId: u.id, action: "create", changes: { source: "booking", city: g.city } });
    return u.id;
  });
  return { ok: true, id, created: true, email: g.email };
}

/**
 * Prix recalculé côté serveur (tarifs en base, promotion de la voiture, suppléments, chauffeur, code promo)
 * puis enregistrement de la réservation. Partagé par la réservation du client et celle créée par l'équipe.
 */
async function persistReservation(
  r: z.infer<typeof reservationSchema>,
  car: typeof cars.$inferSelect,
  clientId: string,
  locale: string,
  prof: z.infer<typeof bookingProfileSchema> | null,
  staffOnlyAllowed = false,
  createdBy: string | null = null,
) {
    // Le prix est toujours recalculé côté serveur à partir des tarifs et réglages en base (jamais celui du navigateur).
    const [pickupAgency, returnAgency] = await Promise.all([
      db.select({ city: agencies.city }).from(agencies).where(eq(agencies.id, r.pickupAgencyId)).limit(1).then((x) => x[0]),
      db.select({ city: agencies.city }).from(agencies).where(eq(agencies.id, r.returnAgencyId)).limit(1).then((x) => x[0]),
    ]);
    const pickupCity = r.pickupPlace || pickupAgency?.city || null;
    const returnCity = r.returnPlace || returnAgency?.city || null;
    const q = await serverQuote(car, {
      startDate: r.startDate,
      endDate: r.endDate,
      extras: r.extras,
      withDriver: r.withDriver,
      staffOnlyAllowed,
      protectionCode: r.protectionCode,
      youngDriver: r.youngDriver,
      pickupCity,
      returnCity,
      promoCode: r.promoCode,
      clientId,
      locale,
    });
    if (q.promoInvalid) return { ok: false as const, error: "promo_invalid", fieldErrors: { promoCode: "promo_invalid" } as Record<string, string> };
    if (r.protectionCode && !q.offer) return { ok: false as const, error: "validation", fieldErrors: { protectionCode: "required" } as Record<string, string> };
    const { days, carPromo, dailyPrice, extrasTotal, driverTotal, discount, total, promo, bookingCfg } = q;
    const chosen = q.chosenExtras;

    const createdRow = await db.transaction(async (tx) => {
      const [{ seq }] = (
        await tx.execute<{ seq: string }>(sql`SELECT nextval('reservation_ref_seq')::text AS seq`)
      ).rows;
      const reference = `SCR-${r.startDate.slice(0, 4)}-${seq.padStart(6, "0")}`;
      const [row] = await tx
        .insert(reservations)
        .values({
          reference,
          carId: car.id,
          clientId,
          pickupAgencyId: r.pickupAgencyId,
          returnAgencyId: r.returnAgencyId,
          startDate: r.startDate,
          endDate: r.endDate,
          days,
          dailyPrice,
          carPromoPercent: carPromo,
          extrasTotal,
          promotionId: promo?.id ?? null,
          discountAmount: discount,
          totalPrice: total,
          deposit: q.deposit,
          franchise: q.franchise,
          tierPercent: q.tierPct,
          protectionCode: q.offer?.code ?? null,
          protectionName: q.offer?.name ?? null,
          protectionTotal: q.protectionTotal,
          youngDriverFee: q.youngFee,
          returnCity: q.returnFee ? returnCity : null,
          returnDistanceKm: q.returnFee?.km ?? null,
          returnFee: q.returnFee?.fee ?? 0,
          driverFirstName: r.driverFirstName,
          driverLastName: r.driverLastName,
          driverPhone: r.driverPhone,
          driverLicenseNumber: r.driverLicenseNumber,
          driverBirthDate: r.driverBirthDate,
          flightNumber: r.flightNumber || null,
          clientNote: r.clientNote || null,
          pickupTime: r.pickupTime,
          returnTime: r.returnTime,
          withDriver: r.withDriver,
          driverTotal,
          pickupPlace: r.pickupPlace,
          returnPlace: r.returnPlace,
          locale: isLocale(locale) ? locale : "fr",
          createdBy,
        })
        .returning({ id: reservations.id, reference: reservations.reference, status: reservations.status });
      if (chosen.length)
        await tx.insert(reservationExtras).values(chosen.map((x) => ({ reservationId: row.id, extraId: x.id, unitPricePerDay: x.pricePerDay, pricing: x.pricing })));
      await tx.update(users).set({ phone: r.driverPhone }).where(and(eq(users.id, clientId), sql`${users.phone} IS NULL`));
      // Conditions acceptées : inscription à la newsletter (mentionnée dans les conditions de location).
      await tx.update(clientProfiles).set({ newsletterAt: new Date() }).where(and(eq(clientProfiles.userId, clientId), isNull(clientProfiles.newsletterAt)));
      if (prof) {
        await tx
          .insert(clientProfiles)
          .values({ userId: clientId, ...prof })
          // N° vides : on garde ceux déjà enregistrés.
          .onConflictDoUpdate({
            target: clientProfiles.userId,
            set: {
              ...prof,
              idCardNumber: prof.idCardNumber ?? sql`${clientProfiles.idCardNumber}`,
              licenseNumber: prof.licenseNumber ?? sql`${clientProfiles.licenseNumber}`,
              licenseIssuedOn: prof.licenseIssuedOn ?? sql`${clientProfiles.licenseIssuedOn}`,
              idCardIssuedOn: prof.idCardIssuedOn ?? sql`${clientProfiles.idCardIssuedOn}`,
              updatedAt: new Date(),
            },
          });
        await tx.update(users).set({ phone: prof.phone, name: `${prof.firstName} ${prof.lastName}` }).where(eq(users.id, clientId));
      }
      // Code attribué par une campagne : il est consommé par cette réservation.
      if (promo?.restricted)
        await tx
          .update(clientPromotions)
          .set({ usedAt: new Date(), reservationId: row.id })
          .where(and(eq(clientPromotions.clientId, clientId), eq(clientPromotions.promotionId, promo.id), isNull(clientPromotions.usedAt)));
      return row;
    });

    return { ok: true as const, row: createdRow, bookingCfg };
}

export async function createReservation(
  input: unknown,
  recaptcha?: string,
  guest?: unknown,
  /** Client connecté : informations complétées (numéro de carte d'identité, permis…) */
  profile?: unknown,
): Promise<ActionResult<{ id: string; reference: string; guest: boolean; invited: boolean; signedIn: boolean; responseHours: number }>> {
  try {
    const session = await auth();
    const signedIn = session?.user?.role === "client" ? session.user : null;
    // L'équipe ne réserve pas depuis le site public avec son compte.
    if (session?.user && !signedIn) return { ok: false, error: "forbidden" };
    if (!signedIn && !guest) return { ok: false, error: "unauthenticated" };
    if (!(await verifyRecaptcha(recaptcha, "booking"))) return { ok: false, error: "captcha" };
    const locale = await getLocale();
    const parsed = reservationSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation", fieldErrors: fieldErrors(parsed.error.issues) };
    const r = parsed.data;
    if (r.startDate < todayISO()) return { ok: false, error: "validation", fieldErrors: { startDate: "pastDate" } };

    const [car] = await db.select().from(cars).where(and(eq(cars.id, r.carId), eq(cars.status, "active"))).limit(1);
    if (!car) return { ok: false, error: "car_unavailable" };
    // Agence de la voiture fermée, ou agence de départ / retour fermée : réservation impossible.
    const open = await db.select({ id: agencies.id }).from(agencies).where(and(inArray(agencies.id, [car.agencyId, r.pickupAgencyId, r.returnAgencyId]), eq(agencies.isActive, true)));
    if (new Set(open.map((a) => a.id)).size < new Set([car.agencyId, r.pickupAgencyId, r.returnAgencyId]).size) return { ok: false, error: "car_unavailable" };
    const agencyRows = await db
      .select({ id: agencies.id })
      .from(agencies)
      .where(and(inArray(agencies.id, [r.pickupAgencyId, r.returnAgencyId]), eq(agencies.isActive, true)));
    if (agencyRows.length !== new Set([r.pickupAgencyId, r.returnAgencyId]).size) return { ok: false, error: "validation" };

    // Client connecté : il complète ses informations (après une connexion sociale notamment).
    let prof: z.infer<typeof bookingProfileSchema> | null = null;
    if (signedIn && profile) {
      const pp = bookingProfileSchema.safeParse(profile);
      if (!pp.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(Object.entries(fieldErrors(pp.error.issues)).map(([k, v]) => [`profile.${k}`, v])) };
      prof = pp.data;
    }
    // Règle de l'administrateur : n° de CIN et de permis obligatoires dès la réservation.
    const rules = await getBookingSettings();
    if (rules.idsAtBooking) {
      const ids = signedIn ? prof : (guest as { idCardNumber?: string; licenseNumber?: string } | undefined);
      const missingIds: Record<string, string> = {};
      const prefix = signedIn ? "profile." : "guest.";
      if (!String(ids?.idCardNumber ?? "").trim()) missingIds[`${prefix}idCardNumber`] = "required";
      if (!String(ids?.licenseNumber ?? "").trim()) missingIds[`${prefix}licenseNumber`] = "required";
      // Client connecté sans saisie : ses numéros déjà enregistrés suffisent.
      if (signedIn && Object.keys(missingIds).length) {
        const [have] = await db.select({ cin: clientProfiles.idCardNumber, lic: clientProfiles.licenseNumber }).from(clientProfiles).where(eq(clientProfiles.userId, signedIn.id)).limit(1);
        if (have?.cin) delete missingIds["profile.idCardNumber"];
        if (have?.lic) delete missingIds["profile.licenseNumber"];
      }
      if (Object.keys(missingIds).length) return { ok: false, error: "validation", fieldErrors: missingIds };
    }
    // Identification : client connecté, ou nouveau client (fiche créée ou retrouvée).
    let clientId: string;
    let created = false;
    let guestEmail: string | null = null;
    if (signedIn) clientId = signedIn.id;
    else {
      const g = await guestClient(guest, locale);
      if (!g.ok) return { ok: false, error: g.error, fieldErrors: g.fieldErrors };
      clientId = g.id;
      created = g.created;
      guestEmail = g.email;
    }
    // Liste noire : le client ne peut plus réserver.
    if (await isBlacklisted(clientId)) return { ok: false, error: "client_blacklisted" };

    const saved = await persistReservation(r, car, clientId, locale, prof);
    if (!saved.ok) return { ok: false, error: saved.error, fieldErrors: saved.fieldErrors };
    const createdRow = saved.row;
    const bookingCfg = saved.bookingCfg;

    // Modèle "Réservation" (Administration) : client, administrateur et gestionnaires de la voiture.
    await notifyReservationCreated(createdRow.id).catch((e) => console.error("[email] réservation", e));
    await phoneNotifySafe(createdRow.id, "received");
    if (created) await notifyClientRegistered(clientId, "booking").catch((e) => console.error("[email] inscription", e));
    // Nouveau client avec un email : lien pour choisir son mot de passe et suivre sa réservation.
    let invited = false;
    if (created && guestEmail) {
      const token = await issuePasswordToken(clientId, "invite");
      const res = await notifyClientInvite(clientId, token, "Dizy Cars", `/account/reservations/${createdRow.id}`).catch((e) => {
        console.error("[email] invitation client", e);
        return null;
      });
      invited = Boolean(res?.sent);
    }
    // Nouvelle fiche créée à l'instant : le client est connecté pour suivre sa réservation.
    let nowSignedIn = Boolean(signedIn);
    if (created) {
      try {
        await signIn("booking-token", { token: mintBookingToken(clientId), redirect: false });
        nowSignedIn = true;
      } catch (e) {
        console.error("[auth] connexion après réservation", e);
      }
    }
    revalidatePath(`/${locale}/account`);
    return { ok: true, data: { id: createdRow.id, reference: createdRow.reference, guest: !signedIn, invited, signedIn: nowSignedIn, responseHours: bookingCfg.responseHours } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function cancelOwnReservation(id: string, reason?: string): Promise<ActionResult> {
  try {
    const user = await assertRole(["client"]);
    const [row] = await db
      .update(reservations)
      .set({ status: "cancelled", cancelledAt: new Date(), cancelReason: reason?.trim() || null })
      .where(and(eq(reservations.id, id), eq(reservations.clientId, user.id), inArray(reservations.status, ["pending", "confirmed"])))
      .returning({ id: reservations.id });
    if (!row) return { ok: false, error: "invalid_transition" };
    await notify(row.id, "cancelled", reason);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/* ─────────────────────── Côté gestionnaire / admin ─────────────────────── */

const TRANSITIONS: Record<string, { from: ReservationStatus[]; to: ReservationStatus }> = {
  confirm: { from: ["pending"], to: "confirmed" },
  reject: { from: ["pending"], to: "rejected" },
  pickup: { from: ["confirmed"], to: "ongoing" },
  return: { from: ["ongoing"], to: "completed" },
  cancel: { from: ["pending", "confirmed"], to: "cancelled" },
};

async function isBlacklisted(clientId: string) {
  const [p] = await db.select({ at: clientProfiles.blacklistedAt }).from(clientProfiles).where(eq(clientProfiles.userId, clientId)).limit(1);
  return Boolean(p?.at);
}

const licenseSchema = z.object({
  number: z.string().trim().min(3, "required").max(64),
  expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "required"),
  checked: z.literal(true),
});

export async function transitionReservation(
  id: string,
  action: keyof typeof TRANSITIONS,
  opts: { reason?: string; internalNote?: string; license?: unknown } = {},
): Promise<ActionResult> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    const tr = TRANSITIONS[action];
    if (!tr) return { ok: false, error: "validation" };
    // Gestionnaire rattaché à des agences : seulement les réservations des voitures de son périmètre.
    await assertReservationInScope(staff, id);
    // Valider (confirmer ou refuser) : l'administrateur ou le responsable de l'agence de départ.
    if ((action === "confirm" || action === "reject") && !(await canValidateReservation(staff, id))) return { ok: false, error: "validation_reserved" };
    const now = new Date();
    const patch: Partial<typeof reservations.$inferInsert> = { status: tr.to };
    const [cur] = await db.select({ clientId: reservations.clientId, endDate: reservations.endDate }).from(reservations).where(eq(reservations.id, id)).limit(1);
    if (!cur) return { ok: false, error: "not_found" };
    // Client sur liste noire : pas de confirmation ni de remise des clés.
    if ((action === "confirm" || action === "pickup") && (await isBlacklisted(cur.clientId))) return { ok: false, error: "client_blacklisted" };
    // Règle de l'administrateur : CIN et permis (recto et verso) déposés avant la remise des clés.
    if (action === "pickup" && (await getBookingSettings()).docsBeforePickup) {
      const docs = await latestClientDocuments(cur.clientId);
      if (CLIENT_DOC_KINDS.some((k) => !docs[k])) return { ok: false, error: "docs_required" };
    }
    // Remise des clés : le permis doit avoir été vérifié, et rester valable jusqu'au retour.
    if (action === "pickup") {
      const lic = licenseSchema.safeParse(opts.license);
      if (!lic.success) return { ok: false, error: "license_required" };
      if (lic.data.expiresOn < cur.endDate) return { ok: false, error: "license_expired" };
      Object.assign(patch, { licenseCheckedAt: now, licenseCheckedBy: staff.id, driverLicenseNumber: lic.data.number, driverLicenseExpiresOn: lic.data.expiresOn });
      await db
        .update(clientProfiles)
        .set({ licenseNumber: lic.data.number, licenseExpiresOn: lic.data.expiresOn })
        .where(eq(clientProfiles.userId, cur.clientId));
    }
    // État des lieux obligatoire : de départ avant de confirmer, de retour avant d'enregistrer la restitution.
    if (action === "confirm" || action === "return") {
      const kind = action === "confirm" ? "departure" : "return";
      const [ins] = await db
        .select({ id: carInspections.id })
        .from(carInspections)
        .where(and(eq(carInspections.reservationId, id), eq(carInspections.kind, kind)))
        .limit(1);
      if (!ins) return { ok: false, error: action === "confirm" ? "inspection_departure_required" : "inspection_return_required" };
    }
    if (action === "confirm") Object.assign(patch, { confirmedAt: now, handledBy: staff.id });
    if (action === "reject") Object.assign(patch, { handledBy: staff.id, cancelReason: opts.reason?.trim() || null, cancelledAt: now });
    if (action === "pickup") Object.assign(patch, { pickedUpAt: now });
    if (action === "return") Object.assign(patch, { returnedAt: now });
    if (action === "cancel") Object.assign(patch, { cancelledAt: now, cancelReason: opts.reason?.trim() || null });
    if (opts.internalNote !== undefined) patch.internalNote = opts.internalNote.trim() || null;

    // Le "WHERE status IN (...)" rend la transition atomique : deux gestionnaires ne peuvent pas confirmer en même temps.
    const [row] = await db
      .update(reservations)
      .set(patch)
      .where(and(eq(reservations.id, id), inArray(reservations.status, tr.from)))
      .returning({ id: reservations.id });
    if (!row) return { ok: false, error: "invalid_transition" };

    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: id, action, changes: { reason: opts.reason, internalNote: opts.internalNote, license: action === "pickup" ? opts.license : undefined } });
    if (action === "confirm") await notify(id, "confirmed");
    if (action === "reject") await notify(id, "rejected", opts.reason);
    if (action === "cancel") await notify(id, "cancelled", opts.reason);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveInternalNote(id: string, note: string): Promise<ActionResult> {
  try {
    await assertRole(["admin", "manager"]);
    await db.update(reservations).set({ internalNote: note.trim() || null }).where(eq(reservations.id, id));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Deuxième conducteur inscrit au contrat (null pour le retirer). */
export async function saveSecondDriver(id: string, input: unknown | null): Promise<ActionResult> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    let value: SecondDriver | null = null;
    if (input !== null) {
      const p = secondDriverSchema.safeParse(input);
      if (!p.success) return { ok: false, error: "validation", fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])) };
      value = p.data;
    }
    await db.update(reservations).set({ secondDriver: value, updatedAt: new Date() }).where(eq(reservations.id, id));
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: id, action: "second_driver", changes: value ?? {} });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Aperçu du prix calculé par le serveur (code promo ou promotion automatique, frais de retour) ; le montant final
 * est toujours recalculé à la réservation.
 */
export async function previewQuote(input: {
  code?: string;
  carId: string;
  startDate: string;
  endDate: string;
  extras: number[];
  withDriver?: boolean;
  protectionCode?: string | null;
  youngDriver?: boolean;
  pickupCity?: string | null;
  returnCity?: string | null;
}) {
  const days = rentalDays(input.startDate, input.endDate);
  if (days < 1 || !/^[0-9a-f-]{36}$/i.test(input.carId)) return { ok: false as const };
  const [car] = await db.select().from(cars).where(and(eq(cars.id, input.carId), eq(cars.status, "active"))).limit(1);
  if (!car) return { ok: false as const };
  // Aperçu : un code réservé est vérifié pour le client connecté ; avant identification, il l'est à la réservation.
  const session = await auth();
  const clientId = session?.user?.role === "client" ? session.user.id : null;
  const q = await serverQuote(car, { ...input, extras: input.extras ?? [], promoCode: input.code, clientId, trustRestricted: !clientId, locale: await getLocale() });
  return {
    ok: true as const,
    promoInvalid: q.promoInvalid,
    promo: q.promo ? { code: q.promo.target === "code" ? q.promo.code : null, label: promotionLabel({ ...q.promo, code: q.promo.target === "code" ? q.promo.code : q.promo.label }), auto: q.promo.target !== "code" } : null,
    discount: q.discount,
    total: q.total,
    returnFee: q.returnFee,
    deposit: q.deposit,
    franchise: q.franchise,
  };
}

/** Vérifie un code promo pour l'aperçu du prix (compatibilité : voir previewQuote). */
export async function checkPromoCode(input: { code: string; carId: string; startDate: string; endDate: string; extras: number[]; withDriver?: boolean }) {
  const r = await previewQuote(input);
  if (!r.ok || r.promoInvalid || !r.promo?.code) return { ok: false as const };
  return { ok: true as const, code: r.promo.code, label: r.promo.label, discount: r.discount };
}

/**
 * Prolongation d'une location confirmée ou en cours : nouvelle date de retour, prix recalculé avec le même
 * prix par jour et les mêmes options. La base refuse si la voiture est déjà réservée sur les nouveaux jours.
 */
/** Prolonge une location (nouvelle date de retour, prix recalculé). La base refuse si les jours ajoutés sont déjà réservés. */
async function applyExtension(id: string, newEndDate: string, actorId: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newEndDate)) return { ok: false as const, error: "validation", fieldErrors: { endDate: "date" } };
    const [r] = await db.select().from(reservations).where(eq(reservations.id, id)).limit(1);
    if (!r) return { ok: false as const, error: "not_found" };
    if (!["confirmed", "ongoing"].includes(r.status)) return { ok: false as const, error: "invalid_transition" };
    if (newEndDate <= r.endDate) return { ok: false as const, error: "validation", fieldErrors: { endDate: "dateOrder" } };
    const days = rentalDays(r.startDate, newEndDate);
    const added = days - r.days;
    const ex = await db.select({ unit: reservationExtras.unitPricePerDay, qty: reservationExtras.quantity, pricing: reservationExtras.pricing }).from(reservationExtras).where(eq(reservationExtras.reservationId, id));
    // Suppléments « une fois » : déjà comptés ; ceux par jour et le chauffeur s'ajoutent pour les jours en plus.
    const extrasPerDay = ex.filter((x) => x.pricing === "per_day").reduce((sum, x) => sum + x.unit * x.qty, 0);
    const driverPerDay = r.withDriver && r.days > 0 ? r.driverTotal / r.days : 0;
    const extrasTotal = r.extrasTotal + extrasPerDay * added;
    const driverTotal = r.driverTotal + driverPerDay * added;
    // Protection : facturée aussi sur les jours ajoutés, dans la limite du nombre de jours facturés au maximum.
    const { maxBilledDays } = await getProtectionSettings();
    const protectionAdded = protectionExtension(r.protectionTotal, r.days, days, maxBilledDays);
    const protectionTotal = r.protectionTotal + protectionAdded;
    const total = r.totalPrice + (r.dailyPrice + extrasPerDay + driverPerDay) * added + protectionAdded;
    await db
      .update(reservations)
      .set({ endDate: newEndDate, days, extrasTotal, driverTotal, protectionTotal, totalPrice: total, originalEndDate: r.originalEndDate ?? r.endDate, extendedAt: new Date() })
      .where(eq(reservations.id, id));
    await db.insert(auditLogs).values({ actorId, entity: "reservation", entityId: id, action: "extend", changes: { from: r.endDate, to: newEndDate, days, total } });
    return { ok: true as const, data: { days, total } };
}

/**
 * Prolongation d'une location confirmée ou en cours par l'équipe : nouvelle date de retour, prix recalculé avec le même
 * prix par jour et les mêmes options. La base refuse si la voiture est déjà réservée sur les nouveaux jours.
 */
export async function extendReservation(id: string, newEndDate: string): Promise<ActionResult<{ days: number; total: number }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    await assertReservationInScope(staff, id);
    const res = await applyExtension(id, newEndDate, staff.id);
    if (res.ok) revalidatePath("/", "layout");
    return res;
  } catch (err) {
    return toActionError(err);
  }
}

/** Le client demande une prolongation : elle attend l'accord de l'administrateur ou d'un responsable. */
export async function requestExtension(id: string, newEndDate: string, note?: string): Promise<ActionResult> {
  try {
    const user = await assertRole(["client"]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newEndDate)) return { ok: false, error: "validation", fieldErrors: { endDate: "date" } };
    const [r] = await db.select().from(reservations).where(and(eq(reservations.id, id), eq(reservations.clientId, user.id))).limit(1);
    if (!r) return { ok: false, error: "not_found" };
    if (!["pending", "confirmed", "ongoing"].includes(r.status)) return { ok: false, error: "invalid_transition" };
    if (newEndDate <= r.endDate) return { ok: false, error: "validation", fieldErrors: { endDate: "dateOrder" } };
    const [open] = await db.select({ id: reservationExtensions.id }).from(reservationExtensions).where(and(eq(reservationExtensions.reservationId, id), eq(reservationExtensions.status, "pending"))).limit(1);
    if (open) return { ok: false, error: "extension_pending" };
    // Les jours demandés doivent être libres.
    const [clash] = await db
      .select({ id: reservations.id })
      .from(reservations)
      .where(and(eq(reservations.carId, r.carId), sql`${reservations.id} <> ${id}`, inArray(reservations.status, ["pending", "confirmed", "ongoing"]), sql`${reservations.startDate} < ${newEndDate}`, sql`${reservations.endDate} > ${r.endDate}`))
      .limit(1);
    if (clash) return { ok: false, error: "overlap" };
    const [row] = await db
      .insert(reservationExtensions)
      .values({ reservationId: id, fromEndDate: r.endDate, requestedEndDate: newEndDate, note: note?.trim().slice(0, 1000) || null, requestedBy: user.id })
      .returning({ id: reservationExtensions.id });
    await db.insert(auditLogs).values({ actorId: user.id, entity: "reservation", entityId: id, action: "extension_request", changes: { to: newEndDate } });
    await notifyExtensionRequest(id, row.id, newEndDate).catch((e) => console.error("[email] prolongation", e));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** L'équipe accepte (la location est prolongée) ou refuse la demande de prolongation du client. */
export async function decideExtension(extensionId: string, accept: boolean, reason?: string): Promise<ActionResult> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    const [ext] = await db.select().from(reservationExtensions).where(eq(reservationExtensions.id, extensionId)).limit(1);
    if (!ext) return { ok: false, error: "not_found" };
    if (ext.status !== "pending") return { ok: false, error: "invalid_transition" };
    await assertReservationInScope(staff, ext.reservationId);
    if (!(await canValidateReservation(staff, ext.reservationId))) return { ok: false, error: "validation_reserved" };
    if (accept) {
      const res = await applyExtension(ext.reservationId, ext.requestedEndDate, staff.id);
      if (!res.ok) return res;
    }
    await db
      .update(reservationExtensions)
      .set({ status: accept ? "accepted" : "refused", decidedBy: staff.id, decidedAt: new Date(), reason: reason?.trim() || null })
      .where(eq(reservationExtensions.id, extensionId));
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: ext.reservationId, action: accept ? "extension_accept" : "extension_refuse", changes: { to: ext.requestedEndDate, reason } });
    await notifyExtensionDecision(ext.reservationId, accept, ext.requestedEndDate, reason).catch((e) => console.error("[email] décision prolongation", e));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/* ───────────────────────── Côté équipe ───────────────────────── */

const staffClientSchema = z.union([z.object({ id: z.string().uuid() }), z.object({ new: guestClientSchema })]);

/**
 * Réservation créée par l'administrateur ou un gestionnaire pour un client (existant ou nouveau).
 * Elle commence en attente, comme une réservation du site. Le client qui a un email reçoit le récapitulatif
 * et, s'il n'a pas encore de mot de passe, le lien pour le choisir et ouvrir sa réservation. Sans email,
 * la fiche propose les messages WhatsApp (lien d'accès, puis contrat à signer après confirmation).
 */
export async function createStaffReservation(input: unknown, clientInput: unknown): Promise<ActionResult<{ id: string; reference: string; emailed: boolean }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    const c = staffClientSchema.safeParse(clientInput);
    if (!c.success) {
      const fe = fieldErrors(c.error.issues);
      return { ok: false, error: "validation", fieldErrors: Object.fromEntries(Object.entries(fe).map(([k, v]) => [`client.${k.replace(/^new\./, "")}`, v])) };
    }
    // Conducteur par défaut : le client (fiche existante ou nouveau client saisi), sauf saisie différente.
    const known =
      "id" in c.data
        ? (
            await db
              .select({ id: users.id, first: clientProfiles.firstName, last: clientProfiles.lastName, license: clientProfiles.licenseNumber, birth: clientProfiles.birthDate, phone: users.phone })
              .from(users)
              .leftJoin(clientProfiles, eq(clientProfiles.userId, users.id))
              .where(and(eq(users.id, c.data.id), eq(users.role, "client"), isNull(users.deletedAt)))
              .limit(1)
          )[0]
        : { id: null, first: c.data.new.firstName, last: c.data.new.lastName, license: null, birth: null, phone: c.data.new.phone };
    if (!known) return { ok: false, error: "not_found" };
    const raw = input as Record<string, unknown>;
    const filled = (v: unknown, d: unknown) => (typeof v === "string" && v.trim() ? v : d);
    const parsed = reservationSchema.safeParse({
      ...raw,
      driverFirstName: filled(raw.driverFirstName, known.first ?? ""),
      driverLastName: filled(raw.driverLastName, known.last ?? ""),
      driverPhone: filled(raw.driverPhone, known.phone ?? ""),
      driverLicenseNumber: filled(raw.driverLicenseNumber, known.license ?? ""),
      driverBirthDate: filled(raw.driverBirthDate, known.birth ?? ""),
      acceptTerms: true,
    });
    if (!parsed.success) return { ok: false, error: "validation", fieldErrors: fieldErrors(parsed.error.issues) };
    const r = parsed.data;
    if (r.startDate < todayISO()) return { ok: false, error: "validation", fieldErrors: { startDate: "pastDate" } };
    await assertCarsInScope(staff, [r.carId]);
    const [car] = await db.select().from(cars).where(and(eq(cars.id, r.carId), eq(cars.status, "active"))).limit(1);
    if (!car) return { ok: false, error: "car_unavailable" };

    // Client : fiche existante, ou nouvelle fiche (retrouvée par email ou téléphone si elle existe déjà).
    let clientId: string;
    let created = false;
    const uiLocale = await getLocale();
    if (known.id) clientId = known.id;
    else {
      const g = (c.data as { new: z.infer<typeof guestClientSchema> }).new;
      const [existing] = await db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(g.email ? eq(users.email, g.email) : and(eq(users.phone, g.phone), eq(users.role, "client")))
        .limit(1);
      if (existing && existing.role !== "client") return { ok: false, error: "account_exists" };
      if (existing) clientId = existing.id;
      else {
        clientId = await db.transaction(async (tx) => {
          const [u] = await tx
            .insert(users)
            .values({ role: "client", name: `${g.firstName} ${g.lastName}`, email: g.email, phone: g.phone, preferredLocale: isLocale(uiLocale) ? uiLocale : "fr" })
            .returning({ id: users.id });
          await tx.insert(clientProfiles).values({ userId: u.id, civility: g.civility, firstName: g.firstName, lastName: g.lastName, city: g.city, whatsapp: g.whatsapp, createdBy: staff.id });
          await tx.insert(auditLogs).values({ actorId: staff.id, entity: "client", entityId: u.id, action: "create", changes: { source: "staff_booking", city: g.city } });
          return u.id;
        });
        created = true;
      }
    }
    if (await isBlacklisted(clientId)) return { ok: false, error: "client_blacklisted" };
    const [p] = await db
      .select({ email: users.email, locale: users.preferredLocale, hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL` })
      .from(users)
      .where(eq(users.id, clientId))
      .limit(1);
    const locale = p?.locale && isLocale(p.locale) ? p.locale : await getLocale();
    const saved = await persistReservation(r, car, clientId, locale, null, true, staff.id);
    if (!saved.ok) return { ok: false, error: saved.error, fieldErrors: saved.fieldErrors };
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: saved.row.id, action: "create", changes: { source: "staff", clientId } });

    // Emails : équipe et client (s'il a un email) ; invitation à choisir un mot de passe si besoin.
    await notifyReservationCreated(saved.row.id).catch((e) => console.error("[email] réservation", e));
    await phoneNotifySafe(saved.row.id, saved.row.status === "confirmed" ? "confirmed" : "received");
    if (created) await notifyClientRegistered(clientId, "booking").catch((e) => console.error("[email] inscription", e));
    let emailed = false;
    if (p?.email) {
      emailed = true;
      if (!p.hasPassword) {
        const token = await issuePasswordToken(clientId, "invite");
        await notifyClientInvite(clientId, token, staff.name ?? "Dizy Cars", `/account/reservations/${saved.row.id}`).catch((e) => console.error("[email] invitation", e));
      }
    }
    revalidatePath("/", "layout");
    return { ok: true, data: { id: saved.row.id, reference: saved.row.reference, emailed } };
  } catch (err) {
    return toActionError(err);
  }
}
