CREATE TABLE "model_performance_heads" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"source_id" uuid NOT NULL,
	"current_publication_id" uuid,
	"generation" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_performance_heads_scope_key_source_id_pk" PRIMARY KEY("scope_key","source_id"),
	CONSTRAINT "ck_model_performance_head_scope" CHECK (("model_performance_heads"."organization_id" is null and "model_performance_heads"."scope_key"='public') or ("model_performance_heads"."organization_id" is not null and "model_performance_heads"."scope_key"='org:' || "model_performance_heads"."organization_id"::text)),
	CONSTRAINT "ck_model_performance_head_generation" CHECK ("model_performance_heads"."generation" > 0)
);
--> statement-breakpoint
CREATE TABLE "model_performance_publications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"snapshot_id" text NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"source_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"candidate_ids" uuid[] NOT NULL,
	"review" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"validation_hash" text NOT NULL,
	"reviewed_by" uuid NOT NULL,
	"published_by" uuid NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_model_performance_publication_scope" CHECK (("model_performance_publications"."organization_id" is null and "model_performance_publications"."scope_key"='public') or ("model_performance_publications"."organization_id" is not null and "model_performance_publications"."scope_key"='org:' || "model_performance_publications"."organization_id"::text)),
	CONSTRAINT "ck_model_performance_publication_documents" CHECK (char_length("model_performance_publications"."snapshot_id") between 1 and 200 and "model_performance_publications"."validation_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("model_performance_publications"."review")='object' and cardinality("model_performance_publications"."candidate_ids") > 0)
);
--> statement-breakpoint
CREATE TABLE "model_performance_withdrawals" (
	"publication_id" uuid PRIMARY KEY NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"source_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"withdrawn_by" uuid NOT NULL,
	"withdrawn_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_model_performance_withdrawal_scope" CHECK (("model_performance_withdrawals"."organization_id" is null and "model_performance_withdrawals"."scope_key"='public') or ("model_performance_withdrawals"."organization_id" is not null and "model_performance_withdrawals"."scope_key"='org:' || "model_performance_withdrawals"."organization_id"::text)),
	CONSTRAINT "ck_model_performance_withdrawal_reason" CHECK (char_length("model_performance_withdrawals"."reason") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "catalog_sources" DROP CONSTRAINT "ck_catalog_sources_kind";--> statement-breakpoint
ALTER TABLE "reference_revisions" DROP CONSTRAINT "ck_reference_revisions_kind";--> statement-breakpoint
ALTER TABLE "source_evidence" DROP CONSTRAINT "ck_source_evidence_content_type";--> statement-breakpoint
ALTER TABLE "staged_records" DROP CONSTRAINT "ck_staged_records_kind";--> statement-breakpoint
ALTER TABLE "model_performance_heads" ADD CONSTRAINT "model_performance_heads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_heads" ADD CONSTRAINT "model_performance_heads_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_heads" ADD CONSTRAINT "fk_model_performance_head_source" FOREIGN KEY ("source_id","scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_model_performance_publication_scope_source" ON "model_performance_publications" USING btree ("scope_key","source_id","id");--> statement-breakpoint
ALTER TABLE "model_performance_heads" ADD CONSTRAINT "fk_model_performance_head_publication" FOREIGN KEY ("scope_key","source_id","current_publication_id") REFERENCES "public"."model_performance_publications"("scope_key","source_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_publications" ADD CONSTRAINT "model_performance_publications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_publications" ADD CONSTRAINT "model_performance_publications_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_publications" ADD CONSTRAINT "model_performance_publications_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_publications" ADD CONSTRAINT "fk_model_performance_publication_source" FOREIGN KEY ("source_id","scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_publications" ADD CONSTRAINT "fk_model_performance_publication_revision" FOREIGN KEY ("revision_id","scope_key") REFERENCES "public"."reference_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_publications" ADD CONSTRAINT "fk_model_performance_publication_run" FOREIGN KEY ("run_id","scope_key") REFERENCES "public"."ingestion_runs"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_withdrawals" ADD CONSTRAINT "model_performance_withdrawals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_withdrawals" ADD CONSTRAINT "model_performance_withdrawals_withdrawn_by_users_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_performance_withdrawals" ADD CONSTRAINT "fk_model_performance_withdrawal_publication" FOREIGN KEY ("scope_key","source_id","publication_id") REFERENCES "public"."model_performance_publications"("scope_key","source_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_model_performance_snapshot" ON "model_performance_publications" USING btree ("scope_key","source_id","snapshot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_model_performance_revision" ON "model_performance_publications" USING btree ("scope_key","source_id","revision_id");--> statement-breakpoint
CREATE INDEX "ix_model_performance_published" ON "model_performance_publications" USING btree ("scope_key","source_id","published_at");--> statement-breakpoint
ALTER TABLE "catalog_sources" ADD CONSTRAINT "ck_catalog_sources_kind" CHECK ("catalog_sources"."kind" in ('model','model_performance','price','throughput','fx','billing_api','billing_csv') and ("catalog_sources"."kind" not in ('billing_api','billing_csv') or "catalog_sources"."organization_id" is not null));--> statement-breakpoint
ALTER TABLE "reference_revisions" ADD CONSTRAINT "ck_reference_revisions_kind" CHECK ("reference_revisions"."kind" in ('model','model_performance','price','infrastructure','throughput','fx'));--> statement-breakpoint
ALTER TABLE "source_evidence" ADD CONSTRAINT "ck_source_evidence_content_type" CHECK ("source_evidence"."content_type" in ('text/csv','application/json','text/plain','text/html','application/zip'));--> statement-breakpoint
ALTER TABLE "staged_records" ADD CONSTRAINT "ck_staged_records_kind" CHECK ("staged_records"."kind" in ('model','model_performance','price','infrastructure','throughput','fx'));
--> statement-breakpoint

-- 발행 원문과 철회 이력은 추가만 허용한다. 가격 현재 포인터는 이 함수들이 변경하지 않는다.
CREATE TRIGGER model_performance_publications_immutable BEFORE UPDATE OR DELETE ON model_performance_publications
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER model_performance_publications_no_truncate BEFORE TRUNCATE ON model_performance_publications
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER model_performance_withdrawals_immutable BEFORE UPDATE OR DELETE ON model_performance_withdrawals
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER model_performance_withdrawals_no_truncate BEFORE TRUNCATE ON model_performance_withdrawals
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint

CREATE FUNCTION check_model_performance_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision reference_revisions%ROWTYPE; run ingestion_runs%ROWTYPE; source catalog_sources%ROWTYPE;
BEGIN
  SELECT * INTO source FROM catalog_sources WHERE id=NEW.source_id;
  SELECT * INTO revision FROM reference_revisions WHERE id=NEW.revision_id;
  SELECT * INTO run FROM ingestion_runs WHERE id=NEW.run_id;
  IF source.kind <> 'model_performance' OR revision.kind <> 'model_performance' OR
     run.status <> 'completed' OR run.source_id IS DISTINCT FROM NEW.source_id OR
     run.scope_key IS DISTINCT FROM NEW.scope_key THEN
    RAISE EXCEPTION '성능 발행의 출처·개정·완전 수집 실행을 확인한다' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.candidate_ids) AS ids(id)
    LEFT JOIN staged_records c ON c.id=ids.id
    WHERE c.id IS NULL OR c.kind <> 'model_performance' OR c.run_id IS DISTINCT FROM NEW.run_id OR
      c.source_id IS DISTINCT FROM NEW.source_id OR c.scope_key IS DISTINCT FROM NEW.scope_key) THEN
    RAISE EXCEPTION '성능 후보가 같은 실행·출처·범위에 없다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER model_performance_publication_refs BEFORE INSERT ON model_performance_publications
  FOR EACH ROW EXECUTE FUNCTION check_model_performance_publication();
--> statement-breakpoint

CREATE FUNCTION check_model_performance_head() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION '성능 현재 포인터는 삭제할 수 없다' USING ERRCODE='P0001'; END IF;
  IF (TG_OP='INSERT' AND NEW.generation <> 1) OR
     (TG_OP='UPDATE' AND (NEW.scope_key IS DISTINCT FROM OLD.scope_key OR NEW.source_id IS DISTINCT FROM OLD.source_id OR
       NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.generation <> OLD.generation+1)) THEN
    RAISE EXCEPTION '성능 현재 포인터의 범위 또는 generation이 다르다' USING ERRCODE='23514';
  END IF;
  IF NEW.current_publication_id IS NOT NULL AND EXISTS
    (SELECT 1 FROM model_performance_withdrawals WHERE publication_id=NEW.current_publication_id) THEN
    RAISE EXCEPTION '철회한 성능 발행은 현재 포인터로 선택할 수 없다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER model_performance_head_guard BEFORE INSERT OR UPDATE OR DELETE ON model_performance_heads
  FOR EACH ROW EXECUTE FUNCTION check_model_performance_head();
--> statement-breakpoint
CREATE TRIGGER model_performance_heads_no_truncate BEFORE TRUNCATE ON model_performance_heads
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint

-- 현재 자료의 철회와 null 또는 대체 포인터 전환은 같은 트랜잭션에서 수행한다.
CREATE FUNCTION check_model_performance_withdrawal_head() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM model_performance_heads WHERE current_publication_id=NEW.publication_id) THEN
    RAISE EXCEPTION '철회한 성능 발행의 현재 포인터를 함께 전환해야 한다' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER model_performance_withdrawal_head AFTER INSERT ON model_performance_withdrawals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_model_performance_withdrawal_head();
--> statement-breakpoint

CREATE FUNCTION check_epoch_zip_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.content_type='application/zip' AND
     (NEW.source_url <> 'https://epoch.ai/data/benchmark_data.zip' OR NOT EXISTS
       (SELECT 1 FROM catalog_sources WHERE id=NEW.source_id AND kind='model_performance' AND connector_type='epoch-model-performance')) THEN
    RAISE EXCEPTION '허용한 Epoch 성능 출처의 ZIP 원문만 보관할 수 있다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER source_evidence_epoch_zip BEFORE INSERT ON source_evidence
  FOR EACH ROW EXECUTE FUNCTION check_epoch_zip_evidence();
