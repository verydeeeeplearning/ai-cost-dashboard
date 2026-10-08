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
