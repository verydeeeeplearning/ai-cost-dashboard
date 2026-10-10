CREATE TABLE "enterprise_fact_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sequence" bigserial NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"source_id" text NOT NULL,
	"batch_hash" text NOT NULL,
	"status" text NOT NULL,
	"generation" integer NOT NULL,
	"accepted_count" integer NOT NULL,
	"duplicate_count" integer NOT NULL,
	"rejected_count" integer NOT NULL,
	"input_cursor" text,
	"next_cursor" text,
	"watermark" timestamp with time zone,
	"data_through" timestamp with time zone,
	"received_at" timestamp with time zone NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"rejection_code" text,
	"retry_after" timestamp with time zone,
	"manifest" jsonb NOT NULL,
	"quarantined_payload" text,
	CONSTRAINT "ck_fact_batch_counts" CHECK ("enterprise_fact_batches"."accepted_count">=0 and "enterprise_fact_batches"."duplicate_count">=0 and "enterprise_fact_batches"."rejected_count">=0 and "enterprise_fact_batches"."accepted_count"+"enterprise_fact_batches"."duplicate_count"+"enterprise_fact_batches"."rejected_count"<=500 and "enterprise_fact_batches"."generation">=0),
	CONSTRAINT "ck_fact_batch_status" CHECK (("enterprise_fact_batches"."status"='applied' and "enterprise_fact_batches"."rejection_code" is null and "enterprise_fact_batches"."quarantined_payload" is null and "enterprise_fact_batches"."rejected_count"=0) or ("enterprise_fact_batches"."status"='rejected' and "enterprise_fact_batches"."rejection_code" ~ '^[A-Z][A-Z0-9_]{0,99}$' and "enterprise_fact_batches"."quarantined_payload" is not null and "enterprise_fact_batches"."accepted_count"=0 and "enterprise_fact_batches"."duplicate_count"=0)),
	CONSTRAINT "ck_fact_batch_hash" CHECK ("enterprise_fact_batches"."batch_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("enterprise_fact_batches"."manifest")='object')
);
--> statement-breakpoint
CREATE TABLE "enterprise_fact_checkpoints" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"source_id" text NOT NULL,
	"cursor" text,
	"watermark" timestamp with time zone,
	"data_through" timestamp with time zone,
	"generation" integer DEFAULT 0 NOT NULL,
	"last_batch_id" uuid,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_fact_checkpoints_organization_id_data_mode_source_id_pk" PRIMARY KEY("organization_id","data_mode","source_id"),
	CONSTRAINT "ck_fact_checkpoint_scope" CHECK ("enterprise_fact_checkpoints"."data_mode" in ('demo','customer') and "enterprise_fact_checkpoints"."source_id" ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$'),
	CONSTRAINT "ck_fact_checkpoint_generation" CHECK ("enterprise_fact_checkpoints"."generation">=0 and ("enterprise_fact_checkpoints"."last_batch_id" is null)=("enterprise_fact_checkpoints"."generation"=0)),
	CONSTRAINT "ck_fact_checkpoint_cursor" CHECK ("enterprise_fact_checkpoints"."cursor" is null or length("enterprise_fact_checkpoints"."cursor") between 1 and 2048)
);
--> statement-breakpoint
CREATE TABLE "enterprise_fact_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"source_id" text NOT NULL,
	"source_record_key" text NOT NULL,
	"source_revision" text NOT NULL,
	"identity_hash" text NOT NULL,
	"parent_identity_hash" text,
	"kind" text NOT NULL,
	"service_key" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"event_time" timestamp with time zone NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"batch_id" uuid NOT NULL,
	"ingested_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_fact_record_hash" CHECK ("enterprise_fact_records"."identity_hash" ~ '^[a-f0-9]{64}$' and "enterprise_fact_records"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_fact_records"."parent_identity_hash" is null or "enterprise_fact_records"."parent_identity_hash" ~ '^[a-f0-9]{64}$')),
	CONSTRAINT "ck_fact_record_period" CHECK ("enterprise_fact_records"."period_end">"enterprise_fact_records"."period_start" and "enterprise_fact_records"."observed_at">="enterprise_fact_records"."event_time" and "enterprise_fact_records"."ingested_at">="enterprise_fact_records"."observed_at"),
	CONSTRAINT "ck_fact_record_kind" CHECK ("enterprise_fact_records"."kind" in ('usage','billing','outcome','labor','resource','contract','budget','execution','revenue')),
	CONSTRAINT "ck_fact_record_keys" CHECK (length("enterprise_fact_records"."source_record_key") between 1 and 512 and length("enterprise_fact_records"."source_revision") between 1 and 512 and length("enterprise_fact_records"."service_key") between 1 and 512 and jsonb_typeof("enterprise_fact_records"."payload")='object')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_fact_batch_scope" ON "enterprise_fact_batches" USING btree ("organization_id","data_mode","source_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_fact_batch_request" ON "enterprise_fact_batches" USING btree ("organization_id","data_mode","source_id","batch_hash","status");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_fact_batch_generation" ON "enterprise_fact_batches" USING btree ("organization_id","data_mode","source_id","generation") WHERE "enterprise_fact_batches"."status"='applied';--> statement-breakpoint
CREATE UNIQUE INDEX "ux_fact_record_identity" ON "enterprise_fact_records" USING btree ("organization_id","data_mode","source_id","identity_hash");--> statement-breakpoint
ALTER TABLE "enterprise_fact_batches" ADD CONSTRAINT "enterprise_fact_batches_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_fact_batches" ADD CONSTRAINT "fk_fact_batch_stream" FOREIGN KEY ("organization_id","data_mode","source_id") REFERENCES "public"."enterprise_fact_checkpoints"("organization_id","data_mode","source_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_fact_checkpoints" ADD CONSTRAINT "enterprise_fact_checkpoints_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_fact_checkpoints" ADD CONSTRAINT "fk_fact_checkpoint_receipt" FOREIGN KEY ("organization_id","data_mode","source_id","last_batch_id") REFERENCES "public"."enterprise_fact_batches"("organization_id","data_mode","source_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_fact_records" ADD CONSTRAINT "fk_fact_record_batch" FOREIGN KEY ("organization_id","data_mode","source_id","batch_id") REFERENCES "public"."enterprise_fact_batches"("organization_id","data_mode","source_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_fact_batch_history" ON "enterprise_fact_batches" USING btree ("organization_id","data_mode","source_id","sequence" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_fact_record_period" ON "enterprise_fact_records" USING btree ("organization_id","data_mode","service_key","kind","period_start");--> statement-breakpoint
CREATE INDEX "ix_fact_record_batch" ON "enterprise_fact_records" USING btree ("organization_id","data_mode","source_id","batch_id");--> statement-breakpoint
CREATE INDEX "ix_fact_record_parent" ON "enterprise_fact_records" USING btree ("organization_id","data_mode","source_id","parent_identity_hash");
--> statement-breakpoint
-- 원천 개정은 먼저 도착한 정정도 보존합니다. 경제적 최신 개정의 결정은 별도 책임입니다.
CREATE FUNCTION fact_validate_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; b enterprise_fact_batches%ROWTYPE; c enterprise_fact_checkpoints%ROWTYPE; parent_hash text;
BEGIN
 SELECT * INTO b FROM enterprise_fact_batches WHERE id=NEW.batch_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id;
 SELECT * INTO c FROM enterprise_fact_checkpoints WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id FOR UPDATE;
 IF b.id IS NULL OR b.status<>'applied' OR b.generation<>c.generation+1 OR b.received_at<>NEW.ingested_at THEN
  RAISE EXCEPTION 'fact must belong to the open applied batch' USING ERRCODE='23514';
 END IF;
 IF NOT (p ?& array['organizationId','dataMode','schemaVersion','sourceId','sourceRecordKey','sourceRevision','serviceKey','eventTime','observedAt','effectivePeriod','operation','supersedes','sourceKind','syntheticDependency','completeness','missingFields','provenanceRefs','payloadHash','kind','data']) OR
  (p-array['organizationId','dataMode','schemaVersion','sourceId','sourceRecordKey','sourceRevision','serviceKey','eventTime','observedAt','effectivePeriod','operation','supersedes','sourceKind','syntheticDependency','completeness','missingFields','provenanceRefs','payloadHash','kind','data'])<>'{}'::jsonb OR
  p->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR jsonb_typeof(p->'data') IS DISTINCT FROM 'object' OR
  (NEW.organization_id,NEW.data_mode,NEW.source_id,NEW.source_record_key,NEW.source_revision,NEW.kind,NEW.service_key,NEW.payload_hash,NEW.period_start,NEW.period_end,NEW.event_time,NEW.observed_at) IS DISTINCT FROM
  ((p->>'organizationId')::uuid,p->>'dataMode',p->>'sourceId',p->>'sourceRecordKey',p->>'sourceRevision',p->>'kind',p->>'serviceKey',p->>'payloadHash',(p->'effectivePeriod'->>'start')::timestamptz,(p->'effectivePeriod'->>'end')::timestamptz,(p->>'eventTime')::timestamptz,(p->>'observedAt')::timestamptz) OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
  NEW.identity_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(jsonb_build_array(NEW.source_record_key,NEW.source_revision)),'UTF8')),'hex') OR
  b.watermark IS NULL OR NEW.observed_at>b.watermark OR b.data_through IS NULL OR NEW.event_time>b.data_through
 THEN RAISE EXCEPTION 'fact metadata and canonical body must match' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(p->'syntheticDependency') IS DISTINCT FROM 'boolean' OR
  ((NEW.data_mode='demo' OR p->>'sourceKind'='synthetic_fixture') AND p->'syntheticDependency'<>'true'::jsonb) OR
  (p->>'operation') NOT IN ('upsert','correct','cancel') OR
  (p->>'operation'='upsert') IS DISTINCT FROM (p->'supersedes'='null'::jsonb) OR
  (p->>'completeness') NOT IN ('complete','partial') OR jsonb_typeof(p->'missingFields') IS DISTINCT FROM 'array' OR
  jsonb_typeof(p->'provenanceRefs') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'fact provenance and revision operation are required' USING ERRCODE='23514'; END IF;
 IF (p->>'completeness'='complete')<>(jsonb_array_length(p->'missingFields')=0) THEN
  RAISE EXCEPTION 'fact completeness must preserve missing fields' USING ERRCODE='23514';
 END IF;
 IF p->'supersedes'<>'null'::jsonb THEN
  IF jsonb_typeof(p->'supersedes') IS DISTINCT FROM 'object' OR NOT ((p->'supersedes') ?& array['sourceRecordKey','sourceRevision']) OR
   ((p->'supersedes')-array['sourceRecordKey','sourceRevision'])<>'{}'::jsonb THEN
   RAISE EXCEPTION 'fixed parent identity required' USING ERRCODE='23514';
  END IF;
  parent_hash:=encode(sha256(convert_to(catalog_canonical_json(jsonb_build_array(p->'supersedes'->>'sourceRecordKey',p->'supersedes'->>'sourceRevision')),'UTF8')),'hex');
 END IF;
 IF NEW.parent_identity_hash IS DISTINCT FROM parent_hash OR NEW.parent_identity_hash=NEW.identity_hash THEN
  RAISE EXCEPTION 'fact parent must match a different fixed revision' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION fact_validate_batch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE m jsonb:=NEW.manifest; c enterprise_fact_checkpoints%ROWTYPE;
BEGIN
 SELECT * INTO c FROM enterprise_fact_checkpoints WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id FOR UPDATE;
 IF NOT FOUND OR NEW.input_cursor IS DISTINCT FROM c.cursor OR NEW.received_at<c.updated_at OR
  NEW.generation<>c.generation+(CASE WHEN NEW.status='applied' THEN 1 ELSE 0 END) THEN
  RAISE EXCEPTION 'batch must extend its current checkpoint' USING ERRCODE='23514';
 END IF;
 IF NOT (m ?& array['format','version','scope','sourceId','cursor','nextCursor','watermark','dataThrough','records','hasMore']) OR
  (m-array['format','version','scope','sourceId','cursor','nextCursor','watermark','dataThrough','records','hasMore'])<>'{}'::jsonb OR
  m->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-fact-batch' OR m->'version' IS DISTINCT FROM '1'::jsonb OR
  ((m->'scope')-array['organizationId','dataMode']) IS DISTINCT FROM '{}'::jsonb OR
  (NEW.organization_id,NEW.data_mode,NEW.source_id,NEW.input_cursor,NEW.next_cursor,NEW.watermark,NEW.data_through) IS DISTINCT FROM
  ((m->'scope'->>'organizationId')::uuid,m->'scope'->>'dataMode',m->>'sourceId',m->>'cursor',m->>'nextCursor',(m->>'watermark')::timestamptz,(m->>'dataThrough')::timestamptz) OR
  jsonb_typeof(m->'hasMore') IS DISTINCT FROM 'boolean' OR jsonb_typeof(m->'records') IS DISTINCT FROM 'array' OR
  EXISTS(SELECT 1 FROM unnest(array['cursor','nextCursor']) k WHERE jsonb_typeof(m->k) NOT IN ('null','string') OR (m->k<>'null'::jsonb AND length(m->>k) NOT BETWEEN 1 AND 2048)) OR
  NEW.watermark>NEW.received_at OR NEW.data_through>NEW.received_at OR NEW.retry_after<NEW.received_at
 THEN RAISE EXCEPTION 'strict batch manifest and observation bounds required' USING ERRCODE='23514'; END IF;
 IF NEW.status='applied' THEN
  IF jsonb_array_length(m->'records')<>NEW.accepted_count+NEW.duplicate_count OR NEW.retry_after IS NOT NULL OR
   ((NEW.accepted_count>0 OR m->'hasMore'='true'::jsonb) AND NEW.next_cursor IS NOT DISTINCT FROM NEW.input_cursor) OR
   (m->'hasMore'='true'::jsonb AND jsonb_array_length(m->'records')=0) OR
   (c.watermark IS NOT NULL AND (NEW.watermark IS NULL OR NEW.watermark<c.watermark)) OR
   (c.data_through IS NOT NULL AND (NEW.data_through IS NULL OR NEW.data_through<c.data_through)) OR
   EXISTS(SELECT 1 FROM jsonb_array_elements(m->'records') r WHERE jsonb_typeof(r) IS DISTINCT FROM 'object' OR
    NOT (r ?& array['key','revision','hash']) OR (r-array['key','revision','hash'])<>'{}'::jsonb OR
    jsonb_typeof(r->'key') IS DISTINCT FROM 'string' OR jsonb_typeof(r->'revision') IS DISTINCT FROM 'string' OR
    length(r->>'key') NOT BETWEEN 1 AND 512 OR length(r->>'revision') NOT BETWEEN 1 AND 512 OR
    jsonb_typeof(r->'hash') IS DISTINCT FROM 'string' OR (r->>'hash') !~ '^[a-f0-9]{64}$')
  THEN RAISE EXCEPTION 'applied batch must have bounded references and monotonic position' USING ERRCODE='23514'; END IF;
 ELSE
  IF jsonb_array_length(m->'records')<>0 OR octet_length(NEW.quarantined_payload)>2097152 OR
   NEW.batch_hash IS DISTINCT FROM encode(sha256(convert_to(NEW.quarantined_payload,'UTF8')),'hex') THEN
   RAISE EXCEPTION 'quarantine must preserve bounded original text and hash' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION fact_validate_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b enterprise_fact_batches%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.generation<>0 OR NEW.last_batch_id IS NOT NULL OR NEW.cursor IS NOT NULL OR NEW.watermark IS NOT NULL OR NEW.data_through IS NOT NULL THEN
   RAISE EXCEPTION 'new source starts at an empty checkpoint' USING ERRCODE='23514';
  END IF;
 ELSE
  IF (NEW.organization_id,NEW.data_mode,NEW.source_id) IS DISTINCT FROM (OLD.organization_id,OLD.data_mode,OLD.source_id) THEN
   RAISE EXCEPTION 'source identity is immutable' USING ERRCODE='23514';
  END IF;
  SELECT * INTO b FROM enterprise_fact_batches WHERE id=NEW.last_batch_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id AND status='applied';
  IF NOT FOUND OR NEW.generation<>OLD.generation+1 OR b.generation<>NEW.generation OR b.input_cursor IS DISTINCT FROM OLD.cursor OR
   (NEW.cursor,NEW.watermark,NEW.data_through,NEW.updated_at) IS DISTINCT FROM (b.next_cursor,b.watermark,b.data_through,b.received_at) OR NEW.updated_at<OLD.updated_at THEN
   RAISE EXCEPTION 'checkpoint advances only with its applied receipt' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
-- 저장한 사실에서 batch 원문을 재구성해 개수·내용 hash·수집 위치를 함께 검증합니다.
CREATE FUNCTION fact_require_complete_batch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE own_count integer; resolved_count integer; body jsonb;
BEGIN
 SELECT count(*) INTO own_count FROM enterprise_fact_records WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id AND batch_id=NEW.id;
 IF own_count<>NEW.accepted_count THEN RAISE EXCEPTION 'accepted count must equal inserted facts' USING ERRCODE='23514'; END IF;
 IF NEW.status='applied' THEN
  SELECT count(f.id), (NEW.manifest-'records')||jsonb_build_object('records',coalesce(jsonb_agg(f.payload ORDER BY r.ordinality),'[]'::jsonb))
   INTO resolved_count,body
   FROM jsonb_array_elements(NEW.manifest->'records') WITH ORDINALITY r(value,ordinality)
   LEFT JOIN enterprise_fact_records f ON f.organization_id=NEW.organization_id AND f.data_mode=NEW.data_mode AND f.source_id=NEW.source_id
    AND f.identity_hash=encode(sha256(convert_to(catalog_canonical_json(jsonb_build_array(r.value->>'key',r.value->>'revision')),'UTF8')),'hex')
    AND f.payload_hash=r.value->>'hash' AND f.source_record_key=r.value->>'key' AND f.source_revision=r.value->>'revision';
  IF resolved_count<>NEW.accepted_count+NEW.duplicate_count OR
   NEW.batch_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(body),'UTF8')),'hex') OR
   NOT EXISTS(SELECT 1 FROM enterprise_fact_checkpoints WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id AND generation>=NEW.generation AND last_batch_id IS NOT NULL) OR
   EXISTS(SELECT 1 FROM enterprise_fact_records f WHERE f.batch_id=NEW.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.manifest->'records') r WHERE r->>'key'=f.source_record_key AND r->>'revision'=f.source_revision AND r->>'hash'=f.payload_hash))
  THEN RAISE EXCEPTION 'batch facts, canonical hash and checkpoint must commit together' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER fact_record_validate BEFORE INSERT ON enterprise_fact_records FOR EACH ROW EXECUTE FUNCTION fact_validate_record();
--> statement-breakpoint
CREATE TRIGGER fact_batch_validate BEFORE INSERT ON enterprise_fact_batches FOR EACH ROW EXECUTE FUNCTION fact_validate_batch();
--> statement-breakpoint
CREATE TRIGGER fact_checkpoint_validate BEFORE INSERT OR UPDATE ON enterprise_fact_checkpoints FOR EACH ROW EXECUTE FUNCTION fact_validate_checkpoint();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER fact_batch_complete AFTER INSERT ON enterprise_fact_batches DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fact_require_complete_batch();
--> statement-breakpoint
CREATE TRIGGER fact_record_immutable BEFORE UPDATE OR DELETE ON enterprise_fact_records FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER fact_record_no_truncate BEFORE TRUNCATE ON enterprise_fact_records FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER fact_batch_immutable BEFORE UPDATE OR DELETE ON enterprise_fact_batches FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER fact_batch_no_truncate BEFORE TRUNCATE ON enterprise_fact_batches FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER fact_checkpoint_no_delete BEFORE DELETE ON enterprise_fact_checkpoints FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER fact_checkpoint_no_truncate BEFORE TRUNCATE ON enterprise_fact_checkpoints FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
