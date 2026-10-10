CREATE TABLE "enterprise_decision_input_snapshots" (
	"ledger_revision_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"input_hash" text NOT NULL,
	"source_manifest_hash" text NOT NULL,
	"source_fingerprint" text NOT NULL,
	"payload_hash" text NOT NULL,
	"document" jsonb NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_decision_input_snapshot_mode" CHECK ("enterprise_decision_input_snapshots"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_decision_input_snapshot_hashes" CHECK ("enterprise_decision_input_snapshots"."input_hash" ~ '^[a-f0-9]{64}$' and "enterprise_decision_input_snapshots"."source_manifest_hash" ~ '^[a-f0-9]{64}$' and "enterprise_decision_input_snapshots"."source_fingerprint" ~ '^[a-f0-9]{64}$' and "enterprise_decision_input_snapshots"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "enterprise_decision_input_snapshots" ADD CONSTRAINT "enterprise_decision_input_snapshots_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_input_snapshots" ADD CONSTRAINT "fk_decision_input_snapshot_ledger" FOREIGN KEY ("organization_id","data_mode","ledger_revision_id","boundary_revision_id") REFERENCES "public"."tca_ledger_revisions"("organization_id","data_mode","id","boundary_revision_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE FUNCTION validate_decision_input_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; m jsonb:=p->'inputManifest'; b tca_boundary_revisions%ROWTYPE;
 ref jsonb; dep jsonb; l jsonb; h text; expected_id uuid; actual_count integer;
BEGIN
 IF p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-service-input-snapshot' OR p->>'version' IS DISTINCT FROM '1' OR
 p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR
 p->>'ledgerRevisionId' IS DISTINCT FROM NEW.ledger_revision_id::text OR p->>'boundaryRevisionId' IS DISTINCT FROM NEW.boundary_revision_id::text OR
 p->>'inputHash' IS DISTINCT FROM NEW.input_hash OR p->>'sourceManifestHash' IS DISTINCT FROM NEW.source_manifest_hash OR
 p->>'sourceFingerprint' IS DISTINCT FROM NEW.source_fingerprint OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR
 p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'capturedAt')::timestamptz IS DISTINCT FROM NEW.captured_at OR
 m->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR m->>'dataMode' IS DISTINCT FROM NEW.data_mode OR
 m->>'policyVersion' IS DISTINCT FROM 'decision-service-inputs/2' OR p->>'costPolicyVersion' IS DISTINCT FROM 'decision-fact-costs/1' OR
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
--> statement-breakpoint
CREATE TRIGGER decision_input_snapshot_validate BEFORE INSERT ON enterprise_decision_input_snapshots FOR EACH ROW EXECUTE FUNCTION validate_decision_input_snapshot();
--> statement-breakpoint
CREATE TRIGGER decision_input_snapshot_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_input_snapshots FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER decision_input_snapshot_no_truncate BEFORE TRUNCATE ON enterprise_decision_input_snapshots FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
