CREATE TABLE "enterprise_feed_mapping_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"source_id" text NOT NULL,
	"service_key" text NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"command_id" uuid NOT NULL,
	"request_hash" text NOT NULL,
	CONSTRAINT "ck_feed_mapping_revision" CHECK ("enterprise_feed_mapping_revisions"."revision_no">0 and ("enterprise_feed_mapping_revisions"."revision_no"=1)=("enterprise_feed_mapping_revisions"."parent_revision_id" is null) and "enterprise_feed_mapping_revisions"."id"<>"enterprise_feed_mapping_revisions"."entity_id" and "enterprise_feed_mapping_revisions"."id" is distinct from "enterprise_feed_mapping_revisions"."parent_revision_id"),
	CONSTRAINT "ck_feed_mapping_hash" CHECK ("enterprise_feed_mapping_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and "enterprise_feed_mapping_revisions"."request_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("enterprise_feed_mapping_revisions"."payload")='object'),
	CONSTRAINT "ck_feed_mapping_key" CHECK (length("enterprise_feed_mapping_revisions"."service_key") between 1 and 512)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_feed_mapping_scope" ON "enterprise_feed_mapping_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_feed_mapping_revision" ON "enterprise_feed_mapping_revisions" USING btree ("organization_id","data_mode","source_id","service_key","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_feed_mapping_command" ON "enterprise_feed_mapping_revisions" USING btree ("organization_id","data_mode","created_by","command_id");--> statement-breakpoint
