ALTER TABLE tca_cost_line_revisions DROP CONSTRAINT ck_tca_line_version;
--> statement-breakpoint
ALTER TABLE tca_cost_line_revisions ADD CONSTRAINT ck_tca_line_version CHECK(schema_version in (1,2,3,4) and revision_no>=1 and (revision_no=1)=(parent_revision_id is null) and id<>entity_id);
--> statement-breakpoint
-- Decimal의 정수 quotient/remainder 규칙을 곱셈·나눗셈 각 단계에 적용합니다.
CREATE FUNCTION tca_model_decimal12(a numeric,b numeric,is_division boolean) RETURNS numeric LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE n numeric; d numeric; whole numeric; remainder numeric;
BEGIN
 IF mod(a*1000000000000,1)<>0 OR mod(b*1000000000000,1)<>0 THEN RAISE EXCEPTION 'decimal12 inputs required' USING ERRCODE='23514'; END IF;
 IF is_division THEN n:=a*1000000000000; d:=b; ELSE n:=a*b*1000000000000; d:=1; END IF;
 IF d=0 THEN RAISE EXCEPTION 'nonzero decimal divisor required' USING ERRCODE='23514'; END IF;
 whole:=div(abs(n),abs(d)); remainder:=mod(abs(n),abs(d));
 IF remainder*2>abs(d) OR (remainder*2=abs(d) AND mod(whole,2)=1) THEN whole:=whole+1; END IF;
 RETURN CASE WHEN sign(n)*sign(d)<0 THEN -whole ELSE whole END/1000000000000;
