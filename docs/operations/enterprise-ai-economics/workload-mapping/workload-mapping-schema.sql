-- Worker-owned unnumbered DDL; integration owns 0034/journal/schema index.
CREATE TABLE project_workload_registration_revisions (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,data_mode text NOT NULL,project_id uuid NOT NULL,
 project_workload_id uuid NOT NULL,scenario_revision_id uuid NOT NULL,scenario_id uuid NOT NULL,
 scenario_head_revision_id uuid NOT NULL,source_input_hash text NOT NULL,payload_hash text NOT NULL,
 payload jsonb NOT NULL,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL,
 CONSTRAINT ux_workload_registration UNIQUE (organization_id,data_mode,project_workload_id,scenario_revision_id),
 CONSTRAINT fk_workload_registration_source FOREIGN KEY (organization_id,project_id,data_mode,project_workload_id,scenario_revision_id) REFERENCES project_workload_mappings(organization_id,project_id,data_mode,project_workload_id,scenario_revision_id),
 CONSTRAINT fk_workload_registration_scenario FOREIGN KEY (organization_id,scenario_id) REFERENCES scenarios(organization_id,id),
 CONSTRAINT fk_workload_registration_head FOREIGN KEY (organization_id,scenario_head_revision_id) REFERENCES scenario_revisions(organization_id,id),
 CONSTRAINT ck_workload_registration_mode CHECK(data_mode IN ('demo','customer')),
 CONSTRAINT ck_workload_registration_hash CHECK(source_input_hash ~ '^[a-f0-9]{64}$' AND payload_hash ~ '^[a-f0-9]{64}$'),
 CONSTRAINT ck_workload_registration_payload CHECK(jsonb_typeof(payload)='object' AND payload->>'quantityBasis'='declared_assumption' AND payload->>'syntheticDependency'='true')
);
--> statement-breakpoint
CREATE TABLE workload_split_policies (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,data_mode text NOT NULL,project_id uuid NOT NULL,
 project_workload_id uuid NOT NULL,scenario_revision_id uuid NOT NULL,current_revision_id uuid,generation integer NOT NULL DEFAULT 0,
 created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,archived_at timestamptz,
 CONSTRAINT ux_workload_split_scope UNIQUE(organization_id,data_mode,id),
 CONSTRAINT ux_workload_split_owner UNIQUE(organization_id,data_mode,id,project_id,project_workload_id,scenario_revision_id),
 CONSTRAINT fk_workload_split_source FOREIGN KEY(organization_id,project_id,data_mode,project_workload_id,scenario_revision_id) REFERENCES project_workload_mappings(organization_id,project_id,data_mode,project_workload_id,scenario_revision_id),
 CONSTRAINT ck_workload_split_head CHECK((current_revision_id IS NULL)=(generation=0)),
 CONSTRAINT ck_workload_split_generation CHECK(generation>=0 AND updated_at>=created_at),
 CONSTRAINT ck_workload_split_mode CHECK(data_mode IN ('demo','customer'))
);
--> statement-breakpoint
CREATE TABLE workload_split_policy_revisions (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,data_mode text NOT NULL,policy_id uuid NOT NULL,
 project_id uuid NOT NULL,project_workload_id uuid NOT NULL,scenario_revision_id uuid NOT NULL,
 revision_no integer NOT NULL,parent_revision_id uuid,schema_version integer NOT NULL,payload_hash text NOT NULL,
 source_quantity text NOT NULL,unallocated_quantity text NOT NULL,unallocated_share text NOT NULL,
 payload jsonb NOT NULL,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL,
 CONSTRAINT ux_workload_split_revision_scope UNIQUE(organization_id,data_mode,id),
 CONSTRAINT ux_workload_split_revision_owner UNIQUE(organization_id,data_mode,policy_id,id),
 CONSTRAINT ux_workload_split_revision_no UNIQUE(organization_id,data_mode,policy_id,revision_no),
 CONSTRAINT fk_workload_split_revision_owner FOREIGN KEY(organization_id,data_mode,policy_id,project_id,project_workload_id,scenario_revision_id) REFERENCES workload_split_policies(organization_id,data_mode,id,project_id,project_workload_id,scenario_revision_id),
 CONSTRAINT fk_workload_split_revision_parent FOREIGN KEY(organization_id,data_mode,policy_id,parent_revision_id) REFERENCES workload_split_policy_revisions(organization_id,data_mode,policy_id,id),
 CONSTRAINT ck_workload_split_revision_header CHECK(revision_no>=1 AND schema_version=1 AND id<>policy_id AND id IS DISTINCT FROM parent_revision_id AND (revision_no=1)=(parent_revision_id IS NULL)),
 CONSTRAINT ck_workload_split_revision_payload CHECK(jsonb_typeof(payload)='object' AND payload->>'kind'='workload_split_policy'),
 CONSTRAINT ck_workload_split_revision_hash CHECK(payload_hash ~ '^[a-f0-9]{64}$'),
 CONSTRAINT ck_workload_split_revision_quantity CHECK(source_quantity ~ '^[0-9]+([.][0-9]{1,12})?$' AND unallocated_quantity ~ '^[0-9]+([.][0-9]{1,12})?$' AND unallocated_share ~ '^[0-9]+([.][0-9]{1,12})?$' AND unallocated_share::numeric BETWEEN 0 AND 1)
);
--> statement-breakpoint
ALTER TABLE workload_split_policies ADD CONSTRAINT fk_workload_split_head FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES workload_split_policy_revisions(organization_id,data_mode,policy_id,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE TABLE workload_split_allocations (
 organization_id uuid NOT NULL,data_mode text NOT NULL,policy_revision_id uuid NOT NULL,service_id uuid NOT NULL,service_revision_id uuid NOT NULL,quantity text NOT NULL,share text NOT NULL,
 PRIMARY KEY(organization_id,data_mode,policy_revision_id,service_id),
 CONSTRAINT fk_workload_split_allocation_policy FOREIGN KEY(organization_id,data_mode,policy_revision_id) REFERENCES workload_split_policy_revisions(organization_id,data_mode,id),
 CONSTRAINT fk_workload_split_allocation_service FOREIGN KEY(organization_id,service_id,data_mode,service_revision_id) REFERENCES business_service_revisions(organization_id,service_id,data_mode,id),
 CONSTRAINT ck_workload_split_allocation_quantity CHECK(quantity ~ '^[0-9]+([.][0-9]{1,12})?$' AND share ~ '^[0-9]+([.][0-9]{1,12})?$' AND share::numeric BETWEEN 0 AND 1)
);
--> statement-breakpoint
ALTER TABLE service_workload_binding_revisions ADD CONSTRAINT fk_workload_binding_split_policy FOREIGN KEY(organization_id,data_mode,split_policy_revision_id) REFERENCES workload_split_policy_revisions(organization_id,data_mode,id);
--> statement-breakpoint
CREATE FUNCTION validate_workload_split_parent() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.revision_no>1 AND NOT EXISTS(SELECT 1 FROM workload_split_policy_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.policy_id=NEW.policy_id AND r.id=NEW.parent_revision_id AND r.revision_no=NEW.revision_no-1) THEN RAISE EXCEPTION 'invalid workload split parent'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER workload_split_parent BEFORE INSERT ON workload_split_policy_revisions FOR EACH ROW EXECUTE FUNCTION validate_workload_split_parent();
--> statement-breakpoint
CREATE FUNCTION validate_workload_split_conservation() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE r workload_split_policy_revisions; qty numeric; shares numeric; BEGIN
 IF TG_TABLE_NAME='workload_split_policy_revisions' THEN SELECT * INTO r FROM workload_split_policy_revisions WHERE id=NEW.id; ELSE SELECT * INTO r FROM workload_split_policy_revisions WHERE id=NEW.policy_revision_id; END IF;
 SELECT COALESCE(sum(quantity::numeric),0),COALESCE(sum(share::numeric),0) INTO qty,shares FROM workload_split_allocations WHERE organization_id=r.organization_id AND data_mode=r.data_mode AND policy_revision_id=r.id;
 IF qty+r.unallocated_quantity::numeric<>r.source_quantity::numeric OR shares+r.unallocated_share::numeric<>1 OR r.unallocated_quantity::numeric<>r.source_quantity::numeric*r.unallocated_share::numeric OR EXISTS(SELECT 1 FROM workload_split_allocations a WHERE a.organization_id=r.organization_id AND a.data_mode=r.data_mode AND a.policy_revision_id=r.id AND a.quantity::numeric<>r.source_quantity::numeric*a.share::numeric) THEN RAISE EXCEPTION 'workload split conservation failed'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_split_conservation_revision AFTER INSERT ON workload_split_policy_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_split_conservation();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_split_conservation_allocation AFTER INSERT ON workload_split_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_split_conservation();
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['project_workload_registration_revisions','workload_split_policy_revisions','workload_split_allocations'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',t||'_immutable',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['project_workload_registration_revisions','workload_split_policies','workload_split_policy_revisions','workload_split_allocations'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',t||'_no_truncate',t);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE TRIGGER workload_split_policy_no_delete BEFORE DELETE ON workload_split_policies FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE FUNCTION validate_workload_split_identity() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE r workload_split_policy_revisions; BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.generation<>0 OR NEW.current_revision_id IS NOT NULL THEN RAISE EXCEPTION 'workload split identity must start empty'; END IF;
 ELSE
  IF NEW.id<>OLD.id OR NEW.organization_id<>OLD.organization_id OR NEW.data_mode<>OLD.data_mode OR NEW.project_id<>OLD.project_id OR NEW.project_workload_id<>OLD.project_workload_id OR NEW.scenario_revision_id<>OLD.scenario_revision_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'workload split identity scope is immutable'; END IF;
  IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id OR NEW.generation<>OLD.generation THEN
   SELECT * INTO r FROM workload_split_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND policy_id=NEW.id AND id=NEW.current_revision_id;
   IF r.id IS NULL OR NEW.generation<>OLD.generation+1 OR r.revision_no<>NEW.generation OR r.parent_revision_id IS DISTINCT FROM OLD.current_revision_id OR r.created_at<>NEW.updated_at THEN RAISE EXCEPTION 'invalid workload split head'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER workload_split_identity BEFORE INSERT OR UPDATE ON workload_split_policies FOR EACH ROW EXECUTE FUNCTION validate_workload_split_identity();
