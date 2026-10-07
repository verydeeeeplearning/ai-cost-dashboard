-- 통합 담당이 numbered migration에 포함할 E06 추가 저장 제안입니다.
--> statement-breakpoint
CREATE TABLE observation_entities (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, data_mode text NOT NULL CHECK(data_mode IN ('demo','customer')),
 service_id uuid NOT NULL, record_kind text NOT NULL CHECK(record_kind IN ('value_claim','review_condition','review_signal','customer_segment','commercial_plan','revenue_dataset','economic_evaluation')),
 current_revision_id uuid, generation integer NOT NULL DEFAULT 0 CHECK(generation>=0),
 condition_revision_id uuid, target_revision_id uuid, cause_key text,
 UNIQUE(organization_id,data_mode,service_id,record_kind,id), UNIQUE(organization_id,data_mode,service_id,id),
 CHECK((current_revision_id IS NULL)=(generation=0)),
 CHECK((record_kind='review_signal' AND condition_revision_id IS NOT NULL AND target_revision_id IS NOT NULL AND cause_key IS NOT NULL) OR (record_kind<>'review_signal' AND condition_revision_id IS NULL AND target_revision_id IS NULL AND cause_key IS NULL)),
 FOREIGN KEY(organization_id,service_id,data_mode) REFERENCES business_services(organization_id,id,data_mode) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE UNIQUE INDEX ux_observation_signal_cause ON observation_entities(organization_id,data_mode,condition_revision_id,target_revision_id,cause_key) WHERE record_kind='review_signal';
--> statement-breakpoint
CREATE TABLE observation_revenue_imports (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,data_mode text NOT NULL CHECK(data_mode IN ('demo','customer')),service_id uuid NOT NULL,
 definition_revision_id uuid NOT NULL,segment_revision_id uuid NOT NULL,mapping_revision_id uuid NOT NULL,source_hash text NOT NULL CHECK(source_hash ~ '^[a-f0-9]{64}$'),
 parser_version text NOT NULL,raw_bytes bytea NOT NULL,payload jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('preview','validated','confirmed','rejected')),generation integer NOT NULL DEFAULT 0 CHECK(generation>=0),validation_hash text,
 UNIQUE(organization_id,data_mode,service_id,id),UNIQUE(organization_id,data_mode,service_id,source_hash,mapping_revision_id),
 CHECK(octet_length(raw_bytes)<=5242880),CHECK(validation_hash IS NULL OR validation_hash ~ '^[a-f0-9]{64}$'),
 FOREIGN KEY(organization_id,service_id,data_mode) REFERENCES business_services(organization_id,id,data_mode) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,definition_revision_id) REFERENCES outcome_definition_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE observation_revisions (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,data_mode text NOT NULL,service_id uuid NOT NULL,record_kind text NOT NULL,entity_id uuid NOT NULL,
 revision_no integer NOT NULL CHECK(revision_no>=1),parent_revision_id uuid,schema_version integer NOT NULL CHECK(schema_version=1),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),payload jsonb NOT NULL,created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,created_at timestamptz NOT NULL,
 definition_revision_id uuid,segment_revision_id uuid,condition_revision_id uuid,source_import_id uuid,cost_ledger_revision_id uuid,boundary_revision_id uuid,outcome_dataset_revision_id uuid,
 UNIQUE(organization_id,data_mode,service_id,record_kind,entity_id,id),UNIQUE(organization_id,data_mode,service_id,id),UNIQUE(entity_id,revision_no),
 CHECK((revision_no=1)=(parent_revision_id IS NULL)),
 FOREIGN KEY(organization_id,data_mode,service_id,record_kind,entity_id) REFERENCES observation_entities(organization_id,data_mode,service_id,record_kind,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,record_kind,entity_id,parent_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,record_kind,entity_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,definition_revision_id) REFERENCES outcome_definition_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,segment_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,condition_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,source_import_id) REFERENCES observation_revenue_imports(organization_id,data_mode,service_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
ALTER TABLE observation_entities ADD CONSTRAINT fk_observation_current FOREIGN KEY(organization_id,data_mode,service_id,record_kind,id,current_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,record_kind,entity_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE observation_entities ADD CONSTRAINT fk_observation_condition FOREIGN KEY(organization_id,data_mode,service_id,condition_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE observation_revenue_imports ADD CONSTRAINT fk_observation_revenue_segment FOREIGN KEY(organization_id,data_mode,service_id,segment_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE INDEX ix_observation_revisions_scope ON observation_revisions(organization_id,data_mode,service_id,record_kind,created_at DESC,id);
--> statement-breakpoint
CREATE FUNCTION deny_observation_revision_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'observation revisions are immutable'; END; $$;
--> statement-breakpoint
CREATE TRIGGER observation_revision_immutable BEFORE UPDATE OR DELETE ON observation_revisions FOR EACH ROW EXECUTE FUNCTION deny_observation_revision_mutation();
--> statement-breakpoint
CREATE FUNCTION protect_observation_revenue_source() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TG_OP='DELETE' OR (NEW.id,NEW.organization_id,NEW.data_mode,NEW.service_id,NEW.definition_revision_id,NEW.segment_revision_id,NEW.mapping_revision_id,NEW.source_hash,NEW.parser_version,NEW.raw_bytes,NEW.payload) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.service_id,OLD.definition_revision_id,OLD.segment_revision_id,OLD.mapping_revision_id,OLD.source_hash,OLD.parser_version,OLD.raw_bytes,OLD.payload) THEN RAISE EXCEPTION 'revenue source is immutable'; END IF; RETURN NEW; END; $$;
--> statement-breakpoint
CREATE TRIGGER observation_revenue_source_immutable BEFORE UPDATE OR DELETE ON observation_revenue_imports FOR EACH ROW EXECUTE FUNCTION protect_observation_revenue_source();
--> statement-breakpoint
ALTER TABLE observation_revisions ADD CONSTRAINT fk_observation_economic_cost FOREIGN KEY(organization_id,data_mode,cost_ledger_revision_id,boundary_revision_id) REFERENCES tca_ledger_revisions(organization_id,data_mode,id,boundary_revision_id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE observation_revisions ADD CONSTRAINT fk_observation_economic_outcome FOREIGN KEY(organization_id,data_mode,service_id,outcome_dataset_revision_id) REFERENCES measurement_dataset_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TABLE observation_economic_value_revisions (
 organization_id uuid NOT NULL,data_mode text NOT NULL,service_id uuid NOT NULL,economic_revision_id uuid NOT NULL,value_revision_id uuid NOT NULL,position integer NOT NULL CHECK(position>=0 AND position<100),
 PRIMARY KEY(economic_revision_id,position),UNIQUE(economic_revision_id,value_revision_id),
 FOREIGN KEY(organization_id,data_mode,service_id,economic_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,data_mode,service_id,value_revision_id) REFERENCES observation_revisions(organization_id,data_mode,service_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TRIGGER observation_economic_values_immutable BEFORE UPDATE OR DELETE ON observation_economic_value_revisions FOR EACH ROW EXECUTE FUNCTION deny_observation_revision_mutation();
--> statement-breakpoint
CREATE FUNCTION check_observation_typed_links() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_TABLE_NAME='observation_economic_value_revisions' THEN
  IF NOT EXISTS(SELECT 1 FROM observation_revisions WHERE id=NEW.economic_revision_id AND record_kind='economic_evaluation') OR NOT EXISTS(SELECT 1 FROM observation_revisions WHERE id=NEW.value_revision_id AND record_kind='value_claim') THEN RAISE EXCEPTION 'economic reference kind mismatch'; END IF;
 ELSE
  IF NEW.segment_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM observation_revisions WHERE id=NEW.segment_revision_id AND record_kind='customer_segment') THEN RAISE EXCEPTION 'segment reference kind mismatch'; END IF;
  IF TG_TABLE_NAME='observation_revisions' THEN
   IF (NEW.record_kind IN ('commercial_plan','revenue_dataset')) IS DISTINCT FROM (NEW.segment_revision_id IS NOT NULL) OR (NEW.record_kind IN ('commercial_plan','revenue_dataset','economic_evaluation')) IS DISTINCT FROM (NEW.definition_revision_id IS NOT NULL) OR (NEW.record_kind='review_signal') IS DISTINCT FROM (NEW.condition_revision_id IS NOT NULL) OR (NEW.record_kind='revenue_dataset') IS DISTINCT FROM (NEW.source_import_id IS NOT NULL) OR (NEW.record_kind='economic_evaluation') IS DISTINCT FROM (NEW.cost_ledger_revision_id IS NOT NULL AND NEW.boundary_revision_id IS NOT NULL AND NEW.outcome_dataset_revision_id IS NOT NULL) OR (NEW.record_kind<>'economic_evaluation' AND (NEW.cost_ledger_revision_id IS NOT NULL OR NEW.boundary_revision_id IS NOT NULL OR NEW.outcome_dataset_revision_id IS NOT NULL)) THEN RAISE EXCEPTION 'observation reference shape mismatch'; END IF;
   IF NEW.condition_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM observation_revisions WHERE id=NEW.condition_revision_id AND record_kind='review_condition') THEN RAISE EXCEPTION 'condition reference kind mismatch'; END IF;
  END IF;
 END IF; RETURN NEW; END; $$;
--> statement-breakpoint
CREATE TRIGGER observation_revision_typed_links BEFORE INSERT ON observation_revisions FOR EACH ROW EXECUTE FUNCTION check_observation_typed_links();
--> statement-breakpoint
CREATE TRIGGER observation_revenue_typed_links BEFORE INSERT ON observation_revenue_imports FOR EACH ROW EXECUTE FUNCTION check_observation_typed_links();
--> statement-breakpoint
CREATE TRIGGER observation_economic_value_typed_links BEFORE INSERT ON observation_economic_value_revisions FOR EACH ROW EXECUTE FUNCTION check_observation_typed_links();
--> statement-breakpoint
CREATE FUNCTION check_observation_head() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.current_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM observation_revisions WHERE id=NEW.current_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND entity_id=NEW.id AND record_kind=NEW.record_kind AND revision_no=NEW.generation) THEN RAISE EXCEPTION 'observation head generation mismatch'; END IF; RETURN NEW; END; $$;
--> statement-breakpoint
CREATE TRIGGER observation_head_matches BEFORE INSERT OR UPDATE ON observation_entities FOR EACH ROW EXECUTE FUNCTION check_observation_head();
--> statement-breakpoint
CREATE TRIGGER observation_revision_no_truncate BEFORE TRUNCATE ON observation_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER observation_value_refs_no_truncate BEFORE TRUNCATE ON observation_economic_value_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER observation_revenue_no_truncate BEFORE TRUNCATE ON observation_revenue_imports FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