END $$;
--> statement-breakpoint
CREATE FUNCTION tca_model_money(amount numeric,currency text) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT jsonb_build_object('amount',tca_service_decimal_text(amount),'currency',currency)
$$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_decision_model_source(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s jsonb:=line->'sourceDecisionModel'; keys text[]; fixed_class jsonb; m enterprise_analysis_models%ROWTYPE;
 e enterprise_decision_evaluations%ROWTYPE; c enterprise_decision_case_revisions%ROWTYPE; alt enterprise_decision_alternative_revisions%ROWTYPE;
 boundary tca_boundary_revisions%ROWTYPE; doc jsonb; model jsonb; policy jsonb; selection jsonb; manifest jsonb;
 segment jsonb; alternative jsonb; operating jsonb; assumptions jsonb; cash jsonb; flow jsonb; pin jsonb;
 base numeric; demand numeric; multiplier numeric; retry numeric:=1; attempt_fraction numeric:=1; attempts integer; fraction numeric;
 calls numeric; accepted numeric; minutes numeric; input_amount numeric; output_amount numeric; personnel_amount numeric; fixed_amount numeric:=0; direct numeric; total_amount numeric;
 amounts jsonb; total jsonb; oracle jsonb; unclassified jsonb:='null'; missing jsonb:='[]'; expected_source jsonb; hash_input jsonb; projection_hash text; event_hash text; event_uuid text;
 category text; component text; expected_amount numeric; currency text; row_kind text; expected_provenance jsonb; expected_assumptions jsonb;
BEGIN
 keys:=ARRAY['format','version','model','sourceEvaluation','case','alternativeRevisionId','projectionPolicyVersion','analysisEngineArtifactHash','projectionHash','rowKind','baseDemand','costScope','recognitionBasis','purpose','fixedCostClassification'];
 IF line->>'schemaVersion' IS DISTINCT FROM '4' OR jsonb_typeof(s) IS DISTINCT FROM 'object' OR NOT(s ?& keys) OR s-keys<>'{}'::jsonb OR
 s->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-model-cost-source' OR s->'version' IS DISTINCT FROM '1'::jsonb OR
 s->>'projectionPolicyVersion' IS DISTINCT FROM 'decision-model-costs/1' OR s->>'costScope' IS DISTINCT FROM 'direct_only' OR
 s->>'recognitionBasis' IS DISTINCT FROM 'period_cost' OR s->>'purpose' IS DISTINCT FROM 'conditional_operating_estimate' OR
 coalesce(s->>'projectionHash','') !~ '^[a-f0-9]{64}$' OR
 s->>'analysisEngineArtifactHash' IS DISTINCT FROM '2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd' OR
 jsonb_typeof(s->'model') IS DISTINCT FROM 'object' OR NOT((s->'model') ?& ARRAY['id','hash','sourceManifestHash']) OR (s->'model')-ARRAY['id','hash','sourceManifestHash']<>'{}'::jsonb OR
 jsonb_typeof(s->'sourceEvaluation') IS DISTINCT FROM 'object' OR NOT((s->'sourceEvaluation') ?& ARRAY['id','fingerprint']) OR (s->'sourceEvaluation')-ARRAY['id','fingerprint']<>'{}'::jsonb OR
 jsonb_typeof(s->'case') IS DISTINCT FROM 'object' OR NOT((s->'case') ?& ARRAY['id','revisionId']) OR (s->'case')-ARRAY['id','revisionId']<>'{}'::jsonb OR
 jsonb_typeof(s->'baseDemand') IS DISTINCT FROM 'object' OR NOT((s->'baseDemand') ?& ARRAY['value','multiplier','total','unit','populationId']) OR (s->'baseDemand')-ARRAY['value','multiplier','total','unit','populationId']<>'{}'::jsonb OR
 jsonb_typeof(s->'rowKind') IS DISTINCT FROM 'string' OR s->>'rowKind' NOT IN ('input_tokens','output_tokens','personnel','fixed_cost') OR line ? 'sourceDecisionFact' OR line ? 'unitCharge' OR line ? 'sourceProjection'
 THEN RAISE EXCEPTION 'strict supported model cost source required' USING ERRCODE='23514'; END IF;
 SELECT * INTO boundary FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 SELECT * INTO m FROM enterprise_analysis_models WHERE id=(s->'model'->>'id')::uuid AND organization_id=org_id AND data_mode=mode;
 IF boundary.id IS NULL OR boundary.target_type<>'service' OR boundary.recognition_basis<>'period_cost' OR m.id IS NULL OR m.created_at>at_time OR
 m.payload_hash IS DISTINCT FROM s->'model'->>'hash' OR m.source_manifest_hash IS DISTINCT FROM s->'model'->>'sourceManifestHash'
 THEN RAISE EXCEPTION 'exact scoped fixed model and period boundary required' USING ERRCODE='23514'; END IF;
 doc:=m.document; model:=doc->'model'; policy:=doc->'policy'; selection:=doc->'selection';
 SELECT * INTO e FROM enterprise_decision_evaluations WHERE id=m.evaluation_run_id AND organization_id=org_id AND data_mode=mode AND case_revision_id=m.case_revision_id;
 SELECT * INTO c FROM enterprise_decision_case_revisions WHERE id=m.case_revision_id AND organization_id=org_id AND data_mode=mode;
 SELECT * INTO alt FROM enterprise_decision_alternative_revisions WHERE id=(s->>'alternativeRevisionId')::uuid AND organization_id=org_id AND data_mode=mode AND case_revision_id=m.case_revision_id;
 manifest:=e.payload->'result'->'inputManifest';
 IF e.id IS NULL OR c.id IS NULL OR alt.id IS NULL OR e.format<>'ai-cost-dashboard/decision-workflow-evaluation' OR
 e.created_at>at_time OR c.created_at>at_time OR alt.created_at>at_time OR
 s->'sourceEvaluation' IS DISTINCT FROM jsonb_build_object('id',e.id::text,'fingerprint',e.fingerprint) OR
 s->'case' IS DISTINCT FROM jsonb_build_object('id',c.case_id::text,'revisionId',c.id::text) OR
 selection->>'evaluationRunId' IS DISTINCT FROM e.id::text OR selection->>'caseId' IS DISTINCT FROM c.case_id::text OR selection->>'caseRevisionId' IS DISTINCT FROM c.id::text OR doc->>'evaluationFingerprint' IS DISTINCT FROM e.fingerprint OR
 e.payload->>'fingerprint' IS DISTINCT FROM e.fingerprint OR e.payload->>'inputManifestHash' IS DISTINCT FROM e.input_manifest_hash OR e.payload->>'resultHash' IS DISTINCT FROM e.result_hash OR
 manifest->'caseInput'->>'caseRevisionId' IS DISTINCT FROM c.id::text OR manifest->'caseInput'->>'casePayloadHash' IS DISTINCT FROM c.payload_hash OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(manifest->'caseInput'->'alternativeRevisions') ref WHERE ref->>'id'=alt.id::text AND ref->>'payloadHash'=alt.payload_hash) OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(selection->'alternatives') ref WHERE ref->>'alternativeRevisionId'=alt.id::text) OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(doc->'sourcePins') ref WHERE ref->>'kind'='alternative' AND ref->>'id'=alt.id::text AND ref->>'hash'=alt.payload_hash) OR
 c.payload->>'costBasis' IS DISTINCT FROM 'period_cost' OR c.payload->>'currency' IS DISTINCT FROM boundary.reporting_currency OR
 c.payload->'period' IS DISTINCT FROM policy->'period' OR line->'servicePeriod' IS DISTINCT FROM policy->'period' OR
 (boundary.period_start,boundary.period_end,boundary.time_zone) IS DISTINCT FROM ((policy->'period'->>'start')::timestamptz,(policy->'period'->>'end')::timestamptz,policy->'period'->>'timeZone') OR
 alt.payload->'period' IS DISTINCT FROM policy->'period' OR alt.payload->>'currency' IS DISTINCT FROM boundary.reporting_currency OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.payload->'targets') t WHERE t->>'type'='service' AND t->>'serviceId'=boundary.service_id::text AND t->>'serviceRevisionId'=boundary.service_revision_id::text) OR
 model->>'organizationId' IS DISTINCT FROM org_id::text OR model->>'dataMode' IS DISTINCT FROM mode OR policy->>'organizationId' IS DISTINCT FROM org_id::text OR policy->>'dataMode' IS DISTINCT FROM mode OR
 model->'template'->>'sourceCurrency' IS DISTINCT FROM boundary.reporting_currency OR model->'template'->>'reportCurrency' IS DISTINCT FROM boundary.reporting_currency OR
 model->'template'->>'exchangeRate' IS DISTINCT FROM '1' OR policy->>'currency' IS DISTINCT FROM boundary.reporting_currency OR policy->>'costScope' IS DISTINCT FROM 'direct_only' OR
 model->'template'->'demand'->'period' IS DISTINCT FROM policy->'period' OR doc->>'modelPolicy' IS DISTINCT FROM 'decision-analysis-model/1' OR selection->>'temporalPolicy' IS DISTINCT FROM 'snapshot_reference'
 THEN RAISE EXCEPTION 'fixed original workflow case alternative and comparison scope required' USING ERRCODE='23514'; END IF;
 currency:=boundary.reporting_currency;
 SELECT (p->'values'->>'base')::numeric INTO base FROM jsonb_array_elements(policy->'parameters') p WHERE p->>'id'='demand' AND p->>'unit'=model->>'axisUnit';
 multiplier:=(model->>'demandMultiplier')::numeric;
 IF base IS NULL OR base<0 OR multiplier<=0 THEN RAISE EXCEPTION 'fixed base demand required' USING ERRCODE='23514'; END IF;
 demand:=tca_model_decimal12(base,multiplier,false);
 IF s->'baseDemand' IS DISTINCT FROM jsonb_build_object('value',tca_service_decimal_text(base),'multiplier',model->>'demandMultiplier','total',tca_service_decimal_text(demand),'unit',model->'template'->'demand'->>'unit','populationId',model->'template'->'demand'->>'populationId') OR model->'template'->'demand'->>'unit' NOT IN ('item','request')
 THEN RAISE EXCEPTION 'exact fixed model base demand required' USING ERRCODE='23514'; END IF;
 SELECT value INTO segment FROM jsonb_array_elements(model->'segments') seg WHERE
 (base>(seg->>'min')::numeric OR (base=(seg->>'min')::numeric AND (seg->>'includeMin')::boolean)) AND
 (base<(seg->>'max')::numeric OR (base=(seg->>'max')::numeric AND (seg->>'includeMax')::boolean));
 SELECT value INTO alternative FROM jsonb_array_elements(segment->'alternatives') ref WHERE ref->>'id'=alt.id::text;
 operating:=alternative->'operating'; cash:=alternative->'fixedCash'; assumptions:=operating->'assumptions';
 -- 현 서버 모델은 자원 용량 미적용 대안만 조립합니다. 원천 없는 GPU나 별도 자원 모델은 승격하지 않습니다.
 IF segment IS NULL OR alternative IS NULL OR operating IS NULL OR operating='null'::jsonb OR cash IS NULL OR cash='null'::jsonb OR
 alternative->>'capacity' IS DISTINCT FROM 'not_applicable' OR operating->>'id' IS DISTINCT FROM alt.id::text OR
 (SELECT jsonb_agg(ref->'id' ORDER BY ord) FROM jsonb_array_elements(segment->'alternatives') WITH ORDINALITY refs(ref,ord)) IS DISTINCT FROM policy->'alternativeIds' OR
 assumptions->'scope' IS DISTINCT FROM jsonb_build_object('organizationId',org_id::text,'dataMode',mode) OR
 assumptions->'demand'->'period' IS DISTINCT FROM policy->'period' OR assumptions->'demand'->>'unit' IS DISTINCT FROM model->'template'->'demand'->>'unit' OR assumptions->'demand'->>'populationId' IS DISTINCT FROM model->'template'->'demand'->>'populationId' OR
 operating->'additionalCost' IS DISTINCT FROM tca_model_money(0,currency) OR cash->'reviewPeriod' IS DISTINCT FROM policy->'period' OR cash->>'currency' IS DISTINCT FROM currency OR cash->>'cashBasis' IS DISTINCT FROM 'nominal'
 THEN RAISE EXCEPTION 'supported fixed operating and nominal planned cash model required' USING ERRCODE='23514'; END IF;
 FOR pin IN SELECT value FROM jsonb_array_elements(jsonb_build_array(operating->'inputPricePerMillion',operating->'outputPricePerMillion',operating->'humanPricePerMinute')) LOOP
  IF pin->>'currency' IS DISTINCT FROM currency OR jsonb_typeof(pin->'amount') IS DISTINCT FROM 'string' OR coalesce(pin->>'amount','') !~ '^[0-9]+([.][0-9]{1,12})?$' OR length(pin->>'amount')>40 THEN RAISE EXCEPTION 'same reporting currency nonnegative prices required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR flow IN SELECT value FROM jsonb_array_elements(cash->'flows') LOOP
  IF jsonb_typeof(flow->'amount'->'amount') IS DISTINCT FROM 'string' OR coalesce(flow->'amount'->>'amount','') !~ '^-?[0-9]+([.][0-9]{1,12})?$' OR length(flow->'amount'->>'amount')>40 OR flow->>'currency' IS NOT NULL OR flow->'amount'->>'currency' IS DISTINCT FROM currency OR flow->>'organizationId' IS DISTINCT FROM org_id::text OR flow->>'dataMode' IS DISTINCT FROM mode THEN RAISE EXCEPTION 'same scoped fixed cash required' USING ERRCODE='23514'; END IF;
  IF (flow->>'at')::timestamptz>=boundary.period_start AND (flow->>'at')::timestamptz<boundary.period_end THEN fixed_amount:=fixed_amount-(flow->'amount'->>'amount')::numeric; END IF;
 END LOOP;
 IF fixed_amount<0 THEN RAISE EXCEPTION 'signed fixed cost unsupported' USING ERRCODE='23514'; END IF;
 fixed_class:=s->'fixedCostClassification';
 IF fixed_class IS DISTINCT FROM 'null'::jsonb THEN
  IF jsonb_typeof(fixed_class) IS DISTINCT FROM 'object' OR NOT(fixed_class ?& ARRAY['categoryId','policyVersion','reason','evidence']) OR fixed_class-ARRAY['categoryId','policyVersion','reason','evidence']<>'{}'::jsonb OR
   fixed_class->>'categoryId' NOT IN ('model_api','ai_seats','compute','facility_energy','data_search','platform','personnel','security_controls','model_development','change_management','maintenance_support') OR
   jsonb_typeof(fixed_class->'categoryId') IS DISTINCT FROM 'string' OR jsonb_typeof(fixed_class->'policyVersion') IS DISTINCT FROM 'string' OR jsonb_typeof(fixed_class->'reason') IS DISTINCT FROM 'string' OR length(coalesce(fixed_class->>'policyVersion','')) NOT BETWEEN 1 AND 200 OR length(btrim(coalesce(fixed_class->>'policyVersion',''))) = 0 OR length(coalesce(fixed_class->>'reason','')) NOT BETWEEN 1 AND 2000 OR length(btrim(coalesce(fixed_class->>'reason',''))) = 0 OR
   NOT EXISTS(SELECT 1 FROM jsonb_array_elements(cash->'flows') cf,jsonb_array_elements(cf->'evidence') ref WHERE ref=fixed_class->'evidence')
  THEN RAISE EXCEPTION 'classification must reference exact fixed model cash evidence' USING ERRCODE='23514'; END IF;
 END IF;
 FOREACH category IN ARRAY ARRAY['baselineMinutesPerItem','reviewMinutesPerItem','acceptedAdjustmentMinutesPerItem','fallbackMinutesPerItem','acceptedFraction','inputTokensPerCall','outputTokensPerCall','operationsMinutes'] LOOP
  IF jsonb_typeof(assumptions->category) IS DISTINCT FROM 'string' OR coalesce(assumptions->>category,'') !~ '^[0-9]+([.][0-9]{1,12})?$' OR length(assumptions->>category)>40 THEN RAISE EXCEPTION 'nonnegative decimal12 operating input required' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF jsonb_typeof(assumptions->'retryPolicy'->'maxAdditionalAttempts') IS DISTINCT FROM 'number' OR (assumptions->'retryPolicy'->>'maxAdditionalAttempts')::numeric IS DISTINCT FROM trunc((assumptions->'retryPolicy'->>'maxAdditionalAttempts')::numeric) OR jsonb_typeof(assumptions->'retryPolicy'->'retryFraction') IS DISTINCT FROM 'string' OR coalesce(assumptions->'retryPolicy'->>'retryFraction','') !~ '^[0-9]+([.][0-9]{1,12})?$' THEN RAISE EXCEPTION 'typed bounded retry input required' USING ERRCODE='23514'; END IF;
 attempts:=(assumptions->'retryPolicy'->>'maxAdditionalAttempts')::integer; fraction:=(assumptions->'retryPolicy'->>'retryFraction')::numeric;
 IF attempts IS NULL OR attempts NOT BETWEEN 0 AND 100 OR fraction IS NULL OR fraction NOT BETWEEN 0 AND 1 OR (assumptions->>'acceptedFraction')::numeric NOT BETWEEN 0 AND 1 THEN RAISE EXCEPTION 'bounded operating fractions required' USING ERRCODE='23514'; END IF;
 FOR i IN 1..attempts LOOP attempt_fraction:=tca_model_decimal12(attempt_fraction,fraction,false); retry:=retry+attempt_fraction; END LOOP;
 calls:=tca_model_decimal12(demand,retry,false);
 accepted:=tca_model_decimal12(demand,(assumptions->>'acceptedFraction')::numeric,false);
 minutes:=tca_model_decimal12(demand,(assumptions->>'reviewMinutesPerItem')::numeric,false)+tca_model_decimal12(accepted,(assumptions->>'acceptedAdjustmentMinutesPerItem')::numeric,false)+tca_model_decimal12(demand-accepted,(assumptions->>'fallbackMinutesPerItem')::numeric,false)+(assumptions->>'operationsMinutes')::numeric;
 input_amount:=tca_model_decimal12((operating->'inputPricePerMillion'->>'amount')::numeric,tca_model_decimal12(tca_model_decimal12(calls,(assumptions->>'inputTokensPerCall')::numeric,false),1000000,true),false);
 output_amount:=tca_model_decimal12((operating->'outputPricePerMillion'->>'amount')::numeric,tca_model_decimal12(tca_model_decimal12(calls,(assumptions->>'outputTokensPerCall')::numeric,false),1000000,true),false);
 personnel_amount:=tca_model_decimal12((operating->'humanPricePerMinute'->>'amount')::numeric,minutes,false);
 direct:=input_amount+output_amount+personnel_amount; total_amount:=direct+fixed_amount;
 oracle:=jsonb_build_object('status','calculated','value',tca_model_money(total_amount,currency)); total:=oracle;
 amounts:=jsonb_build_array(jsonb_build_object('kind','input_tokens','categoryId','model_api','amount',tca_model_money(input_amount,currency)),jsonb_build_object('kind','output_tokens','categoryId','model_api','amount',tca_model_money(output_amount,currency)),jsonb_build_object('kind','personnel','categoryId','personnel','amount',tca_model_money(personnel_amount,currency)));
 IF fixed_amount<>0 THEN
  IF fixed_class='null'::jsonb THEN unclassified:=tca_model_money(fixed_amount,currency); missing:='["fixedCostClassification"]'; total:=jsonb_build_object('status','unknown','reasonCode','FIXED_COST_CLASSIFICATION_UNCONFIRMED','missingFields',missing,'knownPartial',tca_model_money(direct,currency));
  ELSE amounts:=amounts||jsonb_build_array(jsonb_build_object('kind','fixed_cost','categoryId',fixed_class->>'categoryId','amount',tca_model_money(fixed_amount,currency))); END IF;
 END IF;
 expected_source:=s-ARRAY['format','version','projectionHash','rowKind'];
 hash_input:=expected_source||jsonb_build_object('period',policy->'period','currency',currency,'amounts',amounts,'total',total,'oracleTotal',oracle,'unclassifiedFixedCost',unclassified,'missingFields',missing);
 projection_hash:=encode(sha256(convert_to(catalog_canonical_json(hash_input),'UTF8')),'hex');
 row_kind:=s->>'rowKind';
 event_hash:=encode(sha256(convert_to(m.source_manifest_hash||':decision-model:event:'||alt.id::text||':'||row_kind,'UTF8')),'hex');
 event_uuid:=substr(event_hash,1,8)||'-'||substr(event_hash,9,4)||'-5'||substr(event_hash,14,3)||'-a'||substr(event_hash,18,3)||'-'||substr(event_hash,21,12);
 SELECT ref->>'categoryId',(ref->'amount'->>'amount')::numeric INTO category,expected_amount FROM jsonb_array_elements(amounts) ref WHERE ref->>'kind'=row_kind;
 component:=CASE category WHEN 'model_api' THEN 'compute' WHEN 'ai_seats' THEN 'software' WHEN 'compute' THEN 'compute' WHEN 'facility_energy' THEN 'facility' WHEN 'data_search' THEN 'compute' WHEN 'platform' THEN 'software' WHEN 'personnel' THEN 'personnel' WHEN 'security_controls' THEN 'software' WHEN 'model_development' THEN 'compute' WHEN 'change_management' THEN 'personnel' WHEN 'maintenance_support' THEN 'maintenance' END;
 expected_provenance:=jsonb_build_object('sourceKind','user_assumption','syntheticDependency',mode='demo' OR (model->>'syntheticDependency')::boolean);
 expected_assumptions:=jsonb_build_array('고정 운영 모델의 기준 수요에 따른 조건부 직접비 추정입니다. 실제 청구·회피현금·실현 절감이 아닙니다.');
 IF fixed_class<>'null'::jsonb THEN expected_assumptions:=expected_assumptions||jsonb_build_array(fixed_class->>'reason'); END IF;
 IF line->>'economicEventId' IS DISTINCT FROM event_uuid OR category IS NULL OR expected_amount IS NULL OR s->>'projectionHash' IS DISTINCT FROM projection_hash OR
 line->>'sourceLineKey' IS DISTINCT FROM 'decision-model:'||projection_hash||':'||row_kind OR line->>'categoryId' IS DISTINCT FROM category OR line->>'legacyComponent' IS DISTINCT FROM component OR
 line->'originalAmount' IS DISTINCT FROM jsonb_build_object('status','calculated','value',tca_model_money(expected_amount,currency)) OR
 line->>'origin' IS DISTINCT FROM 'engine_projection' OR line->'provenance' IS DISTINCT FROM expected_provenance OR line->>'evidenceLevel' IS DISTINCT FROM 'assumed' OR line->>'chargeType' IS DISTINCT FROM 'charge' OR
 line->'tags' IS DISTINCT FROM jsonb_build_array('decision-model-cost/1','direct_only',row_kind) OR line->'assumptions' IS DISTINCT FROM expected_assumptions OR
 line->'fx' IS DISTINCT FROM 'null'::jsonb OR line->'quantity' IS DISTINCT FROM 'null'::jsonb OR line->'rate' IS DISTINCT FROM 'null'::jsonb OR line->'rateUnitQuantity' IS DISTINCT FROM 'null'::jsonb OR
 line->'cashDate' IS DISTINCT FROM 'null'::jsonb OR line->>'recognitionPolicy' IS DISTINCT FROM 'as_reported' OR line->>'recurrence' IS DISTINCT FROM (CASE WHEN row_kind='fixed_cost' THEN 'one_time' ELSE 'metered' END) OR
 line->>'inclusion' IS DISTINCT FROM 'separate' OR line->'includedInLineId' IS DISTINCT FROM 'null'::jsonb OR line->'scope' IS DISTINCT FROM '{"kind":"unallocated"}'::jsonb OR line->'taxRecoverable' IS DISTINCT FROM 'null'::jsonb OR line->'evidence' IS DISTINCT FROM '[]'::jsonb
 THEN RAISE EXCEPTION 'exact model projection amount source and classification required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
