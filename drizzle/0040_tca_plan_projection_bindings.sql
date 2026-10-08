ALTER TABLE "tca_cost_line_revisions" ADD COLUMN "projection_id" uuid;--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD COLUMN "projection_row_key" text;--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "fk_tca_line_projection" FOREIGN KEY ("organization_id","data_mode","projection_id","projection_row_key") REFERENCES "public"."tca_legacy_projection_rows"("organization_id","data_mode","projection_id","row_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "ck_tca_line_projection" CHECK (("tca_cost_line_revisions"."projection_id" is null)=("tca_cost_line_revisions"."projection_row_key" is null));
--> statement-breakpoint

CREATE FUNCTION validate_tca_legacy_projection(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE projection tca_legacy_plan_projections; fixed_row tca_legacy_projection_rows; boundary tca_boundary_revisions; r jsonb;
BEGIN
 SELECT * INTO projection FROM tca_legacy_plan_projections WHERE organization_id=org_id AND data_mode=mode AND id=(line->'sourceProjection'->>'projectionId')::uuid;
 SELECT * INTO fixed_row FROM tca_legacy_projection_rows WHERE organization_id=org_id AND data_mode=mode AND projection_id=projection.id AND row_key=line->'sourceProjection'->>'rowKey';
 SELECT * INTO boundary FROM tca_boundary_revisions WHERE organization_id=org_id AND data_mode=mode AND id=boundary_id;
 r:=fixed_row.payload;
 IF projection.id IS NULL OR fixed_row.projection_id IS NULL OR boundary.id IS NULL OR boundary.target_type<>'project' OR boundary.project_id<>projection.project_id
 OR (line->'sourceProjection')-ARRAY['projectionId','rowKey']<>'{}'::jsonb OR line->>'origin'<>'engine_projection' OR line->'evidence'<>'[]'::jsonb OR line->>'evidenceLevel'<>'assumed' OR line->'provenance'->>'syntheticDependency'<>'true'
 OR line->>'economicEventId'<>fixed_row.economic_event_id::text OR line->>'sourceLineKey'<>'legacy:'||fixed_row.row_key OR line->>'categoryId'<>r->>'categoryId' OR line->>'legacyComponent'<>r->>'legacyComponent'
 OR line->'originalAmount' IS DISTINCT FROM r->'calculation'->'cost' OR line->'servicePeriod' IS DISTINCT FROM r->'servicePeriod' OR line->'cashDate' IS DISTINCT FROM r->'cashDate'
 OR line->'quantity'<>'null'::jsonb OR line->'rate'<>'null'::jsonb OR line->'rateUnitQuantity'<>'null'::jsonb OR line->>'recurrence' is distinct from (r->>'recurrence') OR line->>'recognitionPolicy'<>'as_reported' OR line->>'inclusion'<>'separate' OR at_time<projection.created_at
 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(r->'projectWorkloadIds') AS ids(workload_id) WHERE NOT EXISTS(SELECT 1 FROM tca_boundary_workloads w WHERE w.organization_id=org_id AND w.data_mode=mode AND w.boundary_revision_id=boundary_id AND w.project_workload_id=ids.workload_id::uuid))
 OR (r->'source'->>'part'='direct' AND (jsonb_array_length(r->'projectWorkloadIds')<>1 OR line->'scope' IS DISTINCT FROM jsonb_build_object('kind','direct_workload','projectWorkloadId',r->'projectWorkloadIds'->>0)))
 OR (r->'source'->>'part'='shared' AND line->'scope' IS DISTINCT FROM '{"kind":"unallocated"}'::jsonb)
 THEN RAISE EXCEPTION 'fixed legacy source row required' USING ERRCODE='23514'; END IF;
END $$;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_fixed_evidence(boundary_id uuid, org_id uuid, mode text, line jsonb, at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE ref jsonb; evidence_scope text; org_scope text:='org:'||org_id::text||':'||mode;
 b tca_boundary_revisions%ROWTYPE; fixed_source uuid; control enterprise_evidence_source_controls%ROWTYPE; rights jsonb;
BEGIN
 IF line->>'origin'='engine_projection' THEN PERFORM validate_tca_legacy_projection(boundary_id,org_id,mode,line,at_time); RETURN; END IF;
 IF jsonb_typeof(line->'evidence') IS DISTINCT FROM 'array' OR jsonb_array_length(line->'evidence')>10000 OR
 (line->>'origin'<>'manual_assumption' AND jsonb_array_length(line->'evidence')=0) THEN
  RAISE EXCEPTION 'fixed evidence array required for source-backed TCA cost' USING ERRCODE='23514';
 END IF;
 IF jsonb_array_length(line->'evidence')=0 THEN RETURN; END IF;
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 IF b.id IS NULL OR b.target_type<>'service' THEN RAISE EXCEPTION 'fixed business service boundary required for evidence' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*)<>count(DISTINCT value) FROM jsonb_array_elements(line->'evidence')) THEN RAISE EXCEPTION 'duplicate cost evidence binding' USING ERRCODE='23514'; END IF;
 FOR ref IN SELECT value FROM jsonb_array_elements(line->'evidence') LOOP
  IF ref->>'scope'='public' AND ref-ARRAY['scope','dataType','revisionId','applicabilityRevisionId']='{}'::jsonb THEN evidence_scope:='public';
  ELSIF ref->>'scope'='organization' AND ref-ARRAY['scope','dataType','revisionId','applicabilityRevisionId','organizationId','dataMode']='{}'::jsonb AND (ref->>'organizationId')::uuid=org_id AND ref->>'dataMode'=mode THEN evidence_scope:=org_scope;
  ELSE RAISE EXCEPTION 'same organization and mode evidence required' USING ERRCODE='23514'; END IF;
  IF NOT (ref ?& ARRAY['scope','dataType','revisionId','applicabilityRevisionId']) OR
   (line->>'origin'='public_rate_estimate' AND evidence_scope<>'public') OR
   (line->>'origin'='organization_record' AND evidence_scope<>org_scope) THEN RAISE EXCEPTION 'typed evidence origin required' USING ERRCODE='23514'; END IF;
  SELECT e.source_revision_id INTO fixed_source FROM enterprise_evidence_revisions e
   JOIN enterprise_evidence_source_revisions s ON s.scope_key=e.scope_key AND s.id=e.source_revision_id
   JOIN enterprise_evidence_capture_revisions c ON c.scope_key=e.scope_key AND c.id=e.capture_revision_id AND c.source_revision_id=s.id AND c.rights_revision_id=e.rights_revision_id
   JOIN enterprise_evidence_rights_revisions r ON r.scope_key=e.scope_key AND r.id=e.rights_revision_id AND r.source_revision_id=s.id
   JOIN enterprise_applicability_revisions a ON a.scope_key=org_scope AND a.evidence_scope_key=e.scope_key AND a.evidence_revision_id=e.id
   WHERE e.scope_key=evidence_scope AND e.id=(ref->>'revisionId')::uuid AND a.id=(ref->>'applicabilityRevisionId')::uuid
    AND s.source_kind=ref->>'dataType' AND a.target_type='business_service' AND a.target_entity_id=b.service_id AND a.target_revision_id=b.service_revision_id AND a.status<>'not_applicable'
    AND (e.payload->'provenance'->'syntheticDependency'<>'true'::jsonb OR line->'provenance'->'syntheticDependency'='true'::jsonb);
  IF fixed_source IS NULL THEN RAISE EXCEPTION 'exact fixed source capture rights applicability chain required' USING ERRCODE='23514'; END IF;
  SELECT * INTO control FROM enterprise_evidence_source_controls WHERE scope_key=evidence_scope AND source_revision_id=fixed_source FOR UPDATE;
  IF control.source_revision_id IS NULL OR control.state<>'available' OR control.current_rights_revision_id IS NULL THEN RAISE EXCEPTION 'current source state prohibits new TCA write' USING ERRCODE='23514'; END IF;
  SELECT payload INTO rights FROM enterprise_evidence_rights_revisions WHERE scope_key=evidence_scope AND id=control.current_rights_revision_id AND source_revision_id=fixed_source;
  IF rights IS NULL OR rights->'permissions'->>'read' IS DISTINCT FROM 'allowed' OR rights->'permissions'->>'process' IS DISTINCT FROM 'allowed' OR rights->'permissions'->>'internal_report' IS DISTINCT FROM 'allowed' OR
   rights->>'checkedAt' IS NULL OR (rights->>'checkedAt')::timestamptz>at_time OR
   (rights->>'validFrom' IS NOT NULL AND (rights->>'validFrom')::timestamptz>at_time) OR
   (rights->>'validUntil' IS NOT NULL AND (rights->>'validUntil')::timestamptz<=at_time) THEN RAISE EXCEPTION 'current rights prohibit new TCA write' USING ERRCODE='23514'; END IF;
 END LOOP;
