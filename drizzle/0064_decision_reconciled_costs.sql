ALTER FUNCTION validate_tca_decision_fact_source(uuid,uuid,text,jsonb,timestamptz) RENAME TO validate_tca_decision_fact_source_v1;
--> statement-breakpoint
CREATE FUNCTION decision_fact_service_amount(f jsonb, m jsonb, service_id uuid) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE segment jsonb; minor numeric; magnitude numeric; result numeric; scale numeric:=1000000000000;
BEGIN
 SELECT value INTO segment FROM jsonb_array_elements(m->'segments')
 WHERE value->'period'->>'timeZone'=f->'effectivePeriod'->>'timeZone'
  AND (value->'period'->>'start')::timestamptz<=(f->'effectivePeriod'->>'start')::timestamptz
  AND (value->'period'->>'end')::timestamptz>=(f->'effectivePeriod'->>'end')::timestamptz;
 minor:=(segment->>'moneyMinorUnit')::numeric;
 magnitude:=div(abs((f->'data'->>'amount')::numeric)*scale,minor*scale);
 WITH shares AS (SELECT lower(r->>'serviceId') AS id,(r->>'share')::numeric*scale AS weight FROM jsonb_array_elements(segment->'recipients') r),
 all_shares AS (SELECT * FROM shares UNION ALL SELECT '~unallocated',scale-coalesce(sum(weight),0) FROM shares),
 quotas AS (SELECT id,div(magnitude*weight,scale) AS units,mod(magnitude*weight,scale) AS remainder FROM all_shares),
 ranked AS (SELECT *,row_number() OVER(ORDER BY remainder DESC,id COLLATE "C") AS rank,magnitude-sum(units) OVER() AS remaining FROM quotas)
 SELECT (units+CASE WHEN rank<=remaining THEN 1 ELSE 0 END)*minor*CASE WHEN (f->'data'->>'amount')::numeric<0 THEN -1 ELSE 1 END
 INTO result FROM ranked WHERE id=lower(service_id::text);
 RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_decision_fact_source(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s jsonb:=line->'sourceDecisionFact'; proof jsonb:=s->'reconciliation'; item jsonb; prepared jsonb:='[]'; synthetic_line jsonb;
 f enterprise_fact_records%ROWTYPE; main enterprise_fact_records%ROWTYPE; m enterprise_feed_mapping_revisions%ROWTYPE; b tca_boundary_revisions%ROWTYPE;
 amount numeric; expected numeric; unknown_result boolean:=false; overlap boolean:=false; basis jsonb; current_basis jsonb; coverage jsonb; money jsonb; usage enterprise_fact_records%ROWTYPE;
BEGIN
 IF s->>'policyVersion'='decision-fact-costs/1' THEN PERFORM validate_tca_decision_fact_source_v1(boundary_id,org_id,mode,line,at_time); RETURN; END IF;
 IF line->>'chargeType' IS DISTINCT FROM 'adjustment' OR line->>'evidenceLevel' IS DISTINCT FROM (CASE WHEN line->'provenance'->'syntheticDependency'='true'::jsonb THEN 'assumed' ELSE 'mixed' END) OR s->>'policyVersion' IS DISTINCT FROM 'decision-fact-costs/2' OR
 s-ARRAY['policyVersion','inputFingerprint','fact','mapping','dependencies','history','limitations','reconciliation']<>'{}'::jsonb OR
 proof->>'policyVersion' IS DISTINCT FROM 'decision-cost-reconciliation/1' OR proof-ARRAY['policyVersion','inputs','resultHash']<>'{}'::jsonb OR
 jsonb_typeof(proof->'inputs') IS DISTINCT FROM 'array' OR jsonb_array_length(proof->'inputs') NOT BETWEEN 1 AND 256 OR coalesce(proof->>'resultHash','') !~ '^[a-f0-9]{64}$' OR
 (SELECT count(DISTINCT x->'fact'->>'recordId') FROM jsonb_array_elements(proof->'inputs') x)<>jsonb_array_length(proof->'inputs') OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(proof->'inputs') x WHERE x->'fact'=s->'fact' AND x->'mapping'=s->'mapping' AND x->'history'=s->'history')
 THEN RAISE EXCEPTION 'strict reconciled native source required' USING ERRCODE='23514'; END IF;
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 SELECT * INTO main FROM enterprise_fact_records WHERE organization_id=org_id AND data_mode=mode AND id=(s->'fact'->>'recordId')::uuid;
 IF line->'cashDate' IS DISTINCT FROM main.payload->'data'->'paidAt' OR line->>'recurrence' IS DISTINCT FROM (CASE WHEN main.payload->'data'->>'chargeType'='fixed' THEN 'recurring' ELSE 'metered' END) THEN RAISE EXCEPTION 'reconciled line classification required' USING ERRCODE='23514'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(proof->'inputs') LOOP
  IF item-ARRAY['fact','mapping','history','limitations']<>'{}'::jsonb THEN RAISE EXCEPTION 'strict reconciliation input required' USING ERRCODE='23514'; END IF;
  SELECT * INTO f FROM enterprise_fact_records WHERE organization_id=org_id AND data_mode=mode AND id=(item->'fact'->>'recordId')::uuid;
  SELECT * INTO m FROM enterprise_feed_mapping_revisions WHERE organization_id=org_id AND data_mode=mode AND id=(item->'mapping'->>'revisionId')::uuid;
  IF f.id IS NULL OR m.id IS NULL OR f.kind<>'billing' OR f.source_id<>main.source_id OR f.service_key<>main.service_key OR
   f.payload->'effectivePeriod' IS DISTINCT FROM main.payload->'effectivePeriod' OR f.payload->'data'->>'economicEventKey' IS DISTINCT FROM main.payload->'data'->>'economicEventKey'
  THEN RAISE EXCEPTION 'same reconciled economic event required' USING ERRCODE='23514'; END IF;
  amount:=decision_fact_service_amount(f.payload,m.payload,b.service_id);
  synthetic_line:=line||jsonb_build_object(
   'sourceDecisionFact',item||jsonb_build_object('policyVersion','decision-fact-costs/1','inputFingerprint',s->'inputFingerprint','dependencies',s->'dependencies'),
   'originalAmount',CASE WHEN jsonb_array_length(item->'limitations')>0 THEN jsonb_build_object('status','unknown','reasonCode','FACT_INPUT_PARTIAL','missingFields',item->'limitations','knownPartial',jsonb_build_object('amount',amount::text,'currency',b.reporting_currency)) ELSE jsonb_build_object('status','calculated','value',jsonb_build_object('amount',amount::text,'currency',b.reporting_currency)) END,
   'cashDate',f.payload->'data'->'paidAt','chargeType',CASE WHEN f.payload->'data'->>'chargeType' IN ('credit','refund') THEN f.payload->'data'->>'chargeType' ELSE 'charge' END,
   'recurrence',CASE WHEN f.payload->'data'->>'chargeType'='fixed' THEN 'recurring' ELSE 'metered' END,
   'evidenceLevel',CASE WHEN f.payload->'data'->'estimated'='true'::jsonb OR line->'provenance'->'syntheticDependency'='true'::jsonb THEN 'assumed' ELSE 'reported' END);
  PERFORM validate_tca_decision_fact_source_v1(boundary_id,org_id,mode,synthetic_line,at_time);
  coverage:=f.payload->'data'->'coverage';
  IF f.payload->'data'->>'chargeType' NOT IN ('credit','refund') THEN
   IF coverage IS NULL THEN unknown_result:=true;
   ELSE
    SELECT * INTO usage FROM enterprise_fact_records WHERE organization_id=org_id AND data_mode=mode AND source_id=coverage->'usage'->>'sourceId' AND source_record_key=coverage->'usage'->>'sourceRecordKey' AND source_revision=coverage->'usage'->>'sourceRevision';
    IF usage.id IS NULL OR usage.kind<>'usage' OR usage.payload_hash IS DISTINCT FROM coverage->'usage'->>'payloadHash' OR usage.payload->>'operation'='cancel' OR usage.service_key<>f.service_key OR usage.payload->'effectivePeriod' IS DISTINCT FROM f.payload->'effectivePeriod' OR usage.payload->'data'->>'unit' IS DISTINCT FROM coverage->>'unit' OR (coverage->>'end')::numeric>(usage.payload->'data'->>'quantity')::numeric THEN unknown_result:=true; END IF;
    IF mod(abs(amount),(coverage->>'moneyMinorUnit')::numeric)<>0 THEN RAISE EXCEPTION 'service amount must fit coverage minor unit' USING ERRCODE='23514'; END IF;
    current_basis:=coverage-ARRAY['start','end'];
    IF basis IS NOT NULL AND basis<>current_basis THEN unknown_result:=true; END IF;
    basis:=current_basis;
   END IF;
  ELSIF f.payload->'data'->'estimated'='true'::jsonb THEN unknown_result:=true;
  END IF;
  prepared:=prepared||jsonb_build_array(jsonb_build_object('id',f.id,'amount',amount::text,'estimated',f.payload->'data'->'estimated','chargeType',f.payload->'data'->>'chargeType','coverage',coverage));
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(prepared) x WHERE x->>'chargeType' NOT IN ('credit','refund')) THEN unknown_result:=true; END IF;
 IF NOT unknown_result THEN
  WITH rows AS (SELECT x FROM jsonb_array_elements(prepared) x WHERE x->>'chargeType' NOT IN ('credit','refund')),
  endpoints AS (SELECT (x->'coverage'->>'start')::numeric AS n FROM rows UNION SELECT (x->'coverage'->>'end')::numeric FROM rows),
  intervals AS (SELECT n AS start,lead(n) OVER(ORDER BY n) AS finish,row_number() OVER(ORDER BY n) AS i FROM endpoints),
  active AS (SELECT i.*,r.x,(r.x->>'id') AS id,(r.x->'coverage'->>'moneyMinorUnit')::numeric AS minor FROM intervals i CROSS JOIN rows r WHERE i.finish IS NOT NULL AND i.start>=(r.x->'coverage'->>'start')::numeric AND i.finish<=(r.x->'coverage'->>'end')::numeric),
  quotas AS (SELECT *,div(abs((x->>'amount')::numeric)/minor*(finish-start),(x->'coverage'->>'end')::numeric-(x->'coverage'->>'start')::numeric) AS units,mod(abs((x->>'amount')::numeric)/minor*(finish-start),(x->'coverage'->>'end')::numeric-(x->'coverage'->>'start')::numeric) AS remainder FROM active),
  ranked AS (SELECT *,row_number() OVER(PARTITION BY id ORDER BY remainder DESC,i) AS rank,abs((x->>'amount')::numeric)/minor-sum(units) OVER(PARTITION BY id) AS remaining FROM quotas),
  classified AS (SELECT i,count(*) FILTER(WHERE x->'estimated'='true'::jsonb) AS estimates,count(*) FILTER(WHERE x->'estimated'='false'::jsonb) AS confirmed FROM ranked GROUP BY i),
  totals AS (SELECT c.estimates,c.confirmed,CASE WHEN (c.confirmed=1 AND r.x->'estimated'='false'::jsonb) OR (c.confirmed=0 AND r.x->'estimated'='true'::jsonb) THEN (r.units+CASE WHEN r.rank<=r.remaining THEN 1 ELSE 0 END)*r.minor*CASE WHEN (r.x->>'amount')::numeric<0 THEN -1 ELSE 1 END ELSE 0 END AS amount FROM ranked r JOIN classified c USING(i))
  SELECT coalesce(sum(t.amount),0),coalesce(bool_or(t.estimates>1 OR t.confirmed>1),false) INTO expected,overlap FROM totals t;
  expected:=expected+coalesce((SELECT sum((x->>'amount')::numeric) FROM jsonb_array_elements(prepared) x WHERE x->>'chargeType' IN ('credit','refund')),0);
 END IF;
 money:=CASE WHEN line->'originalAmount'->>'status'='unknown' THEN line->'originalAmount'->'knownPartial' ELSE line->'originalAmount'->'value' END;
 IF unknown_result OR overlap THEN
  IF line->'originalAmount'->>'status' IS DISTINCT FROM 'unknown' OR money IS NOT NULL THEN RAISE EXCEPTION 'ambiguous reconciliation cannot expose an amount' USING ERRCODE='23514'; END IF;
 ELSE
  IF (money->>'amount')::numeric IS DISTINCT FROM expected OR money->>'currency' IS DISTINCT FROM b.reporting_currency THEN RAISE EXCEPTION 'exact reconciled coverage amount required' USING ERRCODE='23514'; END IF;
 END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_decision_input_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; m jsonb:=p->'inputManifest'; b tca_boundary_revisions%ROWTYPE;
 ref jsonb; dep jsonb; l jsonb; h text; expected_id uuid; actual_count integer;
