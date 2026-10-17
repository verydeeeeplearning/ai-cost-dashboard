CREATE TABLE "enterprise_organizational_unit_references" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"reference_key" text NOT NULL,
	"name" text NOT NULL,
	"reference_version" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_enterprise_org_unit_mode" CHECK ("enterprise_organizational_unit_references"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_org_unit_key" CHECK ("enterprise_organizational_unit_references"."reference_key" ~ '^[a-z][a-z0-9_-]{0,79}$'),
	CONSTRAINT "ck_enterprise_org_unit_name" CHECK (char_length(btrim("enterprise_organizational_unit_references"."name")) between 1 and 100),
	CONSTRAINT "ck_enterprise_org_unit_version" CHECK ("enterprise_organizational_unit_references"."reference_version" ~ '^[a-zA-Z0-9][a-zA-Z0-9/_.:-]{0,159}$')
);
--> statement-breakpoint
ALTER TABLE "enterprise_organizational_unit_references" ADD CONSTRAINT "enterprise_organizational_unit_references_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_organizational_unit_references" ADD CONSTRAINT "enterprise_organizational_unit_references_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_org_unit_scope_id" ON "enterprise_organizational_unit_references" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_org_unit_reference" ON "enterprise_organizational_unit_references" USING btree ("organization_id","data_mode","reference_version","reference_key");

--> statement-breakpoint
CREATE TRIGGER enterprise_org_unit_references_immutable
BEFORE UPDATE OR DELETE ON enterprise_organizational_unit_references
FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER enterprise_org_unit_references_no_truncate
BEFORE TRUNCATE ON enterprise_organizational_unit_references
FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE FUNCTION validate_business_service_organizational_unit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.payload->>'organizationalUnitId' IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM enterprise_organizational_unit_references u
    WHERE u.id=(NEW.payload->>'organizationalUnitId')::uuid
      AND u.organization_id=NEW.organization_id AND u.data_mode=NEW.data_mode
  ) THEN
    RAISE EXCEPTION 'service organizational unit is not registered in this scope' USING ERRCODE='23503';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER business_service_revision_organizational_unit_check
BEFORE INSERT ON business_service_revisions
FOR EACH ROW EXECUTE FUNCTION validate_business_service_organizational_unit();

