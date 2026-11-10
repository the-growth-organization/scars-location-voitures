/** Phrase à taper pour confirmer une suppression : « Delete Agency », « Delete Cars », « Delete Reservations »… */
export type DeleteEntity = "agency" | "manager" | "client" | "car" | "reservation";
const WORDS: Record<DeleteEntity, [string, string]> = {
  agency: ["Agency", "Agencies"],
  manager: ["Manager", "Managers"],
  client: ["Client", "Clients"],
  car: ["Car", "Cars"],
  reservation: ["Reservation", "Reservations"],
};
export const deletePhrase = (entity: DeleteEntity, count: number) => `Delete ${WORDS[entity][count > 1 ? 1 : 0]}`;
