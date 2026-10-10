ALTER TABLE "tca_cost_line_revisions" DROP CONSTRAINT "ck_tca_line_version";--> statement-breakpoint
ALTER TABLE "tca_cost_line_revisions" ADD CONSTRAINT "ck_tca_line_version" CHECK ("tca_cost_line_revisions"."schema_version" in (1,2,3) and "tca_cost_line_revisions"."revision_no">=1 and ("tca_cost_line_revisions"."revision_no"=1)=("tca_cost_line_revisions"."parent_revision_id" is null) and "tca_cost_line_revisions"."id"<>"tca_cost_line_revisions"."entity_id");
--> statement-breakpoint

CREATE FUNCTION validate_tca_decision_fact_source(boundary_id uuid, org_id uuid, mode text, line jsonb, at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s jsonb:=line->'sourceDecisionFact'; pin jsonb; f enterprise_fact_records%ROWTYPE; m enterprise_feed_mapping_revisions%ROWTYPE; b tca_boundary_revisions%ROWTYPE;
 segment jsonb; money jsonb; usage_count integer; category text; event_hash text; event_uuid text;
 minor numeric; magnitude numeric; expected_amount numeric; scale numeric:=1000000000000;
BEGIN
 IF (line->>'schemaVersion') IS DISTINCT FROM '3' OR jsonb_typeof(s) IS DISTINCT FROM 'object' OR
  NOT(s ?& ARRAY['policyVersion','inputFingerprint','fact','mapping','dependencies','history','limitations']) OR
  s-ARRAY['policyVersion','inputFingerprint','fact','mapping','dependencies','history','limitations']<>'{}'::jsonb OR
  s->>'policyVersion' IS DISTINCT FROM 'decision-fact-costs/1' OR coalesce(s->>'inputFingerprint','') !~ '^[a-f0-9]{64}$' OR
  line->>'origin' IS DISTINCT FROM 'organization_record' OR line->'evidence' IS DISTINCT FROM '[]'::jsonb OR
  line ? 'unitCharge' OR line ? 'sourceProjection' OR line->'fx' IS DISTINCT FROM 'null'::jsonb OR
  line->'quantity' IS DISTINCT FROM 'null'::jsonb OR line->'rate' IS DISTINCT FROM 'null'::jsonb OR line->'rateUnitQuantity' IS DISTINCT FROM 'null'::jsonb OR
  line->>'recognitionPolicy' IS DISTINCT FROM 'as_reported' OR line->>'inclusion' IS DISTINCT FROM 'separate' OR line->'scope' IS DISTINCT FROM '{"kind":"unallocated"}'::jsonb OR
  jsonb_typeof(s->'dependencies') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'dependencies')>1000 OR
  jsonb_typeof(s->'history') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'history') NOT BETWEEN 1 AND 256 OR
  jsonb_typeof(s->'limitations') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'limitations')>100
 THEN RAISE EXCEPTION 'typed decision fact cost source required' USING ERRCODE='23514'; END IF;
 IF NOT((s->'fact') ? 'recordId') OR jsonb_typeof(s->'mapping') IS DISTINCT FROM 'object' OR
  NOT((s->'mapping') ?& ARRAY['revisionId','payloadHash']) OR (s->'mapping')-ARRAY['revisionId','payloadHash']<>'{}'::jsonb OR
  EXISTS(SELECT 1 FROM jsonb_array_elements(s->'dependencies') d WHERE NOT(d ? 'recordId')) OR
  EXISTS(SELECT 1 FROM jsonb_array_elements(s->'limitations') l WHERE jsonb_typeof(l) IS DISTINCT FROM 'string' OR (l#>>'{}') !~ '^[A-Z][A-Z0-9_]{0,99}$')
 THEN RAISE EXCEPTION 'strict fixed fact identifiers and limitations required' USING ERRCODE='23514'; END IF;
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 IF b.id IS NULL OR b.target_type<>'service' THEN RAISE EXCEPTION 'same service fact boundary required' USING ERRCODE='23514'; END IF;
 FOR pin IN SELECT value FROM jsonb_array_elements(jsonb_build_array(s->'fact')||(s->'dependencies')||(s->'history')) LOOP
  IF NOT(pin ?& ARRAY['sourceId','sourceRecordKey','sourceRevision','payloadHash']) OR pin-ARRAY['sourceId','sourceRecordKey','sourceRevision','payloadHash','recordId']<>'{}'::jsonb THEN RAISE EXCEPTION 'strict fact pin required' USING ERRCODE='23514'; END IF;
  SELECT * INTO f FROM enterprise_fact_records WHERE organization_id=org_id AND data_mode=mode AND source_id=pin->>'sourceId' AND source_record_key=pin->>'sourceRecordKey' AND source_revision=pin->>'sourceRevision';
  IF f.id IS NULL OR f.payload_hash IS DISTINCT FROM pin->>'payloadHash' OR (pin ? 'recordId' AND f.id IS DISTINCT FROM (pin->>'recordId')::uuid) OR f.ingested_at>at_time THEN RAISE EXCEPTION 'exact scoped fixed fact required' USING ERRCODE='23514'; END IF;
  IF f.payload->'syntheticDependency'='true'::jsonb AND line->'provenance'->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'fixed fact synthetic dependency required' USING ERRCODE='23514'; END IF;
 END LOOP;
 SELECT * INTO f FROM enterprise_fact_records WHERE organization_id=org_id AND data_mode=mode AND id=(s->'fact'->>'recordId')::uuid;
 SELECT * INTO m FROM enterprise_feed_mapping_revisions WHERE organization_id=org_id AND data_mode=mode AND id=(s->'mapping'->>'revisionId')::uuid;
 IF f.id IS NULL OR f.kind<>'billing' OR f.payload->>'operation'='cancel' OR m.id IS NULL OR m.payload_hash IS DISTINCT FROM s->'mapping'->>'payloadHash' OR m.source_id<>f.source_id OR m.service_key<>f.service_key OR m.created_at>at_time OR
  line->'servicePeriod' IS DISTINCT FROM f.payload->'effectivePeriod' OR line->'cashDate' IS DISTINCT FROM f.payload->'data'->'paidAt' OR
  line->'provenance'->>'sourceKind' IS DISTINCT FROM f.payload->>'sourceKind' OR
  (m.payload->'syntheticDependency'='true'::jsonb AND line->'provenance'->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb) OR
  f.payload->'data'->>'recognitionBasis' IS DISTINCT FROM (CASE WHEN b.recognition_basis='nominal_cash' THEN 'cash' ELSE 'period_cost' END) OR
  f.payload->'data'->>'currency' IS DISTINCT FROM b.reporting_currency OR
  NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s->'history') h WHERE h=((s->'fact')-'recordId')) OR
  NOT EXISTS(SELECT 1 FROM jsonb_array_elements(m.payload->'segments') seg,jsonb_array_elements(seg->'recipients') recipient WHERE recipient->>'serviceId'=b.service_id::text AND recipient->>'serviceRevisionId'=b.service_revision_id::text)
 THEN RAISE EXCEPTION 'fixed billing mapping and scope required' USING ERRCODE='23514'; END IF;
 SELECT value INTO segment FROM jsonb_array_elements(m.payload->'segments')
 WHERE value->'period'->>'timeZone'=f.payload->'effectivePeriod'->>'timeZone'
  AND (value->'period'->>'start')::timestamptz <= (f.payload->'effectivePeriod'->>'start')::timestamptz
  AND (value->'period'->>'end')::timestamptz >= (f.payload->'effectivePeriod'->>'end')::timestamptz;
 IF segment IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(segment->'recipients') r
  WHERE r->>'serviceId'=b.service_id::text AND r->>'serviceRevisionId'=b.service_revision_id::text)
 THEN RAISE EXCEPTION 'fixed fact period and target mapping required' USING ERRCODE='23514'; END IF;
 minor:=(segment->>'moneyMinorUnit')::numeric;
 IF minor<=0 OR mod(abs((f.payload->'data'->>'amount')::numeric)*scale,minor*scale)<>0
 THEN RAISE EXCEPTION 'fixed billing amount must fit allocation minor unit' USING ERRCODE='23514'; END IF;
 magnitude:=div(abs((f.payload->'data'->>'amount')::numeric)*scale,minor*scale);
 -- Decimal의 12자리 정수 비율로 잔여를 비교하며 동률은 소문자 ID 순서입니다.
 WITH shares AS (
  SELECT lower(r->>'serviceId') AS id,(r->>'share')::numeric*scale AS weight
  FROM jsonb_array_elements(segment->'recipients') r
 ), all_shares AS (
  SELECT * FROM shares UNION ALL SELECT '~unallocated',scale-coalesce(sum(weight),0) FROM shares
 ), quotas AS (
  SELECT id,div(magnitude*weight,scale) AS units,mod(magnitude*weight,scale) AS remainder FROM all_shares
 ), ranked AS (
  SELECT *,row_number() OVER(ORDER BY remainder DESC,id COLLATE "C") AS rank,
   magnitude-sum(units) OVER() AS remaining FROM quotas
 )
 SELECT (units+CASE WHEN rank<=remaining THEN 1 ELSE 0 END)*minor*
  CASE WHEN (f.payload->'data'->>'amount')::numeric<0 THEN -1 ELSE 1 END
 INTO expected_amount FROM ranked WHERE id=lower(b.service_id::text);
 SELECT count(*),min(CASE WHEN u.payload->'data'->>'unit'='gpu_hour' THEN 'compute' ELSE 'model_api' END)
 INTO usage_count,category
 FROM jsonb_array_elements(s->'dependencies') d JOIN enterprise_fact_records u
  ON u.organization_id=org_id AND u.data_mode=mode AND u.id=(d->>'recordId')::uuid
 WHERE u.kind='usage' AND u.payload->>'operation'<>'cancel' AND u.service_key=f.service_key
  AND u.source_record_key=f.payload->'data'->>'usageRecordKey'
  AND u.payload->'effectivePeriod'->>'timeZone'=f.payload->'effectivePeriod'->>'timeZone'
  AND (u.payload->'effectivePeriod'->>'start')::timestamptz=(f.payload->'effectivePeriod'->>'start')::timestamptz
  AND (u.payload->'effectivePeriod'->>'end')::timestamptz=(f.payload->'effectivePeriod'->>'end')::timestamptz
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(f.payload->'provenanceRefs') ref
   WHERE ref->>'sourceId'=u.source_id AND ref->>'sourceRecordKey'=u.source_record_key AND ref->>'sourceRevision'=u.source_revision);
 IF usage_count<>1 OR line->>'categoryId' IS DISTINCT FROM category OR
  line->>'legacyComponent' IS DISTINCT FROM 'compute' OR line->'includedInLineId' IS DISTINCT FROM 'null'::jsonb OR
  line->'taxRecoverable' IS DISTINCT FROM 'null'::jsonb OR
  line->>'chargeType' IS DISTINCT FROM (CASE WHEN f.payload->'data'->>'chargeType' IN ('credit','refund') THEN f.payload->'data'->>'chargeType' ELSE 'charge' END) OR
  line->>'recurrence' IS DISTINCT FROM (CASE WHEN f.payload->'data'->>'chargeType'='fixed' THEN 'recurring' ELSE 'metered' END) OR
  line->>'evidenceLevel' IS DISTINCT FROM (CASE WHEN f.payload->'data'->'estimated'='true'::jsonb OR line->'provenance'->'syntheticDependency'='true'::jsonb THEN 'assumed' ELSE 'reported' END)
 THEN RAISE EXCEPTION 'fixed billing classification required' USING ERRCODE='23514'; END IF;
 IF (f.payload->>'completeness'='partial' AND NOT((s->'limitations') @> '["PARTIAL_FACT"]'::jsonb)) OR
  (EXISTS(SELECT 1 FROM jsonb_array_elements(f.payload->'provenanceRefs') ref WHERE NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(s->'dependencies') d WHERE d->>'sourceId'=ref->>'sourceId'
    AND d->>'sourceRecordKey'=ref->>'sourceRecordKey' AND d->>'sourceRevision'=ref->>'sourceRevision'))
   AND NOT((s->'limitations') @> '["PROVENANCE_MISSING"]'::jsonb))
 THEN RAISE EXCEPTION 'unconfirmed fixed fact limitations cannot be promoted' USING ERRCODE='23514'; END IF;
 IF jsonb_array_length(s->'limitations')>0 THEN
  IF line->'originalAmount'->>'status' IS DISTINCT FROM 'unknown' OR line->'originalAmount'->>'reasonCode' IS DISTINCT FROM 'FACT_INPUT_PARTIAL' OR
   line->'originalAmount'->'missingFields' IS DISTINCT FROM s->'limitations'
  THEN RAISE EXCEPTION 'fixed fact partial amount must retain limitations' USING ERRCODE='23514'; END IF;
  money:=line->'originalAmount'->'knownPartial';
 ELSE
  IF line->'originalAmount'->>'status' IS DISTINCT FROM 'calculated' THEN RAISE EXCEPTION 'complete fixed fact calculated amount required' USING ERRCODE='23514'; END IF;
  money:=line->'originalAmount'->'value';
 END IF;
 IF (money->>'amount')::numeric IS DISTINCT FROM expected_amount OR money->>'currency' IS DISTINCT FROM f.payload->'data'->>'currency'
 THEN RAISE EXCEPTION 'exact fixed billing allocation amount required' USING ERRCODE='23514'; END IF;
 event_hash:=encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object(
  'policy','decision-fact-event/1','organizationId',org_id::text,'dataMode',mode,'sourceId',f.source_id,'key',f.payload->'data'->>'economicEventKey')),'UTF8')),'hex');
 event_uuid:=substr(event_hash,1,8)||'-'||substr(event_hash,9,4)||'-5'||substr(event_hash,14,3)||'-a'||substr(event_hash,18,3)||'-'||substr(event_hash,21,12);
 IF line->>'economicEventId' IS DISTINCT FROM event_uuid OR line->>'sourceLineKey' IS DISTINCT FROM
  'decision-fact:'||encode(sha256(convert_to(catalog_canonical_json(jsonb_build_array(f.source_id,f.payload->'data'->>'economicEventKey')),'UTF8')),'hex')
 THEN RAISE EXCEPTION 'fixed billing economic event identity required' USING ERRCODE='23514'; END IF;
