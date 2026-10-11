CREATE TABLE "enterprise_work_item_commands" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"work_item_id" uuid NOT NULL,
	"command_id" uuid NOT NULL,
	"command_hash" text NOT NULL,
	"workflow_revision_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_work_item_commands_work_item_id_command_id_pk" PRIMARY KEY("work_item_id","command_id"),
	CONSTRAINT "ck_work_item_command" CHECK ("enterprise_work_item_commands"."data_mode" in ('demo','customer') and "enterprise_work_item_commands"."command_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "enterprise_work_item_commands" ADD CONSTRAINT "enterprise_work_item_commands_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_work_item_commands" ADD CONSTRAINT "fk_work_item_command_revision" FOREIGN KEY ("organization_id","data_mode","work_item_id","workflow_revision_id") REFERENCES "public"."enterprise_workflow_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION validate_decision_work_signal_v2() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb:=NEW.document; o jsonb:=d->'occurrence'; p jsonb:=d->'policy'; w enterprise_workflow_revisions%ROWTYPE; owner enterprise_workflow_records%ROWTYPE; previous jsonb; prior jsonb; sample jsonb:=o->'lastSample'; expected jsonb; policy_body jsonb; src jsonb; r observation_revisions%ROWTYPE; cond observation_revisions%ROWTYPE; action text; notify boolean:=false; at_time timestamptz; previous_time timestamptz; normal_time timestamptz; mg jsonb:=NEW.document->'management'; pm jsonb; old_work enterprise_workflow_revisions%ROWTYPE; keys text[]:=ARRAY['organizationId','dataMode','format','version','workItemId','workflowRevisionId','generation','syntheticDependency','serviceId','targetRevisionId','conditionRevisionId','causeRevisionId','policy','occurrence','sources','transition','notify','commandId','commandHash','payloadHash','management'];
BEGIN
 SELECT * INTO w FROM enterprise_workflow_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.work_item_id AND id=NEW.workflow_revision_id;
 SELECT * INTO owner FROM enterprise_workflow_records WHERE id=NEW.work_item_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 IF w.id IS NULL OR w.kind<>'work_item' OR w.schema_version<>1 OR owner.current_revision_id<>w.id OR NOT(d ?& keys) OR d-keys<>'{}'::jsonb OR d->>'format'<>'ai-cost-dashboard/decision-work-signal' OR d->'version'<>'2'::jsonb OR d->>'organizationId'<>NEW.organization_id::text OR d->>'dataMode'<>NEW.data_mode OR d->>'workItemId'<>NEW.work_item_id::text OR d->>'workflowRevisionId'<>NEW.workflow_revision_id::text OR d->>'generation'<>w.revision_no::text OR d->>'payloadHash'<>NEW.payload_hash OR encode(sha256(convert_to(catalog_canonical_json(d-'payloadHash'),'UTF8')),'hex')<>NEW.payload_hash THEN RAISE EXCEPTION 'fixed work signal envelope required' USING ERRCODE='23514';END IF;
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
 IF NOT(mg ?& ARRAY['stateOverride','occurrence','commandId','commandHash']) OR mg-ARRAY['stateOverride','occurrence','commandId','commandHash']<>'{}'::jsonb OR mg->'occurrence' IS DISTINCT FROM o->'occurrence' OR (mg->>'commandHash') !~ '^[a-f0-9]{64}$' OR (mg->>'commandId')::uuid IS NULL OR (mg->>'stateOverride' IS NOT NULL AND mg->>'stateOverride' NOT IN ('open','in_progress','waiting','resolved','dismissed')) THEN RAISE EXCEPTION 'strict human management bound to occurrence required' USING ERRCODE='23514';END IF;
 IF w.state IS DISTINCT FROM coalesce(mg->>'stateOverride',CASE o->>'status' WHEN 'active' THEN CASE WHEN w.state='in_progress' THEN 'in_progress' ELSE 'open' END WHEN 'deferred' THEN 'waiting' WHEN 'cleared' THEN 'resolved' END) OR ((o->>'status')='cleared')<>((o->>'clearedAt') IS NOT NULL) OR ((o->>'status')<>'deferred' AND (o->>'deferUntil') IS NOT NULL) OR (w.state='waiting' AND (w.payload->'fields'->'deferUntil' IS DISTINCT FROM o->'deferUntil' OR o->>'status'<>'deferred')) THEN RAISE EXCEPTION 'human work state and automatic occurrence mismatch' USING ERRCODE='23514';END IF;

 IF w.parent_revision_id IS NOT NULL THEN SELECT document INTO previous FROM enterprise_work_signal_revisions WHERE workflow_revision_id=w.parent_revision_id;IF previous IS NULL OR previous->'policy' IS DISTINCT FROM p OR previous->>'conditionRevisionId' IS DISTINCT FROM d->>'conditionRevisionId' OR previous->>'serviceId' IS DISTINCT FROM d->>'serviceId' OR previous->>'targetRevisionId' IS DISTINCT FROM d->>'targetRevisionId' OR previous->>'causeRevisionId' IS DISTINCT FROM d->>'causeRevisionId' OR EXISTS(SELECT 1 FROM jsonb_array_elements(previous->'sources') oldref WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(d->'sources') newref WHERE newref->>'entityId'=oldref->>'entityId')) THEN RAISE EXCEPTION 'previous fixed occurrence required' USING ERRCODE='23514';END IF;END IF;
 prior:=previous->'occurrence';at_time:=(sample->>'observedAt')::timestamptz;
 SELECT * INTO old_work FROM enterprise_workflow_revisions WHERE id=w.parent_revision_id;pm:=previous->'management';
 IF d->>'transition'='manage' THEN
  IF prior IS NULL OR d->'sources' IS DISTINCT FROM previous->'sources' OR d->'commandId' IS DISTINCT FROM mg->'commandId' OR d->'commandHash' IS DISTINCT FROM mg->'commandHash' OR d->'notify' IS DISTINCT FROM 'false'::jsonb OR w.payload->'fields'->'title' IS DISTINCT FROM old_work.payload->'fields'->'title' THEN RAISE EXCEPTION 'management must preserve fixed signal history' USING ERRCODE='23514';END IF;
  IF old_work.state IN ('resolved','dismissed') AND w.state IS DISTINCT FROM old_work.state AND w.state NOT IN ('open','in_progress') THEN RAISE EXCEPTION 'terminal work requires explicit reopening' USING ERRCODE='23514';END IF;
  IF w.payload->'fields'->'ownerRole' IS DISTINCT FROM old_work.payload->'fields'->'ownerRole' OR w.payload->'fields'->'assigneeUserId' IS DISTINCT FROM old_work.payload->'fields'->'assigneeUserId' THEN
   IF w.payload->'fields'->>'ownerRole' NOT IN ('viewer','editor','budget_approver','admin','enterprise-review') OR (w.payload->'fields'->>'assigneeUserId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=NEW.organization_id AND m.user_id=(w.payload->'fields'->>'assigneeUserId')::uuid AND m.status='active' AND u.deleted_at IS NULL AND (w.payload->'fields'->>'ownerRole'='enterprise-review' OR w.payload->'fields'->>'ownerRole'=ANY(m.roles)))) THEN RAISE EXCEPTION 'active assignee in same organization and role required' USING ERRCODE='23514';END IF;
  END IF;
  expected:=prior;action:='manage';
  IF mg->>'stateOverride'='waiting' THEN
   IF prior->>'status'='cleared' OR (o->>'deferUntil') IS NULL OR (o->>'deferUntil')::timestamptz<=w.created_at THEN RAISE EXCEPTION 'defer needs active signal and future deadline' USING ERRCODE='23514';END IF;
   expected:=prior||jsonb_build_object('status','deferred','deferUntil',o->'deferUntil','clearedAt',null);
  ELSIF mg->>'stateOverride' IN ('open','in_progress') AND prior->>'status'='deferred' THEN expected:=prior||jsonb_build_object('status','active','deferUntil',null);END IF;
 ELSIF d->>'transition'='defer' THEN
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
 IF d->>'transition' NOT IN ('manage','defer') THEN
  IF pm IS NULL OR (mg-ARRAY['stateOverride','occurrence']) IS DISTINCT FROM (pm-ARRAY['stateOverride','occurrence']) OR mg->'stateOverride' IS DISTINCT FROM (CASE WHEN o->'occurrence' IS DISTINCT FROM pm->'occurrence' OR (action='resume' AND pm->>'stateOverride'='waiting') THEN 'null'::jsonb ELSE pm->'stateOverride' END) OR w.payload->'fields'->'ownerRole' IS DISTINCT FROM old_work.payload->'fields'->'ownerRole' OR w.payload->'fields'->'assigneeUserId' IS DISTINCT FROM old_work.payload->'fields'->'assigneeUserId' OR w.payload->'fields'->'dueAt' IS DISTINCT FROM old_work.payload->'fields'->'dueAt' THEN RAISE EXCEPTION 'automatic signal cannot overwrite human assignment or override' USING ERRCODE='23514';END IF;
 END IF;
 -- ISO 시각의 표기 차이를 제외하고 저장할 상태의 모든 필드를 대사합니다.
 IF (expected-ARRAY['normalSince']) IS DISTINCT FROM (o-ARRAY['normalSince']) OR (expected->>'normalSince')::timestamptz IS DISTINCT FROM (o->>'normalSince')::timestamptz OR d->>'transition' IS DISTINCT FROM action OR d->'notify' IS DISTINCT FROM to_jsonb(notify) THEN RAISE EXCEPTION 'signal occurrence reducer mismatch' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;$$;
--> statement-breakpoint
DROP TRIGGER decision_work_signal_validate ON enterprise_work_signal_revisions;
--> statement-breakpoint
CREATE TRIGGER decision_work_signal_validate BEFORE INSERT ON enterprise_work_signal_revisions FOR EACH ROW WHEN (NEW.document->>'version'='1') EXECUTE FUNCTION validate_decision_work_signal();
--> statement-breakpoint
CREATE TRIGGER decision_work_signal_validate_v2 BEFORE INSERT ON enterprise_work_signal_revisions FOR EACH ROW WHEN (NEW.document->>'version'='2') EXECUTE FUNCTION validate_decision_work_signal_v2();
--> statement-breakpoint
CREATE FUNCTION work_signal_version_gate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.document->'version' IS DISTINCT FROM '1'::jsonb AND NEW.document->'version' IS DISTINCT FROM '2'::jsonb THEN RAISE EXCEPTION 'supported work signal version required' USING ERRCODE='23514';END IF;IF NEW.document->'version'='1'::jsonb AND EXISTS(SELECT 1 FROM enterprise_workflow_revisions w JOIN enterprise_work_signal_revisions s ON s.workflow_revision_id=w.parent_revision_id WHERE w.id=NEW.workflow_revision_id AND s.document->'version'='2'::jsonb) THEN RAISE EXCEPTION 'managed signal cannot downgrade' USING ERRCODE='23514';END IF;RETURN NEW;END;$$;
--> statement-breakpoint
CREATE TRIGGER work_signal_version_gate BEFORE INSERT ON enterprise_work_signal_revisions FOR EACH ROW EXECUTE FUNCTION work_signal_version_gate();
--> statement-breakpoint
CREATE FUNCTION work_item_command_validate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM enterprise_workflow_revisions WHERE id=NEW.workflow_revision_id AND entity_id=NEW.work_item_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND kind='work_item' AND created_by=NEW.actor_id AND created_at=NEW.created_at) THEN RAISE EXCEPTION 'work item command must reference fixed actor revision' USING ERRCODE='23514';END IF;RETURN NEW;END;$$;
--> statement-breakpoint
CREATE TRIGGER work_item_command_validate BEFORE INSERT ON enterprise_work_item_commands FOR EACH ROW EXECUTE FUNCTION work_item_command_validate();
--> statement-breakpoint
CREATE TRIGGER work_item_command_immutable BEFORE UPDATE OR DELETE ON enterprise_work_item_commands FOR EACH ROW EXECUTE FUNCTION immutable_decision_work_signal();
