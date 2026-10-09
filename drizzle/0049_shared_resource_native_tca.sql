ALTER TABLE "tca_boundary_revisions" DROP CONSTRAINT "ck_tca_boundary_policy";--> statement-breakpoint
ALTER TABLE "tca_boundary_revisions" ADD CONSTRAINT "fk_tca_boundary_allocation" FOREIGN KEY ("organization_id","data_mode","allocation_policy_revision_id") REFERENCES "public"."enterprise_resource_allocation_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_boundary_revisions" ADD CONSTRAINT "ck_tca_boundary_policy" CHECK ("tca_boundary_revisions"."recognition_basis" in ('nominal_cash','period_cost') and "tca_boundary_revisions"."tax_policy" in ('exclude','include_nonrecoverable','reported'));--> statement-breakpoint
CREATE FUNCTION validate_tca_shared_boundary(p jsonb, organization uuid, mode text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE a enterprise_resource_allocation_revisions%ROWTYPE; pool enterprise_resource_pool_revisions%ROWTYPE; source jsonb; recipient record; category text;
BEGIN
 IF p->>'allocationPolicyRevisionId' IS NULL THEN RETURN; END IF;
 SELECT * INTO a FROM enterprise_resource_allocation_revisions WHERE organization_id=organization AND data_mode=mode AND id=(p->>'allocationPolicyRevisionId')::uuid;
 SELECT * INTO pool FROM enterprise_resource_pool_revisions WHERE organization_id=organization AND data_mode=mode AND id=a.pool_revision_id;
 SELECT value INTO source FROM jsonb_array_elements(pool.payload->'costLines') WHERE value->>'id'=a.source_cost_line_id::text;
 category:=CASE pool.payload->>'kind' WHEN 'gpu' THEN 'compute' WHEN 'api_commitment' THEN 'model_api' WHEN 'software' THEN 'platform' WHEN 'support' THEN 'maintenance_support' END;
 IF a.id IS NULL OR pool.id IS NULL OR source IS NULL OR category IS NULL OR
  p->'target'->>'type' IS DISTINCT FROM 'service' OR
  (p->'period'->>'start')::timestamptz IS DISTINCT FROM pool.period_start OR (p->'period'->>'end')::timestamptz IS DISTINCT FROM pool.period_end OR p->'period'->>'timeZone' IS DISTINCT FROM pool.time_zone OR
  p->>'reportingCurrency' IS DISTINCT FROM pool.currency OR
  (p->>'recognitionBasis'='period_cost' AND source->>'recognitionBasis' IS DISTINCT FROM 'period_cost') OR
  (p->>'recognitionBasis'='nominal_cash' AND source->>'recognitionBasis' IS DISTINCT FROM 'cash') OR
  source->>'inclusion' IS DISTINCT FROM 'included' OR source->'includedInEconomicEventId' IS DISTINCT FROM 'null'::jsonb OR source->'cost'->>'status'='not_applicable' OR
  a.created_at>(p->>'createdAt')::timestamptz OR pool.created_at>(p->>'createdAt')::timestamptz OR
  NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'categoryScope') c WHERE c->>'categoryId'=category AND c->>'status'='included') OR
  NOT EXISTS(SELECT 1 FROM enterprise_resource_allocation_recipients r WHERE r.organization_id=organization AND r.data_mode=mode AND r.allocation_revision_id=a.id AND r.service_id=(p->'target'->>'serviceId')::uuid AND r.service_revision_id=(p->'target'->>'serviceRevisionId')::uuid)
 THEN RAISE EXCEPTION 'fixed shared allocation boundary scope/period/currency/perspective mismatch' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(pool.payload->'costLines') c WHERE c->>'id'=source->>'id' OR (c->>'inclusion'='included' AND c->>'recognitionBasis'=source->>'recognitionBasis' AND c->>'economicEventId'=source->>'economicEventId'))<>1
 THEN RAISE EXCEPTION 'one original shared economic event required' USING ERRCODE='23514'; END IF;
 FOR recipient IN SELECT r.*,s.created_at,s.payload FROM enterprise_resource_allocation_recipients r JOIN business_service_revisions s ON s.organization_id=r.organization_id AND s.data_mode=r.data_mode AND s.service_id=r.service_id AND s.id=r.service_revision_id WHERE r.organization_id=organization AND r.data_mode=mode AND r.allocation_revision_id=a.id LOOP
  IF recipient.created_at>(p->>'createdAt')::timestamptz OR (recipient.payload->'effectivePeriod'->>'start')::timestamptz>pool.period_start OR (recipient.payload->'effectivePeriod'->>'end')::timestamptz<pool.period_end OR recipient.payload->'effectivePeriod'->>'timeZone' IS DISTINCT FROM pool.time_zone
  THEN RAISE EXCEPTION 'all fixed recipient services must cover shared period' USING ERRCODE='23514'; END IF;
 END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_shared_line(boundary_id uuid, organization uuid, mode text, p jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE b tca_boundary_revisions%ROWTYPE; a enterprise_resource_allocation_revisions%ROWTYPE; pool enterprise_resource_pool_revisions%ROWTYPE; source jsonb; r enterprise_resource_allocation_recipients%ROWTYPE; expected_cost jsonb; expected_tag text; chain_tag text; service_refs jsonb; category text; component text; owner_role text; kind text; expected_charge text;
BEGIN
 IF p->'scope'->>'kind' IS DISTINCT FROM 'shared_pool' THEN
  IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(p->'tags') t WHERE t LIKE 'shared-resource-allocation/%' OR t LIKE 'shared-resource-chain/%') THEN RAISE EXCEPTION 'shared tags require fixed shared scope' USING ERRCODE='23514'; END IF;
  RETURN;
 END IF;
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=organization AND data_mode=mode;
 IF b.id IS NULL THEN RAISE EXCEPTION 'shared fixed boundary required' USING ERRCODE='23514'; END IF;
 PERFORM validate_tca_shared_boundary(b.payload,organization,mode);
 SELECT * INTO a FROM enterprise_resource_allocation_revisions WHERE id=b.allocation_policy_revision_id AND organization_id=organization AND data_mode=mode;
 SELECT * INTO pool FROM enterprise_resource_pool_revisions WHERE id=a.pool_revision_id AND organization_id=organization AND data_mode=mode;
 SELECT value INTO source FROM jsonb_array_elements(pool.payload->'costLines') WHERE value->>'id'=a.source_cost_line_id::text;
 SELECT * INTO r FROM enterprise_resource_allocation_recipients WHERE organization_id=organization AND data_mode=mode AND allocation_revision_id=a.id AND service_revision_id=b.service_revision_id AND service_id=b.service_id;
 kind:=pool.payload->>'kind'; category:=CASE kind WHEN 'gpu' THEN 'compute' WHEN 'api_commitment' THEN 'model_api' WHEN 'software' THEN 'platform' WHEN 'support' THEN 'maintenance_support' END;
 component:=CASE kind WHEN 'gpu' THEN 'compute' WHEN 'api_commitment' THEN 'compute' WHEN 'software' THEN 'software' WHEN 'support' THEN 'maintenance' END;
 SELECT c->>'ownerRole' INTO owner_role FROM jsonb_array_elements(b.payload->'categoryScope') c WHERE c->>'categoryId'=category;
 expected_cost:=source->'cost';
 IF expected_cost->>'status'='calculated' THEN expected_cost:=jsonb_build_object('status','calculated','value',jsonb_build_object('amount',r.amount,'currency',pool.currency));
 ELSIF expected_cost ? 'knownPartial' THEN expected_cost:=jsonb_set(expected_cost,'{knownPartial}',jsonb_build_object('amount',r.amount,'currency',pool.currency)); END IF;
 expected_charge:=CASE WHEN COALESCE(source->'cost'->'value'->>'amount',source->'cost'->'knownPartial'->>'amount')::numeric<0 THEN 'credit' ELSE 'charge' END;
 expected_tag:='shared-resource-allocation/v1:'||a.id::text||':'||pool.id::text||':'||a.source_cost_line_id::text||':'||b.service_revision_id::text;
 SELECT jsonb_agg(jsonb_build_object('id',s.id,'payloadHash',s.payload_hash) ORDER BY rows.ordinality) INTO service_refs FROM jsonb_array_elements(a.payload->'recipients') WITH ORDINALITY rows(value,ordinality) JOIN business_service_revisions s ON s.organization_id=organization AND s.data_mode=mode AND s.id=(rows.value->>'serviceRevisionId')::uuid;
 chain_tag:='shared-resource-chain/v1:'||a.payload_hash||':'||pool.payload_hash||':'||encode(sha256(convert_to(catalog_canonical_json(service_refs),'UTF8')),'hex');
 IF a.id IS NULL OR pool.id IS NULL OR r.service_id IS NULL OR p->'scope' IS DISTINCT FROM jsonb_build_object('kind','shared_pool','resourceId',pool.entity_id,'resourceRevisionId',pool.id) OR
  p->'tags' IS DISTINCT FROM jsonb_build_array(expected_tag,chain_tag) OR p->>'sourceLineKey' IS DISTINCT FROM 'shared:'||a.id::text||':'||b.service_revision_id::text OR
  p->>'economicEventId' IS DISTINCT FROM source->>'economicEventId' OR p->'servicePeriod' IS DISTINCT FROM source->'period' OR p->'originalAmount' IS DISTINCT FROM expected_cost OR
  p->>'categoryId' IS DISTINCT FROM category OR p->>'legacyComponent' IS DISTINCT FROM component OR p->>'ownerRole' IS DISTINCT FROM owner_role OR p->>'chargeType' IS DISTINCT FROM expected_charge OR
  p->>'origin' IS DISTINCT FROM 'manual_assumption' OR p->'provenance' IS DISTINCT FROM source->'provenance' OR p->>'evidenceLevel' IS DISTINCT FROM 'assumed' OR
  source->'provenance'->>'sourceKind' NOT IN ('synthetic_fixture','user_assumption') OR (mode='demo' AND source->'provenance'->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb) OR
  p->>'schemaVersion' IS DISTINCT FROM '1' OR p ? 'sourceProjection' OR p ? 'unitCharge' OR
  p->'fx' IS DISTINCT FROM 'null'::jsonb OR p->'quantity' IS DISTINCT FROM 'null'::jsonb OR p->'rate' IS DISTINCT FROM 'null'::jsonb OR p->'rateUnitQuantity' IS DISTINCT FROM 'null'::jsonb OR p->'cashDate' IS DISTINCT FROM 'null'::jsonb OR
  p->>'recognitionPolicy' IS DISTINCT FROM 'as_reported' OR p->>'recurrence' IS DISTINCT FROM 'recurring' OR p->>'inclusion' IS DISTINCT FROM 'separate' OR p->'includedInLineId' IS DISTINCT FROM 'null'::jsonb OR p->'taxRecoverable' IS DISTINCT FROM 'null'::jsonb OR p->'evidence' IS DISTINCT FROM '[]'::jsonb OR
  p->'assumptions' IS DISTINCT FROM '["고정 공유 원천의 업무별 배부액이다. 원금과 미배분은 별도 대사로 보존하며 절감·실현 성과를 주장하지 않는다."]'::jsonb OR b.created_at>(p->>'createdAt')::timestamptz
 THEN RAISE EXCEPTION 'exact fixed shared source/allocation/amount/hash/perspective required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_revision_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_keys text[]; previous_no integer; previous_time timestamptz; parent_table text; owner tca_ledgers%ROWTYPE; p jsonb:=NEW.payload; amount jsonb; fixed_line jsonb;
