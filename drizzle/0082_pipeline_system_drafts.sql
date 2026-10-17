ALTER TABLE "catalog_change_set_revisions" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog_change_sets" ALTER COLUMN "created_by" DROP NOT NULL;