import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { carInspectionPhotos, carInspections, users } from "@/db/schema";
import { documentViewUrl } from "@/server/uploads";
import { formatDateTime } from "@/lib/utils";

/** États des lieux (départ, retour) d'une réservation, avec photos et signature, pour le contrat et l'impression. */
export async function reservationInspections(reservationId: string) {
  const rows = await db
    .select({
      id: carInspections.id,
      kind: carInspections.kind,
      mileage: carInspections.mileage,
      fuel: carInspections.fuelEighths,
      damages: carInspections.damages,
      notes: carInspections.notes,
      signedBy: carInspections.signedByName,
      signature: carInspections.signaturePublicId,
      at: carInspections.createdAt,
      author: users.name,
    })
    .from(carInspections)
    .leftJoin(users, eq(users.id, carInspections.createdBy))
    .where(eq(carInspections.reservationId, reservationId))
    .orderBy(asc(carInspections.createdAt));
  const photos = rows.length
    ? await db.select().from(carInspectionPhotos).where(inArray(carInspectionPhotos.inspectionId, rows.map((r) => r.id))).orderBy(asc(carInspectionPhotos.id))
    : [];
  return rows.map((r) => ({
    ...r,
    signatureUrl: r.signature ? documentViewUrl(r.signature, "image", "png") : null,
    photos: photos.filter((p) => p.inspectionId === r.id && p.resourceType === "image").map((p) => documentViewUrl(p.publicId, p.resourceType, p.format))
      .filter((u): u is string => Boolean(u)),
  }));
}

/**
 * Annexe « États des lieux » : un bloc par état des lieux (kilométrage, carburant, dégâts, remarques,
 * photos, signature). Styles en ligne : s'imprime et s'exporte en PDF comme le contrat.
 */
export async function InspectionsAnnex({ reservationId, locale, pageBreak = true }: { reservationId: string; locale: string; pageBreak?: boolean }) {
  const [t, list] = await Promise.all([getTranslations("Inspection"), reservationInspections(reservationId)]);
  return (
    <section style={{ marginTop: 32, ...(pageBreak ? { breakBefore: "page" as const } : {}) }}>
      <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>{t("annexTitle")}</h2>
      {list.length === 0 ? (
        <p style={{ fontSize: 13, color: "#666" }}>{t("annexNone")}</p>
      ) : (
        list.map((i) => (
          <div key={i.id} style={{ border: "1px solid #ccc", borderRadius: 8, padding: 14, marginBottom: 14, breakInside: "avoid" }}>
            <p style={{ fontWeight: 800, marginBottom: 8 }}>
              {t(i.kind === "departure" ? "newDeparture" : "newReturn")} · {formatDateTime(i.at.toISOString(), locale)}
              {i.author ? <span style={{ fontWeight: 400, color: "#666" }}> · {i.author}</span> : null}
            </p>
            <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
              <tbody>
                <tr><td style={{ padding: "3px 0", color: "#555", width: 170 }}>{t("mileage")}</td><td style={{ fontWeight: 700 }}>{i.mileage.toLocaleString(locale)} km</td></tr>
                <tr><td style={{ padding: "3px 0", color: "#555" }}>{t("fuel")}</td><td style={{ fontWeight: 700 }}>{i.fuel}/8</td></tr>
                <tr><td style={{ padding: "3px 0", color: "#555", verticalAlign: "top" }}>{t("damages")}</td><td style={{ whiteSpace: "pre-wrap" }}>{i.damages || "—"}</td></tr>
                {i.notes ? <tr><td style={{ padding: "3px 0", color: "#555", verticalAlign: "top" }}>{t("notes")}</td><td style={{ whiteSpace: "pre-wrap" }}>{i.notes}</td></tr> : null}
              </tbody>
            </table>
            {i.photos.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 10 }}>
                {i.photos.map((u, k) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={k} src={u} alt="" crossOrigin="anonymous" style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", borderRadius: 4, border: "1px solid #ddd" }} />
                ))}
              </div>
            )}
            <div style={{ marginTop: 10, fontSize: 12, color: "#555" }}>
              {i.signatureUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.signatureUrl} alt={t("signature")} crossOrigin="anonymous" style={{ height: 60, display: "block" }} />
                  {i.signedBy ? t("signedBy", { name: i.signedBy }) : null}
                </>
              ) : (
                t("notSigned")
              )}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