BEGIN
 expected_keys:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','organizationId','dataMode'];
 IF TG_TABLE_NAME='tca_boundary_revisions' THEN expected_keys:=expected_keys||ARRAY['target','period','reportingCurrency','recognitionBasis','taxonomyVersion','taxPolicy','fxPolicyRevisionId','allocationPolicyRevisionId','categoryScope','expectedInputs'];
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN IF NEW.schema_version=2 THEN expected_keys:=expected_keys||ARRAY['unitCharge']; END IF; IF p ? 'sourceProjection' THEN expected_keys:=expected_keys||ARRAY['sourceProjection']; END IF; expected_keys:=expected_keys||ARRAY['boundaryRevisionId','economicEventId','sourceLineKey','categoryId','legacyComponent','tags','origin','provenance','evidenceLevel','chargeType','originalAmount','fx','quantity','rate','rateUnitQuantity','servicePeriod','cashDate','recognitionPolicy','recurrence','inclusion','includedInLineId','scope','ownerRole','taxRecoverable','evidence','assumptions'];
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
  PERFORM validate_tca_shared_boundary(p,NEW.organization_id,NEW.data_mode);
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN
  IF (NEW.projection_id,NEW.projection_row_key) IS DISTINCT FROM ((p->'sourceProjection'->>'projectionId')::uuid,p->'sourceProjection'->>'rowKey') OR ((p ? 'sourceProjection') AND p->>'origin'<>'engine_projection') THEN RAISE EXCEPTION 'typed source projection columns required' USING ERRCODE='23514'; END IF;
  amount:=CASE WHEN NEW.amount_state='calculated' THEN p->'originalAmount'->'value' ELSE p->'originalAmount'->'knownPartial' END;
  IF (NEW.boundary_revision_id,NEW.economic_event_id,NEW.source_line_key,NEW.category_id,NEW.inclusion,NEW.included_in_line_id,NEW.amount_state,NEW.original_amount,NEW.original_currency)
  IS DISTINCT FROM ((p->>'boundaryRevisionId')::uuid,(p->>'economicEventId')::uuid,p->>'sourceLineKey',p->>'categoryId',p->>'inclusion',(p->>'includedInLineId')::uuid,p->'originalAmount'->>'status',amount->>'amount',amount->>'currency') THEN RAISE EXCEPTION 'typed TCA cost amount and identifiers required' USING ERRCODE='23514'; END IF;
  IF p->>'origin' NOT IN ('manual_assumption','public_rate_estimate','organization_record','engine_projection') OR p->'scope'->>'kind' NOT IN ('unallocated','direct_workload','shared_pool') THEN RAISE EXCEPTION 'unsupported FX, engine or resource reference' USING ERRCODE='23514'; END IF;
  PERFORM validate_tca_fixed_fx(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p,NEW.created_at);
  PERFORM validate_tca_fixed_evidence(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p,NEW.created_at);
  IF jsonb_typeof(p->'provenance'->'syntheticDependency') IS DISTINCT FROM 'boolean' OR (p->'provenance'->>'sourceKind'='synthetic_fixture' AND p->'provenance'->'syntheticDependency'<>'true'::jsonb) THEN RAISE EXCEPTION 'synthetic dependency required' USING ERRCODE='23514'; END IF;
  IF (p->>'chargeType' IN ('charge','tax') AND NEW.original_amount::numeric<0) OR (p->>'chargeType' IN ('credit','refund') AND NEW.original_amount::numeric>0) THEN RAISE EXCEPTION 'typed charge and credit sign required' USING ERRCODE='23514'; END IF;
  PERFORM validate_tca_unit_charge(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p);
  PERFORM validate_tca_shared_line(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p);
 ELSE
  SELECT * INTO owner FROM tca_ledgers WHERE id=NEW.entity_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
  IF owner.id IS NULL OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at OR NEW.boundary_revision_id IS DISTINCT FROM (p->>'boundaryRevisionId')::uuid OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines')>10000 THEN RAISE EXCEPTION 'locked next TCA ledger revision required' USING ERRCODE='23514'; END IF;
  FOR fixed_line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
   PERFORM validate_tca_unit_charge(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line);
   PERFORM validate_tca_shared_line(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line);
   PERFORM validate_tca_fixed_fx(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line,NEW.created_at);
   PERFORM validate_tca_fixed_evidence(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line,NEW.created_at);
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
