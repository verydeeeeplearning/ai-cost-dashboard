CREATE TABLE "comparison_runs" (
	"comparison_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"is_baseline" boolean NOT NULL,
	CONSTRAINT "pk_comparison_runs" PRIMARY KEY("comparison_id","run_id"),
	CONSTRAINT "ck_comparison_runs_position" CHECK ("comparison_runs"."position" between 0 and 9)
);
--> statement-breakpoint
CREATE TABLE "comparisons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text,
	"baseline_run_id" uuid NOT NULL,
	"run_ids" jsonb NOT NULL,
	"reference_fingerprints" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"result_hash" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_comparisons_kind" CHECK ("comparisons"."kind" in ('deployment_options', 'price_refresh', 'assumption_change', 'engine_change', 'mixed_change')),
	CONSTRAINT "ck_comparisons_title" CHECK ("comparisons"."title" is null or char_length("comparisons"."title") between 1 and 120),
	CONSTRAINT "ck_comparisons_result_hash" CHECK ("comparisons"."result_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ck_comparisons_run_ids" CHECK (jsonb_typeof("comparisons"."run_ids") = 'array' and jsonb_array_length("comparisons"."run_ids") between 2 and 10)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_comparisons_org_id" ON "comparisons" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_comparisons_project_id" ON "comparisons" USING btree ("project_id","id");--> statement-breakpoint
ALTER TABLE "comparison_runs" ADD CONSTRAINT "fk_comparison_runs_comparison" FOREIGN KEY ("project_id","comparison_id") REFERENCES "public"."comparisons"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comparison_runs" ADD CONSTRAINT "fk_comparison_runs_org_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comparison_runs" ADD CONSTRAINT "fk_comparison_runs_project_scenario" FOREIGN KEY ("project_id","scenario_id") REFERENCES "public"."scenarios"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comparison_runs" ADD CONSTRAINT "fk_comparison_runs_scenario_revision" FOREIGN KEY ("scenario_id","revision_id") REFERENCES "public"."scenario_revisions"("scenario_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comparison_runs" ADD CONSTRAINT "fk_comparison_runs_revision_run" FOREIGN KEY ("revision_id","run_id") REFERENCES "public"."calculation_runs"("revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comparisons" ADD CONSTRAINT "fk_comparisons_org_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_comparison_runs_position" ON "comparison_runs" USING btree ("comparison_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_comparison_runs_baseline" ON "comparison_runs" USING btree ("comparison_id") WHERE "comparison_runs"."is_baseline";--> statement-breakpoint
CREATE INDEX "ix_comparison_runs_run" ON "comparison_runs" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "ix_comparisons_project" ON "comparisons" USING btree ("project_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE FUNCTION reject_comparison_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '저장한 비교는 변경하거나 삭제할 수 없다' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER comparisons_immutable BEFORE UPDATE OR DELETE ON comparisons
FOR EACH ROW EXECUTE FUNCTION reject_comparison_change();
--> statement-breakpoint
CREATE TRIGGER comparisons_no_truncate BEFORE TRUNCATE ON comparisons
FOR EACH STATEMENT EXECUTE FUNCTION reject_comparison_change();
--> statement-breakpoint
CREATE TRIGGER comparison_runs_immutable BEFORE UPDATE OR DELETE ON comparison_runs
FOR EACH ROW EXECUTE FUNCTION reject_comparison_change();
--> statement-breakpoint
CREATE TRIGGER comparison_runs_no_truncate BEFORE TRUNCATE ON comparison_runs
FOR EACH STATEMENT EXECUTE FUNCTION reject_comparison_change();
--> statement-breakpoint
CREATE FUNCTION check_comparison_runs() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  total integer;
  baselines integer;
  baseline text;
  listed integer;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE is_baseline), max(run_id::text) FILTER (WHERE is_baseline)
    INTO total, baselines, baseline
    FROM comparison_runs WHERE comparison_id = NEW.id;
  SELECT count(*) INTO listed
    FROM jsonb_array_elements_text(NEW.run_ids) AS listed_run(run_id)
    JOIN comparison_runs AS linked
      ON linked.comparison_id = NEW.id AND linked.run_id::text = listed_run.run_id;
  IF total < 2 OR total > 10 OR baselines <> 1 OR baseline <> NEW.baseline_run_id::text
     OR total <> jsonb_array_length(NEW.run_ids) OR listed <> total THEN
    RAISE EXCEPTION '저장 비교는 기준 실행 1개를 포함한 실행 2~10개를 연결해야 한다' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER comparisons_runs_complete AFTER INSERT ON comparisons
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_comparison_runs();
