import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CONTRACT_CSS } from "@/lib/contract";
import { requireRole } from "@/server/guards";
import { assertReservationInScope } from "@/server/agency-scope";
import { renderContract } from "@/server/contract";
import { PrintBar } from "@/features/reservations/print-bar";
import { ContractSignatures } from "@/features/reservations/contract-signatures";
import { InspectionsAnnex } from "@/features/reservations/inspections-annex";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clientProfiles, reservations } from "@/db/schema";
import { documentViewUrl } from "@/server/uploads";

/** Contrat de location d'une réservation, prêt à imprimer ou à enregistrer en PDF. */
export default async function ContractPage({ params, searchParams }: PageProps<"/[locale]/contract/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  // Équipe : contrat de son périmètre. Client : son propre contrat, dès que la réservation est confirmée.
  const user = await requireRole(["admin", "manager", "client"], `/contract/${id}`);
  if (user.role === "client") {
    const [own] = await db
      .select({ clientId: reservations.clientId, status: reservations.status })
      .from(reservations)
      .where(eq(reservations.id, id))
      .limit(1);
    if (!own || own.clientId !== user.id || !["confirmed", "ongoing", "completed"].includes(own.status)) notFound();
  } else {
    try {
      await assertReservationInScope(user, id);
    } catch {
      notFound();
    }
  }
  const isClient = user.role === "client";
  const [doc, t] = await Promise.all([renderContract(id, locale), getTranslations("Contract")]);
  if (!doc) notFound();
  // Signatures numériques (images privées : liens temporaires).
  const [r] = await db
    .select({
      status: reservations.status,
      first: reservations.driverFirstName,
      clientId: reservations.clientId,
      last: reservations.driverLastName,
      contractClientSignature: reservations.contractClientSignature,
      contractClientSignedName: reservations.contractClientSignedName,
      contractClientSignedAt: reservations.contractClientSignedAt,
      contractAgencySignature: reservations.contractAgencySignature,
      contractAgencySignedName: reservations.contractAgencySignedName,
      contractAgencySignedAt: reservations.contractAgencySignedAt,
      contractClientPaperAt: reservations.contractClientPaperAt,
    })
    .from(reservations)
    .where(eq(reservations.id, id))
    .limit(1);
  const sig = {
    r,
    canSign: r ? !["rejected", "cancelled"].includes(r.status) : false,
    clientName: r ? `${r.first} ${r.last}` : "",
    clientUrl: r?.contractClientSignature ? documentViewUrl(r.contractClientSignature, "image", "png") : null,
    agencyUrl: r?.contractAgencySignature ? documentViewUrl(r.contractAgencySignature, "image", "png") : null,
  };
  return (
    <div className="min-h-dvh bg-mist/60 py-8 print:bg-white print:py-0">
      <style>{`${CONTRACT_CSS}
@page{size:A4;margin:14mm}
@media print{.no-print{display:none!important}.sheet{box-shadow:none!important;margin:0!important;padding:0!important;max-width:none!important}}`}</style>
      <PrintBar
        title={t("printTitle", { reference: doc.reference })}
        back={isClient ? `/account/reservations/${id}` : user.role === "admin" ? `/admin/reservations/${id}` : `/manager/reservations/${id}`}
        filename={`contrat-${doc.reference}`}
        autoDownload={(await searchParams).download === "1"}
      />
      <article id="contract-sheet" className="sheet contract mx-auto max-w-[794px] bg-white p-12 text-black shadow-[0_10px_40px_-15px_rgba(0,0,0,.35)]" dir="ltr">
        <div dangerouslySetInnerHTML={{ __html: doc.header }} />
        <hr style={{ margin: "16px 0", borderColor: "#ddd" }} />
        <div dangerouslySetInnerHTML={{ __html: doc.body }} />
        <ContractSignatures
          reservationId={id}
          canSign={sig.canSign}
          signer={isClient ? "client" : "agency"}
          paperAt={r?.contractClientPaperAt?.toISOString() ?? null}
          cin={r ? ((await db.select({ cin: clientProfiles.idCardNumber }).from(clientProfiles).where(eq(clientProfiles.userId, r.clientId)).limit(1))[0]?.cin ?? "") : ""}
          defaults={{ client: sig.clientName, agency: user.name ?? "" }}
          client={{ url: sig.clientUrl, name: sig.r?.contractClientSignedName ?? null, at: sig.r?.contractClientSignedAt?.toISOString() ?? null }}
          agency={{ url: sig.agencyUrl, name: sig.r?.contractAgencySignedName ?? null, at: sig.r?.contractAgencySignedAt?.toISOString() ?? null }}
        />
        {/* Annexe : états des lieux de départ et de retour. */}
        <InspectionsAnnex reservationId={id} locale={locale} />
      </article>
    </div>
  );
}
