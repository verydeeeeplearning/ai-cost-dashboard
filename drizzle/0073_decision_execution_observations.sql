ALTER TABLE observation_entities DROP CONSTRAINT observation_entities_record_kind_check;
--> statement-breakpoint
ALTER TABLE observation_entities ADD CONSTRAINT observation_entities_record_kind_check CHECK(record_kind IN ('value_claim','review_condition','review_signal','customer_segment','commercial_plan','revenue_dataset','economic_evaluation','execution_observation'));
--> statement-breakpoint
CREATE FUNCTION validate_decision_execution_observation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb := NEW.payload; plan enterprise_workflow_records%ROWTYPE; rev enterprise_workflow_revisions%ROWTYPE; prior observation_revisions%ROWTYPE;
BEGIN
 IF NEW.record_kind <> 'execution_observation' THEN RETURN NEW; END IF;
 IF NOT (d ?& array['id','entityId','organizationId','dataMode','serviceId','recordKind','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdBy','createdAt','executionPlanId','decisionRecordId','occurredAt','outcome','description','correctsObservationRevisionId','syntheticDependency']) OR d-array['id','entityId','organizationId','dataMode','serviceId','recordKind','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdBy','createdAt','executionPlanId','decisionRecordId','occurredAt','outcome','description','correctsObservationRevisionId','syntheticDependency']<>'{}'::jsonb OR (d->>'id')::uuid IS DISTINCT FROM NEW.id OR (d->>'entityId')::uuid IS DISTINCT FROM NEW.entity_id OR (d->>'organizationId')::uuid IS DISTINCT FROM NEW.organization_id OR d->>'dataMode' IS DISTINCT FROM NEW.data_mode OR (d->>'serviceId')::uuid IS DISTINCT FROM NEW.service_id OR d->>'recordKind' IS DISTINCT FROM NEW.record_kind OR d->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR (d->>'createdBy')::uuid IS DISTINCT FROM NEW.created_by OR (d->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR (d->>'revisionNo')::integer IS DISTINCT FROM NEW.revision_no OR (d->>'schemaVersion')::integer IS DISTINCT FROM NEW.schema_version OR d->'parentRevisionId' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'execution evidence payload must match metadata' USING ERRCODE='23514'; END IF;
 SELECT * INTO plan FROM enterprise_workflow_records WHERE id=(d->>'executionPlanId')::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND kind='execution_plan';
 IF NOT FOUND THEN RAISE EXCEPTION 'execution plan scope required' USING ERRCODE='23514'; END IF;
 SELECT * INTO rev FROM enterprise_workflow_revisions WHERE id=plan.current_revision_id;
 IF rev.decision_record_id IS DISTINCT FROM (d->>'decisionRecordId')::uuid OR NOT EXISTS(SELECT 1 FROM enterprise_decision_case_revisions c,jsonb_array_elements(c.payload->'targets') target WHERE c.id=rev.case_revision_id AND target->>'type'='service' AND (target->>'serviceId')::uuid=NEW.service_id) THEN RAISE EXCEPTION 'execution fixed decision and service required' USING ERRCODE='23514'; END IF;
 IF NEW.revision_no<>1 OR NEW.parent_revision_id IS NOT NULL OR d->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR d->>'outcome' IS NULL OR d->>'outcome' NOT IN ('partial','applied','failed','rolled_back','observed') OR d->>'occurredAt' IS NULL OR (d->>'occurredAt')::timestamptz>NEW.created_at OR d->>'description' IS NULL OR length(btrim(d->>'description')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'immutable synthetic execution evidence required' USING ERRCODE='23514'; END IF;
 IF d->>'correctsObservationRevisionId' IS NOT NULL THEN
  SELECT * INTO prior FROM observation_revisions WHERE id=(d->>'correctsObservationRevisionId')::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND record_kind='execution_observation';
  IF NOT FOUND OR prior.payload->>'executionPlanId' IS DISTINCT FROM d->>'executionPlanId' OR prior.payload->>'decisionRecordId' IS DISTINCT FROM d->>'decisionRecordId' THEN RAISE EXCEPTION 'correction must preserve original execution scope' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER validate_decision_execution_observation BEFORE INSERT ON observation_revisions FOR EACH ROW EXECUTE FUNCTION validate_decision_execution_observation();
--> statement-breakpoint
CREATE UNIQUE INDEX ux_execution_observation_correction ON observation_revisions(organization_id,data_mode,(payload->>'correctsObservationRevisionId')) WHERE record_kind='execution_observation' AND payload->>'correctsObservationRevisionId' IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION validate_managed_decision_execution_plan() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior enterprise_workflow_revisions%ROWTYPE; owner enterprise_decision_cases%ROWTYPE; obs observation_revisions%ROWTYPE; ref uuid; latest text; required text; allowed text[];
BEGIN
 IF NEW.kind<>'execution_plan' OR NOT EXISTS(SELECT 1 FROM enterprise_workflow_records WHERE id=NEW.entity_id AND natural_key='execution-plan:'||NEW.entity_id::text) THEN RETURN NEW; END IF;
 SELECT i.* INTO owner FROM enterprise_decision_cases i JOIN enterprise_decision_case_revisions c ON c.case_id=i.id AND c.organization_id=i.organization_id AND c.data_mode=i.data_mode WHERE c.id=NEW.case_revision_id FOR UPDATE OF i;
 IF NEW.revision_no=1 THEN
  IF NEW.state<>'planned' OR owner.current_revision_id IS DISTINCT FROM NEW.case_revision_id OR EXISTS(SELECT 1 FROM enterprise_decision_records WHERE supersedes_record_id=NEW.decision_record_id) THEN RAISE EXCEPTION 'new execution requires current selection and planned state' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO prior FROM enterprise_workflow_revisions WHERE id=NEW.parent_revision_id;
  IF prior.case_revision_id IS DISTINCT FROM NEW.case_revision_id OR prior.evaluation_run_id IS DISTINCT FROM NEW.evaluation_run_id OR prior.decision_record_id IS DISTINCT FROM NEW.decision_record_id THEN RAISE EXCEPTION 'execution fixed references cannot change' USING ERRCODE='23514'; END IF;
  IF NEW.state<>prior.state THEN
   allowed:=CASE prior.state WHEN 'planned' THEN ARRAY['in_progress','cancelled'] WHEN 'in_progress' THEN ARRAY['applied','failed','cancelled'] WHEN 'applied' THEN ARRAY['observing','failed','rolled_back'] WHEN 'observing' THEN ARRAY['completed','failed','rolled_back'] WHEN 'completed' THEN ARRAY['rolled_back'] WHEN 'failed' THEN ARRAY['in_progress','cancelled','rolled_back'] ELSE ARRAY[]::text[] END;
   IF NOT NEW.state=ANY(allowed) THEN RAISE EXCEPTION 'invalid managed execution transition' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 FOR ref IN SELECT value::uuid FROM jsonb_array_elements_text(NEW.payload->'fields'->'observationRevisionIds') LOOP
  SELECT * INTO obs FROM observation_revisions WHERE id=ref AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND record_kind='execution_observation';
  IF NOT FOUND OR obs.payload->>'executionPlanId' IS DISTINCT FROM NEW.entity_id::text OR obs.payload->>'decisionRecordId' IS DISTINCT FROM NEW.decision_record_id::text THEN RAISE EXCEPTION 'managed execution requires matching execution evidence' USING ERRCODE='23514'; END IF;
  latest:=obs.payload->>'outcome';
 END LOOP;
 IF NEW.revision_no>1 AND NEW.state<>prior.state THEN
  required:=CASE NEW.state WHEN 'applied' THEN 'applied' WHEN 'completed' THEN 'observed' WHEN 'failed' THEN 'failed' WHEN 'rolled_back' THEN 'rolled_back' ELSE NULL END;
  IF required IS NOT NULL AND latest IS DISTINCT FROM required THEN RAISE EXCEPTION 'execution transition requires latest matching outcome' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER validate_managed_decision_execution_plan BEFORE INSERT ON enterprise_workflow_revisions FOR EACH ROW EXECUTE FUNCTION validate_managed_decision_execution_plan();
