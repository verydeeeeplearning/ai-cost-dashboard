CREATE TABLE "model_catalogs" (
	"release_id" text PRIMARY KEY NOT NULL,
	"content" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"loaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_model_catalogs_content_hash" CHECK ("model_catalogs"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "reference_releases" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"organization_id" uuid,
	"title" text NOT NULL,
	"currency" text NOT NULL,
	"price_as_of" text NOT NULL,
	"verification" text NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"content" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"loaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"loaded_by_source" text NOT NULL,
	CONSTRAINT "ck_reference_releases_id" CHECK ("reference_releases"."id" ~ '^[a-z0-9][a-z0-9-]*$'),
	CONSTRAINT "ck_reference_releases_scope" CHECK ("reference_releases"."scope" in ('public', 'organization')),
	CONSTRAINT "ck_reference_releases_organization_scope" CHECK (("reference_releases"."scope" = 'organization') = ("reference_releases"."organization_id" is not null)),
	CONSTRAINT "ck_reference_releases_title" CHECK (char_length("reference_releases"."title") between 1 and 200),
	CONSTRAINT "ck_reference_releases_currency" CHECK ("reference_releases"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ck_reference_releases_price_as_of" CHECK (char_length("reference_releases"."price_as_of") between 1 and 64),
	CONSTRAINT "ck_reference_releases_verification" CHECK ("reference_releases"."verification" in ('unverified', 'verified')),
	CONSTRAINT "ck_reference_releases_status" CHECK ("reference_releases"."status" = 'published'),
	CONSTRAINT "ck_reference_releases_content_hash" CHECK ("reference_releases"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_reference_releases_loaded_by_source" CHECK (char_length("reference_releases"."loaded_by_source") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "model_catalogs" ADD CONSTRAINT "model_catalogs_release_id_reference_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_reference_releases_default" ON "reference_releases" USING btree ("is_default") WHERE "reference_releases"."is_default";