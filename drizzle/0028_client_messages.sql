CREATE TABLE "client_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"reservation_id" uuid NOT NULL,
	"kind" varchar(30) NOT NULL,
	"channel" varchar(10) NOT NULL,
	"to_addr" varchar(255) NOT NULL,
	"status" varchar(12) DEFAULT 'sent' NOT NULL,
	"provider_id" varchar(64),
	"sent_by" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"read_via" varchar(10)
);
--> statement-breakpoint
ALTER TABLE "short_links" ADD COLUMN "message_id" integer;--> statement-breakpoint
ALTER TABLE "client_messages" ADD CONSTRAINT "client_messages_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_messages" ADD CONSTRAINT "client_messages_sent_by_users_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_messages_res_idx" ON "client_messages" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "client_messages_provider_idx" ON "client_messages" USING btree ("provider_id");