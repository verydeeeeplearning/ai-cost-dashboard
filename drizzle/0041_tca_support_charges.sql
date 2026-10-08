CREATE TABLE "tca_support_charge_base_lines" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"calculation_id" uuid NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"line_revision_id" uuid NOT NULL,
	"line_hash" text NOT NULL,
	CONSTRAINT "tca_support_charge_base_lines_organization_id_data_mode_calculation_id_position_pk" PRIMARY KEY("organization_id","data_mode","calculation_id","position"),
	CONSTRAINT "ck_support_base_metadata" CHECK ("tca_support_charge_base_lines"."position">=0 and "tca_support_charge_base_lines"."line_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "tca_support_charge_calculations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"source_ledger_revision_id" uuid NOT NULL,
	"policy_revision_id" uuid NOT NULL,
	"output_line_revision_id" uuid NOT NULL,
	CONSTRAINT "ck_support_calculation_revision" CHECK ("tca_support_charge_calculations"."schema_version"=1 and "tca_support_charge_calculations"."revision_no"=1 and "tca_support_charge_calculations"."parent_revision_id" is null and "tca_support_charge_calculations"."id"<>"tca_support_charge_calculations"."entity_id"),
	CONSTRAINT "ck_support_calculation_mode" CHECK ("tca_support_charge_calculations"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_support_calculation_hash" CHECK ("tca_support_charge_calculations"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("tca_support_charge_calculations"."payload")='object')
);
--> statement-breakpoint
CREATE TABLE "tca_support_charge_dependencies" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"calculation_id" uuid NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"dependency_calculation_id" uuid NOT NULL,
	"dependency_hash" text NOT NULL,
	CONSTRAINT "tca_support_charge_dependencies_organization_id_data_mode_calculation_id_position_pk" PRIMARY KEY("organization_id","data_mode","calculation_id","position"),
	CONSTRAINT "ck_support_dependency_metadata" CHECK ("tca_support_charge_dependencies"."position">=0 and "tca_support_charge_dependencies"."calculation_id"<>"tca_support_charge_dependencies"."dependency_calculation_id" and "tca_support_charge_dependencies"."dependency_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "tca_support_charge_policies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_support_policy_head" CHECK ("tca_support_charge_policies"."generation">=0 and ("tca_support_charge_policies"."generation"=0)=("tca_support_charge_policies"."current_revision_id" is null) and "tca_support_charge_policies"."created_at"<="tca_support_charge_policies"."updated_at"),
	CONSTRAINT "ck_support_policy_mode" CHECK ("tca_support_charge_policies"."data_mode" in ('demo','customer'))
);
--> statement-breakpoint
CREATE TABLE "tca_support_charge_policy_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	CONSTRAINT "ck_support_policy_revision" CHECK ("tca_support_charge_policy_revisions"."schema_version"=1 and "tca_support_charge_policy_revisions"."revision_no">=1 and ("tca_support_charge_policy_revisions"."revision_no"=1)=("tca_support_charge_policy_revisions"."parent_revision_id" is null) and "tca_support_charge_policy_revisions"."id"<>"tca_support_charge_policy_revisions"."entity_id"),
	CONSTRAINT "ck_support_policy_revision_mode" CHECK ("tca_support_charge_policy_revisions"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_support_policy_revision_hash" CHECK ("tca_support_charge_policy_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("tca_support_charge_policy_revisions"."payload")='object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_base_line" ON "tca_support_charge_base_lines" USING btree ("organization_id","data_mode","calculation_id","line_revision_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_calculation_scope" ON "tca_support_charge_calculations" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_calculation_boundary" ON "tca_support_charge_calculations" USING btree ("organization_id","data_mode","boundary_revision_id","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_calculation_output" ON "tca_support_charge_calculations" USING btree ("organization_id","data_mode","output_line_revision_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_dependency" ON "tca_support_charge_dependencies" USING btree ("organization_id","data_mode","calculation_id","dependency_calculation_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_policy_scope" ON "tca_support_charge_policies" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_policy_revision_scope" ON "tca_support_charge_policy_revisions" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_policy_revision_parent" ON "tca_support_charge_policy_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_support_policy_revision_number" ON "tca_support_charge_policy_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");
--> statement-breakpoint
ALTER TABLE "tca_support_charge_base_lines" ADD CONSTRAINT "fk_support_base_owner" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","calculation_id") REFERENCES "public"."tca_support_charge_calculations"("organization_id","data_mode","boundary_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_base_lines" ADD CONSTRAINT "fk_support_base_line" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","line_revision_id") REFERENCES "public"."tca_cost_line_revisions"("organization_id","data_mode","boundary_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_calculations" ADD CONSTRAINT "tca_support_charge_calculations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_calculations" ADD CONSTRAINT "fk_support_calculation_boundary" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_calculations" ADD CONSTRAINT "fk_support_calculation_ledger" FOREIGN KEY ("organization_id","data_mode","source_ledger_revision_id","boundary_revision_id") REFERENCES "public"."tca_ledger_revisions"("organization_id","data_mode","id","boundary_revision_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_calculations" ADD CONSTRAINT "fk_support_calculation_policy" FOREIGN KEY ("organization_id","data_mode","policy_revision_id") REFERENCES "public"."tca_support_charge_policy_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_calculations" ADD CONSTRAINT "fk_support_calculation_output" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","output_line_revision_id") REFERENCES "public"."tca_cost_line_revisions"("organization_id","data_mode","boundary_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_dependencies" ADD CONSTRAINT "fk_support_dependency_owner" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","calculation_id") REFERENCES "public"."tca_support_charge_calculations"("organization_id","data_mode","boundary_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_dependencies" ADD CONSTRAINT "fk_support_dependency_source" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","dependency_calculation_id") REFERENCES "public"."tca_support_charge_calculations"("organization_id","data_mode","boundary_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_policies" ADD CONSTRAINT "tca_support_charge_policies_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_policies" ADD CONSTRAINT "fk_support_policy_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_policy_revisions" ADD CONSTRAINT "tca_support_charge_policy_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_policy_revisions" ADD CONSTRAINT "fk_support_policy_revision_owner" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."tca_support_charge_policies"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_support_charge_policy_revisions" ADD CONSTRAINT "fk_support_policy_revision_boundary" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE tca_support_charge_calculations ALTER CONSTRAINT fk_support_calculation_output DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE tca_support_charge_policies ADD CONSTRAINT fk_support_policy_head FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES tca_support_charge_policy_revisions(organization_id,data_mode,entity_id,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE tca_support_charge_policy_revisions ADD CONSTRAINT fk_support_policy_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES tca_support_charge_policy_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['tca_support_charge_policy_revisions','tca_support_charge_calculations','tca_support_charge_base_lines','tca_support_charge_dependencies'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',t||'_immutable',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['tca_support_charge_policies','tca_support_charge_policy_revisions','tca_support_charge_calculations','tca_support_charge_base_lines','tca_support_charge_dependencies'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',t||'_no_truncate',t);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_support_charge_policies_no_delete BEFORE DELETE ON tca_support_charge_policies FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION validate_support_policy_identity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r tca_support_charge_policy_revisions;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.generation<>0 OR NEW.current_revision_id IS NOT NULL THEN RAISE EXCEPTION 'support policy begins empty' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.created_by,OLD.created_at)
   OR NEW.generation<>OLD.generation+1 OR NEW.updated_at<OLD.updated_at THEN RAISE EXCEPTION 'immutable support policy scope and CAS required' USING ERRCODE='23514'; END IF;
  SELECT * INTO r FROM tca_support_charge_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.id AND id=NEW.current_revision_id;
  IF r.id IS NULL OR r.revision_no<>NEW.generation OR r.parent_revision_id IS DISTINCT FROM OLD.current_revision_id OR r.created_at<>NEW.updated_at THEN RAISE EXCEPTION 'support policy exact head required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_support_policy_identity BEFORE INSERT OR UPDATE ON tca_support_charge_policies FOR EACH ROW EXECUTE FUNCTION validate_support_policy_identity();
--> statement-breakpoint
CREATE FUNCTION validate_support_revision_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; parent tca_support_charge_policy_revisions;
BEGIN
 IF NOT (p ?& ARRAY['id','entityId','organizationId','dataMode','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdBy','createdAt'])
 OR p->>'id'<>NEW.id::text OR p->>'entityId'<>NEW.entity_id::text OR p->>'organizationId'<>NEW.organization_id::text OR p->>'dataMode'<>NEW.data_mode
 OR (p->>'revisionNo')::int<>NEW.revision_no OR (p->>'schemaVersion')::int<>NEW.schema_version OR p->>'payloadHash'<>NEW.payload_hash
 OR p->>'createdBy'<>NEW.created_by::text OR (p->>'createdAt')::timestamptz<>NEW.created_at OR (p->>'parentRevisionId')::uuid IS DISTINCT FROM NEW.parent_revision_id THEN
  RAISE EXCEPTION 'support revision payload metadata mismatch' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='tca_support_charge_policy_revisions' THEN
  IF NOT (p ?& ARRAY['boundaryRevisionId','name','policy','evidence','assumptions']) OR p-ARRAY['id','entityId','organizationId','dataMode','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdBy','createdAt','boundaryRevisionId','name','policy','evidence','assumptions']<>'{}'::jsonb
   OR (p->>'boundaryRevisionId')::uuid<>NEW.boundary_revision_id OR jsonb_typeof(p->'policy') IS DISTINCT FROM 'object'
   OR jsonb_typeof(p->'evidence') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'assumptions') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'typed support policy payload required' USING ERRCODE='23514'; END IF;
  IF NEW.parent_revision_id IS NOT NULL THEN
   SELECT * INTO parent FROM tca_support_charge_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.entity_id AND id=NEW.parent_revision_id;
   IF parent.id IS NULL OR parent.revision_no<>NEW.revision_no-1 OR parent.created_at>NEW.created_at THEN RAISE EXCEPTION 'support policy parent required' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  IF NOT (p ?& ARRAY['formulaVersion','boundary','sourceLedger','policy','outputLine','baseLines','dependencyCalculations','result']) OR p-ARRAY['id','entityId','organizationId','dataMode','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdBy','createdAt','formulaVersion','boundary','sourceLedger','policy','outputLine','baseLines','dependencyCalculations','result']<>'{}'::jsonb
   OR p->>'formulaVersion'<>'support-charge/1' OR (p->'boundary'->>'id')::uuid<>NEW.boundary_revision_id OR (p->'sourceLedger'->>'id')::uuid<>NEW.source_ledger_revision_id
   OR (p->'policy'->>'id')::uuid<>NEW.policy_revision_id OR (p->'outputLine'->>'id')::uuid<>NEW.output_line_revision_id
   OR jsonb_typeof(p->'baseLines') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'dependencyCalculations') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'result') IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'typed support calculation required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_support_policy_payload BEFORE INSERT ON tca_support_charge_policy_revisions FOR EACH ROW EXECUTE FUNCTION validate_support_revision_payload();
