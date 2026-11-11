"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, clientProfiles, reservations } from "@/db/schema";
import { assertReservationInScope } from "@/server/agency-scope";
import { assertRole, toActionError, type ActionResult } from "@/server/guards";
import { verifyUpload } from "@/server/uploads";
import { notifyContractSigned } from "@/server/notifications";

const inputSchema = z.object({
  reservationId: z.string().uuid(),
  who: z.enum(["client", "agency"]),
  name: z.string().trim().min(2, "required").max(160),
  publicId: z.string().min(1).max(300),
  /** N° de CIN du client (obligatoire sur le contrat) : saisi au moment de signer s'il manque */
  idCardNumber: z.string().trim().min(4, "required").max(64).optional(),
});

/**
 * Signature numérique du contrat (tablette, téléphone ou souris), comme pour l'état des lieux.
 * Le client signe depuis son espace dès la confirmation ; l'agent signe au nom de l'agence (au plus tard à la remise des clés).
 * Une signature enregistrée ne se modifie plus ; la deuxième envoie le contrat co-signé à tous.
 */
export async function signContract(input: unknown): Promise<ActionResult> {
  try {
    const staff = await assertRole(["admin", "manager", "client"]);
    const p = inputSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "validation", fieldErrors: { name: "required" } };
    if (staff.role !== "client") await assertReservationInScope(staff, p.data.reservationId);
    // Chacun signe pour lui-même : l'équipe signe pour l'agence, le client pour lui (jamais l'un à la place de l'autre).
    if ((staff.role === "client") !== (p.data.who === "client")) return { ok: false, error: "sign_not_yours" };
    const [r] = await db
      .select({ client: reservations.contractClientSignature, agency: reservations.contractAgencySignature, status: reservations.status, clientId: reservations.clientId })
      .from(reservations)
      .where(eq(reservations.id, p.data.reservationId))
      .limit(1);
    if (!r) return { ok: false, error: "not_found" };
    // Le client signe lui-même son contrat, depuis son espace, dès que la réservation est confirmée.
    if (staff.role === "client" && (r.clientId !== staff.id || p.data.who !== "client" || !["confirmed", "ongoing", "completed"].includes(r.status))) return { ok: false, error: "forbidden" };
    if (r.status === "rejected" || r.status === "cancelled") return { ok: false, error: "invalid_status" };
    if ((p.data.who === "client" ? r.client : r.agency) !== null) return { ok: false, error: "already_signed" };
    // N° de CIN obligatoire sur le contrat : enregistré sur la fiche du client avant sa signature.
    if (p.data.who === "client") {
      const [prof] = await db.select({ cin: clientProfiles.idCardNumber }).from(clientProfiles).where(eq(clientProfiles.userId, r.clientId)).limit(1);
      if (p.data.idCardNumber) await db.update(clientProfiles).set({ idCardNumber: p.data.idCardNumber, updatedAt: new Date() }).where(eq(clientProfiles.userId, r.clientId));
      else if (!prof?.cin) return { ok: false, error: "cin_required" };
    }
    let file: Awaited<ReturnType<typeof verifyUpload>>;
    try {
      file = await verifyUpload(p.data.publicId, "document", "image");
    } catch (e) {
      console.error("[contrat] signature : fichier introuvable", p.data.publicId, e);
      return { ok: false, error: "upload_failed" };
    }
    const now = new Date();
    await db
      .update(reservations)
      .set(
        p.data.who === "client"
          ? { contractClientSignature: file.publicId, contractClientSignedName: p.data.name, contractClientSignedAt: now }
          : { contractAgencySignature: file.publicId, contractAgencySignedName: p.data.name, contractAgencySignedAt: now },
      )
      .where(eq(reservations.id, p.data.reservationId));
    await db.insert(auditLogs).values({ actorId: staff.id, entity: "reservation", entityId: p.data.reservationId, action: "contract_signed", changes: { who: p.data.who, name: p.data.name } });
    // Deuxième signature : contrat co-signé final, envoyé au client et à l'équipe.
    if ((p.data.who === "client" ? r.agency : r.client) !== null) await notifyContractSigned(p.data.reservationId).catch((e) => console.error("[email] contrat", e));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    console.error("[contrat] signature", err);
    return toActionError(err);
  }
}
