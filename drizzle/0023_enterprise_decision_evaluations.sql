CREATE TABLE "enterprise_decision_alternative_components" (
	"organization_id" uuid NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid NOT NULL,
	"service_id" uuid,
	"service_revision_id" uuid,
	"execution_kind" text,
	"calculation_run_id" uuid,
	"scenario_revision_id" uuid,
	"execution_result_hash" text,
	CONSTRAINT "enterprise_decision_alternative_components_alternative_revision_id_id_pk" PRIMARY KEY("alternative_revision_id","id"),
	CONSTRAINT "ck_enterprise_alternative_component_service" CHECK (("enterprise_decision_alternative_components"."service_id" is null) = ("enterprise_decision_alternative_components"."service_revision_id" is null)),
	CONSTRAINT "ck_enterprise_alternative_component_execution" CHECK (("enterprise_decision_alternative_components"."execution_kind" is null and "enterprise_decision_alternative_components"."calculation_run_id" is null and "enterprise_decision_alternative_components"."scenario_revision_id" is null and "enterprise_decision_alternative_components"."execution_result_hash" is null) or ("enterprise_decision_alternative_components"."execution_kind" = 'calculation_run' and "enterprise_decision_alternative_components"."calculation_run_id" is not null and "enterprise_decision_alternative_components"."scenario_revision_id" is not null and "enterprise_decision_alternative_components"."execution_result_hash" ~ '^[a-f0-9]{64}$'))
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_alternative_cost_refs" (
	"organization_id" uuid NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid NOT NULL,
	"economic_event_id" uuid NOT NULL,
	"source_line_key" text NOT NULL,
	"recognition_basis" text NOT NULL,
	"inclusion" text NOT NULL,
	"included_in_economic_event_id" uuid,
	CONSTRAINT "enterprise_decision_alternative_cost_refs_alternative_revision_id_id_pk" PRIMARY KEY("alternative_revision_id","id"),
	CONSTRAINT "ck_enterprise_alternative_cost_basis" CHECK ("enterprise_decision_alternative_cost_refs"."recognition_basis" in ('cash','period_cost','commitment','incremental','avoidable')),
	CONSTRAINT "ck_enterprise_alternative_cost_inclusion" CHECK ("enterprise_decision_alternative_cost_refs"."inclusion" in ('included','excluded','unknown'))
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_alternatives" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_alternative_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"alternative_id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"name" text NOT NULL,
	"change_type" text NOT NULL,
	"currency" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"outcome_definition_revision_id" uuid,
	"requirement_revision_id" uuid,
	"synthetic_dependency" boolean NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_enterprise_alternative_revision_no" CHECK ("enterprise_decision_alternative_revisions"."revision_no" >= 1 and ("enterprise_decision_alternative_revisions"."revision_no" = 1) = ("enterprise_decision_alternative_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_enterprise_alternative_revision_ids" CHECK ("enterprise_decision_alternative_revisions"."id" <> "enterprise_decision_alternative_revisions"."alternative_id" and "enterprise_decision_alternative_revisions"."id" is distinct from "enterprise_decision_alternative_revisions"."parent_revision_id"),
	CONSTRAINT "ck_enterprise_alternative_revision_schema" CHECK ("enterprise_decision_alternative_revisions"."schema_version" = 1),
	CONSTRAINT "ck_enterprise_alternative_revision_hash" CHECK ("enterprise_decision_alternative_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_enterprise_alternative_revision_period" CHECK ("enterprise_decision_alternative_revisions"."period_start" < "enterprise_decision_alternative_revisions"."period_end"),
	CONSTRAINT "ck_enterprise_alternative_revision_currency" CHECK ("enterprise_decision_alternative_revisions"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ck_enterprise_alternative_revision_payload" CHECK (jsonb_typeof("enterprise_decision_alternative_revisions"."payload") = 'object')
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_case_alternatives" (
	"organization_id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	"display_order" integer NOT NULL,
	CONSTRAINT "enterprise_decision_case_alternatives_case_revision_id_alternative_revision_id_pk" PRIMARY KEY("case_revision_id","alternative_revision_id"),
	CONSTRAINT "ck_enterprise_case_alternative_order" CHECK ("enterprise_decision_case_alternatives"."display_order" >= 0)
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_case_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"name" text NOT NULL,
	"state" text NOT NULL,
	"baseline_alternative_revision_id" uuid,
	"outcome_definition_revision_id" uuid,
	"requirement_revision_id" uuid,
	"cost_boundary_revision_id" uuid,
	"review_policy_revision_id" uuid,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"currency" text NOT NULL,
	"cost_basis" text NOT NULL,
	"deadline" timestamp with time zone,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_enterprise_case_revision_no" CHECK ("enterprise_decision_case_revisions"."revision_no" >= 1 and ("enterprise_decision_case_revisions"."revision_no" = 1) = ("enterprise_decision_case_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_enterprise_case_revision_ids" CHECK ("enterprise_decision_case_revisions"."id" <> "enterprise_decision_case_revisions"."case_id" and "enterprise_decision_case_revisions"."id" is distinct from "enterprise_decision_case_revisions"."parent_revision_id"),
	CONSTRAINT "ck_enterprise_case_revision_schema" CHECK ("enterprise_decision_case_revisions"."schema_version" = 1),
	CONSTRAINT "ck_enterprise_case_revision_hash" CHECK ("enterprise_decision_case_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_enterprise_case_revision_period" CHECK ("enterprise_decision_case_revisions"."period_start" < "enterprise_decision_case_revisions"."period_end"),
	CONSTRAINT "ck_enterprise_case_revision_basis" CHECK ("enterprise_decision_case_revisions"."cost_basis" in ('cash','period_cost') and "enterprise_decision_case_revisions"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ck_enterprise_case_revision_payload" CHECK (jsonb_typeof("enterprise_decision_case_revisions"."payload") = 'object')
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_case_service_targets" (
	"organization_id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	CONSTRAINT "enterprise_decision_case_service_targets_case_revision_id_service_id_pk" PRIMARY KEY("case_revision_id","service_id")
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_cases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_cases_mode" CHECK ("enterprise_decision_cases"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_cases_head" CHECK ("enterprise_decision_cases"."generation" >= 0 and ("enterprise_decision_cases"."current_revision_id" is null) = ("enterprise_decision_cases"."generation" = 0)),
	CONSTRAINT "ck_enterprise_cases_updated" CHECK ("enterprise_decision_cases"."updated_at" >= "enterprise_decision_cases"."created_at")
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_evaluation_alternatives" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	CONSTRAINT "enterprise_decision_evaluation_alternatives_evaluation_run_id_alternative_revision_id_pk" PRIMARY KEY("evaluation_run_id","alternative_revision_id")
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_evaluations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"baseline_alternative_revision_id" uuid NOT NULL,
	"format" text NOT NULL,
	"version" integer NOT NULL,
	"engine_version" text NOT NULL,
	"fingerprint" text NOT NULL,
	"input_manifest_hash" text NOT NULL,
	"result_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_enterprise_evaluation_format" CHECK ("enterprise_decision_evaluations"."format" = 'ai-cost-dashboard/decision-evaluation' and "enterprise_decision_evaluations"."version" = 1 and "enterprise_decision_evaluations"."engine_version" = 'enterprise-decision-1.0.0'),
	CONSTRAINT "ck_enterprise_evaluation_hashes" CHECK ("enterprise_decision_evaluations"."fingerprint" ~ '^[a-f0-9]{64}$' and "enterprise_decision_evaluations"."input_manifest_hash" ~ '^[a-f0-9]{64}$' and "enterprise_decision_evaluations"."result_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_enterprise_evaluation_payload" CHECK (jsonb_typeof("enterprise_decision_evaluations"."payload") = 'object')
);

--> statement-breakpoint

CREATE TABLE "enterprise_decision_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"selection_type" text NOT NULL,
	"selected_alternative_revision_id" uuid,
	"supersedes_record_id" uuid,
	"payload" jsonb NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"recorded_by" uuid NOT NULL,
	CONSTRAINT "ck_enterprise_decision_record_selection" CHECK (("enterprise_decision_records"."selection_type" = 'select' and "enterprise_decision_records"."selected_alternative_revision_id" is not null) or ("enterprise_decision_records"."selection_type" in ('defer','reject') and "enterprise_decision_records"."selected_alternative_revision_id" is null)),
	CONSTRAINT "ck_enterprise_decision_record_payload" CHECK (jsonb_typeof("enterprise_decision_records"."payload") = 'object')
);

--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_alternative_component_scope" ON "enterprise_decision_alternative_components" USING btree ("organization_id","alternative_revision_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_alternative_identity_scope" ON "enterprise_decision_alternatives" USING btree ("organization_id","id","data_mode");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_alternative_revision_scope" ON "enterprise_decision_alternative_revisions" USING btree ("organization_id","alternative_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_alternative_revision_case" ON "enterprise_decision_alternative_revisions" USING btree ("organization_id","case_revision_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_alternative_revision_scope_id" ON "enterprise_decision_alternative_revisions" USING btree ("organization_id","id","data_mode");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_alternative_revision_no" ON "enterprise_decision_alternative_revisions" USING btree ("organization_id","alternative_id","revision_no");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_case_alternative_order" ON "enterprise_decision_case_alternatives" USING btree ("case_revision_id","display_order");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_case_revision_scope" ON "enterprise_decision_case_revisions" USING btree ("organization_id","case_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_case_revision_scope_id" ON "enterprise_decision_case_revisions" USING btree ("organization_id","id","data_mode");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_case_revision_no" ON "enterprise_decision_case_revisions" USING btree ("organization_id","case_id","revision_no");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_cases_scope_id" ON "enterprise_decision_cases" USING btree ("organization_id","id","data_mode");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_evaluation_scope" ON "enterprise_decision_evaluations" USING btree ("organization_id","case_revision_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_evaluation_scope_id" ON "enterprise_decision_evaluations" USING btree ("organization_id","id","data_mode");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_enterprise_decision_record_scope" ON "enterprise_decision_records" USING btree ("organization_id","case_revision_id","data_mode","id");
--> statement-breakpoint

ALTER TABLE "project_workload_mappings" DROP CONSTRAINT "ck_workload_mapping_quantity";
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_components" ADD CONSTRAINT "fk_enterprise_alternative_component_revision" FOREIGN KEY ("organization_id","alternative_revision_id","data_mode") REFERENCES "public"."enterprise_decision_alternative_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_components" ADD CONSTRAINT "fk_enterprise_alternative_component_service" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_components" ADD CONSTRAINT "fk_enterprise_alternative_component_run_scope" FOREIGN KEY ("organization_id","calculation_run_id") REFERENCES "public"."calculation_runs"("organization_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_components" ADD CONSTRAINT "fk_enterprise_alternative_component_run_revision" FOREIGN KEY ("scenario_revision_id","calculation_run_id") REFERENCES "public"."calculation_runs"("revision_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_cost_refs" ADD CONSTRAINT "fk_enterprise_alternative_cost_component" FOREIGN KEY ("organization_id","alternative_revision_id","data_mode","component_id") REFERENCES "public"."enterprise_decision_alternative_components"("organization_id","alternative_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternatives" ADD CONSTRAINT "enterprise_decision_alternatives_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternatives" ADD CONSTRAINT "fk_enterprise_alternative_identity_case" FOREIGN KEY ("organization_id","case_id","data_mode") REFERENCES "public"."enterprise_decision_cases"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_revisions" ADD CONSTRAINT "enterprise_decision_alternative_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_revisions" ADD CONSTRAINT "fk_enterprise_alternative_revision_identity" FOREIGN KEY ("organization_id","alternative_id","data_mode") REFERENCES "public"."enterprise_decision_alternatives"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_alternative_revisions" ADD CONSTRAINT "fk_enterprise_alternative_revision_case" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_case_alternatives" ADD CONSTRAINT "fk_enterprise_case_alternative_case" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_case_revisions" ADD CONSTRAINT "enterprise_decision_case_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_case_revisions" ADD CONSTRAINT "fk_enterprise_case_revision_owner" FOREIGN KEY ("organization_id","case_id","data_mode") REFERENCES "public"."enterprise_decision_cases"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_case_service_targets" ADD CONSTRAINT "fk_enterprise_case_service_target_case" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_case_service_targets" ADD CONSTRAINT "fk_enterprise_case_service_target_revision" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_cases" ADD CONSTRAINT "enterprise_decision_cases_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_cases" ADD CONSTRAINT "enterprise_decision_cases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_evaluation_alternatives" ADD CONSTRAINT "fk_enterprise_evaluation_alternative_run" FOREIGN KEY ("organization_id","case_revision_id","data_mode","evaluation_run_id") REFERENCES "public"."enterprise_decision_evaluations"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_evaluation_alternatives" ADD CONSTRAINT "fk_enterprise_evaluation_alternative_revision" FOREIGN KEY ("organization_id","case_revision_id","data_mode","alternative_revision_id") REFERENCES "public"."enterprise_decision_alternative_revisions"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_evaluations" ADD CONSTRAINT "enterprise_decision_evaluations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_evaluations" ADD CONSTRAINT "fk_enterprise_evaluation_case" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_evaluations" ADD CONSTRAINT "fk_enterprise_evaluation_baseline" FOREIGN KEY ("organization_id","case_revision_id","data_mode","baseline_alternative_revision_id") REFERENCES "public"."enterprise_decision_alternative_revisions"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_records" ADD CONSTRAINT "enterprise_decision_records_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_records" ADD CONSTRAINT "fk_enterprise_decision_record_evaluation" FOREIGN KEY ("organization_id","case_revision_id","data_mode","evaluation_run_id") REFERENCES "public"."enterprise_decision_evaluations"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_records" ADD CONSTRAINT "fk_enterprise_decision_record_alternative" FOREIGN KEY ("organization_id","case_revision_id","data_mode","selected_alternative_revision_id") REFERENCES "public"."enterprise_decision_alternative_revisions"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

CREATE INDEX "ix_enterprise_alternative_cost_event" ON "enterprise_decision_alternative_cost_refs" USING btree ("organization_id","data_mode","economic_event_id","recognition_basis");
--> statement-breakpoint

CREATE INDEX "ix_enterprise_cases_scope_updated" ON "enterprise_decision_cases" USING btree ("organization_id","data_mode","updated_at" DESC NULLS LAST,"id");
--> statement-breakpoint

CREATE INDEX "ix_enterprise_evaluation_case_created" ON "enterprise_decision_evaluations" USING btree ("organization_id","case_revision_id","created_at" DESC NULLS LAST,"id");
--> statement-breakpoint

-- 업무 수량 검사는 0022에서 이미 추가했다. 전사 안건의 추가 제약만 적용한다.
ALTER TABLE enterprise_decision_cases ADD CONSTRAINT fk_enterprise_case_head
 FOREIGN KEY (organization_id,id,data_mode,current_revision_id)
 REFERENCES enterprise_decision_case_revisions (organization_id,case_id,data_mode,id)
 DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_decision_case_revisions ADD CONSTRAINT fk_enterprise_case_parent
 FOREIGN KEY (organization_id,case_id,data_mode,parent_revision_id)
 REFERENCES enterprise_decision_case_revisions (organization_id,case_id,data_mode,id)
 DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_decision_case_revisions ADD CONSTRAINT fk_enterprise_case_baseline
 FOREIGN KEY (organization_id,id,data_mode,baseline_alternative_revision_id)
 REFERENCES enterprise_decision_alternative_revisions (organization_id,case_revision_id,data_mode,id)
 DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_decision_case_alternatives ADD CONSTRAINT fk_enterprise_case_alternative_revision
 FOREIGN KEY (organization_id,case_revision_id,data_mode,alternative_revision_id)
 REFERENCES enterprise_decision_alternative_revisions (organization_id,case_revision_id,data_mode,id)
 DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_decision_alternative_revisions ADD CONSTRAINT fk_enterprise_alternative_parent
 FOREIGN KEY (organization_id,alternative_id,data_mode,parent_revision_id)
 REFERENCES enterprise_decision_alternative_revisions (organization_id,alternative_id,data_mode,id)
 DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_decision_records ADD CONSTRAINT fk_enterprise_decision_supersedes
 FOREIGN KEY (supersedes_record_id) REFERENCES enterprise_decision_records(id)
 DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_decision_records ADD CONSTRAINT fk_enterprise_decision_selected_evaluation
 FOREIGN KEY (evaluation_run_id,selected_alternative_revision_id)
 REFERENCES enterprise_decision_evaluation_alternatives(evaluation_run_id,alternative_revision_id);
--> statement-breakpoint
CREATE FUNCTION validate_enterprise_case_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision_no>1 AND NOT EXISTS (SELECT 1 FROM enterprise_decision_case_revisions
  WHERE organization_id=NEW.organization_id AND case_id=NEW.case_id AND data_mode=NEW.data_mode
   AND id=NEW.parent_revision_id AND revision_no=NEW.revision_no-1) THEN
  RAISE EXCEPTION 'previous case revision required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enterprise_case_parent_check BEFORE INSERT ON enterprise_decision_case_revisions
 FOR EACH ROW EXECUTE FUNCTION validate_enterprise_case_parent();
--> statement-breakpoint
CREATE FUNCTION validate_enterprise_alternative_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision_no>1 AND NOT EXISTS (SELECT 1 FROM enterprise_decision_alternative_revisions
  WHERE organization_id=NEW.organization_id AND alternative_id=NEW.alternative_id AND data_mode=NEW.data_mode
   AND id=NEW.parent_revision_id AND revision_no=NEW.revision_no-1) THEN
  RAISE EXCEPTION 'previous alternative revision required' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM enterprise_decision_alternatives a
  JOIN enterprise_decision_case_revisions c ON c.case_id=a.case_id AND c.organization_id=a.organization_id AND c.data_mode=a.data_mode
  WHERE a.id=NEW.alternative_id AND a.organization_id=NEW.organization_id AND a.data_mode=NEW.data_mode AND c.id=NEW.case_revision_id) THEN
  RAISE EXCEPTION 'alternative requires its own case revision' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enterprise_alternative_parent_check BEFORE INSERT ON enterprise_decision_alternative_revisions
 FOR EACH ROW EXECUTE FUNCTION validate_enterprise_alternative_parent();
--> statement-breakpoint
CREATE FUNCTION protect_enterprise_case_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.created_at,NEW.created_by)
  IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.created_at,OLD.created_by) OR NEW.updated_at<OLD.updated_at THEN
  RAISE EXCEPTION 'case identity is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
  IF NEW.generation<>OLD.generation+1 OR NOT EXISTS (SELECT 1 FROM enterprise_decision_case_revisions
   WHERE id=NEW.current_revision_id AND organization_id=NEW.organization_id AND case_id=NEW.id AND data_mode=NEW.data_mode
    AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id) THEN
   RAISE EXCEPTION 'case head requires next revision' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.generation<>OLD.generation THEN
  RAISE EXCEPTION 'case generation requires new head' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enterprise_case_identity_check BEFORE UPDATE ON enterprise_decision_cases
 FOR EACH ROW EXECUTE FUNCTION protect_enterprise_case_identity();
--> statement-breakpoint
CREATE FUNCTION validate_enterprise_decision_supersedes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE stable_case_id uuid;
BEGIN
 SELECT case_id INTO stable_case_id FROM enterprise_decision_case_revisions
  WHERE id=NEW.case_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 PERFORM 1 FROM enterprise_decision_cases WHERE id=stable_case_id
  AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
 IF NEW.supersedes_record_id IS NULL AND EXISTS (
  SELECT 1 FROM enterprise_decision_records record
   JOIN enterprise_decision_case_revisions revision ON revision.id=record.case_revision_id
   WHERE revision.case_id=stable_case_id AND record.organization_id=NEW.organization_id AND record.data_mode=NEW.data_mode
 ) THEN
  RAISE EXCEPTION 'initial decision record already exists' USING ERRCODE='23514';
 END IF;
 IF NEW.supersedes_record_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM enterprise_decision_records WHERE supersedes_record_id=NEW.supersedes_record_id
 ) THEN
  RAISE EXCEPTION 'superseded decision record cannot branch' USING ERRCODE='23514';
 END IF;
 IF NEW.supersedes_record_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM enterprise_decision_records previous
   JOIN enterprise_decision_case_revisions prior_case ON prior_case.id=previous.case_revision_id
   JOIN enterprise_decision_case_revisions next_case ON next_case.id=NEW.case_revision_id
  WHERE previous.id=NEW.supersedes_record_id AND previous.organization_id=NEW.organization_id
   AND previous.data_mode=NEW.data_mode AND prior_case.case_id=next_case.case_id AND previous.id<>NEW.id
 ) THEN
  RAISE EXCEPTION 'supersedes requires same scoped case identity' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enterprise_decision_supersedes_check BEFORE INSERT ON enterprise_decision_records
 FOR EACH ROW EXECUTE FUNCTION validate_enterprise_decision_supersedes();
--> statement-breakpoint
DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY[
  'enterprise_decision_case_revisions','enterprise_decision_alternatives','enterprise_decision_alternative_revisions',
  'enterprise_decision_case_alternatives','enterprise_decision_case_service_targets','enterprise_decision_alternative_components',
  'enterprise_decision_alternative_cost_refs','enterprise_decision_evaluations','enterprise_decision_evaluation_alternatives','enterprise_decision_records'
 ] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',table_name||'_immutable',table_name);
 END LOOP;
 FOREACH table_name IN ARRAY ARRAY[
  'enterprise_decision_cases','enterprise_decision_case_revisions','enterprise_decision_alternatives','enterprise_decision_alternative_revisions',
  'enterprise_decision_case_alternatives','enterprise_decision_case_service_targets','enterprise_decision_alternative_components',
  'enterprise_decision_alternative_cost_refs','enterprise_decision_evaluations','enterprise_decision_evaluation_alternatives','enterprise_decision_records'
 ] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',table_name||'_no_truncate',table_name);
 END LOOP;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enterprise_decision_cases_no_delete BEFORE DELETE ON enterprise_decision_cases
 FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
