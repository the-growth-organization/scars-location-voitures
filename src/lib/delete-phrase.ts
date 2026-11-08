/** Phrase à taper pour confirmer une suppression : « Delete Agency », « Delete Agencies », « Delete Managers »… */
export type DeleteEntity = "agency" | "manager" | "client";
const WORDS: Record<DeleteEntity, [string, string]> = { agency: ["Agency", "Agencies"], manager: ["Manager", "Managers"], client: ["Client", "Clients"] };
export const deletePhrase = (entity: DeleteEntity, count: number) => `Delete ${WORDS[entity][count > 1 ? 1 : 0]}`;
