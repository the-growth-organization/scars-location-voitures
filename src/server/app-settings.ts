import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { DEFAULT_CONTRACT_BODY, DEFAULT_CONTRACT_HEADER } from "@/lib/contract";
import {
  DEFAULT_PRICING_TIERS,
  DEFAULT_PROTECTION,
  DEFAULT_RETURN_FEE,
  pricingTiersSchema,
  protectionSettingsSchema,
  returnFeeSettingsSchema,
  type PricingTiers,
  type ProtectionSettings,
  type ReturnFeeSettings,
} from "@/lib/rental-pricing";

/** Seuils des alertes (en jours ou en km), réglés par l'administrateur. */
export const alertSettingsSchema = z.object({
  insuranceDays: z.coerce.number().int().min(1, "number").max(365, "number"),
  vignetteDays: z.coerce.number().int().min(1, "number").max(365, "number"),
  oilDays: z.coerce.number().int().min(1, "number").max(365, "number"),
  oilKm: z.coerce.number().int().min(0, "number").max(20000, "number"),
  inspectionDays: z.coerce.number().int().min(1, "number").max(365, "number"),
  /** « Voiture à nouveau disponible » : affichée pendant ce nombre d'heures après le retour ou la fin de réparation */
  availableHours: z.coerce.number().int().min(1, "number").max(168, "number"),
});
export type AlertSettings = z.infer<typeof alertSettingsSchema>;
export const DEFAULT_ALERTS: AlertSettings = { insuranceDays: 30, vignetteDays: 30, oilDays: 15, oilKm: 1000, inspectionDays: 30, availableHours: 24 };

/** Modèle du contrat de location : en-tête (logo, société) et corps, en HTML avec variables {…}. */
export const contractSettingsSchema = z.object({
  headerHtml: z.string().max(50_000),
  bodyHtml: z.string().max(200_000),
  /** Logo inséré par la variable {company_logo_img} */
  logoUrl: z.union([z.literal(""), z.string().url().max(500)]).default(""),
});
export type ContractSettings = z.infer<typeof contractSettingsSchema>;

const cache = new Map<string, { at: number; value: unknown }>();

async function read<T>(key: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.value as T;
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
  const parsed = schema.safeParse({ ...(fallback as object), ...((row?.value as object) ?? {}) });
  const value = parsed.success ? parsed.data : fallback;
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function write(key: string, value: unknown, userId: string) {
  await db
    .insert(appSettings)
    .values({ key, value, updatedBy: userId })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date(), updatedBy: userId } });
  cache.set(key, { at: Date.now(), value });
}

export const getAlertSettings = () => read("alerts", alertSettingsSchema, DEFAULT_ALERTS);
export const saveAlertSettings = (v: AlertSettings, userId: string) => write("alerts", v, userId);

/** Réservation en ligne : prix du chauffeur par jour, délai de réponse annoncé au client. */
export const bookingSettingsSchema = z.object({
  driverPricePerDay: z.coerce.number().min(0, "number").max(100000, "number"),
  responseHours: z.coerce.number().int().min(1, "number").max(72, "number"),
  /** N° de CIN et de permis obligatoires dès la réservation (sinon demandés à la remise des clés) */
  idsAtBooking: z.boolean().default(false),
  /** CIN et permis (recto et verso) déposés obligatoires avant la remise des clés */
  docsBeforePickup: z.boolean().default(false),
});
export type BookingSettings = z.infer<typeof bookingSettingsSchema>;
export const DEFAULT_BOOKING: BookingSettings = { driverPricePerDay: 0, responseHours: 1, idsAtBooking: false, docsBeforePickup: false };
export const getBookingSettings = () => read("booking", bookingSettingsSchema, DEFAULT_BOOKING);
export const saveBookingSettings = (v: BookingSettings, userId: string) => write("booking", v, userId);

