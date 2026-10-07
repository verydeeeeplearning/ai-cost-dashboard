-- 고정 업무 등록·분할 정책과 공통 저장 보호. 고객·운영 DB에는 적용하지 않았습니다.
CREATE TABLE project_workload_registration_revisions (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,data_mode text NOT NULL,project_id uuid NOT NULL,
 project_workload_id uuid NOT NULL,scenario_revision_id uuid NOT NULL,scenario_id uuid NOT NULL,
 scenario_head_revision_id uuid NOT NULL,source_input_hash text NOT NULL,payload_hash text NOT NULL,
 payload jsonb NOT NULL,created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL,
 CONSTRAINT ux_workload_registration UNIQUE (organization_id,data_mode,project_workload_id,scenario_revision_id),
 CONSTRAINT fk_workload_registration_source FOREIGN KEY (organization_id,project_id,data_mode,project_workload_id,scenario_revision_id) REFERENCES project_workload_mappings(organization_id,project_id,data_mode,project_workload_id,scenario_revision_id),
 CONSTRAINT fk_workload_registration_scenario FOREIGN KEY (organization_id,scenario_id) REFERENCES scenarios(organization_id,id),
 CONSTRAINT fk_workload_registration_head FOREIGN KEY (scenario_id,scenario_head_revision_id) REFERENCES scenario_revisions(scenario_id,id),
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
CREATE FUNCTION validate_workload_registration_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; s record; m project_workload_mappings;
BEGIN
 IF NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
 (NEW.id,NEW.organization_id,NEW.data_mode,NEW.project_id,NEW.project_workload_id,NEW.scenario_revision_id,NEW.scenario_id,NEW.scenario_head_revision_id,NEW.source_input_hash,NEW.payload_hash,NEW.created_by,NEW.created_at)
 IS DISTINCT FROM ((p->>'id')::uuid,(p->>'organizationId')::uuid,p->>'dataMode',(p->>'projectId')::uuid,(p->>'projectWorkloadId')::uuid,(p->>'scenarioRevisionId')::uuid,(p->>'scenarioId')::uuid,(p->>'scenarioHeadRevisionId')::uuid,p->>'sourceInputHash',p->>'payloadHash',(p->>'createdBy')::uuid,(p->>'createdAt')::timestamptz)
 OR p->>'quantityBasis' IS DISTINCT FROM 'declared_assumption' OR p->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR
 (p->>'entityId')::uuid IS DISTINCT FROM NEW.project_workload_id OR p->>'revisionNo' IS DISTINCT FROM '1' OR p->'parentRevisionId' IS DISTINCT FROM 'null'::jsonb OR p->>'schemaVersion' IS DISTINCT FROM '1' OR char_length(btrim(p->>'assumptionReason')) NOT BETWEEN 1 AND 2000
 THEN RAISE EXCEPTION 'fixed workload registration payload required' USING ERRCODE='23514'; END IF;
 SELECT r.input_hash,r.scenario_id,c.latest_revision_id,c.status AS scenario_status,j.status AS project_status INTO s
 FROM scenario_revisions r JOIN scenarios c ON c.organization_id=r.organization_id AND c.id=r.scenario_id JOIN projects j ON j.organization_id=c.organization_id AND j.id=c.project_id
 WHERE r.organization_id=NEW.organization_id AND r.id=NEW.scenario_revision_id AND c.project_id=NEW.project_id;
 SELECT * INTO m FROM project_workload_mappings WHERE organization_id=NEW.organization_id AND project_id=NEW.project_id AND data_mode=NEW.data_mode AND project_workload_id=NEW.project_workload_id AND scenario_revision_id=NEW.scenario_revision_id;
 IF s.scenario_id IS DISTINCT FROM NEW.scenario_id OR s.latest_revision_id IS DISTINCT FROM NEW.scenario_head_revision_id OR s.input_hash IS DISTINCT FROM NEW.source_input_hash OR s.scenario_status IS DISTINCT FROM 'active' OR s.project_status IS DISTINCT FROM 'active' OR m.project_workload_id IS NULL OR
 (m.template_workload_id,m.quantity,m.unit,m.period_start,m.period_end,m.time_zone,m.population_id)
 IS DISTINCT FROM (p->>'templateWorkloadId',p->'quantity'->>'value',p->'quantity'->>'unit',(p->'quantity'->'period'->>'start')::timestamptz,(p->'quantity'->'period'->>'end')::timestamptz,p->'quantity'->'period'->>'timeZone',p->'quantity'->>'populationId')
 THEN RAISE EXCEPTION 'fixed workload scenario and declared quantity required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER workload_registration_payload BEFORE INSERT ON project_workload_registration_revisions FOR EACH ROW EXECUTE FUNCTION validate_workload_registration_payload();
--> statement-breakpoint
CREATE FUNCTION validate_workload_split_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; owner workload_split_policies; m project_workload_mappings;
BEGIN
 SELECT * INTO owner FROM workload_split_policies WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.policy_id FOR UPDATE;
 SELECT * INTO m FROM project_workload_mappings WHERE organization_id=NEW.organization_id AND project_id=NEW.project_id AND data_mode=NEW.data_mode AND project_workload_id=NEW.project_workload_id AND scenario_revision_id=NEW.scenario_revision_id;
 IF NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
 (NEW.id,NEW.organization_id,NEW.data_mode,NEW.policy_id,NEW.project_id,NEW.project_workload_id,NEW.scenario_revision_id,NEW.revision_no,NEW.parent_revision_id,NEW.schema_version,NEW.payload_hash,NEW.source_quantity,NEW.unallocated_quantity,NEW.unallocated_share,NEW.created_by,NEW.created_at)
 IS DISTINCT FROM ((p->>'id')::uuid,(p->>'organizationId')::uuid,p->>'dataMode',(p->>'entityId')::uuid,(p->>'projectId')::uuid,(p->>'projectWorkloadId')::uuid,(p->>'scenarioRevisionId')::uuid,(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,(p->>'schemaVersion')::integer,p->>'payloadHash',p->'sourceQuantity'->>'value',p->>'unallocatedQuantity',p->>'unallocatedShare',(p->>'createdBy')::uuid,(p->>'createdAt')::timestamptz)
 OR p->>'kind' IS DISTINCT FROM 'workload_split_policy' OR p->'splitPolicyRevisionId' IS DISTINCT FROM 'null'::jsonb OR jsonb_typeof(p->'allocations') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'evidence') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'evidence')<1
 OR owner.id IS NULL OR owner.archived_at IS NOT NULL OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at OR
 (owner.project_id,owner.project_workload_id,owner.scenario_revision_id) IS DISTINCT FROM (NEW.project_id,NEW.project_workload_id,NEW.scenario_revision_id) OR
 (m.template_workload_id,m.quantity,m.unit,m.period_start,m.period_end,m.time_zone,m.population_id)
 IS DISTINCT FROM (p->>'templateWorkloadId',p->'sourceQuantity'->>'value',p->'sourceQuantity'->>'unit',(p->'sourceQuantity'->'period'->>'start')::timestamptz,(p->'sourceQuantity'->'period'->>'end')::timestamptz,p->'sourceQuantity'->'period'->>'timeZone',p->'sourceQuantity'->>'populationId')
 THEN RAISE EXCEPTION 'fixed workload split payload and current head required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER workload_split_payload BEFORE INSERT ON workload_split_policy_revisions FOR EACH ROW EXECUTE FUNCTION validate_workload_split_payload();