-- v1/v2/v3/legacy의 기존 검사 본문은 보존하고 v4만 새 경로에서 확인합니다.
ALTER FUNCTION validate_tca_fixed_evidence(uuid,uuid,text,jsonb,timestamptz) RENAME TO validate_tca_fixed_evidence_before_model;
--> statement-breakpoint
CREATE FUNCTION validate_tca_fixed_evidence(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF line ? 'sourceDecisionModel' OR line->>'schemaVersion'='4' THEN PERFORM validate_tca_decision_model_source(boundary_id,org_id,mode,line,at_time); RETURN; END IF;
 PERFORM validate_tca_fixed_evidence_before_model(boundary_id,org_id,mode,line,at_time);
END $$;
--> statement-breakpoint
ALTER FUNCTION validate_tca_unit_charge(uuid,uuid,text,jsonb) RENAME TO validate_tca_unit_charge_before_model;
--> statement-breakpoint
CREATE FUNCTION validate_tca_unit_charge(boundary_id uuid,org_id uuid,mode text,line jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF line->>'schemaVersion'='4' THEN IF line ? 'unitCharge' THEN RAISE EXCEPTION 'model cost cannot carry unit charge' USING ERRCODE='23514'; END IF; RETURN; END IF;
 PERFORM validate_tca_unit_charge_before_model(boundary_id,org_id,mode,line);
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_revision_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_keys text[]; previous_no integer; previous_time timestamptz; parent_table text; owner tca_ledgers%ROWTYPE; p jsonb:=NEW.payload; amount jsonb; fixed_line jsonb;
BEGIN
 expected_keys:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','organizationId','dataMode'];
 IF TG_TABLE_NAME='tca_boundary_revisions' THEN expected_keys:=expected_keys||ARRAY['target','period','reportingCurrency','recognitionBasis','taxonomyVersion','taxPolicy','fxPolicyRevisionId','allocationPolicyRevisionId','categoryScope','expectedInputs'];
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN IF NEW.schema_version=4 THEN expected_keys:=expected_keys||ARRAY['sourceDecisionModel']; END IF; IF NEW.schema_version=3 THEN expected_keys:=expected_keys||ARRAY['sourceDecisionFact']; END IF; IF NEW.schema_version=2 THEN expected_keys:=expected_keys||ARRAY['unitCharge']; END IF; IF p ? 'sourceProjection' THEN expected_keys:=expected_keys||ARRAY['sourceProjection']; END IF; expected_keys:=expected_keys||ARRAY['boundaryRevisionId','economicEventId','sourceLineKey','categoryId','legacyComponent','tags','origin','provenance','evidenceLevel','chargeType','originalAmount','fx','quantity','rate','rateUnitQuantity','servicePeriod','cashDate','recognitionPolicy','recurrence','inclusion','includedInLineId','scope','ownerRole','taxRecoverable','evidence','assumptions'];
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