export const getContractSettings = () =>
  read("contract", contractSettingsSchema, { headerHtml: DEFAULT_CONTRACT_HEADER, bodyHtml: DEFAULT_CONTRACT_BODY, logoUrl: "" });
export const saveContractSettings = (v: ContractSettings, userId: string) => write("contract", v, userId);


/** Emails automatiques : activés (par défaut) ou non, type par type. */
export const emailSettingsSchema = z.object({ disabled: z.array(z.string().max(48)).max(60) });
export type EmailSettings = z.infer<typeof emailSettingsSchema>;
export const getEmailSettings = () => read("emails", emailSettingsSchema, { disabled: [] });
export const saveEmailSettings = (v: EmailSettings, userId: string) => write("emails", v, userId);

/**
 * Photo du décor de l'accueil (derrière la voiture qui roule) : une vraie photo de Rabat, par exemple la tour
 * Mohammed VI et le Grand Théâtre au bord du Bouregreg. Vide : le décor dessiné est affiché.
 * credit : auteur et licence de la photo (obligatoire pour une photo Creative Commons).
 */
export const heroPhotoSchema = z.object({
  url: z.union([z.literal(""), z.string().max(500).regex(/^(https:\/\/|\/)/)]).default(""),
  credit: z.string().trim().max(200).default(""),
  /** Position horizontale de départ (0 à 100 %) pour cadrer la tour et le théâtre */
  focus: z.coerce.number().min(0).max(100).default(50),
});
export type HeroPhoto = z.infer<typeof heroPhotoSchema>;
export const DEFAULT_HERO_PHOTO: HeroPhoto = { url: "", credit: "", focus: 50 };
export const getHeroPhoto = () => read("hero_photo", heroPhotoSchema, DEFAULT_HERO_PHOTO);
export const saveHeroPhoto = (v: HeroPhoto, userId: string) => write("hero_photo", v, userId);

/* ──────────────── Prix : paliers dégressifs, franchise et protection, retour dans une autre ville ──────────────── */

export const getPricingTiers = () => read("pricing_tiers", pricingTiersSchema, DEFAULT_PRICING_TIERS);
export const savePricingTiers = (v: PricingTiers, userId: string) => write("pricing_tiers", v, userId);
export const getProtectionSettings = () => read("protection", protectionSettingsSchema, DEFAULT_PROTECTION);
export const saveProtectionSettings = (v: ProtectionSettings, userId: string) => write("protection", v, userId);
export const getReturnFeeSettings = () => read("return_fee", returnFeeSettingsSchema, DEFAULT_RETURN_FEE);
export const saveReturnFeeSettings = (v: ReturnFeeSettings, userId: string) => write("return_fee", v, userId);

/** Tous les réglages de prix, en une fois (pages publiques et réservation). */
export async function getPricingConfig() {
  const [tiers, protection, returnFee] = await Promise.all([getPricingTiers(), getProtectionSettings(), getReturnFeeSettings()]);
  return { tiers, protection, returnFee };
}
export type PricingConfig = Awaited<ReturnType<typeof getPricingConfig>>;

/* ── Mesure d'audience : Google Tag Manager (Consent Mode v2) ── */
export const analyticsSettingsSchema = z.object({
  /** Identifiant du conteneur GTM (GTM-XXXXXXX) ; vide = pas de GTM (sauf variable NEXT_PUBLIC_GTM_ID) */
  gtmId: z.union([z.literal(""), z.string().trim().toUpperCase().regex(/^GTM-[A-Z0-9]{4,12}$/, "invalid")]).default(""),
});
export type AnalyticsSettings = z.infer<typeof analyticsSettingsSchema>;
export const getAnalyticsSettings = () => read("analytics", analyticsSettingsSchema, { gtmId: "" });
export const saveAnalyticsSettings = (v: AnalyticsSettings, userId: string) => write("analytics", v, userId);
/** Conteneur GTM utilisé : celui du back-office, sinon la variable NEXT_PUBLIC_GTM_ID. */
export async function gtmContainerId() {
  const s = await getAnalyticsSettings().catch(() => ({ gtmId: "" }));
  const id = s.gtmId || process.env.NEXT_PUBLIC_GTM_ID || "";
  return /^GTM-[A-Z0-9]{4,12}$/.test(id) ? id : "";
}

