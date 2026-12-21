import { isPossiblePhoneNumber } from "libphonenumber-js/min";
import { z } from "zod";
import { carCategoryEnum, fuelEnum, transmissionEnum } from "@/db/schema";

/** Schémas partagés navigateur/serveur. Les messages sont des clés du namespace "Errors". */
export const PHONE_RE = /^\+?[0-9 ().-]{8,20}$/;
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isoDate = z.string().regex(ISO_DATE_RE, "date");
/** Numéro international (+212…) plausible pour le pays de son indicatif. */
const phone = z
  .string()
  .trim()
  .regex(PHONE_RE, "phone")
  .refine((v) => isPossiblePhoneNumber(v.startsWith("+") ? v : `+${v}`), "phone");
const required = (max = 120) => z.string().trim().min(1, "required").max(max);
/** Vide (ou absent) → null, pour les champs facultatifs. */
const emptyToNullR = (v: unknown) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v);

function yearsBetween(birth: string, ref = new Date()) {
  const b = new Date(`${birth}T00:00:00Z`);
  let age = ref.getUTCFullYear() - b.getUTCFullYear();
  const m = ref.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

export const managerSchema = z.object({
  civility: z.enum(["male", "female"], { message: "required" }),
  lastName: required(),
  firstName: required(),
  email: z.string().trim().toLowerCase().email("email"),
  phone,
  whatsapp: phone,
  city: required(),
  birthDate: isoDate.refine((d) => yearsBetween(d) >= 18, "minAge18"),
  maritalStatus: z.enum(["married", "widowed", "single"]).nullable().optional(),
  workStartDate: isoDate,
  contractType: z.enum(["cdi", "cdd", "freelance"], { message: "required" }),
});
export type ManagerInput = z.infer<typeof managerSchema>;
/** Fiche de l'administrateur : mêmes informations qu'un gestionnaire, sans contrat. */
export const adminProfileSchema = managerSchema.omit({ workStartDate: true, contractType: true });

export const LOCALE_CODES = ["fr", "ary", "ar", "en", "es", "de", "ja", "zh", "ko"] as const;

export const carSchema = z.object({
  agencyId: z.coerce.number().int().positive("required"),
  brand: required(80),
  model: required(80),
  year: z.coerce.number().int().min(1990, "number").max(2100, "number"),
  category: z.enum(carCategoryEnum.enumValues, { message: "required" }),
  transmission: z.enum(transmissionEnum.enumValues, { message: "required" }),
  fuel: z.enum(fuelEnum.enumValues, { message: "required" }),
  seats: z.coerce.number().int().min(1, "number").max(20, "number"),
  doors: z.coerce.number().int().min(2, "number").max(6, "number"),
  luggage: z.coerce.number().int().min(0, "number").max(10, "number"),
  colorName: required(60),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "required"),
  plateNumber: z.string().trim().min(3, "required").max(32).transform((s) => s.toUpperCase()),
  vin: z
    .string()
    .trim()
    .max(17)
    .transform((s) => (s ? s.toUpperCase() : null))
    .nullable()
    .optional(),
  mileage: z.coerce.number().int().min(0, "number"),
  dailyPrice: z.coerce.number().positive("number"),
  /** Caution et franchise facultatives : vides, elles sont calculées à partir du prix par jour */
  deposit: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0, "number").nullable()).default(null),
  franchise: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0, "number").nullable()).default(null),
  pricingGroup: z.preprocess((v) => (v === "" ? null : v), z.enum(["city", "suv", "mpv", "luxury", "sedan"]).nullable()).default(null),
  airConditioning: z.boolean(),
  /** Achat facultatif : ville, date et prix peuvent rester vides (enregistrés à NULL) */
  purchaseCity: z.preprocess(emptyToNullR, z.string().trim().max(120).nullable()).default(null),
  purchaseDate: z.preprocess(emptyToNullR, isoDate.refine((d) => d <= new Date().toISOString().slice(0, 10), "futureDate").nullable()).default(null),
  purchasePrice: z.preprocess(emptyToNullR, z.coerce.number().positive("number").nullable()).default(null),
  descriptions: z.record(z.string(), z.string().max(2000)).refine((d) => (d.fr ?? "").trim().length > 0, "required"),
});
export type CarInput = z.infer<typeof carSchema>;

