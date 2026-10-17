-- 기존 4개 원문 계약을 유지하고 조직·세션이 명시된 v1 원문만 추가합니다.
CREATE FUNCTION valid_presentation_billing_fixture_v1(p jsonb, organization_id uuid) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE fixture_id text:=p->>'fixtureId'; session_id text; suffix text; header text; raw_csv text; original jsonb;
BEGIN
 IF fixture_id IS NULL OR fixture_id !~ '^presentation-g06-v1:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR
  split_part(fixture_id,':',2) IS DISTINCT FROM organization_id::text OR jsonb_typeof(p->'rows') IS DISTINCT FROM 'array'
 THEN RETURN false; END IF;
 IF jsonb_array_length(p->'rows')<>1 THEN RETURN false; END IF;
 session_id:=split_part(fixture_id,':',3);
 suffix:=substring(encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('organizationId',organization_id::text,'sessionId',session_id,'version','presentation-g06-v1')),'UTF8')),'hex') from 1 for 32);
 header:='external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id,workspace_id,model_id,tax_included,credits_included,finalized,note';
 raw_csv:=header||chr(10)||'hb-'||suffix||',2026-09-01,2026-10-01,cost,event-'||suffix||',invoiced_cost,110,USD,charge,quality-reports,quality-reports,report-model,false,false,true,같은 비용 사건의 다른 표현';
 original:=jsonb_build_object('recordKind','cost','periodStart','2026-09-01','periodEnd','2026-10-01','costKind','invoiced_cost','component','charge','amount','110','currency','USD','quantity','','unit','','sourceRecordId','event-'||suffix,'externalProjectId','quality-reports','workspaceId','quality-reports','modelId','report-model','dimension',null,'taxIncluded',false,'creditsIncluded',false,'finalized',true,'note','같은 비용 사건의 다른 표현');
 RETURN p->>'provider'='openai' AND p->>'externalAccountId'='hb-'||suffix AND p->>'costKind'='invoiced_cost' AND
  p->'period'=jsonb_build_object('start','2026-09-01T00:00:00.000Z','end','2026-10-01T00:00:00.000Z','timeZone','UTC') AND
  p->>'rawBytesHash'=encode(sha256(convert_to(raw_csv,'UTF8')),'hex') AND
  p->'parser'->>'artifactHash'='93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003' AND
  p->'parser'->>'fieldMappingHash'='21c5f51244b42249f032541853b6aae9c45722e59c6bf5ae623cc72d1d670f25' AND
  p->'rows'->0->'original'=original;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_enterprise_billing_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; fields text[]; ref jsonb; a jsonb; fixed jsonb; scope text:='org:'||NEW.organization_id::text||':demo';
