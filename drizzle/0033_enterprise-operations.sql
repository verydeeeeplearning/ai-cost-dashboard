-- Leaf DDL. 통합 담당이 numbered migration/journal/schema index로 등록합니다.
CREATE TABLE enterprise_operating_records (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id), data_mode text NOT NULL CHECK(data_mode IN ('demo','customer')),
 kind text NOT NULL CHECK(kind IN ('operating_model','demand_policy','redeployment_plan')), service_id uuid NOT NULL,
 current_revision_id uuid, generation integer NOT NULL DEFAULT 0 CHECK(generation>=0), created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, archived_at timestamptz,
 UNIQUE(organization_id,data_mode,id), UNIQUE(organization_id,data_mode,id,service_id,kind),
 CHECK((current_revision_id IS NULL)=(generation=0)), CHECK(updated_at>=created_at),
 FOREIGN KEY(organization_id,service_id,data_mode) REFERENCES business_services(organization_id,id,data_mode)
);
--> statement-breakpoint
CREATE TABLE enterprise_operating_revisions (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, data_mode text NOT NULL, entity_id uuid NOT NULL,
 kind text NOT NULL, service_id uuid NOT NULL, service_revision_id uuid NOT NULL, operating_revision_id uuid, labor_dataset_revision_id uuid,
 revision_no integer NOT NULL CHECK(revision_no>=1), parent_revision_id uuid, schema_version integer NOT NULL CHECK(schema_version=1),
 payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'), payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL,
 UNIQUE(organization_id,data_mode,entity_id,id), UNIQUE(organization_id,data_mode,id,service_id), UNIQUE(organization_id,data_mode,entity_id,revision_no),
 CHECK((revision_no=1)=(parent_revision_id IS NULL)), CHECK(id<>entity_id AND id IS DISTINCT FROM parent_revision_id),
 CHECK((kind='operating_model')=(operating_revision_id IS NULL)),
 FOREIGN KEY(organization_id,data_mode,entity_id,service_id,kind) REFERENCES enterprise_operating_records(organization_id,data_mode,id,service_id,kind),
 FOREIGN KEY(organization_id,service_id,data_mode,service_revision_id) REFERENCES business_service_revisions(organization_id,service_id,data_mode,id),
 FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES enterprise_operating_revisions(organization_id,data_mode,entity_id,id),
 FOREIGN KEY(organization_id,data_mode,operating_revision_id,service_id) REFERENCES enterprise_operating_revisions(organization_id,data_mode,id,service_id),
 FOREIGN KEY(organization_id,data_mode,service_id,labor_dataset_revision_id) REFERENCES measurement_dataset_revisions(organization_id,data_mode,service_id,id)
);
--> statement-breakpoint
ALTER TABLE enterprise_operating_records ADD CONSTRAINT fk_operating_head FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES enterprise_operating_revisions(organization_id,data_mode,entity_id,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE INDEX ix_operating_service_updated ON enterprise_operating_records(organization_id,data_mode,service_id,updated_at DESC,id);
--> statement-breakpoint
CREATE TABLE enterprise_redeployment_events (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, data_mode text NOT NULL, plan_id uuid NOT NULL, plan_revision_id uuid NOT NULL,
 capacity_source_id text NOT NULL CHECK(length(capacity_source_id)>0), role_id text NOT NULL CHECK(length(role_id)>0), target_service_id uuid NOT NULL, target_service_revision_id uuid NOT NULL,
 minutes numeric NOT NULL CHECK(minutes>=0), stage text NOT NULL CHECK(stage IN ('planned','assignment_confirmed','executed','observed')), previous_event_id uuid,
 calculation_run_id uuid, operational_execution_revision_id uuid, labor_dataset_revision_id uuid,
 FOREIGN KEY(organization_id,calculation_run_id) REFERENCES calculation_runs(organization_id,id),
 claim_basis text NOT NULL CHECK(claim_basis IN ('planned','synthetic','actual')), payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 UNIQUE(organization_id,data_mode,plan_id,id), UNIQUE(previous_event_id),
 CHECK((stage='planned')=(previous_event_id IS NULL)), CHECK(claim_basis<>'actual' OR (data_mode='customer' AND stage='observed' AND operational_execution_revision_id IS NOT NULL AND labor_dataset_revision_id IS NOT NULL)),
 CHECK(stage NOT IN ('executed','observed') OR ((calculation_run_id IS NULL)<>(operational_execution_revision_id IS NULL))),
 CHECK(stage<>'observed' OR labor_dataset_revision_id IS NOT NULL),
 FOREIGN KEY(organization_id,data_mode,plan_id,plan_revision_id) REFERENCES enterprise_operating_revisions(organization_id,data_mode,entity_id,id),
 FOREIGN KEY(organization_id,data_mode,plan_id,previous_event_id) REFERENCES enterprise_redeployment_events(organization_id,data_mode,plan_id,id),
 FOREIGN KEY(organization_id,target_service_id,data_mode,target_service_revision_id) REFERENCES business_service_revisions(organization_id,service_id,data_mode,id),
 FOREIGN KEY(organization_id,data_mode,target_service_id,labor_dataset_revision_id) REFERENCES measurement_dataset_revisions(organization_id,data_mode,service_id,id)
);
--> statement-breakpoint
CREATE FUNCTION validate_operating_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision_no>1 AND NOT EXISTS(SELECT 1 FROM enterprise_operating_revisions WHERE id=NEW.parent_revision_id AND entity_id=NEW.entity_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND revision_no=NEW.revision_no-1) THEN RAISE EXCEPTION 'previous operating revision required' USING ERRCODE='23514'; END IF;
 IF NEW.operating_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_operating_revisions WHERE id=NEW.operating_revision_id AND kind='operating_model' AND service_revision_id=NEW.service_revision_id) THEN RAISE EXCEPTION 'fixed operating model required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER operating_revision_check BEFORE INSERT ON enterprise_operating_revisions FOR EACH ROW EXECUTE FUNCTION validate_operating_revision();
