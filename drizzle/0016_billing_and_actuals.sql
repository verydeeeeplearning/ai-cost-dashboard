CREATE TABLE "actual_period_mappings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"baseline_id" uuid NOT NULL,
	"periods" jsonb NOT NULL,
	"cost_scope" jsonb NOT NULL,
	"conversion_policy" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_actual_period_mappings_json" CHECK (jsonb_typeof("actual_period_mappings"."periods") = 'array' and jsonb_typeof("actual_period_mappings"."cost_scope") = 'object' and jsonb_typeof("actual_period_mappings"."conversion_policy") = 'object'),
	CONSTRAINT "ck_actual_period_mappings_hash" CHECK ("actual_period_mappings"."content_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "billing_connections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"source_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"alias" text NOT NULL,
	"external_account_id" text NOT NULL,
	"allowed_dimensions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error_code" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_billing_connections_scope" CHECK ("billing_connections"."scope_key" = 'org:' || "billing_connections"."organization_id"::text),
	CONSTRAINT "ck_billing_connections_provider" CHECK ("billing_connections"."provider" in ('openai','anthropic')),
	CONSTRAINT "ck_billing_connections_alias" CHECK ("billing_connections"."alias" ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
	CONSTRAINT "ck_billing_connections_account" CHECK (char_length("billing_connections"."external_account_id") between 1 and 200),
	CONSTRAINT "ck_billing_connections_dimensions" CHECK (jsonb_typeof("billing_connections"."allowed_dimensions") = 'array'),
	CONSTRAINT "ck_billing_connections_version" CHECK ("billing_connections"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "billing_dataset_heads" (
	"organization_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_account_id" text NOT NULL,
	"record_kind" text NOT NULL,
	"cost_kind" text NOT NULL,
	"range_start" date NOT NULL,
	"range_end" date NOT NULL,
	"grain" text NOT NULL,
	"current_import_id" uuid NOT NULL,
	"completeness" text NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_billing_dataset_heads" PRIMARY KEY("organization_id","provider","external_account_id","record_kind","cost_kind","range_start"),
	CONSTRAINT "ck_billing_dataset_heads_range" CHECK ("billing_dataset_heads"."range_start" < "billing_dataset_heads"."range_end"),
	CONSTRAINT "ck_billing_dataset_heads_grain" CHECK ("billing_dataset_heads"."grain" in ('day','month')),
	CONSTRAINT "ck_billing_dataset_heads_completeness" CHECK ("billing_dataset_heads"."completeness" in ('complete','partial'))
);
--> statement-breakpoint
CREATE TABLE "billing_imports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"source_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"evidence_id" uuid,
	"connection_id" uuid,
	"provider" text NOT NULL,
	"external_account_id" text NOT NULL,
	"source_kind" text NOT NULL,
	"record_kind" text NOT NULL,
	"cost_kind" text,
	"grain" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"file_hash" text NOT NULL,
	"file_name" text,
	"status" text DEFAULT 'previewed' NOT NULL,
	"completeness" text NOT NULL,
	"row_count" integer NOT NULL,
	"error_count" integer NOT NULL,
	"validation" jsonb NOT NULL,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"rejected_by" uuid,
	"rejected_at" timestamp with time zone,
	"reject_reason" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_billing_imports_scope" CHECK ("billing_imports"."scope_key" = 'org:' || "billing_imports"."organization_id"::text),
	CONSTRAINT "ck_billing_imports_source_kind" CHECK ("billing_imports"."source_kind" in ('csv','api')),
	CONSTRAINT "ck_billing_imports_kind" CHECK (("billing_imports"."record_kind" = 'cost' and "billing_imports"."cost_kind" in ('reported_cost','invoiced_cost','usage_estimate')) or ("billing_imports"."record_kind" = 'usage' and "billing_imports"."cost_kind" is null)),
	CONSTRAINT "ck_billing_imports_grain" CHECK ("billing_imports"."grain" in ('day','month')),
	CONSTRAINT "ck_billing_imports_period" CHECK ("billing_imports"."period_start" < "billing_imports"."period_end"),
	CONSTRAINT "ck_billing_imports_hash" CHECK ("billing_imports"."file_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_billing_imports_status" CHECK ("billing_imports"."status" in ('previewed','confirmed','rejected')),
	CONSTRAINT "ck_billing_imports_completeness" CHECK ("billing_imports"."completeness" in ('complete','partial')),
	CONSTRAINT "ck_billing_imports_counts" CHECK ("billing_imports"."row_count" >= 0 and "billing_imports"."error_count" between 0 and "billing_imports"."row_count"),
	CONSTRAINT "ck_billing_imports_confirmed" CHECK (("billing_imports"."status" = 'confirmed') = ("billing_imports"."confirmed_at" is not null and "billing_imports"."confirmed_by" is not null)),
	CONSTRAINT "ck_billing_imports_rejected" CHECK (("billing_imports"."status" = 'rejected') = ("billing_imports"."rejected_at" is not null and "billing_imports"."rejected_by" is not null and char_length("billing_imports"."reject_reason") between 1 and 500)),
	CONSTRAINT "ck_billing_imports_provider" CHECK ("billing_imports"."provider" ~ '^[a-z0-9][a-z0-9-]{0,39}$' and char_length("billing_imports"."external_account_id") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "billing_project_mappings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_account_id" text NOT NULL,
	"dimension_type" text NOT NULL,
	"dimension_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"valid_until" date,
	"mapping_version" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_billing_project_mappings_type" CHECK ("billing_project_mappings"."dimension_type" in ('project','workspace')),
	CONSTRAINT "ck_billing_project_mappings_period" CHECK ("billing_project_mappings"."valid_until" is null or "billing_project_mappings"."valid_from" < "billing_project_mappings"."valid_until"),
	CONSTRAINT "ck_billing_project_mappings_ids" CHECK (char_length("billing_project_mappings"."dimension_id") between 1 and 200 and "billing_project_mappings"."mapping_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "billing_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"record_key" text NOT NULL,
	"record_kind" text,
	"cost_kind" text,
	"component" text,
	"source_record_id" text NOT NULL,
	"period_start" text NOT NULL,
	"period_end" text NOT NULL,
	"external_project_id" text,
	"workspace_id" text,
	"model_id" text,
	"dimension" text,
	"amount" numeric,
	"currency" text,
	"quantity" numeric,
	"unit" text,
	"tax_included" boolean,
	"credits_included" boolean,
	"finalized" boolean,
	"note" text,
	"issues" jsonb NOT NULL,
	"valid" boolean NOT NULL,
	"included" boolean NOT NULL,
	CONSTRAINT "ck_billing_records_included" CHECK (not "billing_records"."included" or "billing_records"."valid"),
	CONSTRAINT "ck_billing_records_valid" CHECK (not "billing_records"."valid" or (("billing_records"."record_kind" = 'cost' and "billing_records"."amount" is not null and "billing_records"."currency" ~ '^[A-Z]{3}$') or ("billing_records"."record_kind" = 'usage' and "billing_records"."quantity" >= 0 and "billing_records"."unit" is not null))),
	CONSTRAINT "ck_billing_records_issues" CHECK (jsonb_typeof("billing_records"."issues") = 'array')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_connections_org_id" ON "billing_connections" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_connections_alias" ON "billing_connections" USING btree ("alias");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_connections_account" ON "billing_connections" USING btree ("organization_id","provider","external_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_imports_org_id" ON "billing_imports" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_imports_run" ON "billing_imports" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_project_mappings_version" ON "billing_project_mappings" USING btree ("organization_id","mapping_version");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_records_row" ON "billing_records" USING btree ("import_id","row_number");--> statement-breakpoint
ALTER TABLE "actual_period_mappings" ADD CONSTRAINT "actual_period_mappings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actual_period_mappings" ADD CONSTRAINT "fk_actual_period_mappings_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actual_period_mappings" ADD CONSTRAINT "fk_actual_period_mappings_baseline" FOREIGN KEY ("project_id","baseline_id") REFERENCES "public"."budget_baselines"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_connections" ADD CONSTRAINT "billing_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_connections" ADD CONSTRAINT "billing_connections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_connections" ADD CONSTRAINT "fk_billing_connections_source_scope" FOREIGN KEY ("source_id","scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_dataset_heads" ADD CONSTRAINT "fk_billing_dataset_heads_import" FOREIGN KEY ("organization_id","current_import_id") REFERENCES "public"."billing_imports"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "billing_imports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "billing_imports_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "billing_imports_rejected_by_users_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "billing_imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "fk_billing_imports_source_scope" FOREIGN KEY ("source_id","scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "fk_billing_imports_run_scope" FOREIGN KEY ("run_id","scope_key") REFERENCES "public"."ingestion_runs"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "fk_billing_imports_evidence_scope" FOREIGN KEY ("evidence_id","scope_key") REFERENCES "public"."source_evidence"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_imports" ADD CONSTRAINT "fk_billing_imports_connection" FOREIGN KEY ("organization_id","connection_id") REFERENCES "public"."billing_connections"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_project_mappings" ADD CONSTRAINT "billing_project_mappings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_project_mappings" ADD CONSTRAINT "fk_billing_project_mappings_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_records" ADD CONSTRAINT "fk_billing_records_import" FOREIGN KEY ("organization_id","import_id") REFERENCES "public"."billing_imports"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_actual_period_mappings_project" ON "actual_period_mappings" USING btree ("project_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_billing_dataset_heads_import" ON "billing_dataset_heads" USING btree ("current_import_id");--> statement-breakpoint
CREATE INDEX "ix_billing_imports_org_created" ON "billing_imports" USING btree ("organization_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_billing_project_mappings_dimension" ON "billing_project_mappings" USING btree ("organization_id","provider","external_account_id","dimension_type","dimension_id");--> statement-breakpoint
CREATE INDEX "ix_billing_records_import_key" ON "billing_records" USING btree ("import_id","record_key");--> statement-breakpoint
CREATE INDEX "ix_billing_records_aggregate" ON "billing_records" USING btree ("organization_id","import_id","period_start","component","currency");
--> statement-breakpoint
CREATE FUNCTION reject_billing_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '실적 자료는 삭제할 수 없다' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER billing_connections_no_delete BEFORE DELETE ON billing_connections
FOR EACH ROW EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE TRIGGER billing_connections_no_truncate BEFORE TRUNCATE ON billing_connections
FOR EACH STATEMENT EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE FUNCTION check_billing_connection_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.organization_id <> OLD.organization_id OR NEW.scope_key <> OLD.scope_key
    OR NEW.source_id <> OLD.source_id OR NEW.provider <> OLD.provider OR NEW.alias <> OLD.alias
    OR NEW.external_account_id <> OLD.external_account_id OR NEW.created_by <> OLD.created_by
    OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION '연결의 조직·출처·계정·alias는 바꿀 수 없다' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER billing_connections_change BEFORE UPDATE ON billing_connections
FOR EACH ROW EXECUTE FUNCTION check_billing_connection_change();
--> statement-breakpoint
CREATE TRIGGER billing_imports_no_delete BEFORE DELETE ON billing_imports
FOR EACH ROW EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE TRIGGER billing_imports_no_truncate BEFORE TRUNCATE ON billing_imports
FOR EACH STATEMENT EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE FUNCTION check_billing_import_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'previewed' OR NEW.status NOT IN ('confirmed','rejected') THEN
    RAISE EXCEPTION '미리보기 배치만 한 번 확정하거나 반려할 수 있다' USING ERRCODE = '55000';
  END IF;
  IF (to_jsonb(NEW) - array['status','completeness','confirmed_by','confirmed_at','rejected_by','rejected_at','reject_reason'])
    IS DISTINCT FROM (to_jsonb(OLD) - array['status','completeness','confirmed_by','confirmed_at','rejected_by','rejected_at','reject_reason']) THEN
    RAISE EXCEPTION '배치의 원문·검증·범위는 바꿀 수 없다' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER billing_imports_change BEFORE UPDATE ON billing_imports
FOR EACH ROW EXECUTE FUNCTION check_billing_import_change();
--> statement-breakpoint
CREATE TRIGGER billing_records_no_delete BEFORE DELETE ON billing_records
FOR EACH ROW EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE TRIGGER billing_records_no_truncate BEFORE TRUNCATE ON billing_records
FOR EACH STATEMENT EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE FUNCTION check_billing_record_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'included') IS DISTINCT FROM (to_jsonb(OLD) - 'included') THEN
    RAISE EXCEPTION '실적 레코드는 바꿀 수 없다' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM billing_imports WHERE id = NEW.import_id AND status = 'previewed') THEN
    RAISE EXCEPTION '확정하거나 반려한 배치의 레코드는 바꿀 수 없다' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER billing_records_change BEFORE UPDATE ON billing_records
FOR EACH ROW EXECUTE FUNCTION check_billing_record_change();
--> statement-breakpoint
CREATE FUNCTION check_billing_dataset_head() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM billing_imports i
    WHERE i.id = NEW.current_import_id AND i.organization_id = NEW.organization_id
      AND i.status = 'confirmed' AND i.completeness = NEW.completeness
      AND i.provider = NEW.provider AND i.external_account_id = NEW.external_account_id
      AND i.record_kind = NEW.record_kind AND coalesce(i.cost_kind, '') = NEW.cost_kind
      AND i.grain = NEW.grain AND i.period_start <= NEW.range_start AND NEW.range_end <= i.period_end
  ) THEN
    RAISE EXCEPTION '현재 실적 포인터는 같은 계정·종류·범위의 확정 배치만 가리킨다' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER billing_dataset_heads_check BEFORE INSERT OR UPDATE ON billing_dataset_heads
FOR EACH ROW EXECUTE FUNCTION check_billing_dataset_head();
--> statement-breakpoint
CREATE TRIGGER billing_project_mappings_no_delete BEFORE DELETE ON billing_project_mappings
FOR EACH ROW EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE TRIGGER billing_project_mappings_no_truncate BEFORE TRUNCATE ON billing_project_mappings
FOR EACH STATEMENT EXECUTE FUNCTION reject_billing_delete();
--> statement-breakpoint
CREATE FUNCTION check_billing_project_mapping() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.valid_until IS NOT NULL OR NEW.valid_until IS NULL
      OR (to_jsonb(NEW) - 'valid_until') IS DISTINCT FROM (to_jsonb(OLD) - 'valid_until') THEN
      RAISE EXCEPTION '매핑은 종료일을 한 번 채우는 것 외에는 바꿀 수 없다' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM billing_project_mappings m
    WHERE m.id <> NEW.id AND m.organization_id = NEW.organization_id
      AND m.provider = NEW.provider AND m.external_account_id = NEW.external_account_id
      AND m.dimension_type = NEW.dimension_type AND m.dimension_id = NEW.dimension_id
      AND m.valid_from < coalesce(NEW.valid_until, 'infinity'::date)
      AND NEW.valid_from < coalesce(m.valid_until, 'infinity'::date)
  ) THEN
    RAISE EXCEPTION '같은 외부 차원의 매핑 기간이 겹친다' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER billing_project_mappings_check BEFORE INSERT OR UPDATE ON billing_project_mappings
FOR EACH ROW EXECUTE FUNCTION check_billing_project_mapping();
--> statement-breakpoint
CREATE FUNCTION reject_actual_period_mapping_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '기간 대응은 바꾸거나 삭제할 수 없다' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER actual_period_mappings_immutable BEFORE UPDATE OR DELETE ON actual_period_mappings
FOR EACH ROW EXECUTE FUNCTION reject_actual_period_mapping_change();
--> statement-breakpoint
CREATE TRIGGER actual_period_mappings_no_truncate BEFORE TRUNCATE ON actual_period_mappings
FOR EACH STATEMENT EXECUTE FUNCTION reject_actual_period_mapping_change();
