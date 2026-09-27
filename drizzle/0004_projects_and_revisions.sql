CREATE TABLE "calculation_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"calculation_key" text,
	"calculation_kind" text DEFAULT 'report' NOT NULL,
	"status" text NOT NULL,
	"completeness" text,
	"manifest" jsonb NOT NULL,
	"engine_version" text NOT NULL,
	"engine_artifact_hash" text NOT NULL,
	"catalog_release_id" text NOT NULL,
	"input_hash" text,
	"result_document" jsonb,
	"result_schema_version" integer,
	"result_hash" text,
	"result_summary" jsonb,
	"comparison_basis" jsonb,
	"result_size_bytes" integer,
	"failure_code" text,
	"duration_ms" integer NOT NULL,
	"requested_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_runs_calculation_key" CHECK ("calculation_runs"."calculation_key" is null or "calculation_runs"."calculation_key" ~ '^run-[0-9a-f]{16}$'),
	CONSTRAINT "ck_runs_kind" CHECK ("calculation_runs"."calculation_kind" = 'report'),
	CONSTRAINT "ck_runs_status" CHECK ("calculation_runs"."status" in ('queued', 'running', 'completed', 'failed')),
	CONSTRAINT "ck_runs_completeness" CHECK ("calculation_runs"."completeness" is null or "calculation_runs"."completeness" in ('complete', 'incomplete')),
	CONSTRAINT "ck_runs_input_hash" CHECK ("calculation_runs"."input_hash" is null or "calculation_runs"."input_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_runs_result_hash" CHECK ("calculation_runs"."result_hash" is null or "calculation_runs"."result_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_runs_duration" CHECK ("calculation_runs"."duration_ms" >= 0),
	CONSTRAINT "ck_runs_result_size" CHECK ("calculation_runs"."result_size_bytes" is null or "calculation_runs"."result_size_bytes" >= 0),
	CONSTRAINT "ck_runs_completed" CHECK ("calculation_runs"."status" <> 'completed' or ("calculation_runs"."completeness" is not null and "calculation_runs"."result_document" is not null and "calculation_runs"."result_hash" is not null and "calculation_runs"."result_summary" is not null and "calculation_runs"."comparison_basis" is not null and "calculation_runs"."failure_code" is null)),
	CONSTRAINT "ck_runs_failed" CHECK ("calculation_runs"."status" <> 'failed' or ("calculation_runs"."failure_code" is not null and "calculation_runs"."result_document" is null and "calculation_runs"."completeness" is null)),
	CONSTRAINT "ck_runs_input_required" CHECK ("calculation_runs"."status" = 'failed' or ("calculation_runs"."calculation_key" is not null and "calculation_runs"."input_hash" is not null))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"client" text DEFAULT '' NOT NULL,
	"default_currency" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_by" uuid,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_projects_name" CHECK (char_length("projects"."name") between 1 and 100),
	CONSTRAINT "ck_projects_purpose" CHECK (char_length("projects"."purpose") <= 500),
	CONSTRAINT "ck_projects_client" CHECK (char_length("projects"."client") <= 100),
	CONSTRAINT "ck_projects_currency" CHECK ("projects"."default_currency" in ('USD', 'KRW')),
	CONSTRAINT "ck_projects_status" CHECK ("projects"."status" in ('active', 'archived')),
	CONSTRAINT "ck_projects_archived" CHECK (("projects"."status" = 'archived') = ("projects"."archived_by" is not null and "projects"."archived_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "scenario_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"parent_revision_id" uuid,
	"input" jsonb NOT NULL,
	"input_schema_version" integer NOT NULL,
	"input_hash" text NOT NULL,
	"input_size_bytes" integer NOT NULL,
	"reference_release_id" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"assumptions" jsonb NOT NULL,
	"source" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_revisions_number" CHECK ("scenario_revisions"."number" >= 1),
	CONSTRAINT "ck_revisions_schema_version" CHECK ("scenario_revisions"."input_schema_version" >= 1),
	CONSTRAINT "ck_revisions_input_hash" CHECK ("scenario_revisions"."input_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_revisions_input_size" CHECK ("scenario_revisions"."input_size_bytes" between 0 and 262144),
	CONSTRAINT "ck_revisions_note" CHECK (char_length("scenario_revisions"."note") <= 500),
	CONSTRAINT "ck_revisions_source" CHECK ("scenario_revisions"."source" in ('editor','fork','import','share_link','public_link_copy','experiment'))
);
--> statement-breakpoint
CREATE TABLE "scenarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"latest_revision_id" uuid,
	"latest_revision_number" integer DEFAULT 0 NOT NULL,
	"forked_from_revision_id" uuid,
	"fork_purpose" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_by" uuid,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_scenarios_name" CHECK (char_length("scenarios"."name") between 1 and 100),
	CONSTRAINT "ck_scenarios_status" CHECK ("scenarios"."status" in ('active', 'archived')),
	CONSTRAINT "ck_scenarios_latest_number" CHECK ("scenarios"."latest_revision_number" >= 0),
	CONSTRAINT "ck_scenarios_latest_pair" CHECK (("scenarios"."latest_revision_id" is null) = ("scenarios"."latest_revision_number" = 0)),
	CONSTRAINT "ck_scenarios_fork_pair" CHECK (("scenarios"."forked_from_revision_id" is null) = ("scenarios"."fork_purpose" is null)),
	CONSTRAINT "ck_scenarios_fork_purpose" CHECK ("scenarios"."fork_purpose" is null or "scenarios"."fork_purpose" in ('copy', 'experiment', 'price_refresh')),
	CONSTRAINT "ck_scenarios_archived" CHECK (("scenarios"."status" = 'archived') = ("scenarios"."archived_by" is not null and "scenarios"."archived_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "calculation_runs" ADD CONSTRAINT "calculation_runs_catalog_release_id_reference_releases_id_fk" FOREIGN KEY ("catalog_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calculation_runs" ADD CONSTRAINT "calculation_runs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_revisions" ADD CONSTRAINT "scenario_revisions_reference_release_id_reference_releases_id_fk" FOREIGN KEY ("reference_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_revisions" ADD CONSTRAINT "scenario_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_calculation_runs_org_id" ON "calculation_runs" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_calculation_runs_revision_id" ON "calculation_runs" USING btree ("revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_calculation_runs_key" ON "calculation_runs" USING btree ("revision_id","calculation_key") WHERE "calculation_runs"."status" <> 'failed';--> statement-breakpoint
CREATE INDEX "ix_calculation_runs_org_failed" ON "calculation_runs" USING btree ("organization_id","created_at" DESC NULLS LAST) WHERE "calculation_runs"."status" = 'failed';--> statement-breakpoint
CREATE UNIQUE INDEX "ux_projects_org_id" ON "projects" USING btree ("organization_id","id");--> statement-breakpoint
CREATE INDEX "ix_projects_org_status" ON "projects" USING btree ("organization_id","status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "ux_scenario_revisions_number" ON "scenario_revisions" USING btree ("scenario_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_scenario_revisions_org_id" ON "scenario_revisions" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_scenario_revisions_scenario_id" ON "scenario_revisions" USING btree ("scenario_id","id");--> statement-breakpoint
CREATE INDEX "ix_scenario_revisions_org_hash" ON "scenario_revisions" USING btree ("organization_id","input_hash");--> statement-breakpoint
CREATE INDEX "ix_scenario_revisions_created_by" ON "scenario_revisions" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_scenarios_org_id" ON "scenarios" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_scenarios_project_id" ON "scenarios" USING btree ("project_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_scenarios_active_name" ON "scenarios" USING btree ("project_id","name") WHERE "scenarios"."status" = 'active';--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "fk_scenarios_org_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "projects"("organization_id","id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "scenario_revisions" ADD CONSTRAINT "fk_revisions_org_scenario" FOREIGN KEY ("organization_id","scenario_id") REFERENCES "scenarios"("organization_id","id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "calculation_runs" ADD CONSTRAINT "fk_runs_org_revision" FOREIGN KEY ("organization_id","revision_id") REFERENCES "scenario_revisions"("organization_id","id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "fk_scenarios_latest_revision" FOREIGN KEY ("id","latest_revision_id") REFERENCES "scenario_revisions"("scenario_id","id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "fk_scenarios_fork_revision" FOREIGN KEY ("organization_id","forked_from_revision_id") REFERENCES "scenario_revisions"("organization_id","id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "scenario_revisions" ADD CONSTRAINT "fk_revisions_parent" FOREIGN KEY ("scenario_id","parent_revision_id") REFERENCES "scenario_revisions"("scenario_id","id") ON DELETE restrict;--> statement-breakpoint
CREATE FUNCTION reject_scenario_revision_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'scenario revision is immutable' USING ERRCODE = 'P0001';
END;
$$;--> statement-breakpoint
CREATE TRIGGER scenario_revisions_immutable BEFORE UPDATE OR DELETE ON scenario_revisions
FOR EACH ROW EXECUTE FUNCTION reject_scenario_revision_change();--> statement-breakpoint
CREATE FUNCTION limit_calculation_run_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'calculation run cannot be deleted' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status = 'queued' AND NEW.status = 'running' THEN
    IF to_jsonb(NEW) - 'status' IS NOT DISTINCT FROM to_jsonb(OLD) - 'status' THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.status = 'running' AND NEW.status IN ('completed', 'failed') THEN
    IF to_jsonb(NEW) - ARRAY['status','completeness','result_document','result_schema_version',
                             'result_hash','result_summary','comparison_basis','result_size_bytes',
                             'failure_code','duration_ms']::text[]
       IS NOT DISTINCT FROM
       to_jsonb(OLD) - ARRAY['status','completeness','result_document','result_schema_version',
                             'result_hash','result_summary','comparison_basis','result_size_bytes',
                             'failure_code','duration_ms']::text[] THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'calculation run state transition is not allowed' USING ERRCODE = 'P0001';
END;
$$;--> statement-breakpoint
CREATE TRIGGER calculation_runs_immutable BEFORE UPDATE OR DELETE ON calculation_runs
FOR EACH ROW EXECUTE FUNCTION limit_calculation_run_change();