ALTER TABLE "enterprise_feed_mapping_revisions" ADD CONSTRAINT "enterprise_feed_mapping_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_feed_mapping_revisions" ADD CONSTRAINT "fk_feed_mapping_source" FOREIGN KEY ("organization_id","data_mode","source_id") REFERENCES "public"."enterprise_fact_checkpoints"("organization_id","data_mode","source_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_feed_mapping_revisions" ADD CONSTRAINT "fk_feed_mapping_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_feed_mapping_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_feed_mapping_head" ON "enterprise_feed_mapping_revisions" USING btree ("organization_id","data_mode","source_id","service_key","revision_no" DESC NULLS LAST);
--> statement-breakpoint
CREATE FUNCTION validate_decision_feed_mapping() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; previous enterprise_feed_mapping_revisions%ROWTYPE; segment jsonb; recipient jsonb; fields jsonb; request jsonb; starts timestamptz; ends timestamptz; previous_end timestamptz; share_sum numeric; ids uuid[]; service business_service_revisions%ROWTYPE;
BEGIN
 PERFORM 1 FROM enterprise_fact_checkpoints WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'registered mapping source required' USING ERRCODE='23514'; END IF;
 SELECT * INTO previous FROM enterprise_feed_mapping_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND source_id=NEW.source_id AND service_key=NEW.service_key ORDER BY revision_no DESC LIMIT 1;
 IF NEW.revision_no<>coalesce(previous.revision_no,0)+1 OR NEW.parent_revision_id IS DISTINCT FROM previous.id OR
  (previous.id IS NOT NULL AND (NEW.entity_id<>previous.entity_id OR NEW.created_at<previous.created_at OR (previous.payload->'syntheticDependency'='true'::jsonb AND p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb))) OR
  EXISTS(SELECT 1 FROM enterprise_feed_mapping_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.entity_id AND (source_id<>NEW.source_id OR service_key<>NEW.service_key))
 THEN RAISE EXCEPTION 'mapping must extend its fixed source policy' USING ERRCODE='23514'; END IF;
 IF NOT (p ?& array['organizationId','dataMode','id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','sourceId','serviceKey','segments','reason','syntheticDependency']) OR
  (p-array['organizationId','dataMode','id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy','sourceId','serviceKey','segments','reason','syntheticDependency'])<>'{}'::jsonb OR
  (NEW.id,NEW.organization_id,NEW.data_mode,NEW.entity_id,NEW.source_id,NEW.service_key,NEW.revision_no,NEW.parent_revision_id,NEW.payload_hash,NEW.created_at,NEW.created_by) IS DISTINCT FROM
  ((p->>'id')::uuid,(p->>'organizationId')::uuid,p->>'dataMode',(p->>'entityId')::uuid,p->>'sourceId',p->>'serviceKey',(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,p->>'payloadHash',(p->>'createdAt')::timestamptz,(p->>'createdBy')::uuid) OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
  p->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR jsonb_typeof(p->'syntheticDependency') IS DISTINCT FROM 'boolean' OR
  (NEW.data_mode='demo' AND p->'syntheticDependency'<>'true'::jsonb) OR
  jsonb_typeof(p->'reason') IS DISTINCT FROM 'string' OR length(btrim(p->>'reason')) NOT BETWEEN 1 AND 2000 OR
  jsonb_typeof(p->'segments') IS DISTINCT FROM 'array' OR octet_length(p::text)>524288
 THEN RAISE EXCEPTION 'strict mapping metadata and canonical hash required' USING ERRCODE='23514'; END IF;
 IF jsonb_array_length(p->'segments')>32 THEN RAISE EXCEPTION 'mapping segment limit exceeded' USING ERRCODE='23514'; END IF;
 fields:=jsonb_build_object('segments',p->'segments','reason',p->'reason','syntheticDependency',p->'syntheticDependency');
 request:=jsonb_build_object('scope',jsonb_build_object('organizationId',NEW.organization_id::text,'dataMode',NEW.data_mode),'sourceId',NEW.source_id,'serviceKey',NEW.service_key,'expectedRevisionId',NEW.parent_revision_id::text,'expectedGeneration',NEW.revision_no-1,'fields',fields);
 IF NEW.request_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(request),'UTF8')),'hex') THEN RAISE EXCEPTION 'mapping command must describe the fixed input' USING ERRCODE='23514'; END IF;
 FOR segment IN SELECT value FROM jsonb_array_elements(p->'segments') LOOP
  IF jsonb_typeof(segment) IS DISTINCT FROM 'object' OR NOT (segment ?& array['period','moneyMinorUnit','quantityMinorUnit','recipients']) OR
   (segment-array['period','moneyMinorUnit','quantityMinorUnit','recipients'])<>'{}'::jsonb OR
   jsonb_typeof(segment->'period') IS DISTINCT FROM 'object' OR NOT ((segment->'period') ?& array['start','end','timeZone']) OR
   ((segment->'period')-array['start','end','timeZone'])<>'{}'::jsonb OR
   EXISTS(SELECT 1 FROM unnest(array['start','end','timeZone']) k WHERE jsonb_typeof(segment->'period'->k) IS DISTINCT FROM 'string') OR
   jsonb_typeof(segment->'recipients') IS DISTINCT FROM 'array' OR
   EXISTS(SELECT 1 FROM unnest(array['moneyMinorUnit','quantityMinorUnit']) k WHERE jsonb_typeof(segment->k) IS DISTINCT FROM 'string' OR length(segment->>k)>40 OR (segment->>k) !~ '^(0|[1-9][0-9]*)(\.[0-9]{0,11}[1-9])?$')
  THEN RAISE EXCEPTION 'typed mapping periods and allocation fields required' USING ERRCODE='23514'; END IF;
  starts:=(segment->'period'->>'start')::timestamptz; ends:=(segment->'period'->>'end')::timestamptz;
  IF ends<=starts OR (previous_end IS NOT NULL AND starts<previous_end) OR (segment->>'moneyMinorUnit')::numeric<=0 OR (segment->>'quantityMinorUnit')::numeric<=0 OR jsonb_array_length(segment->'recipients')>64 THEN
   RAISE EXCEPTION 'mapping periods must not overlap and units must be positive' USING ERRCODE='23514';
  END IF;
  previous_end:=ends; share_sum:=0; ids:=array[]::uuid[];
  FOR recipient IN SELECT value FROM jsonb_array_elements(segment->'recipients') LOOP
   IF jsonb_typeof(recipient) IS DISTINCT FROM 'object' OR NOT (recipient ?& array['serviceId','serviceRevisionId','share']) OR
    (recipient-array['serviceId','serviceRevisionId','share'])<>'{}'::jsonb OR jsonb_typeof(recipient->'share') IS DISTINCT FROM 'string' OR
    (recipient->>'share') !~ '^(0|1)(\.[0-9]{0,11}[1-9])?$' OR (recipient->>'share')::numeric>1 OR (recipient->>'serviceId')::uuid=ANY(ids)
   THEN RAISE EXCEPTION 'mapping allocation shares must be unique and bounded' USING ERRCODE='23514'; END IF;
   ids:=array_append(ids,(recipient->>'serviceId')::uuid); share_sum:=share_sum+(recipient->>'share')::numeric;
   PERFORM 1 FROM business_services s WHERE s.organization_id=NEW.organization_id AND s.data_mode=NEW.data_mode AND s.id=(recipient->>'serviceId')::uuid AND s.archived_at IS NULL FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'active mapping service in the same scope required' USING ERRCODE='23514'; END IF;
   SELECT * INTO service FROM business_service_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=(recipient->>'serviceId')::uuid AND id=(recipient->>'serviceRevisionId')::uuid;
   IF NOT FOUND OR service.lifecycle_state='retired' OR service.period_start>starts OR service.period_end<ends OR service.payload->'effectivePeriod'->>'timeZone' IS DISTINCT FROM segment->'period'->>'timeZone' THEN
    RAISE EXCEPTION 'mapping service revision must cover the same period and timezone' USING ERRCODE='23514';
   END IF;
  END LOOP;
  IF share_sum>1 THEN RAISE EXCEPTION 'mapping allocation sum cannot exceed one' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER decision_feed_mapping_validate BEFORE INSERT ON enterprise_feed_mapping_revisions FOR EACH ROW EXECUTE FUNCTION validate_decision_feed_mapping();
--> statement-breakpoint
CREATE TRIGGER decision_feed_mapping_immutable BEFORE UPDATE OR DELETE ON enterprise_feed_mapping_revisions FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER decision_feed_mapping_no_truncate BEFORE TRUNCATE ON enterprise_feed_mapping_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
