import type { Tone } from "@/components/ui/misc";

/** État affiché d'une voiture : Disponible, Réservation non confirmée, En location, En réparation ou Désactivée. */
export type CarState = "available" | "pending" | "rented" | "maintenance" | "deactivated";
export const CAR_STATES: CarState[] = ["available", "pending", "rented", "maintenance", "deactivated"];
export const STATE_TONE: Record<CarState, Tone> = { available: "success", pending: "info", rented: "dark", maintenance: "warning", deactivated: "neutral" };

/**
 * onRoad = réservation en cours aujourd'hui (retirée ou confirmée sur la période) ;
 * pendingBooking = une réservation en attente de confirmation, en cours ou à venir.
 */
export function carState(r: { status: string; onRoad: boolean; pendingBooking?: boolean }): CarState {
  if (r.status === "deactivated") return "deactivated";
  if (r.status === "maintenance") return "maintenance";
  if (r.onRoad) return "rented";
  return r.pendingBooking ? "pending" : "available";
}
