CREATE TABLE "email_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" varchar(48) NOT NULL,
	"to_email" varchar(255) NOT NULL,
	"subject" text NOT NULL,
	"status" varchar(16) NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "managers" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "pickup_place" varchar(120);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "return_place" varchar(120);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contract_client_signature" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contract_client_signed_name" varchar(160);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contract_client_signed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contract_agency_signature" text;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contract_agency_signed_name" varchar(160);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "contract_agency_signed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "email_logs_created_idx" ON "email_logs" USING btree ("created_at");--> statement-breakpoint
-- Équipe : on ne garde que admin@dizy-cars.com. Les autres administrateurs et gestionnaires sont supprimés
-- (masqués, connexion impossible ; leurs actions passées restent dans l'historique).
-- Rien n'est fait si ce compte n'existe pas ou n'est pas administrateur actif : personne ne perd l'accès.
UPDATE managers m SET status = 'deactivated', deactivation_reason = COALESCE(m.deactivation_reason, 'Compte supprimé'), deactivated_at = COALESCE(m.deactivated_at, now()), deleted_at = now()
FROM users u
WHERE u.id = m.user_id AND u.role IN ('admin', 'manager') AND lower(u.email) IS DISTINCT FROM 'admin@dizy-cars.com' AND m.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM users a WHERE lower(a.email) = 'admin@dizy-cars.com' AND a.role = 'admin' AND a.status = 'active');
--> statement-breakpoint
UPDATE users u SET status = 'deactivated', deleted_at = now()
WHERE u.role IN ('admin', 'manager') AND lower(u.email) IS DISTINCT FROM 'admin@dizy-cars.com' AND u.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM users a WHERE lower(a.email) = 'admin@dizy-cars.com' AND a.role = 'admin' AND a.status = 'active');
--> statement-breakpoint
-- Le supplément « Conducteur supplémentaire » devient « Vous avez besoin d'un chauffeur ? ».
UPDATE extras SET name = 'Vous avez besoin d''un chauffeur ?' WHERE code = 'extra_driver' AND (name IS NULL OR name = 'Conducteur supplémentaire');
