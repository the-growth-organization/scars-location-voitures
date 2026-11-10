ALTER TABLE "cars" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
-- Une voiture désactivée reste figée, sauf pour sa suppression (retrait des listes, une seule fois).
CREATE OR REPLACE FUNCTION scar_freeze_deactivated_car() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'deactivated' AND NOT (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
      AND (to_jsonb(NEW) - 'deleted_at' - 'updated_at' - 'updated_by') = (to_jsonb(OLD) - 'deleted_at' - 'updated_at' - 'updated_by')) THEN
    RAISE EXCEPTION 'La voiture % est désactivée et ne peut plus être modifiée', OLD.plate_number
      USING ERRCODE = 'P0002';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
