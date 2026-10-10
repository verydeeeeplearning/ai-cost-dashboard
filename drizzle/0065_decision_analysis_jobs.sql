ALTER TABLE enterprise_workflow_revisions DROP CONSTRAINT ck_workflow_revision;
--> statement-breakpoint
ALTER TABLE enterprise_workflow_revisions ADD CONSTRAINT ck_workflow_revision CHECK ((schema_version=1 OR (schema_version=2 AND kind='analysis_job')) AND revision_no>0 AND (parent_revision_id IS NULL)=(revision_no=1) AND id<>entity_id AND id IS DISTINCT FROM parent_revision_id);
--> statement-breakpoint
CREATE TABLE enterprise_analysis_job_results (
 job_id uuid PRIMARY KEY NOT NULL,id uuid NOT NULL,organization_id uuid NOT NULL,data_mode text NOT NULL,kind text DEFAULT 'analysis_job' NOT NULL,
 completed_revision_id uuid NOT NULL,input_hash text NOT NULL,payload_hash text NOT NULL,document jsonb NOT NULL,created_by uuid NOT NULL,created_at timestamptz NOT NULL,
 CONSTRAINT ck_analysis_result_kind CHECK(kind='analysis_job' AND data_mode IN ('demo','customer')),
 CONSTRAINT ck_analysis_result_hash CHECK(input_hash ~ '^[a-f0-9]{64}$' AND payload_hash ~ '^[a-f0-9]{64}$'),
 CONSTRAINT fk_analysis_result_owner FOREIGN KEY(organization_id,data_mode,job_id,kind) REFERENCES enterprise_workflow_records(organization_id,data_mode,id,kind) ON DELETE RESTRICT,
 CONSTRAINT fk_analysis_result_completion FOREIGN KEY(organization_id,data_mode,job_id,completed_revision_id) REFERENCES enterprise_workflow_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT,
 CONSTRAINT enterprise_analysis_job_results_created_by_users_id_fk FOREIGN KEY(created_by) REFERENCES users(id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE UNIQUE INDEX ux_analysis_result_id ON enterprise_analysis_job_results(id);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION workflow_validate_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; f jsonb:=NEW.payload->'fields'; owner enterprise_workflow_records%ROWTYPE; previous enterprise_workflow_revisions%ROWTYPE; keys text[]; ref uuid; j jsonb:=NEW.payload->'fields'->'input'; pf jsonb;
BEGIN

 IF NEW.schema_version=2 THEN
  SELECT * INTO owner FROM enterprise_workflow_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.entity_id FOR UPDATE;
  IF NOT FOUND OR owner.kind<>'analysis_job' OR NEW.kind<>'analysis_job' OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at THEN RAISE EXCEPTION 'analysis revision must extend current head' USING ERRCODE='23514'; END IF;
  keys:=ARRAY['id','organizationId','dataMode','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','kind','caseRevisionId','evaluationRunId','decisionRecordId','syntheticDependency','fields'];
  IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'entityId' IS DISTINCT FROM NEW.entity_id::text OR p->>'kind' IS DISTINCT FROM NEW.kind OR p->>'schemaVersion' IS DISTINCT FROM '2' OR p->>'revisionNo' IS DISTINCT FROM NEW.revision_no::text OR p->>'parentRevisionId' IS DISTINCT FROM NEW.parent_revision_id::text OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR p->>'caseRevisionId' IS DISTINCT FROM NEW.case_revision_id::text OR p->>'evaluationRunId' IS DISTINCT FROM NEW.evaluation_run_id::text OR p->'decisionRecordId' IS DISTINCT FROM 'null'::jsonb OR NEW.decision_record_id IS NOT NULL OR jsonb_typeof(p->'syntheticDependency') IS DISTINCT FROM 'boolean' OR (NEW.data_mode='demo' AND p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb) OR encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex')<>NEW.payload_hash THEN RAISE EXCEPTION 'strict analysis metadata and hash required' USING ERRCODE='23514'; END IF;
  keys:=ARRAY['state','commandId','requestedBy','requestHash','inputHash','input','jobPolicyVersion','attempt','maxAttempts','availableAt','leaseOwner','leaseUntil','leaseGeneration','errorCode','completionLeaseOwner','resultRef'];
  IF NOT(f ?& keys) OR f-keys<>'{}'::jsonb OR f->>'state' IS DISTINCT FROM NEW.state OR f->>'jobPolicyVersion' IS DISTINCT FROM 'decision-analysis-jobs/1' OR f->>'maxAttempts' IS DISTINCT FROM '3' OR coalesce(f->>'attempt','') !~ '^[0-3]$' OR f->>'leaseGeneration' IS DISTINCT FROM f->>'attempt' OR f->>'requestedBy' IS DISTINCT FROM owner.created_by::text OR owner.natural_key IS DISTINCT FROM 'analysis-job/2:'||(f->>'requestedBy')||':'||(f->>'commandId') OR (f->>'inputHash') !~ '^[a-f0-9]{64}$' OR (f->>'requestHash') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'strict bounded analysis state required' USING ERRCODE='23514'; END IF;
  PERFORM (f->>'commandId')::uuid,(f->>'requestedBy')::uuid,(f->>'availableAt')::timestamptz,(f->>'leaseOwner')::uuid,(f->>'leaseUntil')::timestamptz,(f->>'completionLeaseOwner')::uuid;
  keys:=ARRAY['organizationId','dataMode','caseId','caseRevisionId','evaluationRunId','evaluationFingerprint','comparisonEvaluationRunId','comparisonEvaluationFingerprint','sourceManifestHash','engineArtifactHash','engineVersion','policyVersion','analysisKind','parameters'];
  IF NOT(j ?& keys) OR j-keys<>'{}'::jsonb OR j->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR j->>'dataMode' IS DISTINCT FROM NEW.data_mode OR j->>'caseRevisionId' IS DISTINCT FROM NEW.case_revision_id::text OR j->>'evaluationRunId' IS DISTINCT FROM NEW.evaluation_run_id::text OR j->>'analysisKind' NOT IN ('cost_graphs','sensitivity') OR (j->>'evaluationFingerprint') !~ '^[a-f0-9]{64}$' OR (j->>'sourceManifestHash') !~ '^[a-f0-9]{64}$' OR (j->>'engineArtifactHash') !~ '^[a-f0-9]{64}$' OR length(j->>'engineVersion') NOT BETWEEN 1 AND 120 OR length(j->>'policyVersion') NOT BETWEEN 1 AND 120 OR
   (j->>'comparisonEvaluationRunId' IS NULL) IS DISTINCT FROM (j->>'comparisonEvaluationFingerprint' IS NULL) OR
   encode(sha256(convert_to(catalog_canonical_json(j),'UTF8')),'hex') IS DISTINCT FROM f->>'inputHash' OR encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('input',j,'requestedBy',f->'requestedBy')),'UTF8')),'hex') IS DISTINCT FROM f->>'requestHash'
  THEN RAISE EXCEPTION 'strict immutable analysis input required' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM enterprise_decision_evaluations e JOIN enterprise_decision_case_revisions c ON (c.organization_id,c.data_mode,c.id)=(e.organization_id,e.data_mode,e.case_revision_id) WHERE e.organization_id=NEW.organization_id AND e.data_mode=NEW.data_mode AND e.id=NEW.evaluation_run_id AND e.case_revision_id=NEW.case_revision_id AND c.case_id::text=j->>'caseId' AND e.fingerprint=j->>'evaluationFingerprint' AND e.format='ai-cost-dashboard/decision-workflow-evaluation') THEN RAISE EXCEPTION 'fixed primary workflow evaluation required' USING ERRCODE='23514'; END IF;
  IF j->>'comparisonEvaluationRunId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_decision_evaluations e JOIN enterprise_decision_case_revisions c ON (c.organization_id,c.data_mode,c.id)=(e.organization_id,e.data_mode,e.case_revision_id) WHERE e.organization_id=NEW.organization_id AND e.data_mode=NEW.data_mode AND e.id=(j->>'comparisonEvaluationRunId')::uuid AND c.case_id::text=j->>'caseId' AND e.fingerprint=j->>'comparisonEvaluationFingerprint' AND e.format='ai-cost-dashboard/decision-workflow-evaluation') THEN RAISE EXCEPTION 'fixed comparison workflow evaluation required' USING ERRCODE='23514'; END IF;
  IF NOT((j->'parameters') ?& ARRAY['axis','values','searchResolution']) OR (j->'parameters')-ARRAY['axis','values','searchResolution']<>'{}'::jsonb OR jsonb_typeof(j->'parameters'->'values') IS DISTINCT FROM 'array' OR jsonb_array_length(j->'parameters'->'values')>256 OR EXISTS(SELECT 1 FROM jsonb_array_elements(j->'parameters'->'values') v WHERE jsonb_typeof(v)<>'string' OR length(v#>>'{}')>40 OR (v#>>'{}') !~ '^(0|[1-9][0-9]*)([.][0-9]*[1-9])?$') OR
   (j->>'analysisKind'='cost_graphs' AND (j->'parameters'->>'axis'<>'none' OR jsonb_array_length(j->'parameters'->'values')<>0 OR j->'parameters'->'searchResolution'<>'null'::jsonb)) OR
   (j->>'analysisKind'='sensitivity' AND (j->'parameters'->>'axis'<>'monthly_demand' OR jsonb_array_length(j->'parameters'->'values')=0 OR (j->'parameters'->>'searchResolution')::numeric<=0))
  THEN RAISE EXCEPTION 'bounded typed analysis parameters required' USING ERRCODE='23514'; END IF;
  IF ((f->>'leaseOwner') IS NULL) IS DISTINCT FROM ((f->>'leaseUntil') IS NULL) OR (NEW.state='running') IS DISTINCT FROM (f->>'leaseOwner' IS NOT NULL) OR (NEW.state='completed') IS DISTINCT FROM (f->>'completionLeaseOwner' IS NOT NULL) OR (NEW.state='completed') IS DISTINCT FROM (f->'resultRef'<>'null'::jsonb) OR (f->>'leaseUntil' IS NOT NULL AND (f->>'leaseUntil')::timestamptz<=NEW.created_at) OR (NEW.state='failed' AND f->>'errorCode' IS NULL) OR (f->>'errorCode' IS NOT NULL AND f->>'errorCode' !~ '^[A-Z][A-Z0-9_]{0,127}$') THEN RAISE EXCEPTION 'analysis lease and result state required' USING ERRCODE='23514'; END IF;
  IF NEW.revision_no=1 THEN
   IF NEW.state<>'queued' OR f->>'attempt'<>'0' OR f->>'errorCode' IS NOT NULL OR (f->>'availableAt')::timestamptz<>NEW.created_at THEN RAISE EXCEPTION 'analysis starts queued without attempts' USING ERRCODE='23514'; END IF;
  ELSE
   SELECT * INTO previous FROM enterprise_workflow_revisions WHERE id=owner.current_revision_id;
   pf:=previous.payload->'fields';
   IF previous.schema_version<>2 OR previous.state IN ('completed','failed','cancelled') OR EXISTS(SELECT 1 FROM unnest(ARRAY['commandId','requestedBy','requestHash','inputHash','input','jobPolicyVersion','maxAttempts']) k WHERE f->k IS DISTINCT FROM pf->k) OR p->'syntheticDependency' IS DISTINCT FROM previous.payload->'syntheticDependency' THEN RAISE EXCEPTION 'analysis input and terminal state are immutable' USING ERRCODE='23514'; END IF;
   IF NEW.state='running' THEN
    IF previous.state NOT IN ('queued','running') OR (previous.state='queued' AND (pf->>'availableAt')::timestamptz>NEW.created_at) OR (previous.state='running' AND (pf->>'leaseUntil')::timestamptz>NEW.created_at) OR (f->>'attempt')::integer<>(pf->>'attempt')::integer+1 OR (f->>'leaseUntil')::timestamptz<>NEW.created_at+interval '30 seconds' OR f->>'errorCode' IS NOT NULL THEN RAISE EXCEPTION 'analysis lease claim must advance generation' USING ERRCODE='23514'; END IF;
   ELSE
    IF f->>'attempt' IS DISTINCT FROM pf->>'attempt' THEN RAISE EXCEPTION 'analysis completion must preserve lease generation' USING ERRCODE='23514'; END IF;
    IF NEW.state IN ('completed','queued') AND (previous.state<>'running' OR (pf->>'leaseUntil')::timestamptz<=NEW.created_at) THEN RAISE EXCEPTION 'analysis completion requires a live lease' USING ERRCODE='23514'; END IF;
    IF NEW.state='completed' AND (f->>'completionLeaseOwner' IS DISTINCT FROM pf->>'leaseOwner' OR f->>'errorCode' IS NOT NULL OR NOT(f->'resultRef' ?& ARRAY['id','payloadHash']) OR (f->'resultRef')-ARRAY['id','payloadHash']<>'{}'::jsonb OR (f->'resultRef'->>'payloadHash') !~ '^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'analysis completion owner and receipt required' USING ERRCODE='23514'; END IF;
    IF NEW.state='queued' AND ((f->>'attempt')::integer>=3 OR f->>'errorCode' IS NULL OR (f->>'availableAt')::timestamptz<>NEW.created_at+make_interval(secs=>least(30,2^((f->>'attempt')::integer-1))::integer)) THEN RAISE EXCEPTION 'analysis retry must respect bounded backoff' USING ERRCODE='23514'; END IF;
   END IF;
  END IF;
  RETURN NEW;
 END IF;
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
CREATE FUNCTION analysis_job_validate_result() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; revision enterprise_workflow_revisions%ROWTYPE; f jsonb; d jsonb:=NEW.document->'output'->'document'; keys text[];
BEGIN
 SELECT * INTO revision FROM enterprise_workflow_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.job_id AND id=NEW.completed_revision_id;
 f:=revision.payload->'fields';
 keys:=ARRAY['organizationId','dataMode','format','version','id','jobId','inputHash','engineArtifactHash','analysisKind','output','resultHash','payloadHash','createdBy','createdAt'];
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-analysis-job-result' OR p->>'version' IS DISTINCT FROM '1' OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'jobId' IS DISTINCT FROM NEW.job_id::text OR p->>'inputHash' IS DISTINCT FROM NEW.input_hash OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR revision.schema_version<>2 OR revision.state<>'completed' OR revision.created_at<>NEW.created_at OR revision.created_by<>NEW.created_by OR f->>'inputHash' IS DISTINCT FROM NEW.input_hash OR f->'resultRef'->>'id' IS DISTINCT FROM NEW.id::text OR f->'resultRef'->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR f->'input'->>'engineArtifactHash' IS DISTINCT FROM p->>'engineArtifactHash' OR f->'input'->>'analysisKind' IS DISTINCT FROM p->>'analysisKind' OR encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR encode(sha256(convert_to(catalog_canonical_json(p->'output'),'UTF8')),'hex') IS DISTINCT FROM p->>'resultHash' THEN RAISE EXCEPTION 'strict scoped immutable analysis result required' USING ERRCODE='23514'; END IF;
 IF p->>'analysisKind'<>'cost_graphs' OR p->'output'->>'analysisKind'<>'cost_graphs' OR NOT(p->'output' ?& ARRAY['analysisKind','document']) OR (p->'output')-ARRAY['analysisKind','document']<>'{}'::jsonb OR d->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-cost-graphs' OR d->>'version' IS DISTINCT FROM '1' OR d->>'engineVersion' IS DISTINCT FROM 'decision-cost-graphs/1' OR d->>'engineVersion' IS DISTINCT FROM f->'input'->>'engineVersion' OR d->>'engineArtifactHash' IS DISTINCT FROM p->>'engineArtifactHash' OR d->'inputManifest'->>'policyVersion' IS DISTINCT FROM f->'input'->>'policyVersion' OR d->'persisted' IS DISTINCT FROM 'false'::jsonb OR d->>'accessValidation' IS DISTINCT FROM 'required_at_hydration_and_return' OR encode(sha256(convert_to(catalog_canonical_json(d->'inputManifest'),'UTF8')),'hex') IS DISTINCT FROM d->>'inputManifestHash' OR encode(sha256(convert_to(catalog_canonical_json(d->'result'),'UTF8')),'hex') IS DISTINCT FROM d->>'resultHash' OR encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('inputManifestHash',d->'inputManifestHash','resultHash',d->'resultHash')),'UTF8')),'hex') IS DISTINCT FROM d->>'fingerprint' THEN RAISE EXCEPTION 'supported typed analysis output and exact hashes required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION analysis_job_require_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.schema_version=2 AND NEW.kind='analysis_job' AND NEW.state='completed' AND NOT EXISTS(SELECT 1 FROM enterprise_analysis_job_results r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.job_id=NEW.entity_id AND r.completed_revision_id=NEW.id AND r.id::text=NEW.payload->'fields'->'resultRef'->>'id' AND r.payload_hash=NEW.payload->'fields'->'resultRef'->>'payloadHash') THEN RAISE EXCEPTION 'completed analysis and receipt must commit together' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER analysis_job_result_validate BEFORE INSERT ON enterprise_analysis_job_results FOR EACH ROW EXECUTE FUNCTION analysis_job_validate_result();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER analysis_job_result_publish AFTER INSERT ON enterprise_workflow_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION analysis_job_require_result();
--> statement-breakpoint
CREATE TRIGGER analysis_job_result_immutable BEFORE UPDATE OR DELETE ON enterprise_analysis_job_results FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER analysis_job_result_no_truncate BEFORE TRUNCATE ON enterprise_analysis_job_results FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
