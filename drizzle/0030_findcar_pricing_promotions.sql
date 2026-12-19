CREATE TYPE "public"."promotion_target" AS ENUM('code', 'all', 'car', 'group', 'client');--> statement-breakpoint
CREATE TABLE "cities" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"airport_code" varchar(3),
	"featured" boolean DEFAULT true NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cities_name_unique" UNIQUE("name"),
	CONSTRAINT "cities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "client_group_members" (
	"group_id" integer NOT NULL,
	"client_id" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_group_members_group_id_client_id_pk" PRIMARY KEY("group_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "client_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "cars" ALTER COLUMN "deposit" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "cars" ALTER COLUMN "deposit" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cars" ADD COLUMN "franchise" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "cars" ADD COLUMN "pricing_group" varchar(16);--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "target" "promotion_target" DEFAULT 'code' NOT NULL;--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "car_id" uuid;--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "group_id" integer;--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "show_on_home" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "promotions" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "tier_percent" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "protection_code" varchar(32);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "protection_name" varchar(80);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "protection_total" numeric(10, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "franchise" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "young_driver_fee" numeric(10, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "return_city" varchar(120);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "return_distance_km" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "return_fee" numeric(10, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "client_group_members" ADD CONSTRAINT "client_group_members_group_id_client_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."client_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_group_members" ADD CONSTRAINT "client_group_members_client_id_users_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_groups" ADD CONSTRAINT "client_groups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_group_members_client_idx" ON "client_group_members" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "promotions_target_idx" ON "promotions" USING btree ("target");--> statement-breakpoint
-- Caution 0 = non renseignée : elle sera calculée à partir du prix par jour (Administration → Prix).
UPDATE "cars" SET "deposit" = NULL WHERE "deposit" = 0;