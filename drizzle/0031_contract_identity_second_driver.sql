ALTER TABLE "client_profiles" ADD COLUMN "nationality" varchar(80);--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "license_issued_on" date;--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "license_issued_by" varchar(120);--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "passport_number" varchar(64);--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "passport_issued_on" date;--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "passport_issued_by" varchar(120);--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "id_card_issued_on" date;--> statement-breakpoint
ALTER TABLE "client_profiles" ADD COLUMN "id_card_issued_by" varchar(120);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "second_driver" jsonb;