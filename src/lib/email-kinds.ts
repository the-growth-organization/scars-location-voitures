/**
 * Emails envoyés par l'application, regroupés par sujet. Chacun s'active ou se désactive dans
 * Administration → Emails ; ceux marqués « always » partent toujours (sécurité ou envoi manuel).
 * Partagé navigateur / serveur.
 */
export const EMAIL_KINDS = [
  { key: "client_registered", group: "clients" },
  { key: "client_invite", group: "clients" },
  { key: "client_deactivated", group: "clients" },
  { key: "client_reactivated", group: "clients" },
  { key: "client_deleted", group: "clients" },
  { key: "reservation_created", group: "reservations" },
  { key: "reservation_confirmed", group: "reservations" },
  { key: "reservation_rejected", group: "reservations" },
  { key: "reservation_cancelled", group: "reservations" },
  { key: "contract_signed", group: "reservations" },
  { key: "extension_request", group: "reservations" },
  { key: "extension_decision", group: "reservations" },
  { key: "payment_received", group: "reservations" },
  { key: "auto_reminder", group: "reservations" },
  { key: "car_created", group: "fleet" },
  { key: "car_updated", group: "fleet" },
  { key: "car_agency_assigned", group: "fleet" },
  { key: "manager_invite", group: "team" },
  { key: "manager_password_set", group: "team" },
  { key: "manager_agency_joined", group: "team" },
  { key: "contact_message", group: "site" },
  { key: "password_reset", group: "always" },
  { key: "marketing", group: "always" },
  { key: "communication", group: "always" },
  { key: "client_reminder", group: "always" },
  { key: "prospect_followup", group: "always" },
  { key: "test", group: "always" },
] as const;

export type EmailKind = (typeof EMAIL_KINDS)[number]["key"];
export const EMAIL_GROUPS = ["clients", "reservations", "fleet", "team", "site", "always"] as const;
export const SWITCHABLE_KINDS = EMAIL_KINDS.filter((k) => k.group !== "always").map((k) => k.key);
