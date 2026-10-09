CREATE TABLE "enterprise_contract_recognition_policy_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"contract_entity_id" uuid NOT NULL,
	"contract_revision_id" uuid NOT NULL,
	CONSTRAINT "ck_contract_recognition_version" CHECK ("enterprise_contract_recognition_policy_revisions"."schema_version"=1 and "enterprise_contract_recognition_policy_revisions"."revision_no">0 and "enterprise_contract_recognition_policy_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and "enterprise_contract_recognition_policy_revisions"."data_mode" in ('demo','customer') and (("enterprise_contract_recognition_policy_revisions"."revision_no"=1 and "enterprise_contract_recognition_policy_revisions"."parent_revision_id" is null) or ("enterprise_contract_recognition_policy_revisions"."revision_no">1 and "enterprise_contract_recognition_policy_revisions"."parent_revision_id" is not null)))
);
--> statement-breakpoint
ALTER TABLE "enterprise_contract_recognition_policy_revisions" ADD CONSTRAINT "enterprise_contract_recognition_policy_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_contract_recognition_policy_revisions" ADD CONSTRAINT "enterprise_contract_recognition_policy_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_contract_recognition_policy_revisions" ADD CONSTRAINT "fk_contract_recognition_target" FOREIGN KEY ("organization_id","data_mode","contract_entity_id","contract_revision_id") REFERENCES "public"."enterprise_commercial_contract_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_contract_recognition_scope" ON "enterprise_contract_recognition_policy_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_contract_recognition_owner" ON "enterprise_contract_recognition_policy_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_contract_recognition_number" ON "enterprise_contract_recognition_policy_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_contract_recognition_target" ON "enterprise_contract_recognition_policy_revisions" USING btree ("organization_id","data_mode","contract_revision_id");
--> statement-breakpoint
ALTER TABLE "enterprise_contract_recognition_policy_revisions" ADD CONSTRAINT "fk_contract_recognition_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_contract_recognition_policy_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE FUNCTION validate_contract_recognition_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; keys text[]; previous enterprise_contract_recognition_policy_revisions%ROWTYPE; line jsonb;
BEGIN
 keys:=ARRAY['id','organizationId','dataMode','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','contractRevision','provenance','method','lines'];
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR
  (NEW.id,NEW.organization_id,NEW.data_mode,NEW.entity_id,NEW.revision_no,NEW.parent_revision_id,NEW.schema_version,NEW.payload_hash,NEW.created_at,NEW.created_by,NEW.contract_entity_id,NEW.contract_revision_id)
  IS DISTINCT FROM ((p->>'id')::uuid,(p->>'organizationId')::uuid,p->>'dataMode',(p->>'entityId')::uuid,(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,(p->>'schemaVersion')::integer,p->>'payloadHash',(p->>'createdAt')::timestamptz,(p->>'createdBy')::uuid,(p->'contractRevision'->>'entityId')::uuid,(p->'contractRevision'->>'revisionId')::uuid) OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
  jsonb_typeof(p->'method') IS DISTINCT FROM 'string' OR p->>'method' NOT IN ('as_reported','calendar_days','equal_months') OR
  jsonb_typeof(p->'contractRevision') IS DISTINCT FROM 'object' OR NOT(p->'contractRevision' ?& ARRAY['entityId','revisionId']) OR
  (p->'contractRevision')-ARRAY['entityId','revisionId']<>'{}'::jsonb OR
  jsonb_typeof(p->'provenance') IS DISTINCT FROM 'object' OR NOT(p->'provenance' ?& ARRAY['sourceKind','syntheticDependency']) OR (p->'provenance')-ARRAY['sourceKind','syntheticDependency']<>'{}'::jsonb OR jsonb_typeof(p->'provenance'->'sourceKind') IS DISTINCT FROM 'string' OR p->'provenance'->>'sourceKind' NOT IN ('synthetic_fixture','user_assumption') OR p->'provenance'->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR
  jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines')>10000
 THEN RAISE EXCEPTION 'strict fixed contract recognition payload/hash required' USING ERRCODE='23514'; END IF;
 IF NEW.revision_no>1 THEN
  SELECT * INTO previous FROM enterprise_contract_recognition_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.entity_id AND id=NEW.parent_revision_id;
  IF previous.id IS NULL OR previous.revision_no<>NEW.revision_no-1 OR previous.created_at>NEW.created_at OR previous.contract_entity_id<>NEW.contract_entity_id THEN RAISE EXCEPTION 'previous recognition policy in same contract required' USING ERRCODE='23514'; END IF;
 END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
  keys:=ARRAY['cashEventId','servicePeriod','inclusion','exclusionReason'];
  IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR NOT(line ?& keys) OR line-keys<>'{}'::jsonb OR jsonb_typeof(line->'cashEventId') IS DISTINCT FROM 'string' OR length(line->>'cashEventId') NOT BETWEEN 1 AND 200 OR
   jsonb_typeof(line->'servicePeriod') IS DISTINCT FROM 'object' OR jsonb_typeof(line->'servicePeriod'->'start') IS DISTINCT FROM 'string' OR jsonb_typeof(line->'servicePeriod'->'end') IS DISTINCT FROM 'string' OR jsonb_typeof(line->'servicePeriod'->'timeZone') IS DISTINCT FROM 'string' OR
   (line->'servicePeriod')-ARRAY['start','end','timeZone']<>'{}'::jsonb OR NOT(line->'servicePeriod' ?& ARRAY['start','end','timeZone']) OR
   jsonb_typeof(line->'inclusion') IS DISTINCT FROM 'string' OR line->>'inclusion' NOT IN ('included','excluded') OR (line->>'inclusion'='included' AND line->'exclusionReason' IS DISTINCT FROM 'null'::jsonb) OR
   (line->>'inclusion'='excluded' AND (jsonb_typeof(line->'exclusionReason') IS DISTINCT FROM 'string' OR btrim(line->>'exclusionReason')='' OR length(line->>'exclusionReason')>2000))
  THEN RAISE EXCEPTION 'strict fixed recognition cash event/period required' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER contract_recognition_payload BEFORE INSERT ON enterprise_contract_recognition_policy_revisions FOR EACH ROW EXECUTE FUNCTION validate_contract_recognition_payload();
--> statement-breakpoint
CREATE TRIGGER contract_recognition_immutable BEFORE UPDATE OR DELETE ON enterprise_contract_recognition_policy_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER contract_recognition_no_truncate BEFORE TRUNCATE ON enterprise_contract_recognition_policy_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE FUNCTION validate_contract_recognition_target() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c enterprise_commercial_contract_revisions%ROWTYPE; line jsonb;
BEGIN
 SELECT * INTO c FROM enterprise_commercial_contract_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.contract_entity_id AND id=NEW.contract_revision_id;
 IF c.id IS NULL OR c.payload->>'recognitionPolicyRevisionId' IS DISTINCT FROM NEW.id::text OR c.created_at<>NEW.created_at OR c.created_by<>NEW.created_by OR
  jsonb_array_length(c.payload->'paymentEvents')<>jsonb_array_length(NEW.payload->'lines') OR
  (SELECT count(DISTINCT l->>'cashEventId') FROM jsonb_array_elements(NEW.payload->'lines') l)<>jsonb_array_length(NEW.payload->'lines')
 THEN RAISE EXCEPTION 'exact fixed contract revision/recognition policy required' USING ERRCODE='23514'; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(NEW.payload->'lines') LOOP
  IF NOT EXISTS(SELECT 1 FROM enterprise_commercial_cash_events e WHERE e.organization_id=NEW.organization_id AND e.data_mode=NEW.data_mode AND e.contract_revision_id=c.id AND e.id=line->>'cashEventId') OR
   line->'servicePeriod'->>'timeZone' IS DISTINCT FROM c.time_zone OR (line->'servicePeriod'->>'start')::timestamptz<c.period_start OR (line->'servicePeriod'->>'end')::timestamptz>c.period_end OR (line->'servicePeriod'->>'start')::timestamptz>=(line->'servicePeriod'->>'end')::timestamptz
  THEN RAISE EXCEPTION 'recognition must cover each fixed cash event in contract period' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER contract_recognition_target AFTER INSERT ON enterprise_contract_recognition_policy_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_contract_recognition_target();
--> statement-breakpoint
CREATE FUNCTION validate_commercial_recognition_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.payload->>'recognitionPolicyRevisionId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_contract_recognition_policy_revisions p WHERE p.organization_id=NEW.organization_id AND p.data_mode=NEW.data_mode AND p.id=(NEW.payload->>'recognitionPolicyRevisionId')::uuid AND p.contract_entity_id=NEW.entity_id AND p.contract_revision_id=NEW.id AND p.created_at=NEW.created_at AND p.created_by=NEW.created_by) THEN RAISE EXCEPTION 'fixed recognition policy belongs to this exact contract revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER commercial_recognition_link AFTER INSERT ON enterprise_commercial_contract_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_commercial_recognition_link();
