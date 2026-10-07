CREATE TABLE "business_service_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"name" text NOT NULL,
	"lifecycle_state" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_business_service_revision_no" CHECK ("business_service_revisions"."revision_no" >= 1),
	CONSTRAINT "ck_business_service_revision_parent" CHECK (("business_service_revisions"."revision_no" = 1) = ("business_service_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_business_service_revision_version" CHECK ("business_service_revisions"."schema_version" = 1),
	CONSTRAINT "ck_business_service_revision_hash" CHECK ("business_service_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_business_service_revision_distinct_id" CHECK ("business_service_revisions"."id" <> "business_service_revisions"."service_id" and "business_service_revisions"."id" is distinct from "business_service_revisions"."parent_revision_id"),
	CONSTRAINT "ck_business_service_revision_name" CHECK (char_length(btrim("business_service_revisions"."name")) between 1 and 200),
	CONSTRAINT "ck_business_service_revision_lifecycle" CHECK ("business_service_revisions"."lifecycle_state" in ('proposed','active','suspended','retired')),
	CONSTRAINT "ck_business_service_revision_period" CHECK ("business_service_revisions"."period_start" < "business_service_revisions"."period_end"),
	CONSTRAINT "ck_business_service_revision_payload" CHECK (jsonb_typeof("business_service_revisions"."payload") = 'object')
);
--> statement-breakpoint
CREATE TABLE "business_services" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_business_services_mode" CHECK ("business_services"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_business_services_generation" CHECK ("business_services"."generation" >= 0),
	CONSTRAINT "ck_business_services_head" CHECK (("business_services"."current_revision_id" is null) = ("business_services"."generation" = 0))
);
--> statement-breakpoint
ALTER TABLE "business_service_revisions" ADD CONSTRAINT "business_service_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_business_services_scope_id" ON "business_services" USING btree ("organization_id","id","data_mode");--> statement-breakpoint
ALTER TABLE "business_service_revisions" ADD CONSTRAINT "fk_business_service_revision_owner" FOREIGN KEY ("organization_id","service_id","data_mode") REFERENCES "public"."business_services"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_services" ADD CONSTRAINT "business_services_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_services" ADD CONSTRAINT "business_services_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_business_service_revision_scope_id" ON "business_service_revisions" USING btree ("organization_id","service_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_business_service_revision_no" ON "business_service_revisions" USING btree ("organization_id","service_id","revision_no");--> statement-breakpoint
CREATE INDEX "ix_business_service_revision_lifecycle" ON "business_service_revisions" USING btree ("organization_id","data_mode","lifecycle_state","created_at" DESC NULLS LAST,"id");--> statement-breakpoint

CREATE INDEX "ix_business_services_org_updated" ON "business_services" USING btree ("organization_id","data_mode","updated_at" DESC NULLS LAST,"id");
--> statement-breakpoint
ALTER TABLE business_service_revisions ADD CONSTRAINT fk_business_service_revision_parent
 FOREIGN KEY (organization_id,service_id,data_mode,parent_revision_id)
 REFERENCES business_service_revisions (organization_id,service_id,data_mode,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE business_services ADD CONSTRAINT fk_business_service_head
 FOREIGN KEY (organization_id,id,data_mode,current_revision_id)
 REFERENCES business_service_revisions (organization_id,service_id,data_mode,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE FUNCTION protect_enterprise_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'enterprise revision is immutable' USING ERRCODE='P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER business_service_revisions_immutable BEFORE UPDATE OR DELETE ON business_service_revisions
 FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION validate_business_service_revision_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision_no > 1 AND NOT EXISTS (
  SELECT 1 FROM business_service_revisions
   WHERE id=NEW.parent_revision_id AND organization_id=NEW.organization_id
    AND service_id=NEW.service_id AND data_mode=NEW.data_mode AND revision_no=NEW.revision_no-1
 ) THEN
  RAISE EXCEPTION 'previous service revision required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER business_service_revision_parent_check BEFORE INSERT ON business_service_revisions
 FOR EACH ROW EXECUTE FUNCTION validate_business_service_revision_parent();
--> statement-breakpoint
CREATE FUNCTION protect_business_service_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.created_at,NEW.created_by)
   IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.created_at,OLD.created_by) THEN
  RAISE EXCEPTION 'service identity is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
  IF NEW.generation <> OLD.generation+1 OR NOT EXISTS (
    SELECT 1 FROM business_service_revisions WHERE id=NEW.current_revision_id
      AND organization_id=NEW.organization_id AND service_id=NEW.id AND data_mode=NEW.data_mode
      AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id
  ) THEN
   RAISE EXCEPTION 'service head requires next revision' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.generation <> OLD.generation THEN
  RAISE EXCEPTION 'generation requires a new head' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER business_service_identity_check BEFORE UPDATE ON business_services
 FOR EACH ROW EXECUTE FUNCTION protect_business_service_identity();

--> statement-breakpoint
CREATE TRIGGER business_service_revisions_no_truncate BEFORE TRUNCATE ON business_service_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
