CREATE TABLE "catalog_approvals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"change_set_revision_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"approver_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"validation_hash" text NOT NULL,
	"acknowledged_warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_catalog_approvals_hash" CHECK ("catalog_approvals"."content_hash" ~ '^[a-f0-9]{64}$' and "catalog_approvals"."validation_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_catalog_approvals_warnings" CHECK (jsonb_typeof("catalog_approvals"."acknowledged_warnings") = 'array'),
	CONSTRAINT "ck_catalog_approvals_comment" CHECK ("catalog_approvals"."comment" is null or char_length("catalog_approvals"."comment") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "catalog_change_set_candidates" (
	"change_set_revision_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	CONSTRAINT "pk_catalog_change_set_candidates" PRIMARY KEY("change_set_revision_id","candidate_id")
);
--> statement-breakpoint
CREATE TABLE "catalog_change_set_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"change_set_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"revision_number" integer NOT NULL,
	"expected_parent_id" uuid,
	"normalized_changes" jsonb NOT NULL,
	"candidate_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"content_hash" text NOT NULL,
	"validation" jsonb,
	"validation_hash" text,
	"impact_summary" jsonb,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_catalog_change_set_revisions_number" CHECK ("catalog_change_set_revisions"."revision_number" > 0),
	CONSTRAINT "ck_catalog_change_set_revisions_parent" CHECK (("catalog_change_set_revisions"."revision_number" = 1) = ("catalog_change_set_revisions"."expected_parent_id" is null)),
	CONSTRAINT "ck_catalog_change_set_revisions_hash" CHECK ("catalog_change_set_revisions"."content_hash" ~ '^[a-f0-9]{64}$' and ("catalog_change_set_revisions"."validation_hash" is null or "catalog_change_set_revisions"."validation_hash" ~ '^[a-f0-9]{64}$')),
	CONSTRAINT "ck_catalog_change_set_revisions_validation" CHECK (("catalog_change_set_revisions"."validation" is null) = ("catalog_change_set_revisions"."validation_hash" is null) and ("catalog_change_set_revisions"."validation" is null or jsonb_typeof("catalog_change_set_revisions"."validation") = 'object')),
	CONSTRAINT "ck_catalog_change_set_revisions_changes" CHECK (jsonb_typeof("catalog_change_set_revisions"."normalized_changes") = 'array' and jsonb_array_length("catalog_change_set_revisions"."normalized_changes") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "catalog_change_sets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"base_release_id" text NOT NULL,
	"base_public_release_id" text,
	"inherited_contract_release_id" text,
	"contract_policy" text,
	"current_revision_id" uuid,
	"status" text NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_catalog_change_sets_scope" CHECK (("catalog_change_sets"."organization_id" is null and "catalog_change_sets"."scope_key" = 'public') or ("catalog_change_sets"."organization_id" is not null and "catalog_change_sets"."scope_key" = 'org:' || "catalog_change_sets"."organization_id"::text)),
	CONSTRAINT "ck_catalog_change_sets_status" CHECK ("catalog_change_sets"."status" in ('draft','in_review','approved','rejected','published')),
	CONSTRAINT "ck_catalog_change_sets_contract" CHECK (("catalog_change_sets"."scope_key" = 'public' and "catalog_change_sets"."contract_policy" is null and "catalog_change_sets"."base_public_release_id" is null and "catalog_change_sets"."inherited_contract_release_id" is null) or ("catalog_change_sets"."scope_key" <> 'public' and "catalog_change_sets"."contract_policy" in ('contract_required','contract_then_public') and "catalog_change_sets"."base_public_release_id" is not null)),
	CONSTRAINT "ck_catalog_change_sets_note" CHECK ("catalog_change_sets"."note" is null or char_length("catalog_change_sets"."note") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "ingestion_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"trigger" text NOT NULL,
	"scheduled_slot" text,
	"dedup_key" text NOT NULL,
	"parser_version" text NOT NULL,
	"status" text NOT NULL,
	"cursor" jsonb,
	"page_count" integer DEFAULT 0 NOT NULL,
	"record_count" integer DEFAULT 0 NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"last_error_code" text,
	"request_id" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_ingestion_runs_scope" CHECK (("ingestion_runs"."organization_id" is null and "ingestion_runs"."scope_key" = 'public') or ("ingestion_runs"."organization_id" is not null and "ingestion_runs"."scope_key" = 'org:' || "ingestion_runs"."organization_id"::text)),
	CONSTRAINT "ck_ingestion_runs_trigger" CHECK ("ingestion_runs"."trigger" in ('manual_import','manual','schedule','resume')),
	CONSTRAINT "ck_ingestion_runs_status" CHECK ("ingestion_runs"."status" in ('pending','running','completed','partial','failed')),
	CONSTRAINT "ck_ingestion_runs_counts" CHECK ("ingestion_runs"."page_count" >= 0 and "ingestion_runs"."record_count" >= 0 and "ingestion_runs"."attempt_count" >= 0),
	CONSTRAINT "ck_ingestion_runs_dedup" CHECK (char_length("ingestion_runs"."dedup_key") between 1 and 200),
	CONSTRAINT "ck_ingestion_runs_request" CHECK (char_length("ingestion_runs"."request_id") between 1 and 200),
	CONSTRAINT "ck_ingestion_runs_lease" CHECK (("ingestion_runs"."lease_token" is null) = ("ingestion_runs"."lease_until" is null)),
	CONSTRAINT "ck_ingestion_runs_finished" CHECK (("ingestion_runs"."status" in ('completed','partial','failed')) = ("ingestion_runs"."finished_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "reference_revision_evidence" (
	"revision_id" uuid NOT NULL,
	"evidence_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	CONSTRAINT "pk_reference_revision_evidence" PRIMARY KEY("revision_id","evidence_id"),
	CONSTRAINT "ck_reference_revision_evidence_scope" CHECK (("reference_revision_evidence"."organization_id" is null and "reference_revision_evidence"."scope_key" = 'public') or ("reference_revision_evidence"."organization_id" is not null and "reference_revision_evidence"."scope_key" = 'org:' || "reference_revision_evidence"."organization_id"::text))
);
--> statement-breakpoint
CREATE TABLE "source_evidence" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"source_url" text NOT NULL,
	"page_index" integer NOT NULL,
	"raw_hash" text NOT NULL,
	"raw_bytes" "bytea" NOT NULL,
	"byte_length" integer NOT NULL,
	"content_type" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"parser_version" text NOT NULL,
	"safe_response_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_source_evidence_scope" CHECK (("source_evidence"."organization_id" is null and "source_evidence"."scope_key" = 'public') or ("source_evidence"."organization_id" is not null and "source_evidence"."scope_key" = 'org:' || "source_evidence"."organization_id"::text)),
	CONSTRAINT "ck_source_evidence_hash" CHECK ("source_evidence"."raw_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_source_evidence_bytes" CHECK ("source_evidence"."byte_length" between 0 and 5242880 and octet_length("source_evidence"."raw_bytes") = "source_evidence"."byte_length" and encode(sha256("source_evidence"."raw_bytes"), 'hex') = "source_evidence"."raw_hash"),
	CONSTRAINT "ck_source_evidence_url" CHECK ("source_evidence"."source_url" ~ '^https://[^?#@[:space:]]+$' or "source_evidence"."source_url" ~ '^upload:[^/[:cntrl:]]{1,200}$'),
	CONSTRAINT "ck_source_evidence_content_type" CHECK ("source_evidence"."content_type" in ('text/csv','application/json','text/plain','text/html')),
	CONSTRAINT "ck_source_evidence_page" CHECK ("source_evidence"."page_index" >= 0),
	CONSTRAINT "ck_source_evidence_metadata" CHECK (jsonb_typeof("source_evidence"."safe_response_metadata") = 'object' and ("source_evidence"."safe_response_metadata" - array['etag','lastModified','status','contentType']) = '{}'::jsonb)
);
--> statement-breakpoint
CREATE TABLE "staged_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"evidence_id" uuid NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"kind" text NOT NULL,
	"logical_key" text NOT NULL,
	"content_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"row_location" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_staged_records_scope" CHECK (("staged_records"."organization_id" is null and "staged_records"."scope_key" = 'public') or ("staged_records"."organization_id" is not null and "staged_records"."scope_key" = 'org:' || "staged_records"."organization_id"::text)),
	CONSTRAINT "ck_staged_records_kind" CHECK ("staged_records"."kind" in ('model','price','infrastructure','throughput','fx')),
	CONSTRAINT "ck_staged_records_hash" CHECK ("staged_records"."content_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_staged_records_key" CHECK (char_length("staged_records"."logical_key") between 1 and 200),
	CONSTRAINT "ck_staged_records_documents" CHECK (jsonb_typeof("staged_records"."payload") = 'object' and jsonb_typeof("staged_records"."issues") = 'array'),
	CONSTRAINT "ck_staged_records_state" CHECK ("staged_records"."state" in ('pending','included','rejected')),
	CONSTRAINT "ck_staged_records_location" CHECK (char_length("staged_records"."row_location") between 1 and 200)
);
--> statement-breakpoint
-- [직접 작성] 복합 외래키가 참조하는 고유 인덱스를 외래키보다 먼저 만든다.
CREATE UNIQUE INDEX "ux_catalog_approvals_id_scope" ON "catalog_approvals" USING btree ("id","scope_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_approvals_revision_hash" ON "catalog_approvals" USING btree ("change_set_revision_id","content_hash","validation_hash");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_change_set_revisions_id_scope" ON "catalog_change_set_revisions" USING btree ("id","scope_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_change_set_revisions_id_set" ON "catalog_change_set_revisions" USING btree ("id","change_set_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_change_set_revisions_number" ON "catalog_change_set_revisions" USING btree ("change_set_id","revision_number");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_change_sets_id_scope" ON "catalog_change_sets" USING btree ("id","scope_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_ingestion_runs_id_scope" ON "ingestion_runs" USING btree ("id","scope_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_ingestion_runs_dedup" ON "ingestion_runs" USING btree ("dedup_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_source_evidence_id_scope" ON "source_evidence" USING btree ("id","scope_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_source_evidence_page" ON "source_evidence" USING btree ("run_id","page_index","raw_hash");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_staged_records_id_scope" ON "staged_records" USING btree ("id","scope_key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_staged_records_content" ON "staged_records" USING btree ("scope_key","source_id","run_id","kind","logical_key","content_hash");
--> statement-breakpoint
ALTER TABLE "catalog_approvals" ADD CONSTRAINT "catalog_approvals_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_approvals" ADD CONSTRAINT "fk_catalog_approvals_revision_scope" FOREIGN KEY ("change_set_revision_id","scope_key") REFERENCES "public"."catalog_change_set_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_set_candidates" ADD CONSTRAINT "fk_catalog_change_set_candidates_revision" FOREIGN KEY ("change_set_revision_id","scope_key") REFERENCES "public"."catalog_change_set_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_set_candidates" ADD CONSTRAINT "fk_catalog_change_set_candidates_candidate" FOREIGN KEY ("candidate_id","scope_key") REFERENCES "public"."staged_records"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_set_revisions" ADD CONSTRAINT "catalog_change_set_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_set_revisions" ADD CONSTRAINT "fk_catalog_change_set_revisions_set_scope" FOREIGN KEY ("change_set_id","scope_key") REFERENCES "public"."catalog_change_sets"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_set_revisions" ADD CONSTRAINT "fk_catalog_change_set_revisions_parent" FOREIGN KEY ("expected_parent_id","change_set_id") REFERENCES "public"."catalog_change_set_revisions"("id","change_set_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_sets" ADD CONSTRAINT "catalog_change_sets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_sets" ADD CONSTRAINT "catalog_change_sets_base_release_id_reference_releases_id_fk" FOREIGN KEY ("base_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_sets" ADD CONSTRAINT "catalog_change_sets_base_public_release_id_reference_releases_id_fk" FOREIGN KEY ("base_public_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_sets" ADD CONSTRAINT "catalog_change_sets_inherited_contract_release_id_reference_releases_id_fk" FOREIGN KEY ("inherited_contract_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_change_sets" ADD CONSTRAINT "catalog_change_sets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD CONSTRAINT "fk_ingestion_runs_source_scope" FOREIGN KEY ("source_id","scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reference_revision_evidence" ADD CONSTRAINT "reference_revision_evidence_evidence_id_source_evidence_id_fk" FOREIGN KEY ("evidence_id") REFERENCES "public"."source_evidence"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reference_revision_evidence" ADD CONSTRAINT "reference_revision_evidence_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "reference_revision_evidence" ADD CONSTRAINT "fk_reference_revision_evidence_revision" FOREIGN KEY ("revision_id","scope_key") REFERENCES "public"."reference_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "source_evidence_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "fk_source_evidence_run_scope" FOREIGN KEY ("run_id","scope_key") REFERENCES "public"."ingestion_runs"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "fk_source_evidence_source_scope" FOREIGN KEY ("source_id","scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "staged_records" ADD CONSTRAINT "staged_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "staged_records" ADD CONSTRAINT "fk_staged_records_evidence_scope" FOREIGN KEY ("evidence_id","scope_key") REFERENCES "public"."source_evidence"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "staged_records" ADD CONSTRAINT "fk_staged_records_run_scope" FOREIGN KEY ("run_id","scope_key") REFERENCES "public"."ingestion_runs"("id","scope_key") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ix_catalog_change_sets_scope_status" ON "catalog_change_sets" USING btree ("scope_key","status","created_at","id");
--> statement-breakpoint
CREATE INDEX "ix_ingestion_runs_scope_created" ON "ingestion_runs" USING btree ("scope_key","created_at","id");
--> statement-breakpoint
CREATE INDEX "ix_reference_revision_evidence_evidence" ON "reference_revision_evidence" USING btree ("evidence_id");
--> statement-breakpoint
CREATE INDEX "ix_source_evidence_scope_hash" ON "source_evidence" USING btree ("scope_key","raw_hash");
--> statement-breakpoint
CREATE INDEX "ix_staged_records_run" ON "staged_records" USING btree ("run_id","id");
--> statement-breakpoint
-- [직접 작성] 정상 발행 manifest는 승인한 변경 개정과 승인을 참조한다. 스키마 파일의 순환 참조를 피하려고 SQL에서 추가한다.
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "fk_catalog_release_manifests_change_set_revision" FOREIGN KEY ("change_set_revision_id") REFERENCES "public"."catalog_change_set_revisions"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "fk_catalog_release_manifests_approval" FOREIGN KEY ("approval_id") REFERENCES "public"."catalog_approvals"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- [직접 작성] 변경 세트의 현재 개정은 같은 변경 세트의 개정만 참조한다. 개정이 헤더보다 나중에 생기므로 지연 검사한다.
ALTER TABLE "catalog_change_sets" ADD CONSTRAINT "fk_catalog_change_sets_current_revision"
  FOREIGN KEY ("current_revision_id","id") REFERENCES "catalog_change_set_revisions"("id","change_set_id")
  ON DELETE restrict DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint

-- 원문 근거, 변경 개정, 승인, 후보 연결, 개정 근거 연결은 수정·삭제·전체 삭제를 거부한다.
CREATE TRIGGER source_evidence_immutable BEFORE UPDATE OR DELETE ON source_evidence
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER source_evidence_no_truncate BEFORE TRUNCATE ON source_evidence
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_change_set_revisions_immutable BEFORE UPDATE OR DELETE ON catalog_change_set_revisions
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER catalog_change_set_revisions_no_truncate BEFORE TRUNCATE ON catalog_change_set_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_approvals_immutable BEFORE UPDATE OR DELETE ON catalog_approvals
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER catalog_approvals_no_truncate BEFORE TRUNCATE ON catalog_approvals
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_change_set_candidates_immutable BEFORE UPDATE OR DELETE ON catalog_change_set_candidates
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER catalog_change_set_candidates_no_truncate BEFORE TRUNCATE ON catalog_change_set_candidates
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER reference_revision_evidence_immutable BEFORE UPDATE OR DELETE ON reference_revision_evidence
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER reference_revision_evidence_no_truncate BEFORE TRUNCATE ON reference_revision_evidence
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint

-- 가변 행은 허용한 열만 바꾼다. 수집 실행은 상태·커서·개수·lease, 후보는 상태, 변경 세트는 현재 개정·상태·갱신 시각이다.
CREATE FUNCTION allow_columns_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-TG_ARGV) IS NOT DISTINCT FROM (to_jsonb(OLD)-TG_ARGV) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'IMMUTABLE_ROW:%', TG_TABLE_NAME USING ERRCODE='P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ingestion_runs_progress BEFORE UPDATE OR DELETE ON ingestion_runs
  FOR EACH ROW EXECUTE FUNCTION allow_columns_only(
    'status','cursor','page_count','record_count','attempt_count','lease_token','lease_until',
    'started_at','finished_at','last_error_code');
--> statement-breakpoint
CREATE TRIGGER ingestion_runs_no_truncate BEFORE TRUNCATE ON ingestion_runs
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER staged_records_state BEFORE UPDATE OR DELETE ON staged_records
  FOR EACH ROW EXECUTE FUNCTION allow_columns_only('state');
--> statement-breakpoint
CREATE TRIGGER staged_records_no_truncate BEFORE TRUNCATE ON staged_records
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_change_sets_header BEFORE UPDATE OR DELETE ON catalog_change_sets
  FOR EACH ROW EXECUTE FUNCTION allow_columns_only('current_revision_id','status','updated_at');
--> statement-breakpoint
CREATE TRIGGER catalog_change_sets_no_truncate BEFORE TRUNCATE ON catalog_change_sets
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint

-- 완료한 수집 실행은 다시 진행 상태로 되돌리지 않는다.
CREATE FUNCTION check_ingestion_run_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status='completed' AND NEW.status <> 'completed' THEN
    RAISE EXCEPTION '완료한 수집 실행의 상태를 바꿀 수 없다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ingestion_runs_transition BEFORE UPDATE ON ingestion_runs
  FOR EACH ROW EXECUTE FUNCTION check_ingestion_run_transition();
--> statement-breakpoint

-- 원문 근거와 후보는 같은 실행과 출처에 속한다.
CREATE FUNCTION check_ingestion_lineage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run_source uuid;
BEGIN
  SELECT source_id INTO run_source FROM ingestion_runs WHERE id=NEW.run_id;
  IF run_source IS DISTINCT FROM NEW.source_id THEN
    RAISE EXCEPTION '근거·후보의 출처와 수집 실행의 출처가 다르다' USING ERRCODE='23514';
  END IF;
  -- 원문 근거 행에는 evidence_id 열이 없으므로, 열 이름을 직접 참조하지 않고 JSON으로 읽는다.
  IF TG_TABLE_NAME='staged_records' AND NOT EXISTS
     (SELECT 1 FROM source_evidence WHERE id=(to_jsonb(NEW)->>'evidence_id')::uuid AND run_id=NEW.run_id) THEN
    RAISE EXCEPTION '후보의 근거가 같은 수집 실행에 속하지 않는다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER source_evidence_lineage BEFORE INSERT ON source_evidence
  FOR EACH ROW EXECUTE FUNCTION check_ingestion_lineage();
--> statement-breakpoint
CREATE TRIGGER staged_records_lineage BEFORE INSERT ON staged_records
  FOR EACH ROW EXECUTE FUNCTION check_ingestion_lineage();
--> statement-breakpoint

-- 변경 세트의 편집 기반은 공개 릴리스 또는 같은 조직의 계약이고, 공개 기반은 공개 릴리스다.
CREATE FUNCTION check_change_set_base() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE base_scope text;
BEGIN
  SELECT scope_key INTO base_scope FROM reference_releases WHERE id=NEW.base_release_id;
  IF base_scope IS NULL OR (base_scope <> 'public' AND base_scope <> NEW.scope_key) THEN
    RAISE EXCEPTION '변경 세트의 편집 기반 범위가 다르다' USING ERRCODE='23514';
  END IF;
  IF NEW.base_public_release_id IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM reference_releases WHERE id=NEW.base_public_release_id AND scope='public') THEN
    RAISE EXCEPTION '변경 세트의 공개 기반 범위가 다르다' USING ERRCODE='23514';
  END IF;
  IF NEW.inherited_contract_release_id IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM reference_releases WHERE id=NEW.inherited_contract_release_id AND scope_key=NEW.scope_key) THEN
    RAISE EXCEPTION '상속 계약은 같은 조직의 계약이어야 한다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_change_sets_base BEFORE INSERT ON catalog_change_sets
  FOR EACH ROW EXECUTE FUNCTION check_change_set_base();
--> statement-breakpoint

-- 개정의 후보 목록과 연결 행은 같은 트랜잭션의 완료 상태에서 일치해야 한다.
CREATE FUNCTION check_change_set_candidates() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  revision_key uuid;
  listed uuid[];
  linked uuid[];
BEGIN
  revision_key := COALESCE((to_jsonb(NEW)->>'change_set_revision_id')::uuid,(to_jsonb(NEW)->>'id')::uuid);
  SELECT COALESCE(array_agg(value ORDER BY value),'{}'::uuid[]) INTO listed
    FROM catalog_change_set_revisions, unnest(candidate_ids) AS value WHERE id=revision_key;
  SELECT COALESCE(array_agg(candidate_id ORDER BY candidate_id),'{}'::uuid[]) INTO linked
    FROM catalog_change_set_candidates WHERE change_set_revision_id=revision_key;
  IF listed IS DISTINCT FROM linked THEN
    RAISE EXCEPTION '변경 개정의 후보 목록과 연결 행이 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER catalog_change_set_revisions_candidates AFTER INSERT ON catalog_change_set_revisions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_change_set_candidates();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER catalog_change_set_candidates_listed AFTER INSERT ON catalog_change_set_candidates
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_change_set_candidates();
--> statement-breakpoint

-- 승인은 개정의 내용·검증 해시와 같아야 한다. 검증하지 않은 개정은 승인할 수 없다.
CREATE FUNCTION check_catalog_approval() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r catalog_change_set_revisions%ROWTYPE;
BEGIN
  SELECT * INTO r FROM catalog_change_set_revisions WHERE id=NEW.change_set_revision_id;
  IF r.validation_hash IS NULL OR r.content_hash <> NEW.content_hash OR r.validation_hash <> NEW.validation_hash THEN
    RAISE EXCEPTION '승인한 내용 또는 검증 해시가 개정과 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_approvals_hash BEFORE INSERT ON catalog_approvals
  FOR EACH ROW EXECUTE FUNCTION check_catalog_approval();
--> statement-breakpoint

-- 조직 근거는 공개 개정에 연결할 수 없다. 공개 근거는 조직 개정에 연결할 수 있다.
CREATE FUNCTION check_revision_evidence_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE evidence_scope text;
BEGIN
  SELECT scope_key INTO evidence_scope FROM source_evidence WHERE id=NEW.evidence_id;
  IF evidence_scope IS NULL OR (evidence_scope <> 'public' AND evidence_scope <> NEW.scope_key) THEN
    RAISE EXCEPTION '개정과 근거의 범위가 다르다' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reference_revisions WHERE id=NEW.revision_id AND NEW.evidence_id = ANY(evidence_ids)) THEN
    RAISE EXCEPTION '개정이 기록하지 않은 근거를 연결할 수 없다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reference_revision_evidence_scope BEFORE INSERT ON reference_revision_evidence
  FOR EACH ROW EXECUTE FUNCTION check_revision_evidence_scope();
--> statement-breakpoint

-- 정상 발행 manifest는 승인한 개정·승인과 같은 범위이고, 승인 해시가 개정 해시와 같으며, 모든 가격 항목의 근거 연결이
-- 있어야 한다. bootstrap은 기존 번들의 호환 연결이므로 이 검사에서 제외한다.
CREATE FUNCTION check_catalog_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  a catalog_approvals%ROWTYPE;
  r catalog_change_set_revisions%ROWTYPE;
  s catalog_change_sets%ROWTYPE;
BEGIN
  IF NEW.source <> 'publication' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO a FROM catalog_approvals WHERE id=NEW.approval_id;
  SELECT * INTO r FROM catalog_change_set_revisions WHERE id=NEW.change_set_revision_id;
  SELECT * INTO s FROM catalog_change_sets WHERE id=r.change_set_id;
  IF a.id IS NULL OR r.id IS NULL OR a.change_set_revision_id <> r.id OR
     a.content_hash <> r.content_hash OR a.validation_hash IS DISTINCT FROM r.validation_hash OR
     r.scope_key <> NEW.scope_key OR s.current_revision_id IS DISTINCT FROM r.id THEN
    RAISE EXCEPTION '발행한 개정과 승인이 다르다' USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM catalog_release_items i JOIN reference_revisions v ON v.id=i.revision_id
    WHERE i.release_id=NEW.release_id AND v.kind='price' AND EXISTS (
      SELECT 1 FROM unnest(v.evidence_ids) AS e(evidence_id)
      WHERE NOT EXISTS (SELECT 1 FROM reference_revision_evidence l WHERE l.revision_id=v.id AND l.evidence_id=e.evidence_id)
    )
  ) THEN
    RAISE EXCEPTION '발행 항목의 근거 연결이 없다' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER catalog_release_manifests_publication AFTER INSERT ON catalog_release_manifests
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_publication();