--> statement-breakpoint
CREATE FUNCTION validate_workload_split_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r workload_split_policy_revisions;
BEGIN
 IF NEW.current_revision_id IS NOT NULL THEN
  SELECT * INTO r FROM workload_split_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND policy_id=NEW.id AND id=NEW.current_revision_id;
  IF r.id IS NULL OR r.revision_no<>NEW.generation OR r.created_at<>NEW.updated_at THEN RAISE EXCEPTION 'fixed workload split head required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_split_head AFTER INSERT OR UPDATE ON workload_split_policies DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_split_head();
--> statement-breakpoint
CREATE FUNCTION validate_workload_split_allocations() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r workload_split_policy_revisions; declared jsonb; actual jsonb;
BEGIN
 IF TG_TABLE_NAME='workload_split_policy_revisions' THEN SELECT * INTO r FROM workload_split_policy_revisions WHERE id=NEW.id; ELSE SELECT * INTO r FROM workload_split_policy_revisions WHERE id=NEW.policy_revision_id; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_array((a->>'serviceId')::uuid,(a->>'serviceRevisionId')::uuid,(a->>'quantity')::numeric,(a->>'share')::numeric) ORDER BY (a->>'serviceId')::uuid),'[]'::jsonb) INTO declared FROM jsonb_array_elements(r.payload->'allocations') a;
 SELECT coalesce(jsonb_agg(jsonb_build_array(service_id,service_revision_id,quantity::numeric,share::numeric) ORDER BY service_id),'[]'::jsonb) INTO actual FROM workload_split_allocations WHERE organization_id=r.organization_id AND data_mode=r.data_mode AND policy_revision_id=r.id;
 IF declared IS DISTINCT FROM actual OR EXISTS(SELECT 1 FROM workload_split_allocations a JOIN business_service_revisions s ON s.organization_id=a.organization_id AND s.data_mode=a.data_mode AND s.service_id=a.service_id AND s.id=a.service_revision_id WHERE a.organization_id=r.organization_id AND a.data_mode=r.data_mode AND a.policy_revision_id=r.id AND ((r.payload->'sourceQuantity'->'period'->>'start')::timestamptz<s.period_start OR (r.payload->'sourceQuantity'->'period'->>'end')::timestamptz>s.period_end OR r.payload->'sourceQuantity'->'period'->>'timeZone'<>s.payload->'effectivePeriod'->>'timeZone'))
 THEN RAISE EXCEPTION 'fixed workload split allocation rows required' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_split_allocations_payload AFTER INSERT ON workload_split_policy_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_split_allocations();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_split_allocation_payload AFTER INSERT ON workload_split_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_split_allocations();
