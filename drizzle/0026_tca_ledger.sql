CREATE TABLE "tca_boundary_revisions" (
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
	"target_type" text NOT NULL,
	"project_id" uuid,
	"service_id" uuid,
	"service_revision_id" uuid,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"reporting_currency" text NOT NULL,
	"recognition_basis" text NOT NULL,
	"tax_policy" text NOT NULL,
	"fx_policy_revision_id" uuid,
	"allocation_policy_revision_id" uuid,
	CONSTRAINT "ck_tca_boundary_target" CHECK (("tca_boundary_revisions"."target_type"='service' and "tca_boundary_revisions"."service_id" is not null and "tca_boundary_revisions"."service_revision_id" is not null and "tca_boundary_revisions"."project_id" is null) or ("tca_boundary_revisions"."target_type"='project' and "tca_boundary_revisions"."project_id" is not null and "tca_boundary_revisions"."service_id" is null and "tca_boundary_revisions"."service_revision_id" is null)),
	CONSTRAINT "ck_tca_boundary_version" CHECK ("tca_boundary_revisions"."schema_version"=1 and "tca_boundary_revisions"."revision_no">=1 and ("tca_boundary_revisions"."revision_no"=1)=("tca_boundary_revisions"."parent_revision_id" is null) and "tca_boundary_revisions"."id"<>"tca_boundary_revisions"."entity_id"),
	CONSTRAINT "ck_tca_boundary_mode" CHECK ("tca_boundary_revisions"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_tca_boundary_hash" CHECK ("tca_boundary_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("tca_boundary_revisions"."payload")='object'),
	CONSTRAINT "ck_tca_boundary_period" CHECK ("tca_boundary_revisions"."period_start"<"tca_boundary_revisions"."period_end" and "tca_boundary_revisions"."reporting_currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ck_tca_boundary_policy" CHECK ("tca_boundary_revisions"."recognition_basis" in ('nominal_cash','period_cost') and "tca_boundary_revisions"."tax_policy" in ('exclude','include_nonrecoverable','reported') and "tca_boundary_revisions"."fx_policy_revision_id" is null and "tca_boundary_revisions"."allocation_policy_revision_id" is null)
);
--> statement-breakpoint
CREATE TABLE "tca_boundary_workloads" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"project_workload_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "tca_boundary_workloads_boundary_revision_id_project_workload_id_pk" PRIMARY KEY("boundary_revision_id","project_workload_id"),
	CONSTRAINT "ck_tca_boundary_workload_position" CHECK ("tca_boundary_workloads"."position">=0)
);
--> statement-breakpoint
CREATE TABLE "tca_cost_line_revisions" (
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
	"economic_event_id" uuid NOT NULL,
	"source_line_key" text NOT NULL,
	"category_id" text NOT NULL,
	"inclusion" text NOT NULL,
	"included_in_line_id" uuid,
	"amount_state" text NOT NULL,
	"original_amount" text,
	"original_currency" text,
	CONSTRAINT "ck_tca_line_version" CHECK ("tca_cost_line_revisions"."schema_version"=1 and "tca_cost_line_revisions"."revision_no">=1 and ("tca_cost_line_revisions"."revision_no"=1)=("tca_cost_line_revisions"."parent_revision_id" is null) and "tca_cost_line_revisions"."id"<>"tca_cost_line_revisions"."entity_id"),
	CONSTRAINT "ck_tca_line_hash" CHECK ("tca_cost_line_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("tca_cost_line_revisions"."payload")='object'),
	CONSTRAINT "ck_tca_line_inclusion" CHECK ("tca_cost_line_revisions"."inclusion" in ('separate','included_in_other','allocation_decomposition','excluded','unresolved') and ("tca_cost_line_revisions"."inclusion" in ('included_in_other','allocation_decomposition'))=("tca_cost_line_revisions"."included_in_line_id" is not null)),
	CONSTRAINT "ck_tca_line_amount" CHECK ("tca_cost_line_revisions"."amount_state" in ('calculated','unknown','not_applicable') and ("tca_cost_line_revisions"."original_amount" is null)=("tca_cost_line_revisions"."original_currency" is null) and ("tca_cost_line_revisions"."amount_state"<>'calculated' or "tca_cost_line_revisions"."original_amount" is not null) and ("tca_cost_line_revisions"."amount_state"<>'not_applicable' or "tca_cost_line_revisions"."original_amount" is null) and ("tca_cost_line_revisions"."original_amount" is null or ("tca_cost_line_revisions"."original_amount" ~ '^-?[0-9]+([.][0-9]{1,12})?$' and "tca_cost_line_revisions"."original_currency" ~ '^[A-Z]{3}$')))
);
--> statement-breakpoint
CREATE TABLE "tca_cost_line_workloads" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"line_revision_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"project_workload_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tca_ledger_lines" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"ledger_revision_id" uuid NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"line_revision_id" uuid NOT NULL,
	"line_entity_id" uuid NOT NULL,
	"parent_line_entity_id" uuid,
	"source_line_key" text NOT NULL,
	"economic_event_id" uuid NOT NULL,
	"inclusion" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "tca_ledger_lines_ledger_revision_id_line_revision_id_pk" PRIMARY KEY("ledger_revision_id","line_revision_id"),
	CONSTRAINT "ck_tca_member_position" CHECK ("tca_ledger_lines"."position">=0)
);
--> statement-breakpoint
CREATE TABLE "tca_ledger_revisions" (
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
	CONSTRAINT "ck_tca_revision_version" CHECK ("tca_ledger_revisions"."schema_version"=1 and "tca_ledger_revisions"."revision_no">=1 and ("tca_ledger_revisions"."revision_no"=1)=("tca_ledger_revisions"."parent_revision_id" is null) and "tca_ledger_revisions"."id"<>"tca_ledger_revisions"."entity_id"),
	CONSTRAINT "ck_tca_revision_hash" CHECK ("tca_ledger_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("tca_ledger_revisions"."payload")='object')
);
--> statement-breakpoint
CREATE TABLE "tca_ledgers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_tca_ledger_mode" CHECK ("tca_ledgers"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_tca_ledger_head" CHECK ("tca_ledgers"."generation">=0 and ("tca_ledgers"."generation"=0)=("tca_ledgers"."current_revision_id" is null) and "tca_ledgers"."created_at"<="tca_ledgers"."updated_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_boundary_scope" ON "tca_boundary_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_boundary_parent" ON "tca_boundary_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_boundary_number" ON "tca_boundary_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_boundary_project" ON "tca_boundary_revisions" USING btree ("organization_id","data_mode","id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_boundary_workload_position" ON "tca_boundary_workloads" USING btree ("boundary_revision_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_line_scope" ON "tca_cost_line_revisions" USING btree ("organization_id","data_mode","boundary_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_line_entity_scope" ON "tca_cost_line_revisions" USING btree ("organization_id","data_mode","boundary_revision_id","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_line_parent" ON "tca_cost_line_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_line_number" ON "tca_cost_line_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_member_entity" ON "tca_ledger_lines" USING btree ("organization_id","data_mode","ledger_revision_id","boundary_revision_id","line_entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_member_source" ON "tca_ledger_lines" USING btree ("ledger_revision_id","source_line_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_member_position" ON "tca_ledger_lines" USING btree ("ledger_revision_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_member_event" ON "tca_ledger_lines" USING btree ("ledger_revision_id","economic_event_id") WHERE "tca_ledger_lines"."inclusion" in ('separate','unresolved');--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_revision_parent" ON "tca_ledger_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_revision_scope" ON "tca_ledger_revisions" USING btree ("organization_id","data_mode","id","boundary_revision_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_revision_number" ON "tca_ledger_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_ledger_scope" ON "tca_ledgers" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
ALTER TABLE "tca_boundary_revisions" ADD CONSTRAINT "tca_boundary_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_boundary_revisions" ADD CONSTRAINT "tca_boundary_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_boundary_revisions" ADD CONSTRAINT "fk_tca_boundary_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_boundary_revisions" ADD CONSTRAINT "fk_tca_boundary_service" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_boundary_workloads" ADD CONSTRAINT "fk_tca_boundary_workload_owner" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","project_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id","project_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_boundary_workloads" ADD CONSTRAINT "fk_tca_boundary_workload_source" FOREIGN KEY ("organization_id","project_id","data_mode","project_workload_id") REFERENCES "public"."project_workloads"("organization_id","project_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "tca_cost_line_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "tca_cost_line_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "fk_tca_line_boundary" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_cost_line_workloads" ADD CONSTRAINT "fk_tca_line_workload_owner" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","line_revision_id") REFERENCES "public"."tca_cost_line_revisions"("organization_id","data_mode","boundary_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_cost_line_workloads" ADD CONSTRAINT "fk_tca_line_workload_source" FOREIGN KEY ("organization_id","project_id","data_mode","project_workload_id") REFERENCES "public"."project_workloads"("organization_id","project_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledger_lines" ADD CONSTRAINT "fk_tca_member_ledger" FOREIGN KEY ("organization_id","data_mode","ledger_revision_id","boundary_revision_id") REFERENCES "public"."tca_ledger_revisions"("organization_id","data_mode","id","boundary_revision_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledger_lines" ADD CONSTRAINT "fk_tca_member_line" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id","line_entity_id","line_revision_id") REFERENCES "public"."tca_cost_line_revisions"("organization_id","data_mode","boundary_revision_id","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledger_revisions" ADD CONSTRAINT "tca_ledger_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledger_revisions" ADD CONSTRAINT "tca_ledger_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledger_revisions" ADD CONSTRAINT "fk_tca_revision_ledger" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."tca_ledgers"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledger_revisions" ADD CONSTRAINT "fk_tca_revision_boundary" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledgers" ADD CONSTRAINT "tca_ledgers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_ledgers" ADD CONSTRAINT "tca_ledgers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- 추가 전용 개정과 조직·자료 모드가 일치하는 고정 부모·head 참조입니다.
ALTER TABLE tca_boundary_revisions ADD CONSTRAINT fk_tca_boundary_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES tca_boundary_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE tca_cost_line_revisions ADD CONSTRAINT fk_tca_line_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES tca_cost_line_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE tca_ledger_revisions ADD CONSTRAINT fk_tca_revision_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES tca_ledger_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE tca_ledgers ADD CONSTRAINT fk_tca_ledger_head FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES tca_ledger_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE tca_ledger_lines ADD CONSTRAINT fk_tca_member_parent FOREIGN KEY(organization_id,data_mode,ledger_revision_id,boundary_revision_id,parent_line_entity_id) REFERENCES tca_ledger_lines(organization_id,data_mode,ledger_revision_id,boundary_revision_id,line_entity_id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['tca_boundary_revisions','tca_boundary_workloads','tca_cost_line_revisions','tca_cost_line_workloads','tca_ledger_revisions','tca_ledger_lines'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',t||'_immutable',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['tca_ledgers','tca_boundary_revisions','tca_boundary_workloads','tca_cost_line_revisions','tca_cost_line_workloads','tca_ledger_revisions','tca_ledger_lines'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',t||'_no_truncate',t);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_ledgers_no_delete BEFORE DELETE ON tca_ledgers FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION validate_tca_revision_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_keys text[]; previous_no integer; previous_time timestamptz; parent_table text; owner tca_ledgers%ROWTYPE; p jsonb:=NEW.payload; amount jsonb;
BEGIN
 expected_keys:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','organizationId','dataMode'];
 IF TG_TABLE_NAME='tca_boundary_revisions' THEN expected_keys:=expected_keys||ARRAY['target','period','reportingCurrency','recognitionBasis','taxonomyVersion','taxPolicy','fxPolicyRevisionId','allocationPolicyRevisionId','categoryScope','expectedInputs'];
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN expected_keys:=expected_keys||ARRAY['boundaryRevisionId','economicEventId','sourceLineKey','categoryId','legacyComponent','tags','origin','provenance','evidenceLevel','chargeType','originalAmount','fx','quantity','rate','rateUnitQuantity','servicePeriod','cashDate','recognitionPolicy','recurrence','inclusion','includedInLineId','scope','ownerRole','taxRecoverable','evidence','assumptions'];
 ELSE expected_keys:=expected_keys||ARRAY['boundaryRevisionId','lines']; END IF;
 IF NOT (p ?& expected_keys) OR p-expected_keys<>'{}'::jsonb OR
 (NEW.id,NEW.entity_id,NEW.revision_no,NEW.parent_revision_id,NEW.schema_version,NEW.payload_hash,NEW.created_at,NEW.created_by,NEW.organization_id,NEW.data_mode)
 IS DISTINCT FROM ((p->>'id')::uuid,(p->>'entityId')::uuid,(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,(p->>'schemaVersion')::integer,p->>'payloadHash',(p->>'createdAt')::timestamptz,(p->>'createdBy')::uuid,(p->>'organizationId')::uuid,p->>'dataMode') OR
 NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') THEN RAISE EXCEPTION 'strict TCA payload metadata and canonical hash required' USING ERRCODE='23514'; END IF;
 IF NEW.revision_no>1 THEN
  EXECUTE format('select revision_no,created_at from %I where id=$1 and entity_id=$2 and organization_id=$3 and data_mode=$4',TG_TABLE_NAME) INTO previous_no,previous_time USING NEW.parent_revision_id,NEW.entity_id,NEW.organization_id,NEW.data_mode;
  IF previous_no IS DISTINCT FROM NEW.revision_no-1 OR previous_time>NEW.created_at THEN RAISE EXCEPTION 'previous TCA entity revision required' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_TABLE_NAME='tca_boundary_revisions' THEN
  IF (NEW.target_type,NEW.project_id,NEW.service_id,NEW.service_revision_id,NEW.period_start,NEW.period_end,NEW.time_zone,NEW.reporting_currency,NEW.recognition_basis,NEW.tax_policy,NEW.fx_policy_revision_id,NEW.allocation_policy_revision_id)
  IS DISTINCT FROM (p->'target'->>'type',(p->'target'->>'projectId')::uuid,(p->'target'->>'serviceId')::uuid,(p->'target'->>'serviceRevisionId')::uuid,(p->'period'->>'start')::timestamptz,(p->'period'->>'end')::timestamptz,p->'period'->>'timeZone',p->>'reportingCurrency',p->>'recognitionBasis',p->>'taxPolicy',(p->>'fxPolicyRevisionId')::uuid,(p->>'allocationPolicyRevisionId')::uuid) THEN RAISE EXCEPTION 'typed TCA boundary columns required' USING ERRCODE='23514'; END IF;
  IF p->>'taxonomyVersion'<>'tca-taxonomy/1' OR jsonb_typeof(p->'categoryScope')<>'array' OR jsonb_typeof(p->'expectedInputs')<>'array' THEN RAISE EXCEPTION 'typed TCA taxonomy and expected inputs required' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN
  amount:=CASE WHEN NEW.amount_state='calculated' THEN p->'originalAmount'->'value' ELSE p->'originalAmount'->'knownPartial' END;
  IF (NEW.boundary_revision_id,NEW.economic_event_id,NEW.source_line_key,NEW.category_id,NEW.inclusion,NEW.included_in_line_id,NEW.amount_state,NEW.original_amount,NEW.original_currency)
  IS DISTINCT FROM ((p->>'boundaryRevisionId')::uuid,(p->>'economicEventId')::uuid,p->>'sourceLineKey',p->>'categoryId',p->>'inclusion',(p->>'includedInLineId')::uuid,p->'originalAmount'->>'status',amount->>'amount',amount->>'currency') THEN RAISE EXCEPTION 'typed TCA cost amount and identifiers required' USING ERRCODE='23514'; END IF;
  IF p->'fx' IS DISTINCT FROM 'null'::jsonb OR p->>'origin'<>'manual_assumption' OR p->'evidence' IS DISTINCT FROM '[]'::jsonb OR p->'scope'->>'kind' NOT IN ('unallocated','direct_workload') THEN RAISE EXCEPTION 'unsupported source, FX or resource reference' USING ERRCODE='23514'; END IF;
  IF jsonb_typeof(p->'provenance'->'syntheticDependency') IS DISTINCT FROM 'boolean' OR (p->'provenance'->>'sourceKind'='synthetic_fixture' AND p->'provenance'->'syntheticDependency'<>'true'::jsonb) THEN RAISE EXCEPTION 'synthetic dependency required' USING ERRCODE='23514'; END IF;
  IF (p->>'chargeType' IN ('charge','tax') AND NEW.original_amount::numeric<0) OR (p->>'chargeType' IN ('credit','refund') AND NEW.original_amount::numeric>0) THEN RAISE EXCEPTION 'typed charge and credit sign required' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO owner FROM tca_ledgers WHERE id=NEW.entity_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
  IF owner.id IS NULL OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at OR NEW.boundary_revision_id IS DISTINCT FROM (p->>'boundaryRevisionId')::uuid OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines')>10000 THEN RAISE EXCEPTION 'locked next TCA ledger revision required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_boundary_payload BEFORE INSERT ON tca_boundary_revisions FOR EACH ROW EXECUTE FUNCTION validate_tca_revision_payload();
--> statement-breakpoint
CREATE TRIGGER tca_line_payload BEFORE INSERT ON tca_cost_line_revisions FOR EACH ROW EXECUTE FUNCTION validate_tca_revision_payload();
--> statement-breakpoint
CREATE TRIGGER tca_ledger_payload BEFORE INSERT ON tca_ledger_revisions FOR EACH ROW EXECUTE FUNCTION validate_tca_revision_payload();
--> statement-breakpoint
CREATE FUNCTION protect_tca_ledger_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN IF NEW.generation<>0 OR NEW.current_revision_id IS NOT NULL THEN RAISE EXCEPTION 'initial TCA head must be empty' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.created_by,OLD.created_at) THEN RAISE EXCEPTION 'TCA ledger identity is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
   IF NEW.generation<>OLD.generation+1 OR NOT EXISTS(SELECT 1 FROM tca_ledger_revisions WHERE id=NEW.current_revision_id AND entity_id=NEW.id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id AND created_at=NEW.updated_at AND created_at>=OLD.updated_at) THEN RAISE EXCEPTION 'TCA head must advance with the next fixed revision' USING ERRCODE='23514'; END IF;
  ELSIF NEW.generation<>OLD.generation OR NEW.updated_at<>OLD.updated_at THEN RAISE EXCEPTION 'TCA generation and timestamp require a new head' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_ledger_identity BEFORE INSERT OR UPDATE ON tca_ledgers FOR EACH ROW EXECUTE FUNCTION protect_tca_ledger_identity();
--> statement-breakpoint
CREATE FUNCTION validate_tca_typed_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb; line tca_cost_line_revisions%ROWTYPE; boundary tca_boundary_revisions%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='tca_boundary_workloads' THEN
  SELECT * INTO boundary FROM tca_boundary_revisions WHERE id=NEW.boundary_revision_id;
  IF (boundary.payload->'target'->'workloadIds'->>NEW.position)::uuid IS DISTINCT FROM NEW.project_workload_id THEN RAISE EXCEPTION 'exact ordered boundary workload required' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='tca_cost_line_workloads' THEN
  SELECT * INTO line FROM tca_cost_line_revisions WHERE id=NEW.line_revision_id;
  SELECT * INTO boundary FROM tca_boundary_revisions WHERE id=NEW.boundary_revision_id;
  IF line.payload->'scope'->>'kind'<>'direct_workload' OR (line.payload->'scope'->>'projectWorkloadId')::uuid IS DISTINCT FROM NEW.project_workload_id OR (boundary.target_type='project' AND (boundary.project_id<>NEW.project_id OR (jsonb_array_length(boundary.payload->'target'->'workloadIds')>0 AND NOT EXISTS(SELECT 1 FROM tca_boundary_workloads WHERE boundary_revision_id=boundary.id AND project_workload_id=NEW.project_workload_id)))) THEN RAISE EXCEPTION 'exact scoped direct workload required' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT payload INTO p FROM tca_ledger_revisions WHERE id=NEW.ledger_revision_id;
  SELECT * INTO line FROM tca_cost_line_revisions WHERE id=NEW.line_revision_id;
  IF p->'lines'->NEW.position IS DISTINCT FROM line.payload OR (NEW.line_entity_id,NEW.parent_line_entity_id,NEW.source_line_key,NEW.economic_event_id,NEW.inclusion) IS DISTINCT FROM (line.entity_id,line.included_in_line_id,line.source_line_key,line.economic_event_id,line.inclusion) THEN RAISE EXCEPTION 'exact ordered ledger membership required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_boundary_workload_link BEFORE INSERT ON tca_boundary_workloads FOR EACH ROW EXECUTE FUNCTION validate_tca_typed_link();
--> statement-breakpoint
CREATE TRIGGER tca_line_workload_link BEFORE INSERT ON tca_cost_line_workloads FOR EACH ROW EXECUTE FUNCTION validate_tca_typed_link();
--> statement-breakpoint
CREATE TRIGGER tca_ledger_member_link BEFORE INSERT ON tca_ledger_lines FOR EACH ROW EXECUTE FUNCTION validate_tca_typed_link();
--> statement-breakpoint
CREATE FUNCTION validate_tca_fixed_links() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actual integer; expected integer;
BEGIN
 IF TG_TABLE_NAME='tca_boundary_revisions' THEN
  SELECT count(*) INTO actual FROM tca_boundary_workloads WHERE boundary_revision_id=NEW.id;
  expected:=CASE WHEN NEW.target_type='project' THEN jsonb_array_length(NEW.payload->'target'->'workloadIds') ELSE 0 END;
 ELSE
  SELECT count(*) INTO actual FROM tca_cost_line_workloads WHERE line_revision_id=NEW.id;
  expected:=CASE WHEN NEW.payload->'scope'->>'kind'='direct_workload' THEN 1 ELSE 0 END;
 END IF;
 IF actual<>expected THEN RAISE EXCEPTION 'all fixed workload links must be stored in the same transaction' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tca_boundary_fixed_links AFTER INSERT ON tca_boundary_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_tca_fixed_links();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tca_line_fixed_links AFTER INSERT ON tca_cost_line_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_tca_fixed_links();
--> statement-breakpoint
-- 원장 대사는 원금에서 수행합니다. 인식액·세금 제외액으로 원금 보존을 대체하지 않습니다.
CREATE FUNCTION validate_tca_ledger_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actual integer; reachable integer; owner tca_ledgers%ROWTYPE;
BEGIN
 SELECT count(*) INTO actual FROM tca_ledger_lines WHERE ledger_revision_id=NEW.id;
 IF actual<>jsonb_array_length(NEW.payload->'lines') THEN RAISE EXCEPTION 'complete ordered fixed ledger lines required' USING ERRCODE='23514'; END IF;
 SELECT * INTO owner FROM tca_ledgers WHERE id=NEW.entity_id;
 IF owner.generation<NEW.revision_no OR NOT EXISTS(SELECT 1 FROM tca_ledger_revisions WHERE id=owner.current_revision_id AND entity_id=owner.id AND revision_no=owner.generation) THEN RAISE EXCEPTION 'ledger revision and head must commit together' USING ERRCODE='23514'; END IF;
 WITH RECURSIVE rooted AS (
  SELECT line_entity_id FROM tca_ledger_lines WHERE ledger_revision_id=NEW.id AND parent_line_entity_id IS NULL
  UNION ALL SELECT c.line_entity_id FROM tca_ledger_lines c JOIN rooted p ON p.line_entity_id=c.parent_line_entity_id WHERE c.ledger_revision_id=NEW.id
 ) SELECT count(*) INTO reachable FROM rooted;
 IF reachable<>actual THEN RAISE EXCEPTION 'ledger inclusion graph must have no cycle' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM tca_ledger_lines c JOIN tca_ledger_lines p ON p.ledger_revision_id=c.ledger_revision_id AND p.line_entity_id=c.parent_line_entity_id WHERE c.ledger_revision_id=NEW.id AND c.economic_event_id<>p.economic_event_id) THEN RAISE EXCEPTION 'inclusion must refer to the same economic event' USING ERRCODE='23514'; END IF;
 IF EXISTS(
  SELECT 1 FROM tca_ledger_lines cm JOIN tca_cost_line_revisions c ON c.id=cm.line_revision_id JOIN tca_ledger_lines pm ON pm.ledger_revision_id=cm.ledger_revision_id AND pm.line_entity_id=cm.parent_line_entity_id JOIN tca_cost_line_revisions p ON p.id=pm.line_revision_id
  WHERE cm.ledger_revision_id=NEW.id AND cm.inclusion='allocation_decomposition' AND (p.inclusion IN ('excluded','included_in_other') OR (p.original_currency IS NOT NULL AND c.original_currency IS NOT NULL AND p.original_currency<>c.original_currency) OR p.payload->>'recognitionPolicy' IS DISTINCT FROM c.payload->>'recognitionPolicy' OR p.payload->'servicePeriod'->>'timeZone' IS DISTINCT FROM c.payload->'servicePeriod'->>'timeZone' OR (p.payload->'servicePeriod'->>'start')::timestamptz IS DISTINCT FROM (c.payload->'servicePeriod'->>'start')::timestamptz OR (p.payload->'servicePeriod'->>'end')::timestamptz IS DISTINCT FROM (c.payload->'servicePeriod'->>'end')::timestamptz OR (p.payload->>'cashDate')::timestamptz IS DISTINCT FROM (c.payload->>'cashDate')::timestamptz)
 ) THEN RAISE EXCEPTION 'same gross source metadata required for decomposition' USING ERRCODE='23514'; END IF;
 IF EXISTS(
  SELECT 1 FROM tca_ledger_lines pm JOIN tca_cost_line_revisions p ON p.id=pm.line_revision_id JOIN tca_ledger_lines cm ON cm.ledger_revision_id=pm.ledger_revision_id AND cm.parent_line_entity_id=pm.line_entity_id AND cm.inclusion='allocation_decomposition' JOIN tca_cost_line_revisions c ON c.id=cm.line_revision_id WHERE pm.ledger_revision_id=NEW.id
  GROUP BY p.id HAVING (p.amount_state<>'unknown' AND bool_and(c.amount_state<>'unknown') AND coalesce(p.original_amount::numeric,0)<>coalesce(sum(c.original_amount::numeric),0)) OR (p.amount_state='calculated' AND ((bool_and(c.payload->>'chargeType' IN ('charge','tax')) AND sum(c.original_amount::numeric)>p.original_amount::numeric) OR (bool_and(c.payload->>'chargeType' IN ('credit','refund')) AND sum(c.original_amount::numeric)<p.original_amount::numeric))) OR count(DISTINCT c.original_currency)>1
 ) THEN RAISE EXCEPTION 'gross decomposition amounts must be conserved; unknown amounts cannot be inferred' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tca_ledger_gross_conservation AFTER INSERT ON tca_ledger_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_tca_ledger_conservation();