--> statement-breakpoint
CREATE TRIGGER tca_support_calculation_payload BEFORE INSERT ON tca_support_charge_calculations FOR EACH ROW EXECUTE FUNCTION validate_support_revision_payload();
--> statement-breakpoint
CREATE FUNCTION validate_support_fixed_links() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b tca_boundary_revisions; l tca_ledger_revisions; p tca_support_charge_policy_revisions; o tca_cost_line_revisions; r record;
BEGIN
 SELECT * INTO b FROM tca_boundary_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.boundary_revision_id;
 SELECT * INTO l FROM tca_ledger_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.source_ledger_revision_id;
 SELECT * INTO p FROM tca_support_charge_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.policy_revision_id;
 SELECT * INTO o FROM tca_cost_line_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.output_line_revision_id;
 IF b.id IS NULL OR l.id IS NULL OR p.id IS NULL OR o.id IS NULL OR p.boundary_revision_id<>b.id OR l.boundary_revision_id<>b.id OR o.boundary_revision_id<>b.id
 OR NEW.payload->'boundary'->>'hash'<>b.payload_hash OR NEW.payload->'sourceLedger'->>'hash'<>l.payload_hash OR NEW.payload->'policy'->>'hash'<>p.payload_hash OR NEW.payload->'outputLine'->>'hash'<>o.payload_hash
 OR o.payload->'originalAmount' IS DISTINCT FROM NEW.payload->'result'->'cost' OR p.payload->'policy' IS DISTINCT FROM NEW.payload->'result'->'policy'
 OR o.payload->>'sourceLineKey'<>'support:'||NEW.id::text OR NOT (o.payload->'tags' ? ('support-charge/1:'||NEW.id::text))
 OR NEW.created_at<b.created_at OR NEW.created_at<l.created_at OR NEW.created_at<p.created_at OR NEW.created_at<>o.created_at THEN
  RAISE EXCEPTION 'support policy/source/result/output fixed links mismatch' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM tca_support_charge_base_lines WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND calculation_id=NEW.id)<>jsonb_array_length(NEW.payload->'baseLines')
 OR (SELECT count(*) FROM tca_support_charge_dependencies WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND calculation_id=NEW.id)<>jsonb_array_length(NEW.payload->'dependencyCalculations') THEN
  RAISE EXCEPTION 'support fixed link count mismatch' USING ERRCODE='23514'; END IF;
 FOR r IN SELECT * FROM tca_support_charge_base_lines WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND calculation_id=NEW.id LOOP
  IF NEW.payload->'baseLines'->r.position IS DISTINCT FROM jsonb_build_object('id',r.line_revision_id,'hash',r.line_hash)
   OR NOT EXISTS(SELECT 1 FROM tca_ledger_lines x JOIN tca_cost_line_revisions c ON c.id=x.line_revision_id AND c.organization_id=x.organization_id AND c.data_mode=x.data_mode AND c.boundary_revision_id=x.boundary_revision_id
    WHERE x.organization_id=NEW.organization_id AND x.data_mode=NEW.data_mode AND x.ledger_revision_id=NEW.source_ledger_revision_id AND x.line_revision_id=r.line_revision_id AND c.payload_hash=r.line_hash) THEN
   RAISE EXCEPTION 'support base is outside fixed source ledger' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR r IN SELECT * FROM tca_support_charge_dependencies WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND calculation_id=NEW.id LOOP
  IF NEW.payload->'dependencyCalculations'->r.position IS DISTINCT FROM jsonb_build_object('id',r.dependency_calculation_id,'hash',r.dependency_hash)
   OR NOT EXISTS(SELECT 1 FROM tca_support_charge_calculations c WHERE c.organization_id=NEW.organization_id AND c.data_mode=NEW.data_mode AND c.id=r.dependency_calculation_id AND c.payload_hash=r.dependency_hash AND c.created_at<=NEW.created_at) THEN
   RAISE EXCEPTION 'support dependency fixed revision mismatch' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tca_support_fixed_links AFTER INSERT ON tca_support_charge_calculations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_support_fixed_links();

