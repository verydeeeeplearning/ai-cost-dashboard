CREATE TABLE "organization_fx_policies" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"fx_revision_id" uuid,
	"fx_scope_key" text,
	"generation" integer NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_organization_fx_policies_scope" CHECK (("organization_fx_policies"."fx_revision_id" is null and "organization_fx_policies"."fx_scope_key" is null) or ("organization_fx_policies"."fx_revision_id" is not null and "organization_fx_policies"."fx_scope_key" in ('public', 'org:' || "organization_fx_policies"."organization_id"::text))),
	CONSTRAINT "ck_organization_fx_policies_generation" CHECK ("organization_fx_policies"."generation" > 0)
);
--> statement-breakpoint
ALTER TABLE "organization_fx_policies" ADD CONSTRAINT "organization_fx_policies_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_fx_policies" ADD CONSTRAINT "organization_fx_policies_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_fx_policies" ADD CONSTRAINT "fk_organization_fx_policies_revision" FOREIGN KEY ("fx_revision_id","fx_scope_key") REFERENCES "public"."reference_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE FUNCTION check_organization_fx_policy_kind() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.fx_revision_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM reference_revisions r WHERE r.id=NEW.fx_revision_id AND r.kind='fx'
  ) THEN
    RAISE EXCEPTION '조직 기본 환율은 fx 개정만 선택할 수 있다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER organization_fx_policies_kind BEFORE INSERT OR UPDATE ON organization_fx_policies
  FOR EACH ROW EXECUTE FUNCTION check_organization_fx_policy_kind();