export const carDeactivationSchema = z.object({
  reason: z.enum(["stolen", "sold", "totaled", "accident", "end_of_lease", "other"]),
  note: z.string().trim().max(1000).optional(),
});

const optText = (max: number) => z.preprocess(emptyToNullR, z.string().trim().max(max).nullable()).default(null);
/** Date passée facultative (date de délivrance d'une pièce, naissance). */
const pastDate = z.preprocess(emptyToNullR, isoDate.refine((d) => new Date(d) <= new Date(), "date").nullable()).default(null);

export const reservationSchema = z
  .object({
    carId: z.string().uuid(),
    startDate: isoDate,
    endDate: isoDate,
    pickupAgencyId: z.coerce.number().int().positive(),
    returnAgencyId: z.coerce.number().int().positive(),
    extras: z.array(z.coerce.number().int().positive()).max(10).default([]),
    driverFirstName: required(),
    driverLastName: required(),
    driverPhone: phone,
    // Facultatifs à la réservation (présentés à l'agence au départ)
    driverLicenseNumber: z.preprocess(emptyToNullR, z.string().trim().max(64).nullable()).default(null),
    driverBirthDate: z.preprocess(emptyToNullR, isoDate.refine((d) => yearsBetween(d) >= 21, "minAge21").nullable()).default(null),
    flightNumber: z.string().trim().max(16).optional(),
    clientNote: z.string().trim().max(1000).optional(),
    promoCode: z.string().trim().max(32).optional(),
    /** Heures facultatives (HH:MM) */
    pickupTime: z.preprocess(emptyToNullR, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time").nullable()).default(null),
    returnTime: z.preprocess(emptyToNullR, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time").nullable()).default(null),
    withDriver: z.boolean().default(false),
    /** Lieu de départ / de restitution choisi parmi les villes du Maroc (vide = l'agence) */
    pickupPlace: z.preprocess(emptyToNullR, z.string().trim().max(120).nullable()).default(null),
    returnPlace: z.preprocess(emptyToNullR, z.string().trim().max(120).nullable()).default(null),
    /** Offre de protection choisie (vide = offre de base) et jeune conducteur (moins de 2 ans de permis) */
    protectionCode: z.preprocess(emptyToNullR, z.string().trim().max(32).nullable()).default(null),
    youngDriver: z.boolean().default(false),
    /** Conditions de location acceptées (obligatoire) */
    acceptTerms: z.literal(true, { error: "acceptTerms" }),
  })
  .refine((r) => r.endDate > r.startDate, { path: ["endDate"], message: "dateOrder" });

/** Informations complétées par un client connecté au moment de réserver (après une connexion sociale). */
export const bookingProfileSchema = z.object({
  civility: z.enum(["male", "female"], { error: "required" }),
  firstName: z.string().trim().min(2, "required").max(120),
  lastName: z.string().trim().min(2, "required").max(120),
  city: z.string().trim().min(2, "required").max(120),
  phone,
  whatsapp: z.preprocess(emptyToNullR, phone.nullable()).default(null),
  // Obligatoires seulement si l'administrateur l'a choisi (Suppléments → règles de réservation).
  idCardNumber: z.preprocess(emptyToNullR, z.string().trim().min(4, "required").max(64).nullable()).default(null),
  licenseNumber: z.preprocess(emptyToNullR, z.string().trim().min(4, "required").max(64).nullable()).default(null),
  // Date de délivrance (pas d'expiration) du permis et de la CIN / du passeport.
  licenseIssuedOn: pastDate,
  idCardIssuedOn: pastDate,
});
export type ReservationInput = z.infer<typeof reservationSchema>;

/**
 * Nouveau client sans compte, au moment de réserver : le minimum demandé.
 * Nom, prénom, ville et téléphone obligatoires ; email et WhatsApp facultatifs.
 */
export const guestClientSchema = z.object({
  // Civilité obligatoire à l'inscription d'un client.
  civility: z.preprocess(emptyToNullR, z.enum(["male", "female"], { error: "required" })),
  lastName: z.string().trim().min(2, "required").max(120),
  firstName: z.string().trim().min(2, "required").max(120),
  city: z.string().trim().min(2, "required").max(120),
  email: z.preprocess(emptyToNullR, z.string().trim().toLowerCase().email("email").max(255).nullable()),
  phone,
  whatsapp: z.preprocess(emptyToNullR, phone.nullable()),
  idCardNumber: z.preprocess(emptyToNullR, z.string().trim().min(4, "required").max(64).nullable()).default(null),
  licenseNumber: z.preprocess(emptyToNullR, z.string().trim().min(4, "required").max(64).nullable()).default(null),
  // Date de délivrance (pas d'expiration) du permis et de la CIN / du passeport.
  licenseIssuedOn: pastDate,
  idCardIssuedOn: pastDate,
});
export type GuestClientInput = z.infer<typeof guestClientSchema>;

const emptyToNull = (v: unknown) => (v === undefined || (typeof v === "string" && v.trim() === "") ? null : v);


/** Pièces d'identité demandées par le contrat : nationalité, adresse, permis, passeport et CIN avec date et lieu de délivrance. */
export const identityDocsSchema = z.object({
  nationality: optText(80),
  address: optText(300),
  licenseIssuedOn: pastDate,
  licenseIssuedBy: optText(120),
  passportNumber: optText(64),
  passportIssuedOn: pastDate,
  passportIssuedBy: optText(120),
  idCardIssuedOn: pastDate,
  idCardIssuedBy: optText(120),
});
export type IdentityDocsInput = z.infer<typeof identityDocsSchema>;
export const IDENTITY_DOC_KEYS = Object.keys(identityDocsSchema.shape) as (keyof IdentityDocsInput)[];
/** Ne garde que les champs des pièces d'identité (pour une écriture dans client_profiles). */
export function pickIdentityDocs(d: Partial<IdentityDocsInput>): IdentityDocsInput {
  return Object.fromEntries(IDENTITY_DOC_KEYS.map((k) => [k, d[k] ?? null])) as IdentityDocsInput;
}

/** Deuxième conducteur du contrat. */
export const secondDriverSchema = identityDocsSchema.extend({
  firstName: z.string().trim().min(2, "required").max(120),
  lastName: z.string().trim().min(2, "required").max(120),
  birthDate: pastDate,
  phone: optText(32),
  licenseNumber: optText(64),
  idCardNumber: optText(64),
});

/** Fiche client (créée ou modifiée par l'équipe). */
export const clientSchema = z.object({
  civility: z.preprocess(emptyToNull, z.enum(["male", "female"]).nullable()),
  firstName: required(),
  lastName: required(),
  email: z.preprocess(emptyToNull, z.string().trim().toLowerCase().email("email").nullable()),
  phone,
  whatsapp: z.preprocess(emptyToNull, phone.nullable()),
  city: z.preprocess(emptyToNull, z.string().trim().max(120).nullable()),
  birthDate: z.preprocess(emptyToNull, isoDate.refine((d) => yearsBetween(d) >= 18, "minAge18").nullable()),
  licenseNumber: z.preprocess(emptyToNull, z.string().trim().max(64).nullable()),
  preferredLocale: z.enum(LOCALE_CODES).default("fr"),
  notes: z.preprocess(emptyToNull, z.string().trim().max(4000).nullable()),
  idCardNumber: z.preprocess(emptyToNull, z.string().trim().max(64).nullable()).default(null),
}).extend(identityDocsSchema.shape);
export type ClientInput = z.infer<typeof clientSchema>;

/** Agence : toutes les informations sont obligatoires (nom, ville, adresse, téléphones, responsable). */
const optionalUrl = z.preprocess(
  (v) => {
    if (typeof v !== "string" || !v.trim()) return null;
    const t = v.trim();
    return /^https?:\/\//i.test(t) ? t : `https://${t}`;
  },
  z.string().url("url").max(300).refine((u) => /^https?:\/\/[^\s/]+\.[^\s]+/i.test(u), "url").nullable(),
);

export const agencySchema = z.object({
  name: z.string().trim().min(2, "required").max(160),
  city: z.string().trim().min(2, "required").max(120),
  address: z.string().trim().min(5, "required").max(500),
  phone,
  whatsapp: phone,
  isAirport: z.boolean().default(false),
  // Site web et réseaux sociaux : facultatifs ; « facebook.com/x » devient « https://facebook.com/x ».
  websiteUrl: optionalUrl,
  facebookUrl: optionalUrl,
  instagramUrl: optionalUrl,
  linkedinUrl: optionalUrl,
  xUrl: optionalUrl,
  tiktokUrl: optionalUrl,
});
export type AgencyInput = z.infer<typeof agencySchema>;
