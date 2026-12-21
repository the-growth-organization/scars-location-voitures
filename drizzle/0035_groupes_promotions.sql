-- Groupes de clients et promotions : nom de groupe unique, couleur, auteur de l'ajout d'un membre,
-- liens réels entre une promotion et sa cible, et contrôle de cohérence de cette cible.

-- Une promotion dont la cible manque ou n'existe plus devient un simple code, inactif.
UPDATE "promotions" p SET "target" = 'code', "is_active" = false, "show_on_home" = false
WHERE (p."target" = 'car' AND NOT EXISTS (SELECT 1 FROM "cars" c WHERE c."id" = p."car_id"))
   OR (p."target" = 'group' AND NOT EXISTS (SELECT 1 FROM "client_groups" g WHERE g."id" = p."group_id" AND g."deleted_at" IS NULL))
   OR (p."target" = 'client' AND NOT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = p."client_id"));--> statement-breakpoint
-- Seul l'identifiant de la cible est gardé.
UPDATE "promotions" SET
  "car_id" = CASE WHEN "target" = 'car' THEN "car_id" END,
  "group_id" = CASE WHEN "target" = 'group' THEN "group_id" END,
  "client_id" = CASE WHEN "target" = 'client' THEN "client_id" END;--> statement-breakpoint
-- Un groupe supprimé l'est désormais vraiment : on retire ceux déjà supprimés (leurs membres restent des clients).
DELETE FROM "client_groups" WHERE "deleted_at" IS NOT NULL;--> statement-breakpoint
-- Noms en double : le premier groupe garde son nom, les suivants reçoivent leur numéro.
UPDATE "client_groups" g SET "name" = left(g."name", 105) || ' (' || g."id" || ')'
WHERE EXISTS (SELECT 1 FROM "client_groups" o WHERE o."name" = g."name" AND o."id" < g."id");--> statement-breakpoint
ALTER TABLE "client_groups" ALTER COLUMN "description" SET DATA TYPE varchar(500) USING left("description", 500);--> statement-breakpoint
ALTER TABLE "client_group_members" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "client_groups" ADD COLUMN "color" varchar(7) DEFAULT '#ff5b00' NOT NULL;--> statement-breakpoint
ALTER TABLE "client_group_members" ADD CONSTRAINT "client_group_members_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_car_id_cars_id_fk" FOREIGN KEY ("car_id") REFERENCES "public"."cars"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_group_id_client_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."client_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_client_id_users_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_groups" ADD CONSTRAINT "client_groups_name_unique" UNIQUE("name");--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_target_chk" CHECK (CASE "promotions"."target"
        WHEN 'car' THEN "promotions"."car_id" IS NOT NULL AND "promotions"."group_id" IS NULL AND "promotions"."client_id" IS NULL
        WHEN 'group' THEN "promotions"."group_id" IS NOT NULL AND "promotions"."car_id" IS NULL AND "promotions"."client_id" IS NULL
        WHEN 'client' THEN "promotions"."client_id" IS NOT NULL AND "promotions"."car_id" IS NULL AND "promotions"."group_id" IS NULL
        ELSE "promotions"."car_id" IS NULL AND "promotions"."group_id" IS NULL AND "promotions"."client_id" IS NULL
      END);
