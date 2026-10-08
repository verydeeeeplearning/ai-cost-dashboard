CREATE TABLE "enterprise_billing_admissions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"import_id" uuid NOT NULL,
	CONSTRAINT "ck_billing_admission_demo" CHECK ("enterprise_billing_admissions"."data_mode"='demo' and "enterprise_billing_admissions"."schema_version"=1 and "enterprise_billing_admissions"."revision_no"=1 and "enterprise_billing_admissions"."parent_revision_id" is null and "enterprise_billing_admissions"."entity_id"="enterprise_billing_admissions"."import_id" and "enterprise_billing_admissions"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "enterprise_billing_mapping_revisions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	CONSTRAINT "ck_billing_mapping_revision_demo" CHECK ("enterprise_billing_mapping_revisions"."data_mode"='demo' and "enterprise_billing_mapping_revisions"."schema_version"=1 and "enterprise_billing_mapping_revisions"."revision_no">=1 and ("enterprise_billing_mapping_revisions"."revision_no"=1)=("enterprise_billing_mapping_revisions"."parent_revision_id" is null) and "enterprise_billing_mapping_revisions"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "enterprise_billing_mappings" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"service_id" uuid NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_billing_mapping_demo" CHECK ("enterprise_billing_mappings"."data_mode"='demo' and "enterprise_billing_mappings"."generation">=0 and ("enterprise_billing_mappings"."generation"=0)=("enterprise_billing_mappings"."current_revision_id" is null) and "enterprise_billing_mappings"."updated_at">="enterprise_billing_mappings"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_admission_scope" ON "enterprise_billing_admissions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_admission_import" ON "enterprise_billing_admissions" USING btree ("organization_id","import_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_mapping_revision_scope" ON "enterprise_billing_mapping_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_mapping_revision_parent" ON "enterprise_billing_mapping_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_mapping_revision_number" ON "enterprise_billing_mapping_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_mapping_scope" ON "enterprise_billing_mappings" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
ALTER TABLE "enterprise_billing_admissions" ADD CONSTRAINT "enterprise_billing_admissions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_admissions" ADD CONSTRAINT "enterprise_billing_admissions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_admissions" ADD CONSTRAINT "fk_billing_admission_import" FOREIGN KEY ("organization_id","import_id") REFERENCES "public"."billing_imports"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mapping_revisions" ADD CONSTRAINT "enterprise_billing_mapping_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mapping_revisions" ADD CONSTRAINT "enterprise_billing_mapping_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mapping_revisions" ADD CONSTRAINT "fk_billing_mapping_identity" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_billing_mappings"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mapping_revisions" ADD CONSTRAINT "fk_billing_mapping_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_billing_mapping_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mapping_revisions" ADD CONSTRAINT "fk_billing_mapping_service_revision" FOREIGN KEY ("organization_id","data_mode","service_id","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mappings" ADD CONSTRAINT "enterprise_billing_mappings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mappings" ADD CONSTRAINT "enterprise_billing_mappings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mappings" ADD CONSTRAINT "fk_billing_mapping_service" FOREIGN KEY ("organization_id","data_mode","service_id") REFERENCES "public"."business_services"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_billing_mappings" ADD CONSTRAINT "fk_billing_mapping_head" FOREIGN KEY ("organization_id","data_mode","id","current_revision_id") REFERENCES "public"."enterprise_billing_mapping_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE FUNCTION validate_enterprise_billing_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; fields text[]; ref jsonb; a jsonb; fixed jsonb; scope text:='org:'||NEW.organization_id::text||':demo';
BEGIN
 fields:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','organizationId','dataMode','syntheticDependency'];
 IF TG_TABLE_NAME='enterprise_billing_admissions' THEN
  fields:=fields||ARRAY['importId','fixtureId','provider','externalAccountId','costKind','period','origin','rawBytesHash','parser','source','capture','rights','evidence','rows'];
 ELSE
  fields:=fields||ARRAY['serviceId','service','ledger','boundary','definition','costLines','admissions','applicability','provider','externalAccountId','costKind','period','currency','recognitionBasis','components','rowRules','outcome','values','economicEvaluation'];
 END IF;
 IF NOT(p ?& fields) OR p-fields<>'{}'::jsonb OR
  p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'entityId' IS DISTINCT FROM NEW.entity_id::text OR
  p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM 'demo' OR
  p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR p->'revisionNo' IS DISTINCT FROM to_jsonb(NEW.revision_no) OR
  p->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR p->>'parentRevisionId' IS DISTINCT FROM NEW.parent_revision_id::text OR
  p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR
  p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR
  encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR
  jsonb_typeof(p->'period') IS DISTINCT FROM 'object' OR (p->'period')-ARRAY['start','end','timeZone']<>'{}'::jsonb OR
  p->'period'->>'timeZone' IS DISTINCT FROM 'UTC' OR (p->'period'->>'start')::timestamptz >= (p->'period'->>'end')::timestamptz
 THEN RAISE EXCEPTION 'strict fixed synthetic billing document required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='enterprise_billing_admissions' THEN
  IF p->>'importId' IS DISTINCT FROM NEW.import_id::text OR p->>'origin' IS DISTINCT FROM 'bundled_synthetic_fixture' OR
   p->>'fixtureId' NOT IN ('B-CASH-BASE','B-CASH-CORRECTED','B-CASH-PARTIAL','B-CASH-TAX-CREDIT') OR
   jsonb_typeof(p->'parser') IS DISTINCT FROM 'object' OR (p->'parser')-ARRAY['version','artifactHash','fieldMappingHash','normalizedHash']<>'{}'::jsonb OR
   p->'parser'->>'version' IS DISTINCT FROM 'billing-csv/1' OR
   COALESCE(p->>'rawBytesHash','')!~'^[a-f0-9]{64}$' OR
   COALESCE(p->'parser'->>'artifactHash','')!~'^[a-f0-9]{64}$' OR COALESCE(p->'parser'->>'fieldMappingHash','')!~'^[a-f0-9]{64}$' OR
   jsonb_typeof(p->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'rows') NOT BETWEEN 1 AND 5000 OR
   encode(sha256(convert_to(catalog_canonical_json(p->'rows'),'UTF8')),'hex') IS DISTINCT FROM p->'parser'->>'normalizedHash' OR
   NOT EXISTS(SELECT 1 FROM billing_imports i JOIN ingestion_runs run ON run.id=i.run_id AND run.scope_key=i.scope_key
    WHERE i.organization_id=NEW.organization_id AND i.id=NEW.import_id AND i.source_kind='csv' AND i.timezone='UTC' AND
    i.file_hash=p->>'rawBytesHash' AND i.provider=p->>'provider' AND i.external_account_id=p->>'externalAccountId' AND i.cost_kind=p->>'costKind' AND run.parser_version=p->'parser'->>'version' AND
    i.period_start=(p->'period'->>'start')::date AND i.period_end=(p->'period'->>'end')::date)
  THEN RAISE EXCEPTION 'server admitted billing import and exact parser manifest required' USING ERRCODE='23514'; END IF;
  FOR ref IN SELECT value FROM jsonb_each(p) WHERE key IN ('source','capture','rights','evidence') LOOP
   IF jsonb_typeof(ref) IS DISTINCT FROM 'object' OR NOT(ref ?& ARRAY['id','payloadHash']) OR ref-ARRAY['id','payloadHash']<>'{}'::jsonb
   THEN RAISE EXCEPTION 'fixed billing evidence references required' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_revisions s WHERE s.scope_key=scope AND s.id=(p->'source'->>'id')::uuid AND s.payload_hash=p->'source'->>'payloadHash' AND s.source_kind='synthetic_fixture') OR
   NOT EXISTS(SELECT 1 FROM enterprise_evidence_capture_revisions c WHERE c.scope_key=scope AND c.id=(p->'capture'->>'id')::uuid AND c.payload_hash=p->'capture'->>'payloadHash' AND c.payload->>'sourceRevisionId'=p->'source'->>'id' AND c.payload->>'rightsRevisionId'=p->'rights'->>'id' AND c.payload->'capture'->>'rawBytesHash'=p->>'rawBytesHash') OR
   NOT EXISTS(SELECT 1 FROM enterprise_evidence_rights_revisions v WHERE v.scope_key=scope AND v.id=(p->'rights'->>'id')::uuid AND v.payload_hash=p->'rights'->>'payloadHash' AND v.payload->>'sourceRevisionId'=p->'source'->>'id') OR
   NOT EXISTS(SELECT 1 FROM enterprise_evidence_revisions e WHERE e.scope_key=scope AND e.id=(p->'evidence'->>'id')::uuid AND e.payload_hash=p->'evidence'->>'payloadHash' AND e.payload->>'captureRevisionId'=p->'capture'->>'id' AND e.payload->>'sourceRevisionId'=p->'source'->>'id' AND e.payload->>'rightsRevisionId'=p->'rights'->>'id')
  THEN RAISE EXCEPTION 'billing raw capture source/rights/evidence chain mismatch' USING ERRCODE='23514'; END IF;
 ELSE
  IF p->>'serviceId' IS DISTINCT FROM NEW.service_id::text OR p->'service'->>'id' IS DISTINCT FROM NEW.service_revision_id::text OR
   jsonb_typeof(p->'costLines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'costLines') NOT BETWEEN 1 AND 5000 OR
   jsonb_typeof(p->'admissions') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'admissions') NOT BETWEEN 1 AND 5000 OR
   jsonb_typeof(p->'applicability') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'applicability')<>jsonb_array_length(p->'admissions') OR
   jsonb_typeof(p->'components') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'components') NOT BETWEEN 1 AND 4 OR
   jsonb_typeof(p->'rowRules') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'rowRules') NOT BETWEEN 1 AND 5000 OR
   p->>'recognitionBasis' NOT IN ('period_cost','nominal_cash') OR COALESCE(p->>'currency','')!~'^[A-Z]{3}$'
  THEN RAISE EXCEPTION 'fixed billing mapping policy required' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM business_service_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.service_id=NEW.service_id AND v.id=NEW.service_revision_id AND v.payload_hash=p->'service'->>'payloadHash') OR
   NOT EXISTS(SELECT 1 FROM tca_ledger_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.id=(p->'ledger'->>'id')::uuid AND v.payload_hash=p->'ledger'->>'payloadHash' AND v.boundary_revision_id=(p->'boundary'->>'id')::uuid) OR
   NOT EXISTS(SELECT 1 FROM tca_boundary_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.id=(p->'boundary'->>'id')::uuid AND v.payload_hash=p->'boundary'->>'payloadHash') OR
   NOT EXISTS(SELECT 1 FROM outcome_definition_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.service_id=NEW.service_id AND v.id=(p->'definition'->>'id')::uuid AND v.payload_hash=p->'definition'->>'payloadHash')
  THEN RAISE EXCEPTION 'billing typed fixed reference mismatch' USING ERRCODE='23514'; END IF;
  FOR ref IN SELECT value FROM jsonb_array_elements(p->'admissions') LOOP
   SELECT payload INTO a FROM enterprise_billing_admissions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=(ref->>'id')::uuid AND payload_hash=ref->>'payloadHash';
   IF a IS NULL OR a->>'provider' IS DISTINCT FROM p->>'provider' OR a->>'externalAccountId' IS DISTINCT FROM p->>'externalAccountId' OR a->>'costKind' IS DISTINCT FROM p->>'costKind' OR a->'period'->>'timeZone' IS DISTINCT FROM p->'period'->>'timeZone' OR (a->'period'->>'start')::timestamptz<(p->'period'->>'start')::timestamptz OR (a->'period'->>'end')::timestamptz>(p->'period'->>'end')::timestamptz
   THEN RAISE EXCEPTION 'admission billing scope mismatch' USING ERRCODE='23514'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_enterprise_billing_identity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fixed record;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.current_revision_id IS NOT NULL OR NEW.generation<>0 THEN RAISE EXCEPTION 'billing identity starts empty' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.organization_id,NEW.data_mode,NEW.id,NEW.service_id,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.organization_id,OLD.data_mode,OLD.id,OLD.service_id,OLD.created_by,OLD.created_at) OR NEW.generation<>OLD.generation+1
  THEN RAISE EXCEPTION 'immutable billing identity and consecutive head required' USING ERRCODE='23514'; END IF;
  SELECT * INTO fixed FROM enterprise_billing_mapping_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.id AND id=NEW.current_revision_id;
  IF NOT FOUND OR fixed.revision_no<>NEW.generation OR fixed.parent_revision_id IS DISTINCT FROM OLD.current_revision_id OR fixed.created_at IS DISTINCT FROM NEW.updated_at OR fixed.service_id<>NEW.service_id
  THEN RAISE EXCEPTION 'billing mapping head chain mismatch' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER billing_admission_payload BEFORE INSERT ON enterprise_billing_admissions FOR EACH ROW EXECUTE FUNCTION validate_enterprise_billing_document();
--> statement-breakpoint
CREATE TRIGGER billing_mapping_payload BEFORE INSERT ON enterprise_billing_mapping_revisions FOR EACH ROW EXECUTE FUNCTION validate_enterprise_billing_document();
--> statement-breakpoint
CREATE TRIGGER billing_mapping_identity BEFORE INSERT OR UPDATE ON enterprise_billing_mappings FOR EACH ROW EXECUTE FUNCTION validate_enterprise_billing_identity();
--> statement-breakpoint
CREATE TRIGGER billing_admission_immutable BEFORE UPDATE OR DELETE ON enterprise_billing_admissions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER billing_mapping_revision_immutable BEFORE UPDATE OR DELETE ON enterprise_billing_mapping_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER billing_mapping_identity_no_delete BEFORE DELETE ON enterprise_billing_mappings FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER billing_admission_no_truncate BEFORE TRUNCATE ON enterprise_billing_admissions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER billing_mapping_revision_no_truncate BEFORE TRUNCATE ON enterprise_billing_mapping_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER billing_mapping_no_truncate BEFORE TRUNCATE ON enterprise_billing_mappings FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
