CREATE TABLE "customer_review_evaluation_links" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"review_revision_id" uuid NOT NULL,
	"material_revision_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "customer_review_evaluation_links_organization_id_data_mode_id_pk" PRIMARY KEY("organization_id","data_mode","id"),
	CONSTRAINT "ck_customer_evaluation" CHECK ("customer_review_evaluation_links"."data_mode"='customer' and "customer_review_evaluation_links"."payload_hash"~'^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "customer_review_material_commands" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"logical_command_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"request_hash" text NOT NULL,
	"result_id" uuid NOT NULL,
	"revision_result_id" uuid,
	"link_result_id" uuid,
	CONSTRAINT "customer_review_material_commands_organization_id_data_mode_actor_user_id_logical_command_id_pk" PRIMARY KEY("organization_id","data_mode","actor_user_id","logical_command_id"),
	CONSTRAINT "ck_customer_material_command" CHECK ("customer_review_material_commands"."data_mode"='customer' and "customer_review_material_commands"."request_hash"~'^[a-f0-9]{64}$' and (("customer_review_material_commands"."kind"='revision' and "customer_review_material_commands"."result_id"="customer_review_material_commands"."revision_result_id" and "customer_review_material_commands"."link_result_id" is null) or ("customer_review_material_commands"."kind"='evaluation' and "customer_review_material_commands"."result_id"="customer_review_material_commands"."link_result_id" and "customer_review_material_commands"."revision_result_id" is null)))
);
--> statement-breakpoint
CREATE TABLE "customer_review_material_heads" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"review_id" uuid NOT NULL,
	"revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "customer_review_material_heads_organization_id_data_mode_review_id_pk" PRIMARY KEY("organization_id","data_mode","review_id"),
	CONSTRAINT "ck_customer_material_head" CHECK ("customer_review_material_heads"."data_mode"='customer' and "customer_review_material_heads"."generation">=0 and ("customer_review_material_heads"."generation"=0)=("customer_review_material_heads"."revision_id" is null))
);
--> statement-breakpoint
CREATE TABLE "customer_review_material_revisions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"review_revision_id" uuid NOT NULL,
	"parent_revision_id" uuid,
	"generation" integer NOT NULL,
	"service_id" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "customer_review_material_revisions_organization_id_data_mode_id_pk" PRIMARY KEY("organization_id","data_mode","id"),
	CONSTRAINT "ck_customer_material_revision" CHECK ("customer_review_material_revisions"."data_mode"='customer' and "customer_review_material_revisions"."generation">0 and ("customer_review_material_revisions"."generation"=1)=("customer_review_material_revisions"."parent_revision_id" is null) and "customer_review_material_revisions"."period_end">"customer_review_material_revisions"."period_start" and "customer_review_material_revisions"."payload_hash"~'^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "customer_review_native_runs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid NOT NULL,
	"material_revision_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"evaluation_kind" text NOT NULL,
	"tca_run_id" uuid,
	"economic_revision_id" uuid,
	"economic_record_kind" text,
	"input_hash" text NOT NULL,
	"result_hash" text NOT NULL,
	"material_manifest_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "customer_review_native_runs_organization_id_data_mode_id_pk" PRIMARY KEY("organization_id","data_mode","id"),
	CONSTRAINT "ck_customer_native_kind" CHECK ("customer_review_native_runs"."data_mode"='customer' and (("customer_review_native_runs"."evaluation_kind"='tca' and "customer_review_native_runs"."tca_run_id"="customer_review_native_runs"."id" and "customer_review_native_runs"."economic_revision_id" is null and "customer_review_native_runs"."economic_record_kind" is null) or ("customer_review_native_runs"."evaluation_kind"='economic' and "customer_review_native_runs"."economic_revision_id"="customer_review_native_runs"."id" and "customer_review_native_runs"."economic_record_kind"='economic_evaluation' and "customer_review_native_runs"."tca_run_id" is null)) and "customer_review_native_runs"."payload_hash"~'^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_customer_evaluation_run" ON "customer_review_evaluation_links" USING btree ("organization_id","data_mode","run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_customer_material_review_generation" ON "customer_review_material_revisions" USING btree ("organization_id","data_mode","review_id","generation");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_customer_material_owner" ON "customer_review_material_revisions" USING btree ("organization_id","data_mode","review_id","id");--> statement-breakpoint
ALTER TABLE "customer_review_evaluation_links" ADD CONSTRAINT "customer_review_evaluation_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_evaluation_links" ADD CONSTRAINT "customer_review_evaluation_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_evaluation_links" ADD CONSTRAINT "fk_customer_evaluation_material" FOREIGN KEY ("organization_id","data_mode","review_id","material_revision_id") REFERENCES "public"."customer_review_material_revisions"("organization_id","data_mode","review_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_evaluation_links" ADD CONSTRAINT "fk_customer_evaluation_native" FOREIGN KEY ("organization_id","data_mode","run_id") REFERENCES "public"."customer_review_native_runs"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_commands" ADD CONSTRAINT "customer_review_material_commands_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_commands" ADD CONSTRAINT "customer_review_material_commands_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_commands" ADD CONSTRAINT "fk_customer_command_material" FOREIGN KEY ("organization_id","data_mode","review_id","revision_result_id") REFERENCES "public"."customer_review_material_revisions"("organization_id","data_mode","review_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_commands" ADD CONSTRAINT "fk_customer_command_link" FOREIGN KEY ("organization_id","data_mode","link_result_id") REFERENCES "public"."customer_review_evaluation_links"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_heads" ADD CONSTRAINT "customer_review_material_heads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_heads" ADD CONSTRAINT "fk_customer_material_head_initial" FOREIGN KEY ("organization_id","data_mode","review_id") REFERENCES "public"."enterprise_customer_review_creations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_heads" ADD CONSTRAINT "fk_customer_material_head_revision" FOREIGN KEY ("organization_id","data_mode","review_id","revision_id") REFERENCES "public"."customer_review_material_revisions"("organization_id","data_mode","review_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_revisions" ADD CONSTRAINT "customer_review_material_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_revisions" ADD CONSTRAINT "customer_review_material_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_revisions" ADD CONSTRAINT "fk_customer_material_initial" FOREIGN KEY ("organization_id","data_mode","review_id") REFERENCES "public"."enterprise_customer_review_creations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_revisions" ADD CONSTRAINT "fk_customer_material_service" FOREIGN KEY ("organization_id","service_id","data_mode") REFERENCES "public"."business_services"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_material_revisions" ADD CONSTRAINT "fk_customer_material_parent" FOREIGN KEY ("organization_id","data_mode","review_id","parent_revision_id") REFERENCES "public"."customer_review_material_revisions"("organization_id","data_mode","review_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_native_runs" ADD CONSTRAINT "customer_review_native_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_native_runs" ADD CONSTRAINT "fk_customer_native_material" FOREIGN KEY ("organization_id","data_mode","material_revision_id") REFERENCES "public"."customer_review_material_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_native_runs" ADD CONSTRAINT "fk_customer_native_tca" FOREIGN KEY ("organization_id","data_mode","tca_run_id") REFERENCES "public"."tca_evaluations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_native_runs" ADD CONSTRAINT "fk_customer_native_economic" FOREIGN KEY ("organization_id","data_mode","service_id","economic_revision_id") REFERENCES "public"."observation_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION validate_customer_review_material_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; initial jsonb; material jsonb; native jsonb; need jsonb; fixed jsonb; field jsonb; fields text[]; expected_hash text; native_complete boolean; expected_state text;
BEGIN
 IF TG_TABLE_NAME='customer_review_material_revisions' THEN
  fields:=ARRAY['organizationId','dataMode','format','schemaVersion','id','reviewId','reviewRevisionId','parentRevisionId','generation','serviceId','period','derivedFrom','publicReferences','requirements','submittedRequirementKeys','unsubmittedRequirementKeys','missingFields','remainingSyntheticDependencies','syntheticDependency','completeness','approvalState','customerConnection','createdAt','createdBy','payloadHash'];
 ELSEIF TG_TABLE_NAME='customer_review_evaluation_links' THEN
  fields:=ARRAY['organizationId','dataMode','format','schemaVersion','id','reviewId','reviewRevisionId','materialRevisionId','materialManifestHash','run','resultLabel','approvalState','customerConnection','createdAt','createdBy','payloadHash'];
 ELSE
  fields:=ARRAY['organizationId','dataMode','runId','evaluationKind','format','version','engineVersion','serviceId','period','inputHash','resultHash','materialRevisionId','materialManifestHash','missingFields','remainingSyntheticDependencies','syntheticDependency','resultState','nextInput'];
 END IF;
 expected_hash:=encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex');
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT(p ?& fields) OR p-fields<>'{}'::jsonb OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM 'customer' OR expected_hash IS DISTINCT FROM NEW.payload_hash
 THEN RAISE EXCEPTION 'strict customer material document required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='customer_review_material_revisions' THEN
  SELECT payload INTO initial FROM enterprise_customer_review_creations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.review_id AND revision_id=NEW.review_revision_id;
  IF initial IS NULL OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'reviewId' IS DISTINCT FROM NEW.review_id::text OR p->>'reviewRevisionId' IS DISTINCT FROM NEW.review_revision_id::text OR p->>'parentRevisionId' IS DISTINCT FROM NEW.parent_revision_id::text OR (p->>'generation')::integer IS DISTINCT FROM NEW.generation OR p->>'serviceId' IS DISTINCT FROM NEW.service_id::text OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/customer-review-materials' OR p->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR p->>'approvalState' IS DISTINCT FROM 'not_approved' OR p->>'customerConnection' IS DISTINCT FROM 'CUSTOMER-01~05' OR p->'derivedFrom' IS DISTINCT FROM initial->'derivedFrom' OR p->'publicReferences' IS DISTINCT FROM initial->'publicReferences' OR (p->'period')-ARRAY['start','end','timeZone']<>'{}'::jsonb OR (p->'period'->>'start')::timestamptz IS DISTINCT FROM NEW.period_start OR (p->'period'->>'end')::timestamptz IS DISTINCT FROM NEW.period_end OR p->'period'->>'timeZone' IS DISTINCT FROM NEW.time_zone
  THEN RAISE EXCEPTION 'material initial/scope/hash metadata mismatch' USING ERRCODE='23514'; END IF;
  IF NEW.parent_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM customer_review_material_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.review_id=NEW.review_id AND v.id=NEW.parent_revision_id AND v.generation=NEW.generation-1 AND v.service_id=NEW.service_id AND v.period_start=NEW.period_start AND v.period_end=NEW.period_end AND v.time_zone=NEW.time_zone AND v.review_revision_id=NEW.review_revision_id) THEN RAISE EXCEPTION 'material parent chain mismatch' USING ERRCODE='23514'; END IF;
  FOR need IN SELECT value FROM jsonb_array_elements(p->'requirements') LOOP
   IF need-ARRAY['key','disposition','requiredFields','materials','providedFields','missingFields','status']<>'{}'::jsonb OR NOT(need ?& ARRAY['key','disposition','requiredFields','materials','providedFields','missingFields','status']) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(initial->'requirements') n WHERE n->>'key'=need->>'key' AND n->'disposition'=need->'disposition' AND n->'requiredFields'=need->'requiredFields') THEN RAISE EXCEPTION 'fixed requirement definitions required' USING ERRCODE='23514'; END IF;
   FOR fixed IN SELECT value FROM jsonb_array_elements(need->'materials') LOOP
    IF fixed-ARRAY['organizationId','dataMode','serviceId','period','reference','schemaVersion','nativeSchemaVersion','providedFields','unavailableReason','syntheticDependency','lineage','fixedSources']<>'{}'::jsonb OR fixed->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR fixed->>'dataMode' IS DISTINCT FROM NEW.data_mode OR fixed->>'serviceId' IS DISTINCT FROM NEW.service_id::text OR fixed->'period' IS DISTINCT FROM p->'period' OR (fixed->'reference')-ARRAY['kind','revisionId','payloadHash']<>'{}'::jsonb THEN RAISE EXCEPTION 'typed same-scope fixed material required' USING ERRCODE='23514'; END IF;
    FOR field IN SELECT value FROM jsonb_array_elements(fixed->'providedFields') LOOP
     IF field-ARRAY['field','semantic','path','valueHash','lineageRevisionIds']<>'{}'::jsonb OR NOT(need->'requiredFields' ? (field->>'field')) THEN RAISE EXCEPTION 'field semantic proof required' USING ERRCODE='23514'; END IF;
    END LOOP;
   END LOOP;
  END LOOP;
 ELSE
  SELECT payload INTO material FROM customer_review_material_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.material_revision_id;
  IF material IS NULL THEN RAISE EXCEPTION 'material fixed revision missing' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='customer_review_native_runs' THEN
   IF p->>'runId' IS DISTINCT FROM NEW.id::text OR p->>'materialRevisionId' IS DISTINCT FROM NEW.material_revision_id::text OR p->>'serviceId' IS DISTINCT FROM NEW.service_id::text OR p->>'evaluationKind' IS DISTINCT FROM NEW.evaluation_kind OR p->>'inputHash' IS DISTINCT FROM NEW.input_hash OR p->>'resultHash' IS DISTINCT FROM NEW.result_hash OR p->>'materialManifestHash' IS DISTINCT FROM NEW.material_manifest_hash OR p->>'materialManifestHash' IS DISTINCT FROM material->>'payloadHash' OR p->'period' IS DISTINCT FROM material->'period' OR p->'missingFields' IS DISTINCT FROM material->'missingFields' OR p->'remainingSyntheticDependencies' IS DISTINCT FROM material->'remainingSyntheticDependencies' OR p->'syntheticDependency' IS DISTINCT FROM material->'syntheticDependency' OR p->'nextInput' IS DISTINCT FROM material->'missingFields' OR (jsonb_array_length(material->'missingFields')>0 AND p->>'resultState'='complete') THEN RAISE EXCEPTION 'native material manifest mismatch' USING ERRCODE='23514'; END IF;
   IF NEW.evaluation_kind='tca' THEN
    SELECT document INTO native FROM tca_evaluations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.id;
    IF native->'scenario'->>'releaseId' IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('kind','customer-review-native-input','materialRevisionId',NEW.material_revision_id::text,'materialManifestHash',NEW.material_manifest_hash,'runId',NEW.id::text)),'UTF8')),'hex') THEN RAISE EXCEPTION 'TC material context identity mismatch' USING ERRCODE='23514'; END IF;
   ELSE
    SELECT payload->'document' INTO native FROM observation_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND record_kind='economic_evaluation' AND id=NEW.id;
   END IF;
   IF native IS NULL OR native->>'inputHash' IS DISTINCT FROM NEW.input_hash OR native->>'resultHash' IS DISTINCT FROM NEW.result_hash OR native->>'engineVersion' IS DISTINCT FROM p->>'engineVersion' OR native->>'format' IS DISTINCT FROM p->>'format' OR native->'version' IS DISTINCT FROM p->'version' THEN RAISE EXCEPTION 'actual native engine receipt mismatch' USING ERRCODE='23514'; END IF;
   IF NEW.evaluation_kind='tca' THEN
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(material->'requirements') AS source_requirement(value) CROSS JOIN LATERAL jsonb_array_elements(source_requirement.value->'materials') AS item WHERE item->'reference'->>'kind'='tca_ledger' AND (item->'reference'->>'revisionId' IS DISTINCT FROM native->'scenario'->'tca'->>'ledgerRevisionId' OR item->'reference'->>'payloadHash' IS DISTINCT FROM native->'scenario'->'tca'->>'ledgerHash')) THEN RAISE EXCEPTION 'TC fixed material cost mismatch' USING ERRCODE='23514'; END IF;
    native_complete:=native->'result'->'total'->>'status'='calculated' AND native->'result'->'unitCost'->>'status'='calculated';
   ELSE
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(material->'requirements') AS source_requirement(value) CROSS JOIN LATERAL jsonb_array_elements(source_requirement.value->'materials') AS item WHERE item->'reference'->>'kind'='tca_ledger' AND item->'reference'->>'revisionId'=native->'manifest'->>'costLedgerRevisionId' AND item->'reference'->>'payloadHash'=native->'manifest'->>'costLedgerHash') OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(material->'requirements') AS source_requirement(value) CROSS JOIN LATERAL jsonb_array_elements(source_requirement.value->'materials') AS item WHERE item->'reference'->>'kind'='measurement_dataset' AND item->'reference'->>'revisionId'=native->'manifest'->>'outcomeDatasetRevisionId' AND item->'reference'->>'payloadHash'=native->'manifest'->>'outcomeDatasetHash') OR native->'manifest'->'valueRevisions' IS DISTINCT FROM '[]'::jsonb OR native->'manifest'->'investmentAssumption' IS DISTINCT FROM 'null'::jsonb OR native->'period' IS DISTINCT FROM material->'period' THEN RAISE EXCEPTION 'Economic1 fixed material input mismatch' USING ERRCODE='23514'; END IF;
    native_complete:=native->'cost'->>'status'='calculated' AND native->'outcome'->>'status'='calculated' AND native->'value'->>'status'='calculated';
   END IF;
   expected_state:=CASE WHEN jsonb_array_length(material->'missingFields')>0 OR NOT native_complete THEN CASE WHEN material->>'completeness'='unknown' THEN 'unknown' ELSE 'partial' END ELSE 'complete' END;
   IF p->>'resultState' IS DISTINCT FROM expected_state THEN RAISE EXCEPTION 'native result completeness mismatch' USING ERRCODE='23514'; END IF;
  ELSE
   SELECT payload INTO native FROM customer_review_native_runs WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.run_id AND material_revision_id=NEW.material_revision_id;
   IF native IS NULL OR p->'run' IS DISTINCT FROM native OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'reviewId' IS DISTINCT FROM NEW.review_id::text OR p->>'reviewRevisionId' IS DISTINCT FROM NEW.review_revision_id::text OR p->>'materialRevisionId' IS DISTINCT FROM NEW.material_revision_id::text OR p->>'reviewId' IS DISTINCT FROM material->>'reviewId' OR p->>'reviewRevisionId' IS DISTINCT FROM material->>'reviewRevisionId' OR p->>'materialManifestHash' IS DISTINCT FROM material->>'payloadHash' OR p->>'approvalState' IS DISTINCT FROM 'not_approved' OR p->>'customerConnection' IS DISTINCT FROM 'CUSTOMER-01~05' OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at THEN RAISE EXCEPTION 'fixed material/native link required' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_customer_review_material_head() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.generation<>0 OR NEW.revision_id IS NOT NULL THEN RAISE EXCEPTION 'empty material head required' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.organization_id,NEW.data_mode,NEW.review_id) IS DISTINCT FROM (OLD.organization_id,OLD.data_mode,OLD.review_id) OR NEW.generation<>OLD.generation+1 OR NOT EXISTS(SELECT 1 FROM customer_review_material_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.review_id=NEW.review_id AND v.id=NEW.revision_id AND v.generation=NEW.generation AND v.parent_revision_id IS NOT DISTINCT FROM OLD.revision_id) THEN RAISE EXCEPTION 'immutable scope and consecutive material head required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER customer_material_head BEFORE INSERT OR UPDATE ON customer_review_material_heads FOR EACH ROW EXECUTE FUNCTION validate_customer_review_material_head();

