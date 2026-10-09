ALTER TABLE "enterprise_billing_mapping_revisions" DROP CONSTRAINT "ck_billing_mapping_revision_demo";--> statement-breakpoint
ALTER TABLE "enterprise_billing_mapping_revisions" ADD CONSTRAINT "ck_billing_mapping_revision_demo" CHECK ("enterprise_billing_mapping_revisions"."data_mode"='demo' and "enterprise_billing_mapping_revisions"."schema_version" in (1,2) and "enterprise_billing_mapping_revisions"."revision_no">=1 and ("enterprise_billing_mapping_revisions"."revision_no"=1)=("enterprise_billing_mapping_revisions"."parent_revision_id" is null) and "enterprise_billing_mapping_revisions"."payload_hash" ~ '^[a-f0-9]{64}$');
--> statement-breakpoint
CREATE FUNCTION validate_billing_counterfactual_mapping() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 c jsonb := NEW.payload->'counterfactual';
 step jsonb;
 fixed jsonb;
 line jsonb;
 run tca_evaluations%ROWTYPE;
 factors text[] := ARRAY['scope','demand','model_mix','price','operations','fx','tax_credits'];
 missing boolean := false;
 i integer;
BEGIN
 IF NEW.schema_version=1 THEN
  IF NEW.payload ? 'counterfactual' THEN RAISE EXCEPTION 'v1 billing mapping has no counterfactual' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.schema_version<>2 OR jsonb_typeof(c) IS DISTINCT FROM 'object' OR
   c - ARRAY['format','engineVersion','engineArtifactHash','policyVersion','syntheticDependency','reproduced','steps'] <> '{}'::jsonb OR
   c->>'format' IS DISTINCT FROM 'billing-counterfactual/1' OR c->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR
   coalesce(c->>'engineArtifactHash','') !~ '^[a-f0-9]{64}$' OR jsonb_typeof(c->'steps') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'invalid fixed billing counterfactual' USING ERRCODE='23514'; END IF;
 IF jsonb_array_length(c->'steps')<>7 THEN RAISE EXCEPTION 'seven ordered counterfactual stages required' USING ERRCODE='23514'; END IF;
 FOR i IN 0..7 LOOP
  IF i=0 THEN fixed:=c->'reproduced';
  ELSE
   step:=c->'steps'->(i-1);
   IF jsonb_typeof(step) IS DISTINCT FROM 'object' OR step - ARRAY['factor','run','reasonCode'] <> '{}'::jsonb OR step->>'factor' IS DISTINCT FROM factors[i]
   THEN RAISE EXCEPTION 'counterfactual stage order or fields mismatch' USING ERRCODE='23514'; END IF;
   fixed:=step->'run';
   IF fixed='null'::jsonb THEN
    IF step->>'reasonCode' IS DISTINCT FROM 'COUNTERFACTUAL_INPUT_UNAVAILABLE' THEN RAISE EXCEPTION 'missing counterfactual reason' USING ERRCODE='23514'; END IF;
    missing:=true;
    CONTINUE;
   END IF;
   IF missing OR step->'reasonCode' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'counterfactual chain cannot skip missing input' USING ERRCODE='23514'; END IF;
  END IF;
  IF jsonb_typeof(fixed) IS DISTINCT FROM 'object' OR
    fixed - ARRAY['runId','inputHash','resultHash','fingerprint','boundary','ledger','costLines'] <> '{}'::jsonb OR
    fixed->'boundary' IS DISTINCT FROM NEW.payload->'boundary' OR jsonb_typeof(fixed->'costLines') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'invalid counterfactual run pin' USING ERRCODE='23514'; END IF;
  IF i=0 AND fixed->'ledger' IS DISTINCT FROM NEW.payload->'ledger' THEN RAISE EXCEPTION 'reproduced plan ledger mismatch' USING ERRCODE='23514'; END IF;
  SELECT * INTO run FROM tca_evaluations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=(fixed->>'runId')::uuid;
  IF NOT FOUND OR run.created_at>NEW.created_at OR
    run.input_hash IS DISTINCT FROM fixed->>'inputHash' OR run.result_hash IS DISTINCT FROM fixed->>'resultHash' OR run.fingerprint IS DISTINCT FROM fixed->>'fingerprint' OR
    run.engine_version IS DISTINCT FROM c->>'engineVersion' OR run.policy_version IS DISTINCT FROM c->>'policyVersion' OR
    coalesce(run.document->>'engineArtifactHash',run.document->'inputManifest'->>'engineArtifactHash') IS DISTINCT FROM c->>'engineArtifactHash' OR
    run.boundary_revision_id IS DISTINCT FROM (fixed->'boundary'->>'id')::uuid OR run.ledger_revision_id IS DISTINCT FROM (fixed->'ledger'->>'id')::uuid OR
    run.document->'inputManifest'->>'boundaryHash' IS DISTINCT FROM fixed->'boundary'->>'payloadHash' OR
    run.document->'inputManifest'->>'ledgerHash' IS DISTINCT FROM fixed->'ledger'->>'payloadHash'
  THEN RAISE EXCEPTION 'counterfactual fixed run scope/hash/engine mismatch' USING ERRCODE='23514'; END IF;
  IF jsonb_array_length(fixed->'costLines') NOT BETWEEN 1 AND 5000 OR
    (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(fixed->'costLines'))<>jsonb_array_length(fixed->'costLines')
  THEN RAISE EXCEPTION 'counterfactual selected lines invalid' USING ERRCODE='23514'; END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(fixed->'costLines') LOOP
   IF line - ARRAY['id','payloadHash'] <> '{}'::jsonb OR NOT EXISTS(
    SELECT 1 FROM jsonb_array_elements(run.document->'inputManifest'->'costLineRevisions') p
    WHERE p->>'id'=line->>'id' AND p->>'hash'=line->>'payloadHash'
   ) THEN RAISE EXCEPTION 'counterfactual fixed cost line mismatch' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF i=0 AND fixed->'costLines' IS DISTINCT FROM NEW.payload->'costLines' THEN RAISE EXCEPTION 'reproduced selected plan mismatch' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER billing_counterfactual_payload BEFORE INSERT ON enterprise_billing_mapping_revisions FOR EACH ROW EXECUTE FUNCTION validate_billing_counterfactual_mapping();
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
   p->>'fixtureId' NOT IN ('B-CASH-BASE','B-CASH-CORRECTED','B-CASH-PARTIAL','B-CASH-TAX-CREDIT') OR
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
--> statement-breakpoint