END $$;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_fixed_evidence(boundary_id uuid, org_id uuid, mode text, line jsonb, at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE ref jsonb; evidence_scope text; org_scope text:='org:'||org_id::text||':'||mode;
 b tca_boundary_revisions%ROWTYPE; fixed_source uuid; control enterprise_evidence_source_controls%ROWTYPE; rights jsonb;
BEGIN
 IF line ? 'sourceDecisionFact' OR line->>'schemaVersion'='3' THEN PERFORM validate_tca_decision_fact_source(boundary_id,org_id,mode,line,at_time); RETURN; END IF;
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
CREATE OR REPLACE FUNCTION validate_tca_unit_charge(boundary_id uuid, org_id uuid, mode text, line jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE u jsonb:=line->'unitCharge'; i jsonb; c jsonb; conversion jsonb; fact jsonb; doc jsonb; ref jsonb; pin jsonb;
 b tca_boundary_revisions%ROWTYPE; e enterprise_evidence_revisions%ROWTYPE; cap enterprise_evidence_capture_revisions%ROWTYPE; app enterprise_applicability_revisions%ROWTYPE;
 evidence_scope text; fact_index integer:=0; pins jsonb:='[]'::jsonb; kind text;
 n numeric; d numeric; un numeric:=1; ud numeric:=1; fn numeric:=1; fd numeric:=1; whole numeric; remainder numeric; rounded numeric;
BEGIN
 IF (line->>'schemaVersion')::integer IN (1,3) THEN
  IF line ? 'unitCharge' THEN RAISE EXCEPTION 'v1 and v3 cannot carry unit charge' USING ERRCODE='23514'; END IF;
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
 ELSIF TG_TABLE_NAME='tca_cost_line_revisions' THEN IF NEW.schema_version=3 THEN expected_keys:=expected_keys||ARRAY['sourceDecisionFact']; END IF; IF NEW.schema_version=2 THEN expected_keys:=expected_keys||ARRAY['unitCharge']; END IF; IF p ? 'sourceProjection' THEN expected_keys:=expected_keys||ARRAY['sourceProjection']; END IF; expected_keys:=expected_keys||ARRAY['boundaryRevisionId','economicEventId','sourceLineKey','categoryId','legacyComponent','tags','origin','provenance','evidenceLevel','chargeType','originalAmount','fx','quantity','rate','rateUnitQuantity','servicePeriod','cashDate','recognitionPolicy','recurrence','inclusion','includedInLineId','scope','ownerRole','taxRecoverable','evidence','assumptions'];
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
