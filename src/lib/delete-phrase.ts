/** Phrase à taper pour confirmer une suppression : « Delete Agency », « Delete Cars », « Delete Reservations », « Delete 3 Promotions »… */
export type DeleteEntity = "agency" | "manager" | "client" | "car" | "reservation" | "promotion";
const WORDS: Record<DeleteEntity, [string, string]> = {
  agency: ["Agency", "Agencies"],
  manager: ["Manager", "Managers"],
  client: ["Client", "Clients"],
  car: ["Car", "Cars"],
  reservation: ["Reservation", "Reservations"],
  promotion: ["Promotion", "Promotions"],
};
export const deletePhrase = (entity: DeleteEntity, count: number) =>
  // Promotions : le nombre fait partie de la phrase à taper.
  entity === "promotion" && count > 1 ? `Delete ${count} ${WORDS[entity][1]}` : `Delete ${WORDS[entity][count > 1 ? 1 : 0]}`;
