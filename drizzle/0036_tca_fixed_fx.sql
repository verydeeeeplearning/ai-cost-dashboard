-- 고정 공개 환율을 원장 원통화와 대사한다. 조직 환율은 mode 분류 없이 채택하지 않는다.
ALTER TABLE tca_boundary_revisions DROP CONSTRAINT ck_tca_boundary_policy;
--> statement-breakpoint
ALTER TABLE tca_boundary_revisions ADD CONSTRAINT ck_tca_boundary_policy CHECK (recognition_basis IN ('nominal_cash','period_cost') AND tax_policy IN ('exclude','include_nonrecoverable','reported') AND allocation_policy_revision_id IS NULL);
--> statement-breakpoint
ALTER TABLE tca_boundary_revisions ADD CONSTRAINT fk_tca_boundary_fx FOREIGN KEY (fx_policy_revision_id) REFERENCES reference_revisions(id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE FUNCTION validate_tca_fixed_fx_reference(fx_id uuid, org_id uuid, currency text, at_time timestamptz) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r reference_revisions%ROWTYPE; p jsonb;
BEGIN
 SELECT * INTO r FROM reference_revisions WHERE id=fx_id AND kind='fx';
 p:=r.payload;
 IF r.id IS NULL OR r.scope<>'public' OR r.organization_id IS NOT NULL OR r.scope_key<>'public' OR r.payload_version<>1 OR
 jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT (p ?& ARRAY['from','to','rate','asOf','provider']) OR p-ARRAY['from','to','rate','asOf','provider']<>'{}'::jsonb OR
 jsonb_typeof(p->'from') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'to') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'rate') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'asOf') IS DISTINCT FROM 'string' OR p->>'provider' IS DISTINCT FROM 'ECB' OR p->>'from' !~ '^[A-Z]{3}$' OR p->>'to' IS DISTINCT FROM currency OR p->>'from'=p->>'to' OR
 p->>'rate' !~ '^[0-9]+([.][0-9]{1,12})?$' OR (p->>'rate')::numeric<=0 OR
 p->>'asOf' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (p->>'asOf')::date::text<>p->>'asOf' OR (p->>'asOf')::date>(at_time AT TIME ZONE 'UTC')::date OR r.created_at>at_time OR
 r.logical_key IS DISTINCT FROM 'fx:'||(p->>'from')||':'||(p->>'to') OR
 r.content_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p),'UTF8')),'hex') THEN
  RAISE EXCEPTION 'exact public fixed FX payload scope and hash required' USING ERRCODE='23514';
 END IF;
 RETURN p;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_fixed_fx(boundary_id uuid, org_id uuid, mode text, line jsonb, at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE b tca_boundary_revisions%ROWTYPE; p jsonb; fx jsonb:=line->'fx'; amount jsonb;
BEGIN
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 IF b.id IS NULL THEN RAISE EXCEPTION 'fixed FX boundary required' USING ERRCODE='23514'; END IF;
 amount:=CASE WHEN line->'originalAmount'->>'status'='calculated' THEN line->'originalAmount'->'value' ELSE line->'originalAmount'->'knownPartial' END;
 IF fx='null'::jsonb THEN
  IF amount IS NOT NULL AND amount<>'null'::jsonb AND amount->>'currency' IS DISTINCT FROM b.reporting_currency THEN RAISE EXCEPTION 'fixed FX required for original currency' USING ERRCODE='23514'; END IF;
  RETURN;
 END IF;
 IF b.fx_policy_revision_id IS NULL OR jsonb_typeof(fx) IS DISTINCT FROM 'object' OR NOT (fx ?& ARRAY['revisionId','fromCurrency','toCurrency','rate']) OR fx-ARRAY['revisionId','fromCurrency','toCurrency','rate']<>'{}'::jsonb OR (fx->>'revisionId')::uuid IS DISTINCT FROM b.fx_policy_revision_id THEN RAISE EXCEPTION 'fixed FX must match boundary policy' USING ERRCODE='23514'; END IF;
 p:=validate_tca_fixed_fx_reference(b.fx_policy_revision_id,org_id,b.reporting_currency,LEAST(at_time,b.created_at));
 IF fx->>'fromCurrency' IS DISTINCT FROM p->>'from' OR fx->>'toCurrency' IS DISTINCT FROM p->>'to' OR fx->>'rate' IS DISTINCT FROM p->>'rate' OR
 (amount IS NOT NULL AND amount<>'null'::jsonb AND amount->>'currency' IS DISTINCT FROM p->>'from') THEN RAISE EXCEPTION 'fixed FX original currency and server rate required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_revision_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_keys text[]; previous_no integer; previous_time timestamptz; parent_table text; owner tca_ledgers%ROWTYPE; p jsonb:=NEW.payload; amount jsonb; fixed_line jsonb;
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
  IF NEW.fx_policy_revision_id IS NOT NULL THEN PERFORM validate_tca_fixed_fx_reference(NEW.fx_policy_revision_id,NEW.organization_id,NEW.reporting_currency,NEW.created_at); END IF;
  IF p->>'taxonomyVersion'<>'tca-taxonomy/1' OR jsonb_typeof(p->'categoryScope')<>'array' OR jsonb_typeof(p->'expectedInputs')<>'array' THEN RAISE EXCEPTION 'typed TCA taxonomy and expected inputs required' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN
  amount:=CASE WHEN NEW.amount_state='calculated' THEN p->'originalAmount'->'value' ELSE p->'originalAmount'->'knownPartial' END;
  IF (NEW.boundary_revision_id,NEW.economic_event_id,NEW.source_line_key,NEW.category_id,NEW.inclusion,NEW.included_in_line_id,NEW.amount_state,NEW.original_amount,NEW.original_currency)
  IS DISTINCT FROM ((p->>'boundaryRevisionId')::uuid,(p->>'economicEventId')::uuid,p->>'sourceLineKey',p->>'categoryId',p->>'inclusion',(p->>'includedInLineId')::uuid,p->'originalAmount'->>'status',amount->>'amount',amount->>'currency') THEN RAISE EXCEPTION 'typed TCA cost amount and identifiers required' USING ERRCODE='23514'; END IF;
  IF p->>'origin' NOT IN ('manual_assumption','public_rate_estimate','organization_record') OR p->'scope'->>'kind' NOT IN ('unallocated','direct_workload') THEN RAISE EXCEPTION 'unsupported FX, engine or resource reference' USING ERRCODE='23514'; END IF;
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
