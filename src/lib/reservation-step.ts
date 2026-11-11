/**
 * Étapes d'une réservation (partagé navigateur / serveur) :
 * 0 Demande · 1 Validation · 2 Contrat et documents · 3 Remise des clés · 4 Retour et clôture.
 * current : l'étape en cours (5 = tout est fait) ; une étape avant current et non faite est « sautée ».
 */
export const STEP_KEYS = ["request", "validation", "contract", "pickup", "return"] as const;
export type StepKey = (typeof STEP_KEYS)[number];

export type StepInput = {
  status: "pending" | "confirmed" | "ongoing" | "completed" | "rejected" | "cancelled";
  clientSigned: boolean;
  agencySigned: boolean;
  docsComplete: boolean;
  pickedUpAt: Date | string | null;
  returnedAt: Date | string | null;
};

export function reservationSteps(d: StepInput, side: "staff" | "client") {
  const confirmed = ["confirmed", "ongoing", "completed"].includes(d.status);
  const started = ["ongoing", "completed"].includes(d.status) || Boolean(d.pickedUpAt);
  const ended = d.status === "completed" || Boolean(d.returnedAt);
  const contractDone = side === "staff" ? d.clientSigned && d.agencySigned : d.clientSigned && d.docsComplete;
  const done = [true, confirmed, contractDone, started, ended];
  const stopped = d.status === "rejected" || d.status === "cancelled";
  const lastDone = done.lastIndexOf(true);
  const current = stopped ? Math.min(lastDone + 1, STEP_KEYS.length - 1) : lastDone + 1;
  return { done, current, stopped, finished: !stopped && current >= STEP_KEYS.length };
}
