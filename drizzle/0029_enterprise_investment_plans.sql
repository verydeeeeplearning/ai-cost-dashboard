-- investments 전용 격리 시험 및 통합 담당의 numbered migration 제안.
-- 기존 0027의 identity/head/immutable guard를 재사용한다.
CREATE TABLE enterprise_capital_plans (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id), data_mode text NOT NULL CHECK(data_mode IN ('demo','customer')),
 current_revision_id uuid, generation integer NOT NULL DEFAULT 0 CHECK(generation>=0), created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL CHECK(updated_at>=created_at), created_by uuid NOT NULL REFERENCES users(id), archived_at timestamptz,
 UNIQUE(organization_id,data_mode,id), CHECK((current_revision_id IS NULL)=(generation=0))
);
--> statement-breakpoint
CREATE TABLE enterprise_contract_consumptions (LIKE enterprise_capital_plans INCLUDING ALL);
--> statement-breakpoint
ALTER TABLE enterprise_contract_consumptions ADD COLUMN contract_revision_id uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE enterprise_contract_consumptions ADD UNIQUE(organization_id,data_mode,id,contract_revision_id);
--> statement-breakpoint
ALTER TABLE enterprise_contract_consumptions ADD FOREIGN KEY (organization_id,data_mode,contract_revision_id) REFERENCES enterprise_commercial_contract_revisions(organization_id,data_mode,id);
--> statement-breakpoint
ALTER TABLE enterprise_contract_consumptions ADD FOREIGN KEY (organization_id) REFERENCES organizations(id);
--> statement-breakpoint
ALTER TABLE enterprise_contract_consumptions ADD FOREIGN KEY (created_by) REFERENCES users(id);
--> statement-breakpoint
CREATE TABLE enterprise_capital_plan_revisions (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, data_mode text NOT NULL CHECK(data_mode IN ('demo','customer')),entity_id uuid NOT NULL,revision_no integer NOT NULL CHECK(revision_no>0),parent_revision_id uuid,schema_version integer NOT NULL CHECK(schema_version=1),payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),created_at timestamptz NOT NULL,created_by uuid NOT NULL REFERENCES users(id),payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 UNIQUE(organization_id,data_mode,id),UNIQUE(organization_id,data_mode,entity_id,id),UNIQUE(entity_id,revision_no),
 FOREIGN KEY(organization_id,data_mode,entity_id) REFERENCES enterprise_capital_plans(organization_id,data_mode,id),
 FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES enterprise_capital_plan_revisions(organization_id,data_mode,entity_id,id),
 CHECK((revision_no=1)=(parent_revision_id IS NULL)),CHECK(id<>entity_id),CHECK(parent_revision_id IS NULL OR parent_revision_id<>id)
);
--> statement-breakpoint
CREATE TABLE enterprise_contract_consumption_revisions (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL,data_mode text NOT NULL CHECK(data_mode IN ('demo','customer')),entity_id uuid NOT NULL,revision_no integer NOT NULL CHECK(revision_no>0),parent_revision_id uuid,schema_version integer NOT NULL CHECK(schema_version=1),payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),created_at timestamptz NOT NULL,created_by uuid NOT NULL REFERENCES users(id),payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),contract_revision_id uuid NOT NULL,
 UNIQUE(organization_id,data_mode,id),UNIQUE(organization_id,data_mode,entity_id,id),UNIQUE(entity_id,revision_no),
 FOREIGN KEY(organization_id,data_mode,entity_id,contract_revision_id) REFERENCES enterprise_contract_consumptions(organization_id,data_mode,id,contract_revision_id),
 FOREIGN KEY(organization_id,data_mode,contract_revision_id) REFERENCES enterprise_commercial_contract_revisions(organization_id,data_mode,id),
 FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES enterprise_contract_consumption_revisions(organization_id,data_mode,entity_id,id),
 CHECK((revision_no=1)=(parent_revision_id IS NULL)),CHECK(id<>entity_id),CHECK(parent_revision_id IS NULL OR parent_revision_id<>id)
);
--> statement-breakpoint
CREATE TABLE enterprise_contract_consumption_event_claims (
 organization_id uuid NOT NULL,data_mode text NOT NULL,contract_revision_id uuid NOT NULL,event_id text NOT NULL CHECK(length(event_id) BETWEEN 1 AND 200),consumption_entity_id uuid NOT NULL,
 PRIMARY KEY(organization_id,data_mode,contract_revision_id,event_id),
 FOREIGN KEY(organization_id,data_mode,contract_revision_id) REFERENCES enterprise_commercial_contract_revisions(organization_id,data_mode,id),
 FOREIGN KEY(organization_id,data_mode,consumption_entity_id,contract_revision_id) REFERENCES enterprise_contract_consumptions(organization_id,data_mode,id,contract_revision_id)
);
--> statement-breakpoint
ALTER TABLE enterprise_capital_plans ADD FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES enterprise_capital_plan_revisions(organization_id,data_mode,entity_id,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_contract_consumptions ADD FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES enterprise_contract_consumption_revisions(organization_id,data_mode,entity_id,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE TRIGGER capital_identity_head BEFORE UPDATE ON enterprise_capital_plans FOR EACH ROW EXECUTE FUNCTION protect_investment_identity('enterprise_capital_plan_revisions');
--> statement-breakpoint
CREATE TRIGGER consumption_identity_head BEFORE UPDATE ON enterprise_contract_consumptions FOR EACH ROW EXECUTE FUNCTION protect_investment_identity('enterprise_contract_consumption_revisions');
--> statement-breakpoint
CREATE TRIGGER capital_revision_parent BEFORE INSERT ON enterprise_capital_plan_revisions FOR EACH ROW EXECUTE FUNCTION validate_investment_revision_parent();
--> statement-breakpoint
CREATE TRIGGER consumption_revision_parent BEFORE INSERT ON enterprise_contract_consumption_revisions FOR EACH ROW EXECUTE FUNCTION validate_investment_revision_parent();
--> statement-breakpoint
DO $$ DECLARE table_name text; BEGIN
 FOREACH table_name IN ARRAY ARRAY['enterprise_capital_plan_revisions','enterprise_contract_consumption_revisions','enterprise_contract_consumption_event_claims'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',table_name||'_immutable',table_name);
 END LOOP;
 FOREACH table_name IN ARRAY ARRAY['enterprise_capital_plans','enterprise_contract_consumptions'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',table_name||'_no_delete',table_name);
 END LOOP;
 FOREACH table_name IN ARRAY ARRAY['enterprise_capital_plans','enterprise_contract_consumptions','enterprise_capital_plan_revisions','enterprise_contract_consumption_revisions','enterprise_contract_consumption_event_claims'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',table_name||'_no_truncate',table_name);
 END LOOP;
END; $$;

