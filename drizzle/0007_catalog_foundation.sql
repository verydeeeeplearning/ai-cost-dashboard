CREATE TABLE "catalog_release_heads" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"current_release_id" text NOT NULL,
	"generation" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_catalog_release_heads" PRIMARY KEY("scope_key"),
	CONSTRAINT "ck_catalog_release_heads_scope" CHECK (("catalog_release_heads"."organization_id" is null and "catalog_release_heads"."scope_key" = 'public') or ("catalog_release_heads"."organization_id" is not null and "catalog_release_heads"."scope_key" = 'org:' || "catalog_release_heads"."organization_id"::text)),
	CONSTRAINT "ck_catalog_release_heads_generation" CHECK ("catalog_release_heads"."generation" > 0)
);
--> statement-breakpoint
CREATE TABLE "catalog_release_items" (
	"release_id" text NOT NULL,
	"revision_id" uuid NOT NULL,
	"logical_key" text NOT NULL,
	"scope_key" text NOT NULL,
	CONSTRAINT "pk_catalog_release_items" PRIMARY KEY("release_id","logical_key")
);
--> statement-breakpoint
CREATE TABLE "catalog_release_manifests" (
	"release_id" text PRIMARY KEY NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"base_public_release_id" text,
	"contract_policy" text,
	"source" text NOT NULL,
	"change_set_revision_id" uuid,
	"approval_id" uuid,
	"manifest" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_catalog_release_manifests_scope" CHECK (("catalog_release_manifests"."organization_id" is null and "catalog_release_manifests"."scope_key" = 'public' and "catalog_release_manifests"."contract_policy" is null) or ("catalog_release_manifests"."organization_id" is not null and "catalog_release_manifests"."scope_key" = 'org:' || "catalog_release_manifests"."organization_id"::text and "catalog_release_manifests"."base_public_release_id" is not null and "catalog_release_manifests"."contract_policy" in ('contract_required','contract_then_public'))),
	CONSTRAINT "ck_catalog_release_manifests_source" CHECK (("catalog_release_manifests"."source" = 'bootstrap' and "catalog_release_manifests"."change_set_revision_id" is null and "catalog_release_manifests"."approval_id" is null and "catalog_release_manifests"."published_by" is null) or ("catalog_release_manifests"."source" = 'publication' and "catalog_release_manifests"."change_set_revision_id" is not null and "catalog_release_manifests"."approval_id" is not null and "catalog_release_manifests"."published_by" is not null)),
	CONSTRAINT "ck_catalog_release_manifests_hash" CHECK ("catalog_release_manifests"."content_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_catalog_release_manifests_document" CHECK (jsonb_typeof("catalog_release_manifests"."manifest") = 'object' and "catalog_release_manifests"."manifest" ?& array['schemaVersion','releaseHash','catalogHash','referenceRevisionIds'] and "catalog_release_manifests"."manifest"->>'schemaVersion' = '1' and jsonb_typeof("catalog_release_manifests"."manifest"->'referenceRevisionIds') = 'array')
);
--> statement-breakpoint
CREATE TABLE "catalog_release_withdrawals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"release_id" text NOT NULL,
	"scope_key" text NOT NULL,
	"replacement_release_id" text NOT NULL,
	"reason" text NOT NULL,
	"withdrawn_by" uuid NOT NULL,
	"withdrawn_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "ck_catalog_release_withdrawals_replacement" CHECK ("catalog_release_withdrawals"."release_id" <> "catalog_release_withdrawals"."replacement_release_id"),
	CONSTRAINT "ck_catalog_release_withdrawals_reason" CHECK (char_length(trim("catalog_release_withdrawals"."reason")) between 1 and 500),
	CONSTRAINT "ck_catalog_release_withdrawals_request" CHECK (char_length("catalog_release_withdrawals"."request_id") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "catalog_sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"connector_type" text NOT NULL,
	"allowed_origin" text,
	"allowed_path" text,
	"target_filter" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"parser_version" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"freshness_hours" integer NOT NULL,
	"warning_policy" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"credential_ref" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_catalog_sources_scope" CHECK (("catalog_sources"."organization_id" is null and "catalog_sources"."scope_key" = 'public') or ("catalog_sources"."organization_id" is not null and "catalog_sources"."scope_key" = 'org:' || "catalog_sources"."organization_id"::text)),
	CONSTRAINT "ck_catalog_sources_kind" CHECK ("catalog_sources"."kind" in ('price','throughput','fx','billing_api','billing_csv') and ("catalog_sources"."kind" not in ('billing_api','billing_csv') or "catalog_sources"."organization_id" is not null)),
	CONSTRAINT "ck_catalog_sources_versions" CHECK (char_length("catalog_sources"."connector_type") between 1 and 100 and char_length("catalog_sources"."parser_version") between 1 and 100 and "catalog_sources"."freshness_hours" > 0),
	CONSTRAINT "ck_catalog_sources_policies" CHECK (jsonb_typeof("catalog_sources"."target_filter") = 'object' and jsonb_typeof("catalog_sources"."warning_policy") = 'object'),
	CONSTRAINT "ck_catalog_sources_origin" CHECK (("catalog_sources"."allowed_origin" is null or "catalog_sources"."allowed_origin" ~ '^https://[^/?#@]+$') and ("catalog_sources"."allowed_path" is null or "catalog_sources"."allowed_path" like '/%')),
	CONSTRAINT "ck_catalog_sources_credential" CHECK ("catalog_sources"."credential_ref" is null or "catalog_sources"."credential_ref" ~ '^[A-Z][A-Z0-9_]{0,99}$')
);
--> statement-breakpoint
CREATE TABLE "model_aliases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"provider_model_id" text NOT NULL,
	"model_revision_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"approved_by" uuid NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_model_aliases_hash" CHECK ("model_aliases"."content_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_model_aliases_external_id" CHECK (char_length("model_aliases"."provider_model_id") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "reference_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"kind" text NOT NULL,
	"logical_key" text NOT NULL,
	"payload_version" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"evidence_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_by" uuid,
	"created_by_source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_reference_revisions_scope" CHECK (("reference_revisions"."scope" = 'public' and "reference_revisions"."organization_id" is null and "reference_revisions"."scope_key" = 'public') or ("reference_revisions"."scope" = 'organization' and "reference_revisions"."organization_id" is not null and "reference_revisions"."scope_key" = 'org:' || "reference_revisions"."organization_id"::text)),
	CONSTRAINT "ck_reference_revisions_kind" CHECK ("reference_revisions"."kind" in ('model','price','infrastructure','throughput','fx')),
	CONSTRAINT "ck_reference_revisions_payload" CHECK ("reference_revisions"."payload_version" > 0 and jsonb_typeof("reference_revisions"."payload") = 'object'),
	CONSTRAINT "ck_reference_revisions_hash" CHECK ("reference_revisions"."content_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_reference_revisions_key" CHECK (char_length("reference_revisions"."logical_key") between 1 and 200),
	CONSTRAINT "ck_reference_revisions_creator" CHECK (("reference_revisions"."created_by" is null) <> ("reference_revisions"."created_by_source" is null) and ("reference_revisions"."created_by_source" is null or "reference_revisions"."created_by_source" in ('reference_seed','catalog_cron'))),
	CONSTRAINT "ck_reference_revisions_price" CHECK ("reference_revisions"."kind" <> 'price' or ("reference_revisions"."payload" ?& array['rate','unitQuantity','currency'] and jsonb_typeof("reference_revisions"."payload"->'rate') = 'string' and jsonb_typeof("reference_revisions"."payload"->'unitQuantity') = 'string' and ("reference_revisions"."payload"->>'rate') ~ '^([0-9]+([.][0-9]{1,12})?|-0+([.]0{1,12})?)$' and ("reference_revisions"."payload"->>'unitQuantity') ~ '^0*[1-9][0-9]*([.]0{1,12})?$' and char_length("reference_revisions"."payload"->>'rate') <= 40 and char_length("reference_revisions"."payload"->>'unitQuantity') <= 40 and ("reference_revisions"."payload"->>'currency') ~ '^[A-Z]{3}$'))
);
--> statement-breakpoint
ALTER TABLE "reference_releases" ADD COLUMN "scope_key" text GENERATED ALWAYS AS (case when "scope" = 'public' then 'public' else 'org:' || "organization_id"::text end) STORED;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_release_manifests_scope_id" ON "catalog_release_manifests" USING btree ("scope_key","release_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_reference_revisions_id_scope" ON "reference_revisions" USING btree ("id","scope_key");--> statement-breakpoint
ALTER TABLE "catalog_release_heads" ADD CONSTRAINT "catalog_release_heads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_heads" ADD CONSTRAINT "catalog_release_heads_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_heads" ADD CONSTRAINT "fk_catalog_release_heads_scope_release" FOREIGN KEY ("scope_key","current_release_id") REFERENCES "public"."catalog_release_manifests"("scope_key","release_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_items" ADD CONSTRAINT "catalog_release_items_release_id_catalog_release_manifests_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."catalog_release_manifests"("release_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_items" ADD CONSTRAINT "fk_catalog_release_items_revision_scope" FOREIGN KEY ("revision_id","scope_key") REFERENCES "public"."reference_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "catalog_release_manifests_release_id_reference_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "catalog_release_manifests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "catalog_release_manifests_base_public_release_id_reference_releases_id_fk" FOREIGN KEY ("base_public_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_manifests" ADD CONSTRAINT "catalog_release_manifests_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_withdrawals" ADD CONSTRAINT "catalog_release_withdrawals_withdrawn_by_users_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_withdrawals" ADD CONSTRAINT "fk_catalog_withdrawals_release_scope" FOREIGN KEY ("scope_key","release_id") REFERENCES "public"."catalog_release_manifests"("scope_key","release_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_release_withdrawals" ADD CONSTRAINT "fk_catalog_withdrawals_replacement_scope" FOREIGN KEY ("scope_key","replacement_release_id") REFERENCES "public"."catalog_release_manifests"("scope_key","release_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_sources" ADD CONSTRAINT "catalog_sources_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_aliases" ADD CONSTRAINT "model_aliases_source_id_catalog_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."catalog_sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_aliases" ADD CONSTRAINT "model_aliases_model_revision_id_reference_revisions_id_fk" FOREIGN KEY ("model_revision_id") REFERENCES "public"."reference_revisions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_aliases" ADD CONSTRAINT "model_aliases_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_revisions" ADD CONSTRAINT "reference_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_revisions" ADD CONSTRAINT "reference_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_catalog_release_items_revision" ON "catalog_release_items" USING btree ("revision_id");--> statement-breakpoint
CREATE INDEX "ix_catalog_release_manifests_scope_published" ON "catalog_release_manifests" USING btree ("scope_key","published_at","release_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_release_withdrawals_release" ON "catalog_release_withdrawals" USING btree ("release_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_catalog_sources_id_scope" ON "catalog_sources" USING btree ("id","scope_key");--> statement-breakpoint
CREATE INDEX "ix_catalog_sources_scope_kind" ON "catalog_sources" USING btree ("scope_key","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_model_aliases_mapping" ON "model_aliases" USING btree ("source_id","provider_model_id","model_revision_id");--> statement-breakpoint
CREATE INDEX "ix_model_aliases_revision" ON "model_aliases" USING btree ("model_revision_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_reference_revisions_content" ON "reference_revisions" USING btree ("scope_key","kind","logical_key","content_hash");--> statement-breakpoint
CREATE INDEX "ix_reference_revisions_scope_created" ON "reference_revisions" USING btree ("scope_key","created_at","id");--> statement-breakpoint
ALTER TABLE "reference_releases" ADD CONSTRAINT "reference_releases_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_reference_releases_scope_id" ON "reference_releases" USING btree ("scope_key","id");--> statement-breakpoint
ALTER TABLE "reference_releases" ADD CONSTRAINT "ck_reference_releases_public_default" CHECK (not "reference_releases"."is_default" or "reference_releases"."scope" = 'public');
--> statement-breakpoint

-- [직접 작성] manifest의 고정 필드·배열을 애플리케이션의 정규 JSON과 같은 문자열로 해석한다.
CREATE FUNCTION catalog_canonical_json(value jsonb) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE jsonb_typeof(value)
    WHEN 'object' THEN '{' || COALESCE((
      SELECT string_agg(to_jsonb(key)::text || ':' || catalog_canonical_json(val), ',' ORDER BY key COLLATE "C")
      FROM jsonb_each(value) AS fields(key,val)
    ), '') || '}'
    WHEN 'array' THEN '[' || COALESCE((
      SELECT string_agg(catalog_canonical_json(val), ',' ORDER BY position)
      FROM jsonb_array_elements(value) WITH ORDINALITY AS elements(val,position)
    ), '') || ']'
    ELSE value::text
  END;
$$;
--> statement-breakpoint

-- 구형 번들은 전체 원문을 호환 항목 1개로 고정한다. 새 가격 개정으로 검증했다고 표시하지 않는다.
CREATE FUNCTION ensure_bootstrap_catalog(release_key text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  r reference_releases%ROWTYPE;
  c model_catalogs%ROWTYPE;
  revision_key uuid;
  base_key text;
  policy text;
  document jsonb;
BEGIN
  SELECT * INTO r FROM reference_releases WHERE id=release_key;
  SELECT * INTO c FROM model_catalogs WHERE release_id=release_key;
  IF r.id IS NULL OR c.release_id IS NULL OR r.loaded_by_source <> 'bundle' OR
     COALESCE(r.content->>'schemaVersion','2') NOT IN ('1','2') OR
     EXISTS (SELECT 1 FROM catalog_release_manifests WHERE release_id=release_key) THEN
    RETURN;
  END IF;
  IF r.scope='organization' THEN
    SELECT current_release_id INTO base_key FROM catalog_release_heads WHERE scope_key='public';
    IF base_key IS NULL THEN
      RAISE EXCEPTION '조직 번들은 공개 기반을 먼저 적재해야 한다' USING ERRCODE='23514';
    END IF;
    policy := 'contract_required';
  END IF;
  revision_key := gen_random_uuid();
  INSERT INTO reference_revisions
    (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by_source,created_at)
    VALUES (revision_key,r.scope,r.organization_id,r.scope_key,'infrastructure','bootstrap:' || r.id,
            1,r.content,r.content_hash,'reference_seed',r.loaded_at);
  document := jsonb_build_object(
    'schemaVersion',1,'releaseHash',r.content_hash,'catalogHash',c.content_hash,
    'referenceRevisionIds',jsonb_build_array(revision_key::text),
    'basePublicReleaseId',base_key,'contractPolicy',policy,'source','bootstrap');
  INSERT INTO catalog_release_manifests
    (release_id,scope_key,organization_id,base_public_release_id,contract_policy,source,
     manifest,content_hash,published_at)
    VALUES (r.id,r.scope_key,r.organization_id,base_key,policy,'bootstrap',document,
            encode(sha256(convert_to(catalog_canonical_json(document),'UTF8')),'hex'),r.loaded_at);
  INSERT INTO catalog_release_items (release_id,revision_id,logical_key,scope_key)
    VALUES (r.id,revision_key,'bootstrap:' || r.id,r.scope_key);
  IF r.is_default THEN
    INSERT INTO catalog_release_heads (scope_key,current_release_id,generation,updated_at)
      VALUES ('public',r.id,1,r.loaded_at) ON CONFLICT (scope_key) DO NOTHING;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION bootstrap_catalog_after_model() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ensure_bootstrap_catalog(NEW.release_id);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER model_catalogs_bootstrap AFTER INSERT ON model_catalogs
  FOR EACH ROW EXECUTE FUNCTION bootstrap_catalog_after_model();
--> statement-breakpoint

CREATE FUNCTION check_catalog_item_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  release_scope text;
  item reference_revisions%ROWTYPE;
BEGIN
  SELECT scope_key INTO release_scope FROM reference_releases WHERE id=NEW.release_id;
  SELECT * INTO item FROM reference_revisions WHERE id=NEW.revision_id;
  IF item.id IS NOT NULL AND
     (item.logical_key <> NEW.logical_key OR item.scope_key <> NEW.scope_key OR
      (item.scope_key <> 'public' AND item.scope_key IS DISTINCT FROM release_scope)) THEN
    RAISE EXCEPTION '발행 항목의 논리 키와 범위가 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_release_items_scope BEFORE INSERT ON catalog_release_items
  FOR EACH ROW EXECUTE FUNCTION check_catalog_item_scope();
--> statement-breakpoint

-- 세 원문과 모든 항목은 같은 트랜잭션의 완료 상태에서 대조한다.
CREATE FUNCTION check_catalog_manifest_pair() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  release_key text;
  r reference_releases%ROWTYPE;
  c model_catalogs%ROWTYPE;
  m catalog_release_manifests%ROWTYPE;
  expected_ids text[];
  actual_ids text[];
BEGIN
  release_key := COALESCE(to_jsonb(NEW)->>'release_id',to_jsonb(NEW)->>'id');
  SELECT * INTO r FROM reference_releases WHERE id=release_key;
  SELECT * INTO c FROM model_catalogs WHERE release_id=release_key;
  SELECT * INTO m FROM catalog_release_manifests WHERE release_id=release_key;
  IF r.id IS NULL OR c.release_id IS NULL OR m.release_id IS NULL OR
     m.scope_key IS DISTINCT FROM r.scope_key OR m.organization_id IS DISTINCT FROM r.organization_id OR
     m.manifest->>'releaseHash' IS DISTINCT FROM r.content_hash OR
     m.manifest->>'catalogHash' IS DISTINCT FROM c.content_hash OR
     m.manifest->>'basePublicReleaseId' IS DISTINCT FROM m.base_public_release_id OR
     m.manifest->>'contractPolicy' IS DISTINCT FROM m.contract_policy OR
     m.content_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(m.manifest),'UTF8')),'hex') THEN
    RAISE EXCEPTION '발행 원문과 manifest의 범위 또는 해시가 다르다' USING ERRCODE='23514';
  END IF;
  IF m.scope_key <> 'public' AND m.contract_policy IS NULL THEN
    RAISE EXCEPTION '조직 발행은 계약 누락 정책이 필요하다' USING ERRCODE='23514';
  END IF;
  IF m.base_public_release_id IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM reference_releases WHERE id=m.base_public_release_id AND scope='public') THEN
    RAISE EXCEPTION '계약의 공개 기반 범위가 다르다' USING ERRCODE='23514';
  END IF;
  IF m.source='bootstrap' AND
     (r.loaded_by_source <> 'bundle' OR COALESCE(r.content->>'schemaVersion','2') NOT IN ('1','2')) THEN
    RAISE EXCEPTION '신규 발행은 bootstrap으로 대체할 수 없다' USING ERRCODE='23514';
  END IF;
  SELECT COALESCE(array_agg(value ORDER BY value COLLATE "C"),'{}'::text[]) INTO expected_ids
    FROM jsonb_array_elements_text(m.manifest->'referenceRevisionIds');
  SELECT COALESCE(array_agg(revision_id::text ORDER BY revision_id::text COLLATE "C"),'{}'::text[])
    INTO actual_ids FROM catalog_release_items WHERE release_id=release_key;
  IF expected_ids IS DISTINCT FROM actual_ids THEN
    RAISE EXCEPTION '발행 manifest와 항목 연결이 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER reference_releases_manifest AFTER INSERT ON reference_releases
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_manifest_pair();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER model_catalogs_manifest AFTER INSERT ON model_catalogs
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_manifest_pair();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER catalog_release_manifests_pair AFTER INSERT ON catalog_release_manifests
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_manifest_pair();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER catalog_release_items_manifest AFTER INSERT ON catalog_release_items
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_manifest_pair();
--> statement-breakpoint

CREATE FUNCTION reference_release_default_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-ARRAY['is_default','scope_key']) IS NOT DISTINCT FROM (to_jsonb(OLD)-ARRAY['is_default','scope_key']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'IMMUTABLE_ROW:reference_releases' USING ERRCODE='P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reference_releases_immutable BEFORE UPDATE OR DELETE ON reference_releases
  FOR EACH ROW EXECUTE FUNCTION reference_release_default_only();
--> statement-breakpoint
CREATE TRIGGER reference_releases_no_truncate BEFORE TRUNCATE ON reference_releases
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER model_catalogs_immutable BEFORE UPDATE OR DELETE ON model_catalogs
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER model_catalogs_no_truncate BEFORE TRUNCATE ON model_catalogs
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER reference_revisions_immutable BEFORE UPDATE OR DELETE ON reference_revisions
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER reference_revisions_no_truncate BEFORE TRUNCATE ON reference_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_release_manifests_immutable BEFORE UPDATE OR DELETE ON catalog_release_manifests
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER catalog_release_manifests_no_truncate BEFORE TRUNCATE ON catalog_release_manifests
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_release_items_immutable BEFORE UPDATE OR DELETE ON catalog_release_items
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER catalog_release_items_no_truncate BEFORE TRUNCATE ON catalog_release_items
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER catalog_release_withdrawals_immutable BEFORE UPDATE OR DELETE ON catalog_release_withdrawals
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER catalog_release_withdrawals_no_truncate BEFORE TRUNCATE ON catalog_release_withdrawals
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER model_aliases_immutable BEFORE UPDATE OR DELETE ON model_aliases
  FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER model_aliases_no_truncate BEFORE TRUNCATE ON model_aliases
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint

CREATE FUNCTION check_catalog_head_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE_ROW:catalog_release_heads' USING ERRCODE='P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reference_releases WHERE id=NEW.current_release_id AND scope_key=NEW.scope_key) OR
     EXISTS (SELECT 1 FROM catalog_release_withdrawals WHERE release_id=NEW.current_release_id) THEN
    RAISE EXCEPTION '현재 포인터의 발행 범위 또는 철회 상태가 다르다' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' AND
     ((to_jsonb(NEW)-ARRAY['current_release_id','generation','updated_by','updated_at']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['current_release_id','generation','updated_by','updated_at']) OR
      NEW.generation <> OLD.generation + CASE WHEN NEW.current_release_id <> OLD.current_release_id THEN 1 ELSE 0 END) THEN
    RAISE EXCEPTION '현재 포인터의 generation 전이가 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_release_heads_change BEFORE INSERT OR UPDATE OR DELETE ON catalog_release_heads
  FOR EACH ROW EXECUTE FUNCTION check_catalog_head_change();
--> statement-breakpoint
CREATE TRIGGER catalog_release_heads_no_truncate BEFORE TRUNCATE ON catalog_release_heads
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE FUNCTION sync_catalog_default() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.scope_key='public' THEN
    UPDATE reference_releases SET is_default=false WHERE is_default AND id <> NEW.current_release_id;
    UPDATE reference_releases SET is_default=true WHERE id=NEW.current_release_id AND NOT is_default;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_release_heads_default AFTER INSERT OR UPDATE ON catalog_release_heads
  FOR EACH ROW EXECUTE FUNCTION sync_catalog_default();
--> statement-breakpoint
CREATE FUNCTION check_catalog_default() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pointer text; marked text;
BEGIN
  SELECT current_release_id INTO pointer FROM catalog_release_heads WHERE scope_key='public';
  SELECT id INTO marked FROM reference_releases WHERE is_default;
  IF pointer IS DISTINCT FROM marked THEN
    RAISE EXCEPTION '공개 현재 포인터와 기본 릴리스 표시가 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER reference_releases_default AFTER INSERT OR UPDATE ON reference_releases
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_default();
--> statement-breakpoint

CREATE FUNCTION check_catalog_withdrawal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM catalog_release_withdrawals WHERE release_id=NEW.replacement_release_id) OR
     EXISTS (SELECT 1 FROM catalog_release_heads WHERE current_release_id=NEW.release_id) THEN
    RAISE EXCEPTION '철회된 릴리스를 현재 또는 대체 포인터로 사용할 수 없다' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER catalog_release_withdrawals_valid AFTER INSERT ON catalog_release_withdrawals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_withdrawal();
--> statement-breakpoint

CREATE FUNCTION check_model_alias_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_scope text; model reference_revisions%ROWTYPE;
BEGIN
  SELECT scope_key INTO source_scope FROM catalog_sources WHERE id=NEW.source_id;
  SELECT * INTO model FROM reference_revisions WHERE id=NEW.model_revision_id;
  IF model.kind <> 'model' OR
     (source_scope='public' AND model.scope_key <> 'public') OR
     (source_scope <> 'public' AND model.scope_key <> 'public' AND source_scope IS DISTINCT FROM model.scope_key) THEN
    RAISE EXCEPTION '모델 대응의 종류 또는 범위가 다르다' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
ALTER TABLE reference_revisions ADD CONSTRAINT ck_reference_revisions_price_evidence_currency
  CHECK (kind <> 'price' OR (jsonb_typeof(payload->'currency') = 'string' AND cardinality(evidence_ids) > 0));
--> statement-breakpoint
ALTER TABLE catalog_release_manifests ADD CONSTRAINT ck_catalog_release_manifests_policy_required
  CHECK (scope_key='public' OR contract_policy IS NOT NULL);
--> statement-breakpoint
CREATE TRIGGER model_aliases_scope BEFORE INSERT ON model_aliases
  FOR EACH ROW EXECUTE FUNCTION check_model_alias_scope();
--> statement-breakpoint

CREATE FUNCTION catalog_source_settings_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND
     (to_jsonb(NEW)-ARRAY['enabled','target_filter','parser_version','freshness_hours','warning_policy','credential_ref','updated_at'])
       IS NOT DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['enabled','target_filter','parser_version','freshness_hours','warning_policy','credential_ref','updated_at']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'IMMUTABLE_ROW:catalog_sources' USING ERRCODE='P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER catalog_sources_settings BEFORE UPDATE OR DELETE ON catalog_sources
  FOR EACH ROW EXECUTE FUNCTION catalog_source_settings_only();
--> statement-breakpoint
CREATE TRIGGER catalog_sources_no_truncate BEFORE TRUNCATE ON catalog_sources
  FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint

-- 기존 번들의 원문과 해시는 수정하지 않고, 호환 연결만 추가한다.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM reference_releases ORDER BY (scope='public') DESC, loaded_at, id LOOP
    PERFORM ensure_bootstrap_catalog(r.id);
  END LOOP;
END;
$$;
