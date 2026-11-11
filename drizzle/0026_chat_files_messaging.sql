CREATE TABLE "email_communications" (
	"id" serial PRIMARY KEY NOT NULL,
	"subject" varchar(200) NOT NULL,
	"message" text NOT NULL,
	"audience" varchar(10) NOT NULL,
	"filters" jsonb,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"channel" varchar(10) NOT NULL,
	"kind" varchar(40) NOT NULL,
	"to_phone" varchar(32) NOT NULL,
	"body" text NOT NULL,
	"status" varchar(12) NOT NULL,
	"error" text,
	"provider_id" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "file_id" varchar(300);--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "file_name" varchar(255);--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "file_size" integer;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "file_type" varchar(10);--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "file_format" varchar(20);--> statement-breakpoint
ALTER TABLE "chat_reads" ADD COLUMN "cleared_id" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "email_communications" ADD CONSTRAINT "email_communications_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_logs_created_idx" ON "message_logs" USING btree ("created_at");