--> statement-breakpoint
CREATE FUNCTION validate_support_line_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tags text[]; calculation tca_support_charge_calculations; fixed_id uuid;
BEGIN
 SELECT array_agg(value) INTO tags FROM jsonb_array_elements_text(NEW.payload->'tags') WHERE value LIKE 'support-charge/1:%';
 IF tags IS NULL THEN RETURN NEW; END IF;
 IF cardinality(tags)<>1 OR substring(tags[1] from 18) !~ '^[a-f0-9-]{36}$' THEN RAISE EXCEPTION 'one typed support reference required' USING ERRCODE='23514'; END IF;
 fixed_id:=substring(tags[1] from 18)::uuid;
 SELECT * INTO calculation FROM tca_support_charge_calculations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=fixed_id;
 IF calculation.id IS NULL OR calculation.output_line_revision_id<>NEW.id OR calculation.boundary_revision_id<>NEW.boundary_revision_id OR calculation.payload->'outputLine'->>'hash'<>NEW.payload_hash
 OR NEW.category_id<>'maintenance_support' OR NEW.payload->>'legacyComponent'<>'maintenance' OR NEW.payload->'originalAmount' IS DISTINCT FROM calculation.payload->'result'->'cost' THEN
  RAISE EXCEPTION 'support output requires exact calculation proof' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tca_support_line_reference AFTER INSERT ON tca_cost_line_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_support_line_reference();
