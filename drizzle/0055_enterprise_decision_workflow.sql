CREATE TABLE "enterprise_workflow_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"kind" text NOT NULL,
	"natural_key" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_workflow_mode" CHECK ("enterprise_workflow_records"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_workflow_kind" CHECK ("enterprise_workflow_records"."kind" in ('work_item','review_request','execution_plan','analysis_job')),
	CONSTRAINT "ck_workflow_natural_key" CHECK (length("enterprise_workflow_records"."natural_key") between 1 and 512 and "enterprise_workflow_records"."natural_key"=btrim("enterprise_workflow_records"."natural_key")),
	CONSTRAINT "ck_workflow_head" CHECK ("enterprise_workflow_records"."generation">=0 and ("enterprise_workflow_records"."current_revision_id" is null)=("enterprise_workflow_records"."generation"=0) and "enterprise_workflow_records"."updated_at">="enterprise_workflow_records"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_workflow_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"case_revision_id" uuid,
	"evaluation_run_id" uuid,
	"decision_record_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_workflow_revision" CHECK ("enterprise_workflow_revisions"."schema_version"=1 and "enterprise_workflow_revisions"."revision_no">0 and ("enterprise_workflow_revisions"."parent_revision_id" is null)=("enterprise_workflow_revisions"."revision_no"=1) and "enterprise_workflow_revisions"."id"<>"enterprise_workflow_revisions"."entity_id" and "enterprise_workflow_revisions"."id" is distinct from "enterprise_workflow_revisions"."parent_revision_id"),
	CONSTRAINT "ck_workflow_hash" CHECK ("enterprise_workflow_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("enterprise_workflow_revisions"."payload")='object'),
	CONSTRAINT "ck_workflow_reference" CHECK (("enterprise_workflow_revisions"."case_revision_id" is not null or ("enterprise_workflow_revisions"."kind"='work_item' and "enterprise_workflow_revisions"."evaluation_run_id" is null and "enterprise_workflow_revisions"."decision_record_id" is null)) and ("enterprise_workflow_revisions"."decision_record_id" is null or "enterprise_workflow_revisions"."evaluation_run_id" is not null) and ("enterprise_workflow_revisions"."kind"<>'review_request' or "enterprise_workflow_revisions"."evaluation_run_id" is not null) and ("enterprise_workflow_revisions"."kind"<>'execution_plan' or "enterprise_workflow_revisions"."decision_record_id" is not null)),
	CONSTRAINT "ck_workflow_state" CHECK (("enterprise_workflow_revisions"."kind"='work_item' and "enterprise_workflow_revisions"."state" in ('open','in_progress','waiting','resolved','dismissed')) or ("enterprise_workflow_revisions"."kind"='review_request' and "enterprise_workflow_revisions"."state" in ('draft','submitted','changes_requested','reviewed','rejected','withdrawn','superseded')) or ("enterprise_workflow_revisions"."kind"='execution_plan' and "enterprise_workflow_revisions"."state" in ('planned','in_progress','applied','observing','completed','failed','cancelled','rolled_back')) or ("enterprise_workflow_revisions"."kind"='analysis_job' and "enterprise_workflow_revisions"."state" in ('queued','running','completed','failed','cancelled')))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_workflow_record_scope" ON "enterprise_workflow_records" USING btree ("organization_id","data_mode","id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_workflow_natural_key" ON "enterprise_workflow_records" USING btree ("organization_id","data_mode","kind","natural_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_workflow_revision_scope" ON "enterprise_workflow_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_workflow_revision_number" ON "enterprise_workflow_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");--> statement-breakpoint
ALTER TABLE "enterprise_workflow_records" ADD CONSTRAINT "enterprise_workflow_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_records" ADD CONSTRAINT "enterprise_workflow_records_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_records" ADD CONSTRAINT "fk_workflow_head" FOREIGN KEY ("organization_id","data_mode","id","current_revision_id") REFERENCES "public"."enterprise_workflow_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_revisions" ADD CONSTRAINT "enterprise_workflow_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_revisions" ADD CONSTRAINT "fk_workflow_revision_owner" FOREIGN KEY ("organization_id","data_mode","entity_id","kind") REFERENCES "public"."enterprise_workflow_records"("organization_id","data_mode","id","kind") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_revisions" ADD CONSTRAINT "fk_workflow_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_workflow_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_revisions" ADD CONSTRAINT "fk_workflow_case" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_revisions" ADD CONSTRAINT "fk_workflow_evaluation" FOREIGN KEY ("organization_id","case_revision_id","data_mode","evaluation_run_id") REFERENCES "public"."enterprise_decision_evaluations"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_workflow_revisions" ADD CONSTRAINT "fk_workflow_decision" FOREIGN KEY ("organization_id","case_revision_id","data_mode","decision_record_id") REFERENCES "public"."enterprise_decision_records"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_workflow_list" ON "enterprise_workflow_records" USING btree ("organization_id","data_mode","kind","updated_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "ix_workflow_case" ON "enterprise_workflow_revisions" USING btree ("organization_id","data_mode","case_revision_id","kind","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_workflow_evaluation" ON "enterprise_workflow_revisions" USING btree ("organization_id","data_mode","evaluation_run_id");--> statement-breakpoint
CREATE INDEX "ix_workflow_decision" ON "enterprise_workflow_revisions" USING btree ("organization_id","data_mode","decision_record_id");
--> statement-breakpoint
CREATE FUNCTION workflow_validate_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; f jsonb:=NEW.payload->'fields'; owner enterprise_workflow_records%ROWTYPE; previous enterprise_workflow_revisions%ROWTYPE; keys text[]; ref uuid;
BEGIN
 SELECT * INTO owner FROM enterprise_workflow_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.entity_id FOR UPDATE;
 IF NOT FOUND OR owner.kind<>NEW.kind OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at THEN RAISE EXCEPTION 'workflow revision must extend current head' USING ERRCODE='23514'; END IF;
 IF owner.current_revision_id IS NOT NULL THEN
  SELECT * INTO previous FROM enterprise_workflow_revisions WHERE id=owner.current_revision_id;
  IF (previous.case_revision_id IS NOT NULL AND NEW.case_revision_id IS DISTINCT FROM previous.case_revision_id) OR (previous.evaluation_run_id IS NOT NULL AND NEW.evaluation_run_id IS DISTINCT FROM previous.evaluation_run_id) OR (previous.decision_record_id IS NOT NULL AND NEW.decision_record_id IS DISTINCT FROM previous.decision_record_id) OR (previous.payload->'syntheticDependency'='true'::jsonb AND p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb) THEN RAISE EXCEPTION 'fixed workflow references and synthetic dependency cannot change' USING ERRCODE='23514'; END IF;
 END IF;
 IF octet_length(p::text)>262144 OR jsonb_typeof(f) IS DISTINCT FROM 'object' OR
  (p-array['organizationId','dataMode','id','entityId','kind','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','caseRevisionId','evaluationRunId','decisionRecordId','syntheticDependency','fields'])<>'{}'::jsonb OR
  NOT (p ?& array['organizationId','dataMode','id','entityId','kind','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','caseRevisionId','evaluationRunId','decisionRecordId','syntheticDependency','fields']) OR
  (NEW.id,NEW.organization_id,NEW.data_mode,NEW.entity_id,NEW.kind,NEW.state,NEW.revision_no,NEW.parent_revision_id,NEW.schema_version,NEW.payload_hash,NEW.case_revision_id,NEW.evaluation_run_id,NEW.decision_record_id,NEW.created_by,NEW.created_at) IS DISTINCT FROM
  ((p->>'id')::uuid,(p->>'organizationId')::uuid,p->>'dataMode',(p->>'entityId')::uuid,p->>'kind',f->>'state',(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,(p->>'schemaVersion')::integer,p->>'payloadHash',(p->>'caseRevisionId')::uuid,(p->>'evaluationRunId')::uuid,(p->>'decisionRecordId')::uuid,(p->>'createdBy')::uuid,(p->>'createdAt')::timestamptz) OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
  jsonb_typeof(p->'syntheticDependency') IS DISTINCT FROM 'boolean' OR (NEW.data_mode='demo' AND p->'syntheticDependency'<>'true'::jsonb)
 THEN RAISE EXCEPTION 'strict workflow metadata and canonical hash required' USING ERRCODE='23514'; END IF;
 IF NEW.kind='work_item' THEN keys:=array['state','title','ownerRole','assigneeUserId','dueAt','deferUntil','reason','signalKeys'];
 ELSIF NEW.kind='review_request' THEN keys:=array['state','ownerRole','assigneeUserId','reason','supersedesRequestId'];
 ELSIF NEW.kind='execution_plan' THEN keys:=array['state','ownerRole','assigneeUserId','plannedStart','plannedEnd','targetDescription','successCriteria','rollbackCriteria','observationRevisionIds'];
 ELSE keys:=array['state','analysisKind','inputManifestHash','engineVersion','policyVersion','parameters','attempt','leaseOwner','leaseUntil','leaseGeneration','errorCode']; END IF;
 IF NOT (f ?& keys) OR (f-keys)<>'{}'::jsonb THEN RAISE EXCEPTION 'typed workflow fields required' USING ERRCODE='23514'; END IF;
 IF NEW.kind<>'analysis_job' THEN
  IF jsonb_typeof(f->'ownerRole') IS DISTINCT FROM 'string' OR length(btrim(f->>'ownerRole')) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'workflow owner role required' USING ERRCODE='23514'; END IF;
  IF f->'assigneeUserId'<>'null'::jsonb THEN
   ref:=(f->>'assigneeUserId')::uuid;
   IF ref IS NULL OR NOT EXISTS(SELECT 1 FROM memberships WHERE organization_id=NEW.organization_id AND user_id=ref AND status='active') THEN RAISE EXCEPTION 'assignee must belong to current organization' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 IF NEW.kind IN ('work_item','review_request') AND (jsonb_typeof(f->'reason') IS DISTINCT FROM 'string' OR length(btrim(f->>'reason')) NOT BETWEEN 1 AND 2000) THEN RAISE EXCEPTION 'workflow reason required' USING ERRCODE='23514'; END IF;
 IF NEW.kind='work_item' THEN
  IF jsonb_typeof(f->'title') IS DISTINCT FROM 'string' OR length(btrim(f->>'title')) NOT BETWEEN 1 AND 2000 OR jsonb_typeof(f->'signalKeys') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'typed work item fields required' USING ERRCODE='23514'; END IF;
  IF jsonb_array_length(f->'signalKeys')>128 OR EXISTS(SELECT 1 FROM jsonb_array_elements(f->'signalKeys') v WHERE jsonb_typeof(v)<>'string' OR length(v#>>'{}') NOT BETWEEN 1 AND 512) THEN RAISE EXCEPTION 'invalid work item signals' USING ERRCODE='23514'; END IF;
  IF jsonb_typeof(f->'dueAt') NOT IN ('null','string') OR jsonb_typeof(f->'deferUntil') NOT IN ('null','string') THEN RAISE EXCEPTION 'work item dates require timestamps' USING ERRCODE='23514'; END IF;
  PERFORM (f->>'dueAt')::timestamptz,(f->>'deferUntil')::timestamptz;
 ELSIF NEW.kind='review_request' THEN
  ref:=(f->>'supersedesRequestId')::uuid;
  IF ref IS NOT NULL AND (ref=NEW.entity_id OR NOT EXISTS(SELECT 1 FROM enterprise_workflow_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND kind='review_request' AND id=ref)) THEN RAISE EXCEPTION 'superseded review must share organization and mode' USING ERRCODE='23514'; END IF;
 ELSIF NEW.kind='execution_plan' THEN
  IF jsonb_typeof(f->'plannedStart') IS DISTINCT FROM 'string' OR jsonb_typeof(f->'plannedEnd') IS DISTINCT FROM 'string' OR (f->>'plannedEnd')::timestamptz<=(f->>'plannedStart')::timestamptz OR jsonb_typeof(f->'targetDescription') IS DISTINCT FROM 'string' OR length(btrim(f->>'targetDescription')) NOT BETWEEN 1 AND 2000 OR jsonb_typeof(f->'successCriteria') IS DISTINCT FROM 'array' OR jsonb_typeof(f->'rollbackCriteria') IS DISTINCT FROM 'array' OR jsonb_typeof(f->'observationRevisionIds') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid execution plan' USING ERRCODE='23514'; END IF;
  IF jsonb_array_length(f->'successCriteria') NOT BETWEEN 1 AND 32 OR jsonb_array_length(f->'rollbackCriteria')>32 OR jsonb_array_length(f->'observationRevisionIds')>128 OR (NEW.state IN ('applied','observing','completed','rolled_back') AND jsonb_array_length(f->'observationRevisionIds')=0) THEN RAISE EXCEPTION 'execution criteria and observation references required' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements((f->'successCriteria')||(f->'rollbackCriteria')) v WHERE jsonb_typeof(v)<>'string' OR length(btrim(v#>>'{}')) NOT BETWEEN 1 AND 2000) THEN RAISE EXCEPTION 'execution criteria require text' USING ERRCODE='23514'; END IF;
  FOR ref IN SELECT value::uuid FROM jsonb_array_elements_text(f->'observationRevisionIds') LOOP
   IF NOT EXISTS(SELECT 1 FROM observation_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=ref) THEN RAISE EXCEPTION 'execution observation must share scope' USING ERRCODE='23514'; END IF;
  END LOOP;
 ELSE
  IF jsonb_typeof(f->'parameters') IS DISTINCT FROM 'object' OR NOT ((f->'parameters') ?& array['axis','values']) OR ((f->'parameters')-array['axis','values'])<>'{}'::jsonb OR jsonb_typeof(f->'parameters'->'axis') IS DISTINCT FROM 'string' OR jsonb_typeof(f->'parameters'->'values') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'fixed analysis parameters required' USING ERRCODE='23514'; END IF;
  IF f->'parameters'->>'axis' NOT IN ('none','monthly_demand','gpu_utilization','labor_hourly_cost','fx_rate','electricity_multiplier') OR jsonb_array_length(f->'parameters'->'values')>256 OR
   (f->>'analysisKind'='decision' AND (f->'parameters'->>'axis'<>'none' OR jsonb_array_length(f->'parameters'->'values')<>0)) OR
   (f->>'analysisKind'='sensitivity' AND (f->'parameters'->>'axis'='none' OR jsonb_array_length(f->'parameters'->'values')=0)) OR
   EXISTS(SELECT 1 FROM jsonb_array_elements(f->'parameters'->'values') v WHERE jsonb_typeof(v)<>'string' OR length(v#>>'{}')>40 OR (v#>>'{}') !~ '^[0-9]+(\.[0-9]{1,12})?$') THEN RAISE EXCEPTION 'invalid analysis parameter range' USING ERRCODE='23514'; END IF;
  IF (f->'parameters'->>'axis'='gpu_utilization' AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(f->'parameters'->'values') v WHERE v::numeric>1)) OR (f->'parameters'->>'axis'='fx_rate' AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(f->'parameters'->'values') v WHERE v::numeric=0)) THEN RAISE EXCEPTION 'invalid ratio or exchange rate' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(array['analysisKind','inputManifestHash','engineVersion','policyVersion']) k WHERE jsonb_typeof(f->k) IS DISTINCT FROM 'string' OR length(btrim(f->>k)) NOT BETWEEN 1 AND 2000) OR EXISTS(SELECT 1 FROM unnest(array['attempt','leaseGeneration']) k WHERE jsonb_typeof(f->k) IS DISTINCT FROM 'number') OR EXISTS(SELECT 1 FROM unnest(array['leaseOwner','leaseUntil','errorCode']) k WHERE jsonb_typeof(f->k) NOT IN ('null','string')) THEN RAISE EXCEPTION 'typed analysis fields required' USING ERRCODE='23514'; END IF;
  IF f->>'analysisKind' NOT IN ('decision','sensitivity') OR (f->>'inputManifestHash') !~ '^[a-f0-9]{64}$' OR (f->>'attempt')::integer NOT BETWEEN 0 AND 1000 OR (f->>'leaseGeneration')::bigint<0 OR
   ((f->>'leaseOwner') IS NULL)<>((f->>'leaseUntil') IS NULL) OR (NEW.state='running')<>((f->>'leaseOwner') IS NOT NULL) OR (NEW.state='completed' AND NEW.evaluation_run_id IS NULL)
  THEN RAISE EXCEPTION 'invalid durable analysis job' USING ERRCODE='23514'; END IF;
  IF f->'errorCode'<>'null'::jsonb AND (f->>'errorCode') !~ '^[A-Z][A-Z0-9_]{0,127}$' THEN RAISE EXCEPTION 'invalid analysis error code' USING ERRCODE='23514'; END IF;
  PERFORM (f->>'leaseOwner')::uuid,(f->>'leaseUntil')::timestamptz;
 END IF;
 IF NEW.decision_record_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_decision_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND case_revision_id=NEW.case_revision_id AND id=NEW.decision_record_id AND evaluation_run_id=NEW.evaluation_run_id AND (NEW.kind<>'execution_plan' OR selection_type='select')) THEN RAISE EXCEPTION 'workflow decision must reference the fixed evaluation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION workflow_validate_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision enterprise_workflow_revisions%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.generation<>0 OR NEW.current_revision_id IS NOT NULL OR NEW.created_at<>NEW.updated_at THEN RAISE EXCEPTION 'workflow starts without a head' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.kind,NEW.natural_key,NEW.created_at,NEW.created_by) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.kind,OLD.natural_key,OLD.created_at,OLD.created_by) THEN RAISE EXCEPTION 'workflow identity is immutable' USING ERRCODE='23514'; END IF;
  SELECT * INTO revision FROM enterprise_workflow_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.id AND id=NEW.current_revision_id;
  IF NOT FOUND OR NEW.generation<>OLD.generation+1 OR revision.revision_no<>NEW.generation OR revision.parent_revision_id IS DISTINCT FROM OLD.current_revision_id OR revision.created_at<>NEW.updated_at OR NEW.updated_at<OLD.updated_at THEN RAISE EXCEPTION 'workflow head must advance with its revision' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION workflow_require_published_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM enterprise_workflow_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.entity_id AND generation>=NEW.revision_no AND current_revision_id IS NOT NULL) THEN RAISE EXCEPTION 'workflow revision and head must commit together' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER workflow_revision_validate BEFORE INSERT ON enterprise_workflow_revisions FOR EACH ROW EXECUTE FUNCTION workflow_validate_revision();
--> statement-breakpoint
CREATE TRIGGER workflow_head_validate BEFORE INSERT OR UPDATE ON enterprise_workflow_records FOR EACH ROW EXECUTE FUNCTION workflow_validate_head();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workflow_revision_head AFTER INSERT ON enterprise_workflow_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION workflow_require_published_revision();
--> statement-breakpoint
CREATE TRIGGER workflow_revision_immutable BEFORE UPDATE OR DELETE ON enterprise_workflow_revisions FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER workflow_revision_no_truncate BEFORE TRUNCATE ON enterprise_workflow_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER workflow_record_no_delete BEFORE DELETE ON enterprise_workflow_records FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER workflow_record_no_truncate BEFORE TRUNCATE ON enterprise_workflow_records FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
