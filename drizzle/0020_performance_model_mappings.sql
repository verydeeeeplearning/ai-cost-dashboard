ALTER TABLE "catalog_sources" ADD COLUMN "model_mapping_alias_ids" uuid[];--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD COLUMN "model_mapping_alias_ids" uuid[];
--> statement-breakpoint

-- 성능 대응의 선택만 출처 설정으로 변경한다. 출처·범위·종류는 기존 불변 규칙을 유지한다.
CREATE OR REPLACE FUNCTION catalog_source_settings_only() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings text[] := ARRAY['enabled','auto_publish','target_filter','parser_version','freshness_hours','warning_policy','credential_ref','updated_at'];
BEGIN
  IF OLD.kind='model_performance' THEN settings:=settings || ARRAY['model_mapping_alias_ids']; END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-settings) IS NOT DISTINCT FROM (to_jsonb(OLD)-settings) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'IMMUTABLE_ROW:catalog_sources' USING ERRCODE='P0001';
END;
$$;
--> statement-breakpoint

CREATE FUNCTION performance_model_mappings_valid(source_key uuid, ids uuid[], expected_scope text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT ids IS NULL OR (
    cardinality(ids)<=10000 AND cardinality(ids)=(SELECT count(DISTINCT id) FROM unnest(ids) AS selected(id)) AND
    cardinality(ids)=(SELECT count(*) FROM model_aliases a JOIN reference_revisions r ON r.id=a.model_revision_id
      WHERE a.id=ANY(ids) AND a.source_id=source_key AND a.channel IS NOT NULL AND a.approved_by IS NOT NULL
        AND cardinality(a.evidence_ids)>0 AND r.kind='model' AND (r.scope_key='public' OR r.scope_key=expected_scope)) AND
    NOT EXISTS (SELECT 1 FROM model_aliases WHERE id=ANY(ids) GROUP BY provider_model_id,channel,region HAVING count(*)>1)
  );
$$;
--> statement-breakpoint

CREATE FUNCTION check_performance_source_mappings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.connector_type='artificial-analysis-free' AND (NEW.kind<>'model_performance' OR NEW.organization_id IS NULL) THEN
    RAISE EXCEPTION 'AA 무료 자료는 조직 성능 출처로만 등록한다' USING ERRCODE='23514';
  END IF;
  IF NEW.model_mapping_alias_ids IS NOT NULL AND (NEW.kind<>'model_performance' OR NOT performance_model_mappings_valid(NEW.id,NEW.model_mapping_alias_ids,NEW.scope_key)) THEN
    RAISE EXCEPTION '선택한 성능 대응의 출처·모델·범위가 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_sources_performance_mappings BEFORE INSERT OR UPDATE ON catalog_sources
  FOR EACH ROW EXECUTE FUNCTION check_performance_source_mappings();
--> statement-breakpoint

CREATE FUNCTION check_performance_run_mappings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.model_mapping_alias_ids IS DISTINCT FROM OLD.model_mapping_alias_ids THEN
    RAISE EXCEPTION '수집 당시 고정한 성능 대응을 변경할 수 없다' USING ERRCODE='P0001';
  END IF;
  IF NEW.model_mapping_alias_ids IS NOT NULL AND (NOT EXISTS (SELECT 1 FROM catalog_sources WHERE id=NEW.source_id AND kind='model_performance') OR
     NOT performance_model_mappings_valid(NEW.source_id,NEW.model_mapping_alias_ids,NEW.scope_key)) THEN
    RAISE EXCEPTION '수집의 고정 성능 대응을 확인해야 한다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ingestion_runs_performance_mappings BEFORE INSERT OR UPDATE ON ingestion_runs
  FOR EACH ROW EXECUTE FUNCTION check_performance_run_mappings();