/* ── Paiement en ligne (PayPal) ── */
export const onlinePaymentSchema = z.object({
  enabled: z.boolean().default(false),
  /** Acompte demandé en ligne, en % du total (100 = paiement total) */
  depositPercent: z.coerce.number().int().min(1).max(100).default(30),
  /** Taux MAD → EUR appliqué pour PayPal (1 MAD = x EUR) */
  eurRate: z.coerce.number().positive().max(1).default(0.091),
  /** Production (live) ou bac à sable (sandbox) */
  live: z.boolean().default(false),
  /** Identifiants chiffrés (AES-GCM dérivé d'AUTH_SECRET), jamais renvoyés au navigateur */
  paypalClientIdSealed: z.string().default(""),
  paypalSecretSealed: z.string().default(""),
});
export type OnlinePaymentSettings = z.infer<typeof onlinePaymentSchema>;
export const getOnlinePaymentSettings = () => read("online_payment", onlinePaymentSchema, onlinePaymentSchema.parse({}));
export const saveOnlinePaymentSettings = (v: OnlinePaymentSettings, userId: string) => write("online_payment", v, userId);

/* ── Passerelle SMS et WhatsApp (Twilio) ── */
export const phoneGatewaySchema = z.object({
  accountSid: z.string().default(""),
  /** Jeton chiffré (AES-GCM dérivé d'AUTH_SECRET), jamais renvoyé au navigateur */
  authTokenSealed: z.string().default(""),
  smsFrom: z.string().default(""),
  messagingServiceSid: z.string().default(""),
  whatsappFrom: z.string().default(""),
  waContentSid: z.string().default(""),
});
export type PhoneGatewaySettings = z.infer<typeof phoneGatewaySchema>;
export const getPhoneGatewaySettings = () => read("phone_gateway", phoneGatewaySchema, phoneGatewaySchema.parse({}));
export const savePhoneGatewaySettings = (v: PhoneGatewaySettings, userId: string) => write("phone_gateway", v, userId);

/* ── Messages automatiques par SMS et WhatsApp (les emails s'activent par type dans Modèles d'emails) ── */
export const AUTO_EVENTS = ["received", "confirmed", "rejected", "cancelled", "contract_signed", "extension", "payment", "pickup_reminder", "return_reminder"] as const;
export type AutoEvent = (typeof AUTO_EVENTS)[number];
const phoneChannels = z.object({ sms: z.boolean().default(true), whatsapp: z.boolean().default(true) }).prefault({});
export const autoMessagesSchema = z.object({
  events: z.object(Object.fromEntries(AUTO_EVENTS.map((e) => [e, phoneChannels])) as Record<AutoEvent, typeof phoneChannels>).prefault({}),
  /** SMS / WhatsApp aussi aux clients qui ont un email (sinon : seulement aux clients sans email) */
  phoneAlsoWithEmail: z.boolean().default(false),
  /** Rappels automatiques avant la prise en charge et avant le retour (désactivés par défaut) */
  pickupReminder: z.boolean().default(false),
  pickupReminderHours: z.coerce.number().int().min(1).max(168).default(24),
  returnReminder: z.boolean().default(false),
  returnReminderHours: z.coerce.number().int().min(1).max(168).default(12),
});
export type AutoMessagesSettings = z.infer<typeof autoMessagesSchema>;
export const getAutoMessagesSettings = () => read("auto_messages", autoMessagesSchema, autoMessagesSchema.parse({}));
export const saveAutoMessagesSettings = (v: AutoMessagesSettings, userId: string) => write("auto_messages", v, userId);
