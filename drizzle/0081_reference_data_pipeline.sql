CREATE TABLE "pipeline_executions" (
	"run_id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"status" text NOT NULL,
	"payload" jsonb NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_pipeline_stage" CHECK ("pipeline_executions"."stage" in ('collection','validation','publication','manifest','complete')),
	CONSTRAINT "ck_pipeline_status" CHECK ("pipeline_executions"."status" in ('pending','running','retry','held','completed')),
	CONSTRAINT "ck_pipeline_lease" CHECK (("pipeline_executions"."lease_token" is null)=("pipeline_executions"."lease_until" is null)),
	CONSTRAINT "ck_pipeline_payload" CHECK (jsonb_typeof("pipeline_executions"."payload")='object')
);
--> statement-breakpoint
CREATE TABLE "published_data_head" (
	"key" text PRIMARY KEY NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_published_data_head" CHECK ("published_data_head"."key"='public' and "published_data_head"."generation">0)
);
--> statement-breakpoint
CREATE TABLE "published_data_manifests" (
	"snapshot_id" uuid PRIMARY KEY NOT NULL,
	"content_hash" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_published_data_hash" CHECK ("published_data_manifests"."content_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_published_data_content" CHECK (jsonb_typeof("published_data_manifests"."content")='object' and "published_data_manifests"."content"->>'snapshotId'="published_data_manifests"."snapshot_id"::text)
);
--> statement-breakpoint
CREATE TABLE "reference_pipeline_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid,
	"request_id" text NOT NULL,
	"code" text NOT NULL,
	"details" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_pipeline_policies" (
	"source_key" text PRIMARY KEY NOT NULL,
	"policy" jsonb NOT NULL,
	"reviewed_by" uuid NOT NULL,
	"reviewed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_source_pipeline_policy" CHECK (jsonb_typeof("source_pipeline_policies"."policy")='object' and "source_pipeline_policies"."policy"->>'sourceKey'="source_pipeline_policies"."source_key")
);
--> statement-breakpoint
ALTER TABLE "pipeline_executions" ADD CONSTRAINT "pipeline_executions_run_id_ingestion_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."ingestion_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_data_head" ADD CONSTRAINT "published_data_head_snapshot_id_published_data_manifests_snapshot_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."published_data_manifests"("snapshot_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_pipeline_events" ADD CONSTRAINT "reference_pipeline_events_run_id_ingestion_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."ingestion_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_pipeline_policies" ADD CONSTRAINT "source_pipeline_policies_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_pipeline_source_updated" ON "pipeline_executions" USING btree ("source_id","updated_at");--> statement-breakpoint
CREATE INDEX "ix_reference_pipeline_events_run" ON "reference_pipeline_events" USING btree ("run_id","created_at");
--> statement-breakpoint
CREATE FUNCTION reference_pipeline_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'REFERENCE_PIPELINE_IMMUTABLE'; END $$;
--> statement-breakpoint
CREATE TRIGGER published_data_immutable BEFORE UPDATE OR DELETE ON published_data_manifests FOR EACH ROW EXECUTE FUNCTION reference_pipeline_immutable();
--> statement-breakpoint
CREATE TRIGGER reference_pipeline_events_immutable BEFORE UPDATE OR DELETE ON reference_pipeline_events FOR EACH ROW EXECUTE FUNCTION reference_pipeline_immutable();