BEGIN
 IF p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-service-input-snapshot' OR (p->>'version' NOT IN ('1','2') OR (p->>'version'='1') IS DISTINCT FROM (p->>'costPolicyVersion'='decision-fact-costs/1')) OR
 p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR
 p->>'ledgerRevisionId' IS DISTINCT FROM NEW.ledger_revision_id::text OR p->>'boundaryRevisionId' IS DISTINCT FROM NEW.boundary_revision_id::text OR
 p->>'inputHash' IS DISTINCT FROM NEW.input_hash OR p->>'sourceManifestHash' IS DISTINCT FROM NEW.source_manifest_hash OR
 p->>'sourceFingerprint' IS DISTINCT FROM NEW.source_fingerprint OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR
 p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'capturedAt')::timestamptz IS DISTINCT FROM NEW.captured_at OR
 m->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR m->>'dataMode' IS DISTINCT FROM NEW.data_mode OR
 m->>'policyVersion' IS DISTINCT FROM 'decision-service-inputs/2' OR p->>'costPolicyVersion' NOT IN ('decision-fact-costs/1','decision-fact-costs/2') OR
 encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR
 encode(sha256(convert_to(catalog_canonical_json(m),'UTF8')),'hex') IS DISTINCT FROM NEW.source_manifest_hash OR
 encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('policyVersion',m->>'policyVersion','inputManifestHash',NEW.source_manifest_hash,'resultHash',p->>'sourceResultHash')),'UTF8')),'hex') IS DISTINCT FROM NEW.source_fingerprint OR
 encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('policyVersion',p->>'costPolicyVersion','engineArtifactHash',p->>'costEngineArtifactHash','sourceFingerprint',NEW.source_fingerprint,'sourceManifestHash',NEW.source_manifest_hash)||(p->'costSelection')),'UTF8')),'hex') IS DISTINCT FROM NEW.input_hash OR
 (NEW.data_mode='demo' AND p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb)
 THEN RAISE EXCEPTION 'strict input snapshot metadata and hashes required' USING ERRCODE='23514'; END IF;
 h:=encode(sha256(convert_to(NEW.input_hash||':ledger','UTF8')),'hex');
 expected_id:=(substr(h,1,8)||'-'||substr(h,9,4)||'-5'||substr(h,14,3)||'-a'||substr(h,18,3)||'-'||substr(h,21,12))::uuid;
 IF expected_id<>NEW.ledger_revision_id THEN RAISE EXCEPTION 'native ledger input binding required' USING ERRCODE='23514'; END IF;
 h:=encode(sha256(convert_to(NEW.input_hash||':boundary','UTF8')),'hex');
 expected_id:=(substr(h,1,8)||'-'||substr(h,9,4)||'-5'||substr(h,14,3)||'-a'||substr(h,18,3)||'-'||substr(h,21,12))::uuid;
 IF expected_id<>NEW.boundary_revision_id THEN RAISE EXCEPTION 'native boundary input binding required' USING ERRCODE='23514'; END IF;
 SELECT * INTO b FROM tca_boundary_revisions WHERE id=NEW.boundary_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 IF NOT FOUND OR b.target_type<>'service' OR b.service_id::text IS DISTINCT FROM m->'service'->>'id' OR b.service_revision_id::text IS DISTINCT FROM m->'service'->>'revisionId' OR
 b.reporting_currency IS DISTINCT FROM p->'costSelection'->>'currency' OR b.recognition_basis IS DISTINCT FROM p->'costSelection'->>'recognitionBasis' OR
 b.period_start IS DISTINCT FROM (m->'period'->>'start')::timestamptz OR b.period_end IS DISTINCT FROM (m->'period'->>'end')::timestamptz OR
 b.time_zone IS DISTINCT FROM m->'period'->>'timeZone' OR m->>'periodBasis' IS DISTINCT FROM (CASE WHEN b.recognition_basis='nominal_cash' THEN 'cash' ELSE 'service' END) OR
 NOT EXISTS(SELECT 1 FROM business_service_revisions s WHERE s.organization_id=NEW.organization_id AND s.data_mode=NEW.data_mode AND s.id=b.service_revision_id AND s.service_id=b.service_id AND s.payload_hash=m->'service'->>'payloadHash')
 THEN RAISE EXCEPTION 'fixed service and cost scope required' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO actual_count FROM tca_ledger_lines member JOIN tca_cost_line_revisions line ON line.id=member.line_revision_id WHERE member.ledger_revision_id=NEW.ledger_revision_id;
 IF actual_count=0 OR EXISTS(SELECT 1 FROM tca_ledger_lines member JOIN tca_cost_line_revisions line ON line.id=member.line_revision_id WHERE member.ledger_revision_id=NEW.ledger_revision_id AND line.payload->'sourceDecisionFact'->>'inputFingerprint' IS DISTINCT FROM NEW.source_fingerprint)
 THEN RAISE EXCEPTION 'fixed native fact ledger required' USING ERRCODE='23514'; END IF;
 IF jsonb_array_length(m->'lineages')>10000 OR jsonb_array_length(m->'dependencies')>100000 OR jsonb_array_length(m->'backlog')>64 OR
 jsonb_array_length(p->'lineageIssues')<>jsonb_array_length(m->'lineages')
 THEN RAISE EXCEPTION 'bounded full manifest required' USING ERRCODE='23514'; END IF;
 FOR ref IN SELECT value FROM jsonb_array_elements(m->'dependencies') UNION ALL SELECT r.value FROM jsonb_array_elements(m->'lineages') x CROSS JOIN LATERAL jsonb_array_elements(x->'revisions') r LOOP
  IF NOT EXISTS(SELECT 1 FROM enterprise_fact_records f WHERE f.organization_id=NEW.organization_id AND f.data_mode=NEW.data_mode AND f.source_id=ref->>'sourceId' AND f.source_record_key=ref->>'sourceRecordKey' AND f.source_revision=ref->>'sourceRevision' AND f.payload_hash=ref->>'payloadHash' AND (NOT ref ? 'id' OR f.id::text=ref->>'id') AND f.ingested_at<=NEW.captured_at)
  THEN RAISE EXCEPTION 'fixed manifest fact scope and hash required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR ref IN SELECT value FROM jsonb_array_elements(m->'mappings') LOOP
  IF NOT EXISTS(SELECT 1 FROM enterprise_feed_mapping_revisions mapping WHERE mapping.organization_id=NEW.organization_id AND mapping.data_mode=NEW.data_mode AND mapping.id::text=ref->>'id' AND mapping.payload_hash=ref->>'payloadHash' AND mapping.created_at<=NEW.captured_at)
  THEN RAISE EXCEPTION 'fixed manifest mapping scope and hash required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR l,actual_count IN SELECT value,position FROM jsonb_array_elements(m->'lineages') WITH ORDINALITY AS lineages(value,position) LOOP
  IF (l->>'state'='current' AND jsonb_array_length(p->'lineageIssues'->(actual_count-1))<>0) OR
   (l->>'state'='pending' AND (jsonb_array_length(l->'missingParents')=0 OR l->>'capturedId' IS NOT NULL)) OR
   jsonb_array_length(l->'revisions')>256 OR (l->'mapping'<>'null'::jsonb AND NOT (m->'mappings' @> jsonb_build_array(l->'mapping'))) OR
   (l->>'capturedId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_fact_records f,jsonb_array_elements(l->'revisions') r WHERE f.organization_id=NEW.organization_id AND f.data_mode=NEW.data_mode AND f.id::text=l->>'capturedId' AND f.source_id=r->>'sourceId' AND f.source_record_key=r->>'sourceRecordKey' AND f.source_revision=r->>'sourceRevision' AND f.payload_hash=r->>'payloadHash'))
  THEN RAISE EXCEPTION 'lineage fixed refs required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR ref IN SELECT value FROM jsonb_array_elements(p->'missingDependencies') LOOP
  IF EXISTS(SELECT 1 FROM enterprise_fact_records f WHERE f.organization_id=NEW.organization_id AND f.data_mode=NEW.data_mode AND f.source_id=ref->>'sourceId' AND f.source_record_key=ref->>'sourceRecordKey' AND f.source_revision=ref->>'sourceRevision')
  THEN RAISE EXCEPTION 'missing dependency must be absent at capture' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
