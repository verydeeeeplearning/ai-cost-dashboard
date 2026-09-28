CREATE TABLE "budget_baselines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"status" text DEFAULT 'approved' NOT NULL,
	"snapshot" jsonb NOT NULL,
	"previous_baseline_id" uuid,
	"approved_by" uuid NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	"approval_reason" text NOT NULL,
	"superseded_by" uuid,
	"superseded_at" timestamp with time zone,
	"withdrawn_by" uuid,
	"withdrawn_at" timestamp with time zone,
	"withdrawal_reason" text,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_budget_baselines_status" CHECK ("budget_baselines"."status" in ('approved', 'superseded', 'withdrawn')),
	CONSTRAINT "ck_budget_baselines_approval_reason" CHECK (char_length(btrim("budget_baselines"."approval_reason")) between 1 and 500),
	CONSTRAINT "ck_budget_baselines_withdrawal_reason" CHECK ("budget_baselines"."withdrawal_reason" is null or char_length(btrim("budget_baselines"."withdrawal_reason")) between 1 and 500),
	CONSTRAINT "ck_budget_baselines_superseded" CHECK (("budget_baselines"."status" = 'superseded' and "budget_baselines"."superseded_by" is not null and "budget_baselines"."superseded_at" is not null) or ("budget_baselines"."status" <> 'superseded' and "budget_baselines"."superseded_by" is null and "budget_baselines"."superseded_at" is null)),
	CONSTRAINT "ck_budget_baselines_withdrawn" CHECK (("budget_baselines"."status" = 'withdrawn' and "budget_baselines"."withdrawn_by" is not null and "budget_baselines"."withdrawn_at" is not null and "budget_baselines"."withdrawal_reason" is not null) or ("budget_baselines"."status" <> 'withdrawn' and "budget_baselines"."withdrawn_by" is null and "budget_baselines"."withdrawn_at" is null and "budget_baselines"."withdrawal_reason" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_budget_baselines_project_id" ON "budget_baselines" USING btree ("project_id","id");--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "budget_baselines_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "budget_baselines_withdrawn_by_users_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "fk_budget_baselines_org_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "fk_budget_baselines_project_scenario" FOREIGN KEY ("project_id","scenario_id") REFERENCES "public"."scenarios"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "fk_budget_baselines_scenario_revision" FOREIGN KEY ("scenario_id","revision_id") REFERENCES "public"."scenario_revisions"("scenario_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "fk_budget_baselines_revision_run" FOREIGN KEY ("revision_id","run_id") REFERENCES "public"."calculation_runs"("revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_baselines" ADD CONSTRAINT "fk_budget_baselines_previous" FOREIGN KEY ("project_id","previous_baseline_id") REFERENCES "public"."budget_baselines"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_budget_baselines_approved" ON "budget_baselines" USING btree ("project_id") WHERE "budget_baselines"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "ix_budget_baselines_project" ON "budget_baselines" USING btree ("project_id","approved_at" DESC NULLS LAST,"id" DESC NULLS LAST);
--> statement-breakpoint
ALTER TABLE budget_baselines ADD CONSTRAINT fk_budget_baselines_superseded
FOREIGN KEY (project_id, superseded_by) REFERENCES budget_baselines(project_id, id)
ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE FUNCTION check_budget_baseline_transition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allowed_columns text[];
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION '승인 예산 기록은 삭제할 수 없다' USING ERRCODE = '55000';
  END IF;
  IF OLD.status = 'approved' AND NEW.status = 'superseded' THEN
    allowed_columns := ARRAY['status', 'superseded_by', 'superseded_at'];
  ELSIF OLD.status = 'approved' AND NEW.status = 'withdrawn' THEN
    allowed_columns := ARRAY['status', 'withdrawn_by', 'withdrawn_at', 'withdrawal_reason'];
  ELSE
    RAISE EXCEPTION '승인 예산의 상태 전이가 허용되지 않는다' USING ERRCODE = '55000';
  END IF;
  IF (to_jsonb(NEW) - allowed_columns) IS DISTINCT FROM (to_jsonb(OLD) - allowed_columns) THEN
    RAISE EXCEPTION '승인 예산의 불변 기록은 바꿀 수 없다' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER budget_baselines_transition BEFORE UPDATE OR DELETE ON budget_baselines
FOR EACH ROW EXECUTE FUNCTION check_budget_baseline_transition();
--> statement-breakpoint
CREATE TRIGGER budget_baselines_no_truncate BEFORE TRUNCATE ON budget_baselines
FOR EACH STATEMENT EXECUTE FUNCTION check_budget_baseline_transition();
