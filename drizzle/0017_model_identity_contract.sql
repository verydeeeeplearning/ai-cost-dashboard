ALTER TABLE "catalog_release_manifests" DROP CONSTRAINT "ck_catalog_release_manifests_document";--> statement-breakpoint
DROP INDEX "ux_model_aliases_mapping";--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD COLUMN "model_mapping_release_id" text;--> statement-breakpoint
ALTER TABLE "model_aliases" ADD COLUMN "channel" text;--> statement-breakpoint
ALTER TABLE "model_aliases" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "model_aliases" ADD COLUMN "evidence_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_model_mapping_release_id_reference_releases_id_fk" FOREIGN KEY ("model_mapping_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_model_aliases_mapping" ON "model_aliases" USING btree ("source_id","provider_model_id","model_revision_id",coalesce("channel", ''),coalesce("region", ''));--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "ck_catalog_release_manifests_document" CHECK (jsonb_typeof("catalog_release_manifests"."manifest") = 'object' and "catalog_release_manifests"."manifest" ?& array['schemaVersion','releaseHash','catalogHash','referenceRevisionIds'] and jsonb_typeof("catalog_release_manifests"."manifest"->'referenceRevisionIds') = 'array' and ("catalog_release_manifests"."manifest"->>'schemaVersion' = '1' or ("catalog_release_manifests"."manifest"->>'schemaVersion' = '2' and "catalog_release_manifests"."manifest" ?& array['modelRevisionIds','modelAliasIds'] and jsonb_typeof("catalog_release_manifests"."manifest"->'modelRevisionIds') = 'array' and jsonb_typeof("catalog_release_manifests"."manifest"->'modelAliasIds') = 'array')));--> statement-breakpoint
ALTER TABLE "model_aliases" ADD CONSTRAINT "ck_model_aliases_conditions" CHECK ("model_aliases"."channel" is null or (char_length("model_aliases"."channel") between 1 and 200 and cardinality("model_aliases"."evidence_ids") > 0 and ("model_aliases"."region" is null or char_length("model_aliases"."region") between 1 and 200)));
--> statement-breakpoint

-- 신규 대응은 같은 출처·범위의 원문 근거를 고정한다. 기존 대응과 원문 해시는 변환하지 않는다.
CREATE OR REPLACE FUNCTION check_model_alias_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_scope text; model reference_revisions%ROWTYPE;
BEGIN
  SELECT scope_key INTO source_scope FROM catalog_sources WHERE id=NEW.source_id;
  SELECT * INTO model FROM reference_revisions WHERE id=NEW.model_revision_id;
  IF model.kind <> 'model' OR
     (source_scope='public' AND model.scope_key <> 'public') OR
     (source_scope <> 'public' AND model.scope_key <> 'public' AND source_scope IS DISTINCT FROM model.scope_key) THEN
    RAISE EXCEPTION '모델 대응의 종류 또는 범위가 다르다' USING ERRCODE='23514';
  END IF;
  IF NEW.channel IS NOT NULL AND EXISTS (
    SELECT 1 FROM unnest(NEW.evidence_ids) AS ids(id)
      LEFT JOIN source_evidence e ON e.id=ids.id
    WHERE e.id IS NULL OR e.source_id IS DISTINCT FROM NEW.source_id OR e.scope_key IS DISTINCT FROM source_scope
  ) THEN
    RAISE EXCEPTION '모델 대응의 원문 출처 또는 범위가 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- 공개 모델을 참조하는 조직 대응도 조직 자료다. 공개 manifest에는 그 대응과 조직 원문을 연결하지 않는다.
CREATE FUNCTION check_catalog_model_identity_refs() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision_key text; alias_key text; model reference_revisions%ROWTYPE; mapping model_aliases%ROWTYPE; source_scope text;
BEGIN
  IF NEW.manifest->>'schemaVersion' <> '2' THEN RETURN NEW; END IF;
  IF jsonb_array_length(NEW.manifest->'modelRevisionIds') = 0 THEN
    RAISE EXCEPTION '모델 개정 참조가 없다' USING ERRCODE='23514';
  END IF;
  FOR revision_key IN SELECT jsonb_array_elements_text(NEW.manifest->'modelRevisionIds') LOOP
    IF revision_key !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' OR
       NOT ((NEW.manifest->'referenceRevisionIds') ? revision_key) THEN
      RAISE EXCEPTION '모델 개정이 고정 참조에 없다' USING ERRCODE='23514';
    END IF;
    SELECT * INTO model FROM reference_revisions WHERE id=revision_key::uuid;
    IF NOT FOUND OR model.kind <> 'model' OR (model.scope_key <> 'public' AND model.scope_key <> NEW.scope_key) THEN
      RAISE EXCEPTION '모델 개정의 종류 또는 범위가 다르다' USING ERRCODE='23514';
    END IF;
  END LOOP;
  FOR alias_key IN SELECT jsonb_array_elements_text(NEW.manifest->'modelAliasIds') LOOP
    IF alias_key !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
      RAISE EXCEPTION '모델 대응 ID 형식이 다르다' USING ERRCODE='23514';
    END IF;
    SELECT * INTO mapping FROM model_aliases WHERE id=alias_key::uuid;
    IF NOT FOUND OR mapping.channel IS NULL OR NOT ((NEW.manifest->'modelRevisionIds') ? mapping.model_revision_id::text) THEN
      RAISE EXCEPTION '고정한 승인 모델 대응이 없다' USING ERRCODE='23514';
    END IF;
    SELECT scope_key INTO source_scope FROM catalog_sources WHERE id=mapping.source_id;
    IF source_scope <> 'public' AND source_scope <> NEW.scope_key THEN
      RAISE EXCEPTION '모델 대응의 원문 출처 범위가 발행 범위와 다르다' USING ERRCODE='23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_release_model_identity_refs BEFORE INSERT ON catalog_release_manifests
  FOR EACH ROW EXECUTE FUNCTION check_catalog_model_identity_refs();