BEGIN
 fields:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','organizationId','dataMode','syntheticDependency'];
 IF TG_TABLE_NAME='enterprise_billing_admissions' THEN
  fields:=fields||ARRAY['importId','fixtureId','provider','externalAccountId','costKind','period','origin','rawBytesHash','parser','source','capture','rights','evidence','rows'];
 ELSE
  fields:=fields||ARRAY['serviceId','service','ledger','boundary','definition','costLines','admissions','applicability','provider','externalAccountId','costKind','period','currency','recognitionBasis','components','rowRules','outcome','values','economicEvaluation'];
  IF NEW.schema_version=2 THEN fields:=fields||ARRAY['counterfactual']; END IF;
 END IF;
 IF NOT(p ?& fields) OR p-fields<>'{}'::jsonb OR
  p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'entityId' IS DISTINCT FROM NEW.entity_id::text OR
  p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM 'demo' OR
  p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR p->'revisionNo' IS DISTINCT FROM to_jsonb(NEW.revision_no) OR
  p->'schemaVersion' IS DISTINCT FROM to_jsonb(NEW.schema_version) OR p->>'parentRevisionId' IS DISTINCT FROM NEW.parent_revision_id::text OR
  p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR
  p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR
  encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR
  jsonb_typeof(p->'period') IS DISTINCT FROM 'object' OR (p->'period')-ARRAY['start','end','timeZone']<>'{}'::jsonb OR
  p->'period'->>'timeZone' IS DISTINCT FROM 'UTC' OR (p->'period'->>'start')::timestamptz >= (p->'period'->>'end')::timestamptz
 THEN RAISE EXCEPTION 'strict fixed synthetic billing document required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='enterprise_billing_admissions' THEN
  IF p->>'importId' IS DISTINCT FROM NEW.import_id::text OR p->>'origin' IS DISTINCT FROM 'bundled_synthetic_fixture' OR
   (p->>'fixtureId' NOT IN ('B-CASH-BASE','B-CASH-CORRECTED','B-CASH-PARTIAL','B-CASH-TAX-CREDIT') AND NOT coalesce(valid_presentation_billing_fixture_v1(p,NEW.organization_id),false)) OR
   jsonb_typeof(p->'parser') IS DISTINCT FROM 'object' OR (p->'parser')-ARRAY['version','artifactHash','fieldMappingHash','normalizedHash']<>'{}'::jsonb OR
   p->'parser'->>'version' IS DISTINCT FROM 'billing-csv/1' OR
   COALESCE(p->>'rawBytesHash','')!~'^[a-f0-9]{64}$' OR
   COALESCE(p->'parser'->>'artifactHash','')!~'^[a-f0-9]{64}$' OR COALESCE(p->'parser'->>'fieldMappingHash','')!~'^[a-f0-9]{64}$' OR
   jsonb_typeof(p->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'rows') NOT BETWEEN 1 AND 5000 OR
   encode(sha256(convert_to(catalog_canonical_json(p->'rows'),'UTF8')),'hex') IS DISTINCT FROM p->'parser'->>'normalizedHash' OR
   NOT EXISTS(SELECT 1 FROM billing_imports i JOIN ingestion_runs run ON run.id=i.run_id AND run.scope_key=i.scope_key
    WHERE i.organization_id=NEW.organization_id AND i.id=NEW.import_id AND i.source_kind='csv' AND i.timezone='UTC' AND
    i.file_hash=p->>'rawBytesHash' AND i.provider=p->>'provider' AND i.external_account_id=p->>'externalAccountId' AND i.cost_kind=p->>'costKind' AND run.parser_version=p->'parser'->>'version' AND
    i.period_start=(p->'period'->>'start')::date AND i.period_end=(p->'period'->>'end')::date)
  THEN RAISE EXCEPTION 'server admitted billing import and exact parser manifest required' USING ERRCODE='23514'; END IF;
  FOR ref IN SELECT value FROM jsonb_each(p) WHERE key IN ('source','capture','rights','evidence') LOOP
   IF jsonb_typeof(ref) IS DISTINCT FROM 'object' OR NOT(ref ?& ARRAY['id','payloadHash']) OR ref-ARRAY['id','payloadHash']<>'{}'::jsonb
   THEN RAISE EXCEPTION 'fixed billing evidence references required' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_revisions s WHERE s.scope_key=scope AND s.id=(p->'source'->>'id')::uuid AND s.payload_hash=p->'source'->>'payloadHash' AND s.source_kind='synthetic_fixture') OR
   NOT EXISTS(SELECT 1 FROM enterprise_evidence_capture_revisions c WHERE c.scope_key=scope AND c.id=(p->'capture'->>'id')::uuid AND c.payload_hash=p->'capture'->>'payloadHash' AND c.payload->>'sourceRevisionId'=p->'source'->>'id' AND c.payload->>'rightsRevisionId'=p->'rights'->>'id' AND c.payload->'capture'->>'rawBytesHash'=p->>'rawBytesHash') OR
   NOT EXISTS(SELECT 1 FROM enterprise_evidence_rights_revisions v WHERE v.scope_key=scope AND v.id=(p->'rights'->>'id')::uuid AND v.payload_hash=p->'rights'->>'payloadHash' AND v.payload->>'sourceRevisionId'=p->'source'->>'id') OR
   NOT EXISTS(SELECT 1 FROM enterprise_evidence_revisions e WHERE e.scope_key=scope AND e.id=(p->'evidence'->>'id')::uuid AND e.payload_hash=p->'evidence'->>'payloadHash' AND e.payload->>'captureRevisionId'=p->'capture'->>'id' AND e.payload->>'sourceRevisionId'=p->'source'->>'id' AND e.payload->>'rightsRevisionId'=p->'rights'->>'id')
  THEN RAISE EXCEPTION 'billing raw capture source/rights/evidence chain mismatch' USING ERRCODE='23514'; END IF;
 ELSE
  IF p->>'serviceId' IS DISTINCT FROM NEW.service_id::text OR p->'service'->>'id' IS DISTINCT FROM NEW.service_revision_id::text OR
   jsonb_typeof(p->'costLines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'costLines') NOT BETWEEN 1 AND 5000 OR
   jsonb_typeof(p->'admissions') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'admissions') NOT BETWEEN 1 AND 5000 OR
   jsonb_typeof(p->'applicability') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'applicability')<>jsonb_array_length(p->'admissions') OR
   jsonb_typeof(p->'components') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'components') NOT BETWEEN 1 AND 4 OR
   jsonb_typeof(p->'rowRules') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'rowRules') NOT BETWEEN 1 AND 5000 OR
   p->>'recognitionBasis' NOT IN ('period_cost','nominal_cash') OR COALESCE(p->>'currency','')!~'^[A-Z]{3}$'
  THEN RAISE EXCEPTION 'fixed billing mapping policy required' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM business_service_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.service_id=NEW.service_id AND v.id=NEW.service_revision_id AND v.payload_hash=p->'service'->>'payloadHash') OR
   NOT EXISTS(SELECT 1 FROM tca_ledger_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.id=(p->'ledger'->>'id')::uuid AND v.payload_hash=p->'ledger'->>'payloadHash' AND v.boundary_revision_id=(p->'boundary'->>'id')::uuid) OR
   NOT EXISTS(SELECT 1 FROM tca_boundary_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.id=(p->'boundary'->>'id')::uuid AND v.payload_hash=p->'boundary'->>'payloadHash') OR
   NOT EXISTS(SELECT 1 FROM outcome_definition_revisions v WHERE v.organization_id=NEW.organization_id AND v.data_mode=NEW.data_mode AND v.service_id=NEW.service_id AND v.id=(p->'definition'->>'id')::uuid AND v.payload_hash=p->'definition'->>'payloadHash')
  THEN RAISE EXCEPTION 'billing typed fixed reference mismatch' USING ERRCODE='23514'; END IF;
  FOR ref IN SELECT value FROM jsonb_array_elements(p->'admissions') LOOP
   SELECT payload INTO a FROM enterprise_billing_admissions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=(ref->>'id')::uuid AND payload_hash=ref->>'payloadHash';
   IF a IS NULL OR a->>'provider' IS DISTINCT FROM p->>'provider' OR a->>'externalAccountId' IS DISTINCT FROM p->>'externalAccountId' OR a->>'costKind' IS DISTINCT FROM p->>'costKind' OR a->'period'->>'timeZone' IS DISTINCT FROM p->'period'->>'timeZone' OR (a->'period'->>'start')::timestamptz<(p->'period'->>'start')::timestamptz OR (a->'period'->>'end')::timestamptz>(p->'period'->>'end')::timestamptz
   THEN RAISE EXCEPTION 'admission billing scope mismatch' USING ERRCODE='23514'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
