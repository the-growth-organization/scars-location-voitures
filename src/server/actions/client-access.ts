"use server";

import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { auditLogs, clientProfiles, reservations } from "@/db/schema";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { assertReservationInScope } from "@/server/agency-scope";
import { issuePasswordToken } from "@/server/tokens";
import { APP_BASE_URL } from "@/server/email";
import { waLink, waNumber } from "@/lib/wa";
import { formatDate } from "@/lib/utils";

/**
 * Lien d'accès personnel envoyé par WhatsApp à un client (surtout s'il n'a pas d'email) :
 * valable une seule fois et 48 heures. Le client choisit (ou rechoisit) son mot de passe, est connecté,
 * puis arrive sur sa réservation ou sur son contrat à signer. Sert aussi au mot de passe oublié.
 */
export async function whatsappAccessLink(reservationId: string, purpose: "access" | "contract"): Promise<ActionResult<{ url: string }>> {
  try {
    const staff = await assertRole(["admin", "manager"]);
    await assertReservationInScope(staff, reservationId);
    const r = await db.query.reservations.findFirst({ where: eq(reservations.id, reservationId), with: { car: true, client: true } });
    if (!r) return { ok: false, error: "not_found" };
    const [p] = await db.select({ whatsapp: clientProfiles.whatsapp, firstName: clientProfiles.firstName }).from(clientProfiles).where(eq(clientProfiles.userId, r.clientId)).limit(1);
    const phone = waNumber(p?.whatsapp || r.driverPhone || r.client.phone || "");
    if (!phone) return { ok: false, error: "no_whatsapp" };
    const token = await issuePasswordToken(r.clientId, "invite", 48);
    const next = purpose === "contract" ? `/contract/${r.id}` : `/account/reservations/${r.id}`;
    const link = `${APP_BASE_URL}/${r.locale}/set-password?token=${token}&next=${encodeURIComponent(next)}`;
    const tw = await getTranslations({ locale: r.locale, namespace: "WhatsApp" });
    const text = tw(purpose === "contract" ? "contractLink" : "accessLink", {
      name: p?.firstName || r.driverFirstName,
      reference: r.reference,
      car: `${r.car.brand} ${r.car.model}`,
      start: formatDate(r.startDate, r.locale),
      end: formatDate(r.endDate, r.locale),
      link,
    });
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: r.id, action: purpose === "contract" ? "whatsapp_contract_link" : "whatsapp_access_link" });
    return { ok: true, data: { url: waLink(phone, text) } };
  } catch (err) {
    return toActionError(err);
  }
}