END $$;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_revision_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_keys text[]; previous_no integer; previous_time timestamptz; parent_table text; owner tca_ledgers%ROWTYPE; p jsonb:=NEW.payload; amount jsonb; fixed_line jsonb;
BEGIN
 expected_keys:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','organizationId','dataMode'];
 IF TG_TABLE_NAME='tca_boundary_revisions' THEN expected_keys:=expected_keys||ARRAY['target','period','reportingCurrency','recognitionBasis','taxonomyVersion','taxPolicy','fxPolicyRevisionId','allocationPolicyRevisionId','categoryScope','expectedInputs'];
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN IF p ? 'sourceProjection' THEN expected_keys:=expected_keys||ARRAY['sourceProjection']; END IF; expected_keys:=expected_keys||ARRAY['boundaryRevisionId','economicEventId','sourceLineKey','categoryId','legacyComponent','tags','origin','provenance','evidenceLevel','chargeType','originalAmount','fx','quantity','rate','rateUnitQuantity','servicePeriod','cashDate','recognitionPolicy','recurrence','inclusion','includedInLineId','scope','ownerRole','taxRecoverable','evidence','assumptions'];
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
  IF NEW.fx_policy_revision_id IS NOT NULL THEN PERFORM validate_tca_fixed_fx_reference(NEW.fx_policy_revision_id,NEW.organization_id,NEW.reporting_currency,NEW.created_at); END IF;
  IF p->>'taxonomyVersion'<>'tca-taxonomy/1' OR jsonb_typeof(p->'categoryScope')<>'array' OR jsonb_typeof(p->'expectedInputs')<>'array' THEN RAISE EXCEPTION 'typed TCA taxonomy and expected inputs required' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN
  IF (NEW.projection_id,NEW.projection_row_key) IS DISTINCT FROM ((p->'sourceProjection'->>'projectionId')::uuid,p->'sourceProjection'->>'rowKey') OR ((p ? 'sourceProjection') AND p->>'origin'<>'engine_projection') THEN RAISE EXCEPTION 'typed source projection columns required' USING ERRCODE='23514'; END IF;
  amount:=CASE WHEN NEW.amount_state='calculated' THEN p->'originalAmount'->'value' ELSE p->'originalAmount'->'knownPartial' END;
  IF (NEW.boundary_revision_id,NEW.economic_event_id,NEW.source_line_key,NEW.category_id,NEW.inclusion,NEW.included_in_line_id,NEW.amount_state,NEW.original_amount,NEW.original_currency)
  IS DISTINCT FROM ((p->>'boundaryRevisionId')::uuid,(p->>'economicEventId')::uuid,p->>'sourceLineKey',p->>'categoryId',p->>'inclusion',(p->>'includedInLineId')::uuid,p->'originalAmount'->>'status',amount->>'amount',amount->>'currency') THEN RAISE EXCEPTION 'typed TCA cost amount and identifiers required' USING ERRCODE='23514'; END IF;
  IF p->>'origin' NOT IN ('manual_assumption','public_rate_estimate','organization_record','engine_projection') OR p->'scope'->>'kind' NOT IN ('unallocated','direct_workload') THEN RAISE EXCEPTION 'unsupported FX, engine or resource reference' USING ERRCODE='23514'; END IF;
  PERFORM validate_tca_fixed_fx(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p,NEW.created_at);
  PERFORM validate_tca_fixed_evidence(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p,NEW.created_at);
  IF jsonb_typeof(p->'provenance'->'syntheticDependency') IS DISTINCT FROM 'boolean' OR (p->'provenance'->>'sourceKind'='synthetic_fixture' AND p->'provenance'->'syntheticDependency'<>'true'::jsonb) THEN RAISE EXCEPTION 'synthetic dependency required' USING ERRCODE='23514'; END IF;
  IF (p->>'chargeType' IN ('charge','tax') AND NEW.original_amount::numeric<0) OR (p->>'chargeType' IN ('credit','refund') AND NEW.original_amount::numeric>0) THEN RAISE EXCEPTION 'typed charge and credit sign required' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO owner FROM tca_ledgers WHERE id=NEW.entity_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
  IF owner.id IS NULL OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at OR NEW.boundary_revision_id IS DISTINCT FROM (p->>'boundaryRevisionId')::uuid OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines')>10000 THEN RAISE EXCEPTION 'locked next TCA ledger revision required' USING ERRCODE='23514'; END IF;
  FOR fixed_line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
   PERFORM validate_tca_fixed_fx(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line,NEW.created_at);
   PERFORM validate_tca_fixed_evidence(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line,NEW.created_at);
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