--> statement-breakpoint
CREATE TRIGGER customer_review_material_revisions_payload BEFORE INSERT ON customer_review_material_revisions FOR EACH ROW EXECUTE FUNCTION validate_customer_review_material_document();

--> statement-breakpoint
CREATE TRIGGER customer_review_evaluation_links_payload BEFORE INSERT ON customer_review_evaluation_links FOR EACH ROW EXECUTE FUNCTION validate_customer_review_material_document();

--> statement-breakpoint
CREATE TRIGGER customer_review_native_runs_payload BEFORE INSERT ON customer_review_native_runs FOR EACH ROW EXECUTE FUNCTION validate_customer_review_material_document();

--> statement-breakpoint
CREATE TRIGGER customer_review_material_revisions_immutable BEFORE UPDATE OR DELETE ON customer_review_material_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER customer_review_evaluation_links_immutable BEFORE UPDATE OR DELETE ON customer_review_evaluation_links FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER customer_review_native_runs_immutable BEFORE UPDATE OR DELETE ON customer_review_native_runs FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER customer_review_material_commands_immutable BEFORE UPDATE OR DELETE ON customer_review_material_commands FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER customer_review_material_revisions_no_truncate BEFORE TRUNCATE ON customer_review_material_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER customer_review_evaluation_links_no_truncate BEFORE TRUNCATE ON customer_review_evaluation_links FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER customer_review_native_runs_no_truncate BEFORE TRUNCATE ON customer_review_native_runs FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER customer_review_material_commands_no_truncate BEFORE TRUNCATE ON customer_review_material_commands FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER customer_review_material_heads_no_truncate BEFORE TRUNCATE ON customer_review_material_heads FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER customer_material_head_no_delete BEFORE DELETE ON customer_review_material_heads FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
