ALTER TABLE "tca_cost_line_revisions" DROP CONSTRAINT "ck_tca_line_version";--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "ck_tca_line_version" CHECK ("tca_cost_line_revisions"."schema_version" in (1,2) and "tca_cost_line_revisions"."revision_no">=1 and ("tca_cost_line_revisions"."revision_no"=1)=("tca_cost_line_revisions"."parent_revision_id" is null) and "tca_cost_line_revisions"."id"<>"tca_cost_line_revisions"."entity_id");
--> statement-breakpoint
CREATE FUNCTION validate_tca_unit_charge(boundary_id uuid, org_id uuid, mode text, line jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE u jsonb:=line->'unitCharge'; i jsonb; c jsonb; conversion jsonb; fact jsonb; doc jsonb; ref jsonb; pin jsonb;
 b tca_boundary_revisions%ROWTYPE; e enterprise_evidence_revisions%ROWTYPE; cap enterprise_evidence_capture_revisions%ROWTYPE; app enterprise_applicability_revisions%ROWTYPE;
 evidence_scope text; fact_index integer:=0; pins jsonb:='[]'::jsonb; kind text;
 n numeric; d numeric; un numeric:=1; ud numeric:=1; fn numeric:=1; fd numeric:=1; whole numeric; remainder numeric; rounded numeric;
BEGIN
 IF (line->>'schemaVersion')::integer=1 THEN
  IF line ? 'unitCharge' THEN RAISE EXCEPTION 'v1 cannot carry unit charge' USING ERRCODE='23514'; END IF;
  RETURN;
 END IF;
 IF (line->>'schemaVersion')::integer<>2 OR u IS NULL OR jsonb_typeof(u)<>'object' OR
  NOT(u ?& ARRAY['format','version','input','calculation','conversionFacts']) OR
  u-ARRAY['format','version','input','calculation','conversionFacts']<>'{}'::jsonb OR u->>'format'<>'ai-cost-dashboard/unit-charge' OR u->'version'<>'1'::jsonb OR
  line->'quantity'<>'null'::jsonb OR line->'rate'<>'null'::jsonb OR line->'rateUnitQuantity'<>'null'::jsonb OR line->'fx'<>'null'::jsonb OR line ? 'sourceProjection'
 THEN RAISE EXCEPTION 'typed unit charge v2 required without double conversion' USING ERRCODE='23514'; END IF;
 i:=u->'input'; c:=u->'calculation';
 IF jsonb_typeof(i)<>'object' OR NOT(i ?& ARRAY['quantity','rate','currency','unitConversion','fxConversion']) OR i-ARRAY['quantity','rate','currency','unitConversion','fxConversion']<>'{}'::jsonb OR
  jsonb_typeof(c)<>'object' OR NOT(c ?& ARRAY['cost','exactAmount','rounding','appliedConversionPins']) OR c-ARRAY['cost','exactAmount','rounding','appliedConversionPins']<>'{}'::jsonb OR
  c->'rounding' IS DISTINCT FROM '{"scale":12,"mode":"half_even"}'::jsonb OR line->'originalAmount' IS DISTINCT FROM c->'cost' OR
  jsonb_typeof(u->'conversionFacts')<>'array' OR jsonb_array_length(u->'conversionFacts')>2 THEN RAISE EXCEPTION 'strict charge input and calculation required' USING ERRCODE='23514'; END IF;
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 IF b.id IS NULL OR (i->'currency'<>'null'::jsonb AND i->>'currency'<>b.reporting_currency) THEN RAISE EXCEPTION 'unit charge reporting currency mismatch' USING ERRCODE='23514'; END IF;
 FOREACH kind IN ARRAY ARRAY['unit','fx'] LOOP
  conversion:=CASE WHEN kind='unit' THEN i->'unitConversion' ELSE i->'fxConversion' END;
  IF conversion IS DISTINCT FROM 'null'::jsonb THEN
   fact:=u->'conversionFacts'->fact_index; fact_index:=fact_index+1; doc:=fact->'document'; ref:=fact->'evidence'; pin:=conversion->'evidence';
   IF fact IS NULL OR fact-ARRAY['evidence','captureRevisionId','rawBytesHash','document']<>'{}'::jsonb OR NOT(fact ?& ARRAY['evidence','captureRevisionId','rawBytesHash','document']) OR
    pin-ARRAY['revisionId','payloadHash','adopted']<>'{}'::jsonb OR pin->'adopted'<>'true'::jsonb OR pin->>'revisionId'<>ref->>'revisionId' OR
    NOT(line->'evidence' @> jsonb_build_array(ref)) OR doc->>'format'<>'ai-cost-dashboard/charge-conversion' OR doc->'version'<>'1'::jsonb OR doc->>'kind'<>kind OR doc->'factor' IS DISTINCT FROM conversion->'factor' OR
    encode(sha256(convert_to(catalog_canonical_json(doc),'UTF8')),'hex') IS DISTINCT FROM fact->>'rawBytesHash'
   THEN RAISE EXCEPTION 'fixed conversion document and adopted pin required' USING ERRCODE='23514'; END IF;
   evidence_scope:=CASE WHEN ref->>'scope'='public' THEN 'public' ELSE 'org:'||org_id::text||':'||mode END;
   SELECT * INTO e FROM enterprise_evidence_revisions WHERE scope_key=evidence_scope AND id=(ref->>'revisionId')::uuid;
   SELECT * INTO cap FROM enterprise_evidence_capture_revisions WHERE scope_key=evidence_scope AND id=e.capture_revision_id;
   SELECT * INTO app FROM enterprise_applicability_revisions WHERE scope_key='org:'||org_id::text||':'||mode AND id=(ref->>'applicabilityRevisionId')::uuid;
   IF e.id IS NULL OR cap.id IS NULL OR app.id IS NULL OR e.payload_hash IS DISTINCT FROM pin->>'payloadHash' OR cap.id IS DISTINCT FROM (fact->>'captureRevisionId')::uuid OR
    cap.payload->'storage'->>'kind'<>'native' OR cap.payload->'capture'->>'mode'<>'stored' OR cap.payload->'capture'->>'mimeType'<>'application/json' OR cap.payload->'capture'->>'encoding'<>'UTF-8' OR
    cap.payload->'capture'->>'rawBytesHash' IS DISTINCT FROM fact->>'rawBytesHash' OR (cap.payload->'capture'->>'byteLength')::integer<>octet_length(convert_to(catalog_canonical_json(doc),'UTF8')) OR
    app.evidence_revision_id IS DISTINCT FROM e.id OR app.evidence_scope_key<>evidence_scope OR app.target_entity_id IS DISTINCT FROM b.service_id OR app.target_revision_id IS DISTINCT FROM b.service_revision_id OR app.status NOT IN ('exact','compatible') OR
    cap.created_at>(line->>'createdAt')::timestamptz OR app.created_at>(line->>'createdAt')::timestamptz
   THEN RAISE EXCEPTION 'fixed source capture applicability proof required for conversion' USING ERRCODE='23514'; END IF;
   IF kind='unit' THEN
    IF doc-ARRAY['format','version','kind','fromUnit','toUnit','factor']<>'{}'::jsonb OR doc->'fromUnit' IS DISTINCT FROM conversion->'fromUnit' OR doc->'toUnit' IS DISTINCT FROM conversion->'toUnit' THEN RAISE EXCEPTION 'typed unit direction required' USING ERRCODE='23514'; END IF;
   ELSE
    IF doc-ARRAY['format','version','kind','fromCurrency','toCurrency','factor']<>'{}'::jsonb OR doc->'fromCurrency' IS DISTINCT FROM conversion->'fromCurrency' OR doc->'toCurrency' IS DISTINCT FROM conversion->'toCurrency' THEN RAISE EXCEPTION 'typed FX direction required' USING ERRCODE='23514'; END IF;
   END IF;
   pins:=pins||jsonb_build_array(pin);
  END IF;
 END LOOP;
 IF fact_index<>jsonb_array_length(u->'conversionFacts') THEN RAISE EXCEPTION 'extra conversion fact forbidden' USING ERRCODE='23514'; END IF;
 IF c->'cost'->>'status'='unknown' THEN
  IF c->'exactAmount'<>'null'::jsonb OR c->'appliedConversionPins'<>'[]'::jsonb OR c->'cost' ? 'knownPartial' OR (c->'cost')-ARRAY['status','reasonCode','missingFields']<>'{}'::jsonb THEN RAISE EXCEPTION 'unknown amount must retain missing reason without zero' USING ERRCODE='23514'; END IF;
  RETURN;
 END IF;
 IF c->'cost'->>'status'<>'calculated' OR i->'quantity'='null'::jsonb OR i->'rate'='null'::jsonb OR i->'rate'->'per'='null'::jsonb OR i->'rate'->'price'='null'::jsonb OR
  i->'quantity'->'unit'='null'::jsonb OR i->'rate'->'per'->'unit'='null'::jsonb OR i->'quantity'->'unit'->>'dimension' IS DISTINCT FROM i->'rate'->'per'->'unit'->>'dimension' OR
  c->'appliedConversionPins' IS DISTINCT FROM pins THEN RAISE EXCEPTION 'complete explicit quantity rate denominator required' USING ERRCODE='23514'; END IF;
 IF i->'unitConversion'='null'::jsonb THEN
  IF i->'quantity'->'unit' IS DISTINCT FROM i->'rate'->'per'->'unit' THEN RAISE EXCEPTION 'unit conversion required' USING ERRCODE='23514'; END IF;
 ELSE
  IF i->'quantity'->'unit' IS DISTINCT FROM i->'unitConversion'->'fromUnit' OR i->'rate'->'per'->'unit' IS DISTINCT FROM i->'unitConversion'->'toUnit' OR i->'quantity'->'unit'=i->'rate'->'per'->'unit' THEN RAISE EXCEPTION 'explicit unequal units and direction required' USING ERRCODE='23514'; END IF;
  un:=(i->'unitConversion'->'factor'->>'numerator')::numeric; ud:=(i->'unitConversion'->'factor'->>'denominator')::numeric;
 END IF;
 IF i->'fxConversion'='null'::jsonb THEN
  IF i->'rate'->'price'->>'currency' IS DISTINCT FROM i->>'currency' THEN RAISE EXCEPTION 'FX conversion required' USING ERRCODE='23514'; END IF;
 ELSE
  IF i->'rate'->'price'->>'currency' IS DISTINCT FROM i->'fxConversion'->>'fromCurrency' OR i->>'currency' IS DISTINCT FROM i->'fxConversion'->>'toCurrency' OR i->'rate'->'price'->>'currency'=i->>'currency' THEN RAISE EXCEPTION 'explicit unequal currencies and direction required' USING ERRCODE='23514'; END IF;
  fn:=(i->'fxConversion'->'factor'->>'numerator')::numeric; fd:=(i->'fxConversion'->'factor'->>'denominator')::numeric;
 END IF;
 IF (i->'quantity'->>'value')::numeric<0 OR (i->'rate'->'per'->>'quantity')::numeric<=0 OR least(un,ud,fn,fd)<=0 THEN RAISE EXCEPTION 'positive explicit conversion denominator required' USING ERRCODE='23514'; END IF;
 n:=(i->'quantity'->>'value')::numeric*(i->'rate'->'price'->>'amount')::numeric*un*fn;
 d:=(i->'rate'->'per'->>'quantity')::numeric*ud*fd;
 whole:=div(abs(n)*1000000000000,d); remainder:=mod(abs(n)*1000000000000,d);
 IF remainder*2>d OR (remainder*2=d AND mod(whole,2)=1) THEN whole:=whole+1; END IF;
 rounded:=CASE WHEN n<0 THEN -whole ELSE whole END/1000000000000;
 IF (c->'cost'->'value'->>'amount')::numeric IS DISTINCT FROM rounded OR c->'cost'->'value'->>'currency' IS DISTINCT FROM i->>'currency' OR
  (c->'exactAmount'->>'denominator')::numeric<=0 OR (c->'exactAmount'->>'numerator')::numeric*d IS DISTINCT FROM n*(c->'exactAmount'->>'denominator')::numeric
 THEN RAISE EXCEPTION 'server exact charge and one half-even rounding required' USING ERRCODE='23514'; END IF;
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
  PERFORM validate_tca_unit_charge(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,p);
 ELSE
  SELECT * INTO owner FROM tca_ledgers WHERE id=NEW.entity_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
  IF owner.id IS NULL OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at OR NEW.boundary_revision_id IS DISTINCT FROM (p->>'boundaryRevisionId')::uuid OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines')>10000 THEN RAISE EXCEPTION 'locked next TCA ledger revision required' USING ERRCODE='23514'; END IF;
  FOR fixed_line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
   PERFORM validate_tca_unit_charge(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line);
   PERFORM validate_tca_fixed_fx(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line,NEW.created_at);
   PERFORM validate_tca_fixed_evidence(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line,NEW.created_at);
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
