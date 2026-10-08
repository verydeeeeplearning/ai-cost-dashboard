CREATE TABLE "enterprise_evidence_raw_expiry_events" (
	"scope_key" text NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"blob_id" uuid NOT NULL,
	"raw_bytes_hash" text NOT NULL,
	"byte_length" integer NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	CONSTRAINT "ck_raw_expiry_scope" CHECK ("enterprise_evidence_raw_expiry_events"."data_mode"='demo' and "enterprise_evidence_raw_expiry_events"."scope_key"='org:'||"enterprise_evidence_raw_expiry_events"."organization_id"::text||':'||"enterprise_evidence_raw_expiry_events"."data_mode"),
	CONSTRAINT "ck_raw_expiry_hash" CHECK ("enterprise_evidence_raw_expiry_events"."raw_bytes_hash" ~ '^[a-f0-9]{64}$' and "enterprise_evidence_raw_expiry_events"."byte_length" between 0 and 5242880)
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_retention_heads" (
	"scope_key" text NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"capture_revision_id" uuid PRIMARY KEY NOT NULL,
	"current_revision_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	CONSTRAINT "ck_retention_head_scope" CHECK ("enterprise_evidence_retention_heads"."data_mode"='demo' and "enterprise_evidence_retention_heads"."scope_key"='org:'||"enterprise_evidence_retention_heads"."organization_id"::text||':'||"enterprise_evidence_retention_heads"."data_mode"),
	CONSTRAINT "ck_retention_head_generation" CHECK ("enterprise_evidence_retention_heads"."generation">0)
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_retention_policy_revisions" (
	"scope_key" text NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"capture_revision_id" uuid NOT NULL,
	"blob_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"hold" boolean NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_retention_policy_scope" CHECK ("enterprise_evidence_retention_policy_revisions"."data_mode"='demo' and "enterprise_evidence_retention_policy_revisions"."scope_key"='org:'||"enterprise_evidence_retention_policy_revisions"."organization_id"::text||':'||"enterprise_evidence_retention_policy_revisions"."data_mode"),
	CONSTRAINT "ck_retention_policy_revision" CHECK ("enterprise_evidence_retention_policy_revisions"."revision_no">0 and ("enterprise_evidence_retention_policy_revisions"."revision_no"=1)=("enterprise_evidence_retention_policy_revisions"."parent_revision_id" is null))
);
--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_blobs" DROP CONSTRAINT "ck_evidence_blob_bytes";--> statement-breakpoint
DROP INDEX "ux_evidence_blob_hash";--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_blobs" ALTER COLUMN "raw_bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_blobs" ADD COLUMN "retention_generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_expiry_events" ADD CONSTRAINT "fk_raw_expiry_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_expiry_events" ADD CONSTRAINT "fk_raw_expiry_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_expiry_events" ADD CONSTRAINT "fk_raw_expiry_blob" FOREIGN KEY ("scope_key","blob_id") REFERENCES "public"."enterprise_evidence_raw_blobs"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_retention_policy_capture" ON "enterprise_evidence_retention_policy_revisions" USING btree ("scope_key","capture_revision_id","id");--> statement-breakpoint
ALTER TABLE "enterprise_evidence_retention_heads" ADD CONSTRAINT "fk_retention_head_policy" FOREIGN KEY ("scope_key","capture_revision_id","current_revision_id") REFERENCES "public"."enterprise_evidence_retention_policy_revisions"("scope_key","capture_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_retention_policy_revisions" ADD CONSTRAINT "fk_retention_policy_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_retention_policy_revisions" ADD CONSTRAINT "fk_retention_policy_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_retention_policy_revisions" ADD CONSTRAINT "fk_retention_policy_capture" FOREIGN KEY ("scope_key","capture_revision_id") REFERENCES "public"."enterprise_evidence_capture_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_retention_policy_revisions" ADD CONSTRAINT "fk_retention_policy_blob" FOREIGN KEY ("scope_key","blob_id") REFERENCES "public"."enterprise_evidence_raw_blobs"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_raw_expiry_blob" ON "enterprise_evidence_raw_expiry_events" USING btree ("scope_key","blob_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_retention_policy_scope" ON "enterprise_evidence_retention_policy_revisions" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_retention_policy_number" ON "enterprise_evidence_retention_policy_revisions" USING btree ("scope_key","capture_revision_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_blob_hash" ON "enterprise_evidence_raw_blobs" USING btree ("scope_key","raw_bytes_hash") WHERE "enterprise_evidence_raw_blobs"."raw_bytes" is not null;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_blobs" ADD CONSTRAINT "ck_evidence_blob_bytes" CHECK ("enterprise_evidence_raw_blobs"."retention_generation">=0 and "enterprise_evidence_raw_blobs"."byte_length" between 0 and 5242880 and ("enterprise_evidence_raw_blobs"."raw_bytes" is null or (octet_length("enterprise_evidence_raw_blobs"."raw_bytes")="enterprise_evidence_raw_blobs"."byte_length" and encode(sha256("enterprise_evidence_raw_blobs"."raw_bytes"),'hex')="enterprise_evidence_raw_blobs"."raw_bytes_hash")));
--> statement-breakpoint
CREATE FUNCTION validate_evidence_retention_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c enterprise_evidence_capture_revisions%ROWTYPE; b enterprise_evidence_raw_blobs%ROWTYPE; p jsonb:=NEW.payload; parent enterprise_evidence_retention_policy_revisions%ROWTYPE;
BEGIN
 SELECT * INTO c FROM enterprise_evidence_capture_revisions WHERE scope_key=NEW.scope_key AND id=NEW.capture_revision_id;
 SELECT * INTO b FROM enterprise_evidence_raw_blobs WHERE scope_key=NEW.scope_key AND id=NEW.blob_id FOR UPDATE;
 IF c.id IS NULL OR b.id IS NULL OR c.storage_kind<>'native' OR c.blob_id<>b.id OR
  (p->>'format',p->>'version',p->>'id',p->>'organizationId',p->>'dataMode',p->>'captureRevisionId',p->>'blobId',p->>'captureHash',p->>'rawBytesHash',p->>'byteLength',p->>'revisionNo',p->>'parentRevisionId',p->>'createdBy',p->>'payloadHash') IS DISTINCT FROM
  ('ai-cost-dashboard/evidence-retention-policy','1',NEW.id::text,NEW.organization_id::text,NEW.data_mode,c.id::text,b.id::text,c.payload_hash,b.raw_bytes_hash,b.byte_length::text,NEW.revision_no::text,NEW.parent_revision_id::text,NEW.created_by::text,NEW.payload_hash) OR
  (p->>'hold')::boolean IS DISTINCT FROM NEW.hold OR (p->>'expiresAt')::timestamptz IS DISTINCT FROM NEW.expires_at OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR p->>'reasonCode' !~ '^[A-Z][A-Z0-9_]{0,99}$'
 THEN RAISE EXCEPTION 'fixed capture retention metadata required' USING ERRCODE='23514'; END IF;
 IF NEW.parent_revision_id IS NOT NULL THEN
  SELECT * INTO parent FROM enterprise_evidence_retention_policy_revisions WHERE scope_key=NEW.scope_key AND capture_revision_id=NEW.capture_revision_id AND id=NEW.parent_revision_id;
  IF parent.id IS NULL OR parent.revision_no<>NEW.revision_no-1 OR parent.created_at>NEW.created_at THEN RAISE EXCEPTION 'retention revision parent required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER evidence_retention_policy_validate BEFORE INSERT ON enterprise_evidence_retention_policy_revisions FOR EACH ROW EXECUTE FUNCTION validate_evidence_retention_policy();
--> statement-breakpoint
CREATE FUNCTION validate_evidence_retention_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p enterprise_evidence_retention_policy_revisions%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'retention head cannot be deleted' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM enterprise_evidence_retention_policy_revisions WHERE scope_key=NEW.scope_key AND capture_revision_id=NEW.capture_revision_id AND id=NEW.current_revision_id;
 IF p.id IS NULL OR p.organization_id<>NEW.organization_id OR p.data_mode<>NEW.data_mode OR p.revision_no<>NEW.generation THEN RAISE EXCEPTION 'same scope current retention revision required' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND ((NEW.scope_key,NEW.organization_id,NEW.data_mode,NEW.capture_revision_id) IS DISTINCT FROM (OLD.scope_key,OLD.organization_id,OLD.data_mode,OLD.capture_revision_id) OR NEW.generation<>OLD.generation+1 OR p.parent_revision_id IS DISTINCT FROM OLD.current_revision_id) THEN RAISE EXCEPTION 'retention CAS head required' USING ERRCODE='23514'; END IF;
 UPDATE enterprise_evidence_raw_blobs SET retention_generation=retention_generation+1 WHERE scope_key=NEW.scope_key AND id=p.blob_id AND raw_bytes IS NOT NULL;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER evidence_retention_head_validate BEFORE INSERT OR UPDATE OR DELETE ON enterprise_evidence_retention_heads FOR EACH ROW EXECUTE FUNCTION validate_evidence_retention_head();
--> statement-breakpoint
CREATE FUNCTION evidence_raw_expiry_manifest(scope_arg text,blob_arg uuid,at_arg timestamptz) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE manifest jsonb; total integer; valid integer;
BEGIN
 SELECT count(*) INTO total FROM enterprise_evidence_capture_revisions WHERE scope_key=scope_arg AND blob_id=blob_arg;
 SELECT count(*),jsonb_agg(jsonb_build_object('captureRevisionId',c.id::text,'captureHash',c.payload_hash,'policyRevisionId',p.id::text,'policyHash',p.payload_hash) ORDER BY c.id) INTO valid,manifest
 FROM enterprise_evidence_capture_revisions c JOIN enterprise_evidence_retention_heads h ON h.scope_key=c.scope_key AND h.capture_revision_id=c.id
 JOIN enterprise_evidence_retention_policy_revisions p ON p.scope_key=h.scope_key AND p.capture_revision_id=c.id AND p.id=h.current_revision_id
 JOIN enterprise_evidence_source_revisions s ON s.scope_key=c.scope_key AND s.id=c.source_revision_id
 WHERE c.scope_key=scope_arg AND c.blob_id=blob_arg AND c.storage_kind='native' AND NOT p.hold AND p.expires_at<=at_arg AND p.created_at<=at_arg AND p.revision_no=h.generation
 AND (s.source_kind='synthetic_fixture' OR EXISTS(SELECT 1 FROM enterprise_evidence_revisions e WHERE e.scope_key=c.scope_key AND e.capture_revision_id=c.id AND e.synthetic_dependency))
 AND NOT EXISTS(SELECT 1 FROM enterprise_evidence_revisions e WHERE e.scope_key=c.scope_key AND e.capture_revision_id=c.id AND NOT e.synthetic_dependency);
 IF total=0 OR total>1000 OR valid<>total THEN RAISE EXCEPTION 'all synthetic capture policies must expire without hold' USING ERRCODE='23514'; END IF;
 RETURN manifest;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_evidence_raw_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b enterprise_evidence_raw_blobs%ROWTYPE; p jsonb:=NEW.payload;
BEGIN
 SELECT * INTO b FROM enterprise_evidence_raw_blobs WHERE scope_key=NEW.scope_key AND id=NEW.blob_id FOR UPDATE;
 IF b.id IS NULL OR b.data_mode<>'demo' OR b.organization_id IS NULL OR
  (p->>'format',p->>'version',p->>'id',p->>'organizationId',p->>'dataMode',p->>'blobId',p->>'rawBytesHash',p->>'byteLength',p->>'createdBy',p->>'payloadHash') IS DISTINCT FROM
  ('ai-cost-dashboard/evidence-raw-expiry','1',NEW.id::text,NEW.organization_id::text,NEW.data_mode,b.id::text,b.raw_bytes_hash,b.byte_length::text,NEW.created_by::text,NEW.payload_hash) OR
  NEW.raw_bytes_hash<>b.raw_bytes_hash OR NEW.byte_length<>b.byte_length OR (p->>'occurredAt')::timestamptz IS DISTINCT FROM NEW.occurred_at OR NEW.occurred_at>clock_timestamp()+interval '1 second' OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
  p->'captures' IS DISTINCT FROM evidence_raw_expiry_manifest(NEW.scope_key,NEW.blob_id,NEW.occurred_at)
 THEN RAISE EXCEPTION 'registered same scope expiry manifest required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER evidence_raw_expiry_validate BEFORE INSERT ON enterprise_evidence_raw_expiry_events FOR EACH ROW EXECUTE FUNCTION validate_evidence_raw_expiry();
--> statement-breakpoint
DROP TRIGGER ee_blobs_immutable ON enterprise_evidence_raw_blobs;
--> statement-breakpoint
CREATE FUNCTION guard_evidence_raw_blob_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.scope_key,NEW.organization_id,NEW.data_mode,NEW.id,NEW.raw_bytes_hash,NEW.byte_length,NEW.created_at) IS DISTINCT FROM (OLD.scope_key,OLD.organization_id,OLD.data_mode,OLD.id,OLD.raw_bytes_hash,OLD.byte_length,OLD.created_at) THEN RAISE EXCEPTION 'raw blob identity is immutable' USING ERRCODE='23514'; END IF;
 IF OLD.raw_bytes IS NOT NULL AND NEW.raw_bytes IS NOT DISTINCT FROM OLD.raw_bytes AND NEW.retention_generation=OLD.retention_generation+1 THEN RETURN NEW; END IF;
 IF OLD.raw_bytes IS NOT NULL AND NEW.raw_bytes IS NULL AND NEW.retention_generation=OLD.retention_generation AND NEW.data_mode='demo' AND EXISTS(SELECT 1 FROM enterprise_evidence_raw_expiry_events e WHERE e.scope_key=NEW.scope_key AND e.blob_id=NEW.id AND e.raw_bytes_hash=NEW.raw_bytes_hash AND e.byte_length=NEW.byte_length AND e.payload->'captures'=evidence_raw_expiry_manifest(NEW.scope_key,NEW.id,e.occurred_at)) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'only registered expiry may remove raw bytes' USING ERRCODE='23514';
END $$;
--> statement-breakpoint
CREATE TRIGGER ee_blobs_immutable BEFORE UPDATE OR DELETE ON enterprise_evidence_raw_blobs FOR EACH ROW EXECUTE FUNCTION guard_evidence_raw_blob_update();
--> statement-breakpoint
CREATE FUNCTION touch_evidence_capture_retention() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.storage_kind='native' THEN UPDATE enterprise_evidence_raw_blobs SET retention_generation=retention_generation+1 WHERE scope_key=NEW.scope_key AND id=NEW.blob_id AND raw_bytes IS NOT NULL; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER evidence_capture_retention_touch AFTER INSERT ON enterprise_evidence_capture_revisions FOR EACH ROW EXECUTE FUNCTION touch_evidence_capture_retention();
--> statement-breakpoint
CREATE FUNCTION validate_evidence_raw_presence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b enterprise_evidence_raw_blobs%ROWTYPE; e enterprise_evidence_raw_expiry_events%ROWTYPE; blob_arg uuid; scope_arg text;
BEGIN
 IF TG_TABLE_NAME='enterprise_evidence_capture_revisions' OR TG_TABLE_NAME='enterprise_evidence_retention_policy_revisions' THEN blob_arg:=NEW.blob_id; scope_arg:=NEW.scope_key;
 ELSIF TG_TABLE_NAME='enterprise_evidence_retention_heads' THEN SELECT blob_id INTO blob_arg FROM enterprise_evidence_capture_revisions WHERE id=NEW.capture_revision_id AND scope_key=NEW.scope_key; scope_arg:=NEW.scope_key;
 ELSIF TG_TABLE_NAME='enterprise_evidence_raw_expiry_events' THEN blob_arg:=NEW.blob_id; scope_arg:=NEW.scope_key;
 ELSE blob_arg:=NEW.id; scope_arg:=NEW.scope_key; END IF;
 IF blob_arg IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO b FROM enterprise_evidence_raw_blobs WHERE scope_key=scope_arg AND id=blob_arg;
 SELECT * INTO e FROM enterprise_evidence_raw_expiry_events WHERE scope_key=scope_arg AND blob_id=blob_arg;
 IF b.raw_bytes IS NULL THEN
  IF e.id IS NULL OR e.raw_bytes_hash<>b.raw_bytes_hash OR e.byte_length<>b.byte_length OR e.payload->'captures' IS DISTINCT FROM evidence_raw_expiry_manifest(scope_arg,blob_arg,e.occurred_at) THEN RAISE EXCEPTION 'missing bytes require immutable registered expiry' USING ERRCODE='23514'; END IF;
 ELSIF e.id IS NOT NULL THEN RAISE EXCEPTION 'expired raw bytes cannot be restored' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['enterprise_evidence_raw_blobs','enterprise_evidence_capture_revisions','enterprise_evidence_retention_policy_revisions','enterprise_evidence_retention_heads','enterprise_evidence_raw_expiry_events'] LOOP
 EXECUTE format('CREATE CONSTRAINT TRIGGER %I AFTER INSERT OR UPDATE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_evidence_raw_presence()',t||'_presence',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['enterprise_evidence_retention_policy_revisions','enterprise_evidence_raw_expiry_events'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',t||'_immutable',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['enterprise_evidence_retention_policy_revisions','enterprise_evidence_retention_heads','enterprise_evidence_raw_expiry_events'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',t||'_no_truncate',t);
 END LOOP;
END $$;