--> statement-breakpoint
CREATE FUNCTION protect_operating_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.kind,NEW.service_id,NEW.created_at,NEW.created_by) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.kind,OLD.service_id,OLD.created_at,OLD.created_by) THEN RAISE EXCEPTION 'operating identity is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id AND (NEW.generation<>OLD.generation+1 OR NOT EXISTS(SELECT 1 FROM enterprise_operating_revisions WHERE id=NEW.current_revision_id AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id)) THEN RAISE EXCEPTION 'operating head generation mismatch' USING ERRCODE='23514'; END IF;
 IF NEW.current_revision_id IS NOT DISTINCT FROM OLD.current_revision_id AND NEW.generation<>OLD.generation THEN RAISE EXCEPTION 'operating generation requires revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER operating_identity_check BEFORE UPDATE ON enterprise_operating_records FOR EACH ROW EXECUTE FUNCTION protect_operating_identity();
--> statement-breakpoint
CREATE FUNCTION validate_redeployment_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p enterprise_redeployment_events;
BEGIN
 IF NEW.previous_event_id IS NOT NULL THEN
 SELECT * INTO p FROM enterprise_redeployment_events WHERE id=NEW.previous_event_id;
 IF NOT FOUND OR (p.plan_id,p.organization_id,p.data_mode,p.capacity_source_id,p.role_id,p.target_service_id,p.target_service_revision_id) IS DISTINCT FROM (NEW.plan_id,NEW.organization_id,NEW.data_mode,NEW.capacity_source_id,NEW.role_id,NEW.target_service_id,NEW.target_service_revision_id) OR NEW.minutes>p.minutes OR NOT ((p.stage='planned' AND NEW.stage='assignment_confirmed') OR (p.stage='assignment_confirmed' AND NEW.stage='executed') OR (p.stage='executed' AND NEW.stage='observed')) THEN RAISE EXCEPTION 'invalid redeployment transition' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER redeployment_event_check BEFORE INSERT ON enterprise_redeployment_events FOR EACH ROW EXECUTE FUNCTION validate_redeployment_event();
--> statement-breakpoint
CREATE TRIGGER operating_revisions_immutable BEFORE UPDATE OR DELETE ON enterprise_operating_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER redeployment_events_immutable BEFORE UPDATE OR DELETE ON enterprise_redeployment_events FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER operating_revisions_no_truncate BEFORE TRUNCATE ON enterprise_operating_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER redeployment_events_no_truncate BEFORE TRUNCATE ON enterprise_redeployment_events FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
