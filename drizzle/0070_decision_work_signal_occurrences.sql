CREATE TABLE "enterprise_work_signal_revisions" (
	"workflow_revision_id" uuid PRIMARY KEY NOT NULL,
	"work_item_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"payload_hash" text NOT NULL,
	"document" jsonb NOT NULL,
	CONSTRAINT "ck_work_signal_document" CHECK ("enterprise_work_signal_revisions"."data_mode" in ('demo','customer') and "enterprise_work_signal_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("enterprise_work_signal_revisions"."document")='object')
);
--> statement-breakpoint
ALTER TABLE "enterprise_work_signal_revisions" ADD CONSTRAINT "fk_work_signal_workflow" FOREIGN KEY ("organization_id","data_mode","work_item_id","workflow_revision_id") REFERENCES "public"."enterprise_workflow_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION validate_decision_work_signal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb:=NEW.document; o jsonb:=d->'occurrence'; p jsonb:=d->'policy'; w enterprise_workflow_revisions%ROWTYPE; owner enterprise_workflow_records%ROWTYPE; previous jsonb; prior jsonb; sample jsonb:=o->'lastSample'; expected jsonb; policy_body jsonb; src jsonb; r observation_revisions%ROWTYPE; cond observation_revisions%ROWTYPE; action text; notify boolean:=false; at_time timestamptz; previous_time timestamptz; normal_time timestamptz; keys text[]:=ARRAY['organizationId','dataMode','format','version','workItemId','workflowRevisionId','generation','syntheticDependency','serviceId','targetRevisionId','conditionRevisionId','causeRevisionId','policy','occurrence','sources','transition','notify','commandId','commandHash','payloadHash'];
BEGIN
 SELECT * INTO w FROM enterprise_workflow_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.work_item_id AND id=NEW.workflow_revision_id;
 SELECT * INTO owner FROM enterprise_workflow_records WHERE id=NEW.work_item_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 IF w.id IS NULL OR w.kind<>'work_item' OR w.schema_version<>1 OR owner.current_revision_id<>w.id OR NOT(d ?& keys) OR d-keys<>'{}'::jsonb OR d->>'format'<>'ai-cost-dashboard/decision-work-signal' OR d->'version'<>'1'::jsonb OR d->>'organizationId'<>NEW.organization_id::text OR d->>'dataMode'<>NEW.data_mode OR d->>'workItemId'<>NEW.work_item_id::text OR d->>'workflowRevisionId'<>NEW.workflow_revision_id::text OR d->>'generation'<>w.revision_no::text OR d->>'payloadHash'<>NEW.payload_hash OR encode(sha256(convert_to(catalog_canonical_json(d-'payloadHash'),'UTF8')),'hex')<>NEW.payload_hash THEN RAISE EXCEPTION 'fixed work signal envelope required' USING ERRCODE='23514';END IF;
 SELECT * INTO cond FROM observation_revisions WHERE id=(d->>'conditionRevisionId')::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=(d->>'serviceId')::uuid AND record_kind='review_condition';
 IF cond.id IS NULL OR cond.payload->>'targetRevisionId' IS DISTINCT FROM d->>'targetRevisionId' THEN RAISE EXCEPTION 'fixed signal condition required' USING ERRCODE='23514';END IF;
 policy_body:=jsonb_build_object('revisionId',d->>'conditionRevisionId','version','decision-work-signal/1','clearAfterMs',86400000,'reopenAfterMs',86400000,'maxNormalGapMs',21600000);
 IF p IS DISTINCT FROM policy_body||jsonb_build_object('payloadHash',encode(sha256(convert_to(catalog_canonical_json(policy_body||jsonb_build_object('conditionPayloadHash',cond.payload_hash)),'UTF8')),'hex')) OR o->>'policyRevisionId' IS DISTINCT FROM p->>'revisionId' OR o->>'policyHash' IS DISTINCT FROM p->>'payloadHash' OR o->>'policyVersion' IS DISTINCT FROM p->>'version' OR o->>'bundleKey' IS DISTINCT FROM owner.natural_key OR jsonb_typeof(d->'sources') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'sources') NOT BETWEEN 1 AND 128 OR (d->'commandId'='null'::jsonb)<>(d->'commandHash'='null'::jsonb) THEN RAISE EXCEPTION 'fixed signal policy and source references required' USING ERRCODE='23514';END IF;
 IF NOT(o ?& ARRAY['bundleKey','policyRevisionId','policyHash','policyVersion','occurrence','status','openedAt','clearedAt','normalSince','deferUntil','lastSample']) OR o-ARRAY['bundleKey','policyRevisionId','policyHash','policyVersion','occurrence','status','openedAt','clearedAt','normalSince','deferUntil','lastSample']<>'{}'::jsonb OR NOT(sample ?& ARRAY['source','observedAt','match','severity']) OR sample-ARRAY['source','observedAt','match','severity']<>'{}'::jsonb OR sample->>'match' NOT IN ('matched','not_matched','undetermined') OR sample->>'severity' NOT IN ('minor','major') OR jsonb_typeof(d->'notify') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'strict occurrence required' USING ERRCODE='23514';END IF;

 IF owner.natural_key IS DISTINCT FROM catalog_canonical_json(jsonb_build_array('decision-work-signal/1',NEW.organization_id::text,NEW.data_mode,d->>'serviceId',d->>'targetRevisionId',CASE WHEN cond.payload->'condition'->>'kind'='deadline' THEN 'deadline' WHEN cond.payload->'condition'->>'kind'='evidence_event' AND cond.payload->'condition'->>'event'='corrected' THEN 'evidence_correction' WHEN cond.payload->'condition'->>'kind'='metric' AND (cond.payload->'condition'->>'metric' LIKE 'quality%' OR cond.payload->'condition'->>'metric' IN ('valid_outcomes','completion_count')) THEN 'quality_change' WHEN cond.payload->'condition'->>'kind'='metric' AND cond.payload->'condition'->>'metric' LIKE 'cost%' THEN 'cost_change' ELSE NULL END,d->>'causeRevisionId',p->>'revisionId',p->>'payloadHash',p->>'version')) OR d->'syntheticDependency' IS DISTINCT FROM w.payload->'syntheticDependency' OR (NEW.data_mode='demo' AND d->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb) THEN RAISE EXCEPTION 'exact cause and synthetic lineage required' USING ERRCODE='23514';END IF;
 IF (cond.payload->'condition'->>'kind'='deadline' AND d->>'causeRevisionId' IS DISTINCT FROM d->>'conditionRevisionId') OR (cond.payload->'condition'->>'kind'='metric' AND d->>'causeRevisionId' IS DISTINCT FROM d->>'targetRevisionId') OR (cond.payload->'condition'->>'kind'='evidence_event' AND (d->>'causeRevisionId'=d->>'conditionRevisionId' OR NOT EXISTS(SELECT 1 FROM billing_imports WHERE id=(d->>'causeRevisionId')::uuid AND organization_id=NEW.organization_id AND status='confirmed'))) THEN RAISE EXCEPTION 'exact source cause revision required' USING ERRCODE='23514';END IF;

 FOR src IN SELECT value FROM jsonb_array_elements(d->'sources') LOOP
  IF NOT(src ?& ARRAY['revisionId','payloadHash','entityId']) OR src-ARRAY['revisionId','payloadHash','entityId']<>'{}'::jsonb THEN RAISE EXCEPTION 'exact source reference required' USING ERRCODE='23514';END IF;
  SELECT * INTO r FROM observation_revisions WHERE id=(src->>'revisionId')::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=(d->>'serviceId')::uuid AND record_kind='review_signal';
  IF (r.payload->'syntheticDependency'='true'::jsonb AND d->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb) OR r.id IS NULL OR r.entity_id::text IS DISTINCT FROM src->>'entityId' OR r.payload_hash IS DISTINCT FROM src->>'payloadHash' OR r.payload->>'conditionRevisionId' IS DISTINCT FROM d->>'conditionRevisionId' OR r.payload->>'targetRevisionId' IS DISTINCT FROM d->>'targetRevisionId' OR (cond.payload->'condition'->>'kind'='evidence_event' AND r.payload->>'causeKey' NOT LIKE ('billing-corrected:%:'||(d->>'causeRevisionId'))) THEN RAISE EXCEPTION 'exact fixed source binding required' USING ERRCODE='23514';END IF;
 END LOOP;
 IF (SELECT count(DISTINCT value->>'entityId') FROM jsonb_array_elements(d->'sources'))<>jsonb_array_length(d->'sources') OR NOT(d->'sources' @> jsonb_build_array(sample->'source')) OR (SELECT created_at FROM observation_revisions WHERE id=(sample->'source'->>'revisionId')::uuid) IS DISTINCT FROM (sample->>'observedAt')::timestamptz OR w.payload->'fields'->'signalKeys' IS DISTINCT FROM (SELECT jsonb_agg(value->'revisionId' ORDER BY value->>'revisionId') FROM jsonb_array_elements(d->'sources')) THEN RAISE EXCEPTION 'source sample and workflow lineage required' USING ERRCODE='23514';END IF;
 IF NOT((o->>'status'='active' AND w.state IN ('open','in_progress')) OR (o->>'status'='deferred' AND w.state='waiting') OR (o->>'status'='cleared' AND w.state='resolved')) OR w.payload->'fields'->'deferUntil' IS DISTINCT FROM o->'deferUntil' OR ((o->>'status')='cleared')<>((o->>'clearedAt') IS NOT NULL) OR ((o->>'status')<>'deferred' AND (o->>'deferUntil') IS NOT NULL) THEN RAISE EXCEPTION 'work item state must match signal occurrence' USING ERRCODE='23514';END IF;
 IF w.parent_revision_id IS NOT NULL THEN SELECT document INTO previous FROM enterprise_work_signal_revisions WHERE workflow_revision_id=w.parent_revision_id;IF previous IS NULL OR previous->'policy' IS DISTINCT FROM p OR previous->>'conditionRevisionId' IS DISTINCT FROM d->>'conditionRevisionId' OR previous->>'serviceId' IS DISTINCT FROM d->>'serviceId' OR previous->>'targetRevisionId' IS DISTINCT FROM d->>'targetRevisionId' OR previous->>'causeRevisionId' IS DISTINCT FROM d->>'causeRevisionId' OR EXISTS(SELECT 1 FROM jsonb_array_elements(previous->'sources') oldref WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d->'sources') newref WHERE newref->>'entityId'=oldref->>'entityId')) THEN RAISE EXCEPTION 'previous fixed occurrence required' USING ERRCODE='23514';END IF;END IF;
 prior:=previous->'occurrence';at_time:=(sample->>'observedAt')::timestamptz;
 IF d->>'transition'='defer' THEN
  IF prior IS NULL OR prior->>'status'='cleared' OR (o->>'deferUntil') IS NULL OR (o->>'deferUntil')::timestamptz<=w.created_at OR d->'sources' IS DISTINCT FROM previous->'sources' OR d->'commandId'='null'::jsonb OR (d->>'commandHash') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'defer requires active occurrence and future deadline' USING ERRCODE='23514';END IF;
  expected:=prior||jsonb_build_object('status','deferred','deferUntil',o->'deferUntil');action:='defer';
 ELSE
  IF d->'commandId'<>'null'::jsonb OR d->'commandHash'<>'null'::jsonb THEN RAISE EXCEPTION 'source transition cannot claim command identity' USING ERRCODE='23514';END IF;
  IF prior IS NULL THEN
   IF sample->>'match'<>'matched' THEN RAISE EXCEPTION 'initial signal must match' USING ERRCODE='23514';END IF;
   expected:=jsonb_build_object('bundleKey',owner.natural_key,'policyRevisionId',p->'revisionId','policyHash',p->'payloadHash','policyVersion',p->'version','occurrence',1,'status','active','openedAt',sample->'observedAt','clearedAt',null,'normalSince',null,'deferUntil',null,'lastSample',sample);action:='create';notify:=true;
  ELSE
   previous_time:=(prior->'lastSample'->>'observedAt')::timestamptz;
   IF at_time<previous_time OR prior->'lastSample'->'source'->>'revisionId'=sample->'source'->>'revisionId' THEN RAISE EXCEPTION 'duplicate or stale samples cannot append' USING ERRCODE='23514';END IF;
   expected:=prior||jsonb_build_object('lastSample',sample);
   IF sample->>'match'='undetermined' THEN expected:=expected||jsonb_build_object('normalSince',null);action:='undetermined';
   ELSIF sample->>'match'='not_matched' THEN
    IF prior->>'status'='cleared' THEN expected:=expected||jsonb_build_object('normalSince',null);action:='merge';
    ELSE
     normal_time:=CASE WHEN prior->>'normalSince' IS NOT NULL AND prior->'lastSample'->>'match'='not_matched' AND extract(epoch from at_time-previous_time)*1000<=21600000 THEN (prior->>'normalSince')::timestamptz ELSE at_time END;
     IF extract(epoch from at_time-normal_time)*1000>=86400000 THEN expected:=expected||jsonb_build_object('status','cleared','clearedAt',sample->'observedAt','normalSince',null,'deferUntil',null);action:='clear';
     ELSE expected:=expected||jsonb_build_object('normalSince',to_jsonb(normal_time));action:='merge';END IF;
    END IF;
   ELSIF prior->>'status'='cleared' THEN
    IF extract(epoch from at_time-(prior->>'clearedAt')::timestamptz)*1000<86400000 THEN expected:=expected||jsonb_build_object('normalSince',null);action:='suppressed';
    ELSE expected:=expected||jsonb_build_object('occurrence',(prior->>'occurrence')::int+1,'status','active','openedAt',sample->'observedAt','clearedAt',null,'normalSince',null,'deferUntil',null);action:='create';notify:=true;END IF;
   ELSIF prior->>'status'='deferred' THEN
    IF sample->>'severity'='major' OR (prior->>'deferUntil' IS NOT NULL AND at_time>=(prior->>'deferUntil')::timestamptz) THEN expected:=expected||jsonb_build_object('status','active','normalSince',null,'deferUntil',null);action:='resume';notify:=true;
    ELSE expected:=expected||jsonb_build_object('normalSince',null);action:='suppressed';END IF;
   ELSE expected:=expected||jsonb_build_object('normalSince',null);action:='merge';END IF;
  END IF;
 END IF;
 -- ISO 시각의 표기 차이를 제외하고 저장할 상태의 모든 필드를 대사합니다.
 IF (expected-ARRAY['normalSince']) IS DISTINCT FROM (o-ARRAY['normalSince']) OR (expected->>'normalSince')::timestamptz IS DISTINCT FROM (o->>'normalSince')::timestamptz OR d->>'transition' IS DISTINCT FROM action OR d->'notify' IS DISTINCT FROM to_jsonb(notify) THEN RAISE EXCEPTION 'signal occurrence reducer mismatch' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
--> statement-breakpoint
CREATE TRIGGER decision_work_signal_validate BEFORE INSERT ON enterprise_work_signal_revisions FOR EACH ROW EXECUTE FUNCTION validate_decision_work_signal();
--> statement-breakpoint
CREATE FUNCTION immutable_decision_work_signal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'work signal history is immutable' USING ERRCODE='23514'; END;$$;
--> statement-breakpoint
CREATE TRIGGER decision_work_signal_immutable BEFORE UPDATE OR DELETE ON enterprise_work_signal_revisions FOR EACH ROW EXECUTE FUNCTION immutable_decision_work_signal();

--> statement-breakpoint
CREATE INDEX ix_work_signal_source ON enterprise_work_signal_revisions USING btree (work_item_id, (document->'occurrence'->'lastSample'->'source'->>'revisionId'));
