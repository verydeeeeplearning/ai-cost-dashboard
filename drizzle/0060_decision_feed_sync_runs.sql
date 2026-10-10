CREATE TABLE "enterprise_feed_sync_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sequence" bigserial NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"command_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"through" timestamp with time zone NOT NULL,
	"retry_failed" boolean NOT NULL,
	"generator_version" text NOT NULL,
	"policy_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"state" text NOT NULL,
	"attempt" integer NOT NULL,
	"lease_generation" integer NOT NULL,
	"lease_owner" uuid,
	"lease_until" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"outcome" text,
	"receipt_ids" jsonb NOT NULL,
	"error_code" text,
	CONSTRAINT "ck_feed_sync_scope" CHECK ("enterprise_feed_sync_runs"."data_mode"='demo' and "enterprise_feed_sync_runs"."request_hash" ~ '^[a-f0-9]{64}$' and length("enterprise_feed_sync_runs"."generator_version") between 1 and 200 and length("enterprise_feed_sync_runs"."policy_version") between 1 and 200),
	CONSTRAINT "ck_feed_sync_state" CHECK ("enterprise_feed_sync_runs"."state" in ('queued','running','completed','failed') and "enterprise_feed_sync_runs"."attempt" between 0 and 3 and "enterprise_feed_sync_runs"."lease_generation"="enterprise_feed_sync_runs"."attempt" and "enterprise_feed_sync_runs"."updated_at">="enterprise_feed_sync_runs"."created_at"),
	CONSTRAINT "ck_feed_sync_lifecycle" CHECK (("enterprise_feed_sync_runs"."state"='queued' and "enterprise_feed_sync_runs"."attempt"=0 and "enterprise_feed_sync_runs"."lease_owner" is null and "enterprise_feed_sync_runs"."lease_until" is null and "enterprise_feed_sync_runs"."finished_at" is null and "enterprise_feed_sync_runs"."outcome" is null and "enterprise_feed_sync_runs"."error_code" is null) or ("enterprise_feed_sync_runs"."state"='running' and "enterprise_feed_sync_runs"."attempt">0 and "enterprise_feed_sync_runs"."lease_owner" is not null and "enterprise_feed_sync_runs"."lease_until">"enterprise_feed_sync_runs"."updated_at" and "enterprise_feed_sync_runs"."finished_at" is null and "enterprise_feed_sync_runs"."outcome" is null and "enterprise_feed_sync_runs"."error_code" is null) or ("enterprise_feed_sync_runs"."state"='completed' and "enterprise_feed_sync_runs"."attempt">0 and "enterprise_feed_sync_runs"."lease_owner" is null and "enterprise_feed_sync_runs"."lease_until" is null and "enterprise_feed_sync_runs"."finished_at"="enterprise_feed_sync_runs"."updated_at" and "enterprise_feed_sync_runs"."outcome" in ('checked','backlog','source_error') and "enterprise_feed_sync_runs"."error_code" is null) or ("enterprise_feed_sync_runs"."state"='failed' and "enterprise_feed_sync_runs"."attempt">0 and "enterprise_feed_sync_runs"."lease_owner" is null and "enterprise_feed_sync_runs"."lease_until" is null and "enterprise_feed_sync_runs"."finished_at"="enterprise_feed_sync_runs"."updated_at" and "enterprise_feed_sync_runs"."outcome" is null and "enterprise_feed_sync_runs"."error_code"='FEED_SYNC_FAILED')),
	CONSTRAINT "ck_feed_sync_receipts" CHECK (jsonb_typeof("enterprise_feed_sync_runs"."receipt_ids")='array' and jsonb_array_length("enterprise_feed_sync_runs"."receipt_ids")<=16 and ("enterprise_feed_sync_runs"."state"='completed' or "enterprise_feed_sync_runs"."receipt_ids"='[]'::jsonb)),
	CONSTRAINT "ck_feed_sync_nullable_state" CHECK (("enterprise_feed_sync_runs"."lease_owner" is null)=("enterprise_feed_sync_runs"."lease_until" is null) and ("enterprise_feed_sync_runs"."state"='running')=("enterprise_feed_sync_runs"."lease_owner" is not null) and ("enterprise_feed_sync_runs"."state" in ('completed','failed'))=("enterprise_feed_sync_runs"."finished_at" is not null) and ("enterprise_feed_sync_runs"."state"='completed')=("enterprise_feed_sync_runs"."outcome" is not null) and ("enterprise_feed_sync_runs"."state"='failed')=("enterprise_feed_sync_runs"."error_code" is not null))
);
--> statement-breakpoint
ALTER TABLE "enterprise_feed_sync_runs" ADD CONSTRAINT "enterprise_feed_sync_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_feed_sync_runs" ADD CONSTRAINT "enterprise_feed_sync_runs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_feed_sync_command" ON "enterprise_feed_sync_runs" USING btree ("organization_id","data_mode","requested_by","command_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_feed_sync_active" ON "enterprise_feed_sync_runs" USING btree ("organization_id","data_mode") WHERE "enterprise_feed_sync_runs"."state" in ('queued','running');--> statement-breakpoint
CREATE INDEX "ix_feed_sync_latest" ON "enterprise_feed_sync_runs" USING btree ("organization_id","data_mode","sequence" DESC NULLS LAST);
--> statement-breakpoint
CREATE FUNCTION validate_decision_feed_sync_run() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous enterprise_feed_sync_runs%ROWTYPE; expected_hash text;
BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM 1 FROM organizations WHERE id=NEW.organization_id FOR UPDATE;
  SELECT * INTO previous FROM enterprise_feed_sync_runs WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode ORDER BY sequence DESC LIMIT 1;
  IF FOUND AND (previous.state IN ('queued','running') OR NEW."through"<previous."through") THEN
   RAISE EXCEPTION 'a sync command cannot overlap or rewind' USING ERRCODE='23514';
  END IF;
  IF NEW.state<>'queued' OR NEW.attempt<>0 OR NEW.lease_generation<>0 OR NEW.updated_at<>NEW.created_at THEN
   RAISE EXCEPTION 'sync command starts queued' USING ERRCODE='23514';
  END IF;
  expected_hash := encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object(
   'scope',jsonb_build_object('organizationId',NEW.organization_id::text,'dataMode',NEW.data_mode),
   'through',to_char(NEW."through" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'retryFailed',NEW.retry_failed)), 'UTF8')),'hex');
  IF NEW.request_hash IS DISTINCT FROM expected_hash THEN RAISE EXCEPTION 'sync request hash mismatch' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.id,NEW.sequence,NEW.organization_id,NEW.data_mode,NEW.command_id,NEW.requested_by,NEW.request_hash,NEW."through",NEW.retry_failed,NEW.generator_version,NEW.policy_version,NEW.created_at)
   IS DISTINCT FROM (OLD.id,OLD.sequence,OLD.organization_id,OLD.data_mode,OLD.command_id,OLD.requested_by,OLD.request_hash,OLD."through",OLD.retry_failed,OLD.generator_version,OLD.policy_version,OLD.created_at)
   OR OLD.state='completed' OR NEW.updated_at<OLD.updated_at THEN
   RAISE EXCEPTION 'sync request and completed result are immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.state='running' THEN
   SELECT * INTO previous FROM enterprise_feed_sync_runs WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode ORDER BY sequence DESC LIMIT 1;
   IF previous.id<>OLD.id OR OLD.state NOT IN ('queued','failed','running') OR
    (OLD.state='running' AND OLD.lease_until>NEW.updated_at) OR NEW.attempt<>OLD.attempt+1 OR
    NEW.lease_generation<>OLD.lease_generation+1 OR NEW.lease_until<>NEW.updated_at+interval '120 seconds' THEN
    RAISE EXCEPTION 'sync lease must claim the current eligible command' USING ERRCODE='23514';
   END IF;
  ELSIF NEW.state IN ('completed','failed') THEN
   IF OLD.state<>'running' OR NEW.attempt<>OLD.attempt OR NEW.lease_generation<>OLD.lease_generation OR (OLD.lease_until<=NEW.updated_at AND NOT (NEW.state='failed' AND OLD.attempt=3)) THEN
    RAISE EXCEPTION 'sync completion requires its live lease' USING ERRCODE='23514';
   END IF;
  ELSE RAISE EXCEPTION 'unsupported sync state transition' USING ERRCODE='23514';
  END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.receipt_ids) v WHERE jsonb_typeof(v)<>'string' OR
   NOT EXISTS(SELECT 1 FROM enterprise_fact_batches b WHERE b.id=(v#>>'{}')::uuid AND b.organization_id=NEW.organization_id AND b.data_mode=NEW.data_mode AND (b.requested_through IS NULL OR b.requested_through<=NEW."through")))
   OR (SELECT count(*) FROM jsonb_array_elements(NEW.receipt_ids))<>(SELECT count(DISTINCT v) FROM jsonb_array_elements(NEW.receipt_ids) v) THEN
  RAISE EXCEPTION 'sync receipts must be unique references in the same scope' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER decision_feed_sync_validate BEFORE INSERT OR UPDATE ON enterprise_feed_sync_runs FOR EACH ROW EXECUTE FUNCTION validate_decision_feed_sync_run();
--> statement-breakpoint
CREATE TRIGGER decision_feed_sync_no_delete BEFORE DELETE ON enterprise_feed_sync_runs FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER decision_feed_sync_no_truncate BEFORE TRUNCATE ON enterprise_feed_sync_runs FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