--> statement-breakpoint
CREATE FUNCTION validate_workload_binding_split_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p workload_split_policy_revisions; b service_workload_bindings; actual jsonb; expected jsonb;
BEGIN
 IF NEW.split_policy_revision_id IS NULL THEN
  IF (SELECT count(*) FROM service_workload_allocations WHERE binding_revision_id=NEW.id)>1 THEN RAISE EXCEPTION 'multiple services require fixed split policy' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO b FROM service_workload_bindings WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.binding_id;
  SELECT * INTO p FROM workload_split_policy_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.split_policy_revision_id;
  IF p.id IS NULL OR (p.project_id,p.project_workload_id,p.scenario_revision_id,p.source_quantity::numeric,p.unallocated_quantity::numeric,p.unallocated_share::numeric) IS DISTINCT FROM (b.project_id,b.project_workload_id,b.scenario_revision_id,NEW.source_quantity::numeric,NEW.unallocated_quantity::numeric,NEW.unallocated_share::numeric)
  THEN RAISE EXCEPTION 'workload binding fixed split source required' USING ERRCODE='23514'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_array(service_id,service_revision_id,quantity::numeric,share::numeric) ORDER BY service_id),'[]'::jsonb) INTO expected FROM workload_split_allocations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND policy_revision_id=p.id;
  SELECT coalesce(jsonb_agg(jsonb_build_array(service_id,service_revision_id,quantity::numeric,share::numeric) ORDER BY service_id),'[]'::jsonb) INTO actual FROM service_workload_allocations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND binding_revision_id=NEW.id;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'workload binding fixed split allocation required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_binding_fixed_split AFTER INSERT ON service_workload_binding_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_binding_split_policy();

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
