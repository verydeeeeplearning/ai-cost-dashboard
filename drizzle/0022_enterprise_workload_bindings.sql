CREATE TABLE "project_workload_mappings" (
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"project_workload_id" uuid NOT NULL,
	"scenario_revision_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"template_workload_id" text NOT NULL,
	"source_input_hash" text NOT NULL,
	"quantity" text NOT NULL,
	"unit" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"population_id" text NOT NULL,
	CONSTRAINT "pk_project_workload_mapping" PRIMARY KEY("organization_id","project_workload_id","scenario_revision_id"),
	CONSTRAINT "ck_workload_mapping_hash" CHECK ("project_workload_mappings"."source_input_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_workload_mapping_quantity" CHECK ("project_workload_mappings"."quantity" ~ '^[0-9]+([.][0-9]{1,12})?$'),
	CONSTRAINT "ck_workload_mapping_period" CHECK ("project_workload_mappings"."period_start" < "project_workload_mappings"."period_end"),
	CONSTRAINT "ck_workload_mapping_unit" CHECK ("project_workload_mappings"."unit" in ('item','request','token','gpu_hour','person_minute','person_hour')),
	CONSTRAINT "ck_workload_mapping_template" CHECK (char_length(btrim("project_workload_mappings"."template_workload_id")) between 1 and 200)
);

--> statement-breakpoint

CREATE TABLE "project_workloads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	CONSTRAINT "ck_project_workload_mode" CHECK ("project_workloads"."data_mode" in ('demo','customer'))
);

--> statement-breakpoint

CREATE TABLE "service_workload_allocations" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"binding_revision_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	"quantity" text NOT NULL,
	"share" text NOT NULL,
	CONSTRAINT "pk_service_workload_allocation" PRIMARY KEY("binding_revision_id","service_id"),
	CONSTRAINT "ck_workload_allocation_quantity" CHECK ("service_workload_allocations"."quantity"::numeric >= 0 and "service_workload_allocations"."share"::numeric between 0 and 1)
);

--> statement-breakpoint

CREATE TABLE "service_workload_binding_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"binding_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"source_quantity" text NOT NULL,
	"unallocated_quantity" text NOT NULL,
	"unallocated_share" text NOT NULL,
	"split_policy_revision_id" uuid,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_workload_binding_revision_parent" CHECK (("service_workload_binding_revisions"."revision_no" = 1) = ("service_workload_binding_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_workload_binding_revision_number" CHECK ("service_workload_binding_revisions"."revision_no" >= 1 and "service_workload_binding_revisions"."schema_version" = 1),
	CONSTRAINT "ck_workload_binding_revision_hash" CHECK ("service_workload_binding_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_workload_binding_revision_ids" CHECK ("service_workload_binding_revisions"."id" <> "service_workload_binding_revisions"."binding_id" and "service_workload_binding_revisions"."id" is distinct from "service_workload_binding_revisions"."parent_revision_id"),
	CONSTRAINT "ck_workload_binding_revision_quantities" CHECK ("service_workload_binding_revisions"."source_quantity"::numeric >= 0 and "service_workload_binding_revisions"."unallocated_quantity"::numeric >= 0 and "service_workload_binding_revisions"."unallocated_share"::numeric between 0 and 1),
	CONSTRAINT "ck_workload_binding_revision_payload" CHECK (jsonb_typeof("service_workload_binding_revisions"."payload") = 'object')
);

--> statement-breakpoint

CREATE TABLE "service_workload_bindings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"project_id" uuid NOT NULL,
	"project_workload_id" uuid NOT NULL,
	"scenario_revision_id" uuid NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_service_workload_binding_head" CHECK (("service_workload_bindings"."current_revision_id" is null) = ("service_workload_bindings"."generation" = 0)),
	CONSTRAINT "ck_service_workload_binding_generation" CHECK ("service_workload_bindings"."generation" >= 0)
);

--> statement-breakpoint

CREATE UNIQUE INDEX "ux_project_workload_mapping_scope" ON "project_workload_mappings" USING btree ("organization_id","project_id","data_mode","project_workload_id","scenario_revision_id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_project_workload_mapping_template" ON "project_workload_mappings" USING btree ("organization_id","project_id","scenario_revision_id","template_workload_id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_project_workload_scope" ON "project_workloads" USING btree ("organization_id","project_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_workload_binding_revision_owner" ON "service_workload_binding_revisions" USING btree ("organization_id","data_mode","binding_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_workload_binding_revision_scope" ON "service_workload_binding_revisions" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_workload_binding_revision_no" ON "service_workload_binding_revisions" USING btree ("organization_id","binding_id","revision_no");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_service_workload_binding_scope" ON "service_workload_bindings" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_service_workload_binding_source" ON "service_workload_bindings" USING btree ("organization_id","data_mode","project_workload_id","scenario_revision_id");
--> statement-breakpoint

ALTER TABLE "project_workload_mappings" ADD CONSTRAINT "fk_workload_mapping_owner" FOREIGN KEY ("organization_id","project_id","data_mode","project_workload_id") REFERENCES "public"."project_workloads"("organization_id","project_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "project_workload_mappings" ADD CONSTRAINT "fk_workload_mapping_scenario" FOREIGN KEY ("organization_id","scenario_revision_id") REFERENCES "public"."scenario_revisions"("organization_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "project_workloads" ADD CONSTRAINT "fk_project_workload_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "service_workload_allocations" ADD CONSTRAINT "fk_workload_allocation_binding" FOREIGN KEY ("organization_id","data_mode","binding_revision_id") REFERENCES "public"."service_workload_binding_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "service_workload_allocations" ADD CONSTRAINT "fk_workload_allocation_service" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "service_workload_binding_revisions" ADD CONSTRAINT "service_workload_binding_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "service_workload_binding_revisions" ADD CONSTRAINT "fk_workload_binding_revision_owner" FOREIGN KEY ("organization_id","data_mode","binding_id") REFERENCES "public"."service_workload_bindings"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "service_workload_bindings" ADD CONSTRAINT "service_workload_bindings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "service_workload_bindings" ADD CONSTRAINT "fk_service_binding_mapping" FOREIGN KEY ("organization_id","project_id","data_mode","project_workload_id","scenario_revision_id") REFERENCES "public"."project_workload_mappings"("organization_id","project_id","data_mode","project_workload_id","scenario_revision_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

CREATE INDEX "ix_workload_binding_revision_owner" ON "service_workload_binding_revisions" USING btree ("organization_id","binding_id","revision_no" DESC NULLS LAST);
--> statement-breakpoint
ALTER TABLE service_workload_binding_revisions ADD CONSTRAINT fk_workload_binding_revision_parent
 FOREIGN KEY (organization_id,data_mode,binding_id,parent_revision_id)
 REFERENCES service_workload_binding_revisions(organization_id,data_mode,binding_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE service_workload_bindings ADD CONSTRAINT fk_service_workload_binding_head
 FOREIGN KEY (organization_id,data_mode,id,current_revision_id)
 REFERENCES service_workload_binding_revisions(organization_id,data_mode,binding_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER project_workloads_immutable BEFORE UPDATE OR DELETE ON project_workloads FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER project_workload_mappings_immutable BEFORE UPDATE OR DELETE ON project_workload_mappings FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER service_workload_binding_revisions_immutable BEFORE UPDATE OR DELETE ON service_workload_binding_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER service_workload_allocations_immutable BEFORE UPDATE OR DELETE ON service_workload_allocations FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER service_workload_bindings_no_delete BEFORE DELETE ON service_workload_bindings FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION validate_project_workload_mapping() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original jsonb; original_hash text; original_project uuid;
BEGIN
 SELECT r.input,r.input_hash,s.project_id INTO original,original_hash,original_project
 FROM scenario_revisions r JOIN scenarios s ON s.id=r.scenario_id AND s.organization_id=r.organization_id
 WHERE r.id=NEW.scenario_revision_id AND r.organization_id=NEW.organization_id;
 IF original_project IS DISTINCT FROM NEW.project_id OR original_hash IS DISTINCT FROM NEW.source_input_hash THEN
  RAISE EXCEPTION 'fixed scenario ownership and hash required' USING ERRCODE='23514';
 END IF;
 IF jsonb_typeof(original->'workloads')='array' THEN
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(original->'workloads') w WHERE w->>'workloadId'=NEW.template_workload_id) THEN
   RAISE EXCEPTION 'fixed template workload required' USING ERRCODE='23514';
  END IF;
 ELSIF jsonb_typeof(original->'workloads')='object' THEN
  IF NOT (original->'workloads' ? NEW.template_workload_id) THEN
   RAISE EXCEPTION 'fixed legacy template workload required' USING ERRCODE='23514';
  END IF;
 ELSE
  RAISE EXCEPTION 'scenario workload schema required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER project_workload_mapping_source_check BEFORE INSERT ON project_workload_mappings FOR EACH ROW EXECUTE FUNCTION validate_project_workload_mapping();
--> statement-breakpoint
CREATE FUNCTION validate_workload_binding_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision_no>1 AND NOT EXISTS (SELECT 1 FROM service_workload_binding_revisions
  WHERE id=NEW.parent_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode
   AND binding_id=NEW.binding_id AND revision_no=NEW.revision_no-1) THEN
  RAISE EXCEPTION 'previous binding revision required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER workload_binding_parent_check BEFORE INSERT ON service_workload_binding_revisions FOR EACH ROW EXECUTE FUNCTION validate_workload_binding_parent();
--> statement-breakpoint
CREATE FUNCTION protect_workload_binding_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.project_id,NEW.project_workload_id,NEW.scenario_revision_id,NEW.created_by,NEW.created_at)
 IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.project_id,OLD.project_workload_id,OLD.scenario_revision_id,OLD.created_by,OLD.created_at) THEN
  RAISE EXCEPTION 'binding identity is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.updated_at<OLD.updated_at OR NEW.updated_at<NEW.created_at THEN
  RAISE EXCEPTION 'binding update timestamp must not move backwards' USING ERRCODE='23514';
 END IF;
 IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
  IF NEW.generation<>OLD.generation+1 OR NOT EXISTS (SELECT 1 FROM service_workload_binding_revisions
   WHERE id=NEW.current_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode
   AND binding_id=NEW.id AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id) THEN
   RAISE EXCEPTION 'binding head requires next revision' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.generation<>OLD.generation THEN
  RAISE EXCEPTION 'binding generation requires next head' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER workload_binding_identity_check BEFORE UPDATE ON service_workload_bindings FOR EACH ROW EXECUTE FUNCTION protect_workload_binding_identity();
--> statement-breakpoint
CREATE FUNCTION enterprise_half_even_12(value numeric) RETURNS numeric LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE scaled numeric:=abs(value)*1000000000000; whole numeric; fraction numeric;
BEGIN
 whole:=trunc(scaled); fraction:=scaled-whole;
 IF fraction>0.5 OR (fraction=0.5 AND mod(whole,2)=1) THEN whole:=whole+1; END IF;
 RETURN sign(value)*whole/1000000000000;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION validate_workload_binding_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision_id uuid; revision_row service_workload_binding_revisions%ROWTYPE; source_amount numeric; assigned numeric; shares numeric;
BEGIN
 revision_id:=coalesce((to_jsonb(NEW)->>'binding_revision_id')::uuid,(to_jsonb(NEW)->>'id')::uuid);
 SELECT * INTO revision_row FROM service_workload_binding_revisions WHERE id=revision_id;
 SELECT m.quantity::numeric INTO source_amount FROM service_workload_bindings b
 JOIN project_workload_mappings m ON m.organization_id=b.organization_id AND m.data_mode=b.data_mode
  AND m.project_id=b.project_id AND m.project_workload_id=b.project_workload_id AND m.scenario_revision_id=b.scenario_revision_id
 WHERE b.id=revision_row.binding_id AND b.organization_id=revision_row.organization_id AND b.data_mode=revision_row.data_mode;
 SELECT coalesce(sum(quantity::numeric),0),coalesce(sum(share::numeric),0) INTO assigned,shares
 FROM service_workload_allocations WHERE binding_revision_id=revision_id;
 IF source_amount IS NULL OR revision_row.source_quantity::numeric<>source_amount
  OR assigned+revision_row.unallocated_quantity::numeric<>source_amount
  OR shares+revision_row.unallocated_share::numeric<>1
  OR revision_row.unallocated_quantity::numeric<>enterprise_half_even_12(source_amount*revision_row.unallocated_share::numeric)
  OR EXISTS (SELECT 1 FROM service_workload_allocations WHERE binding_revision_id=revision_id
   AND quantity::numeric<>enterprise_half_even_12(source_amount*share::numeric)) THEN
  RAISE EXCEPTION 'workload quantity and share must be conserved' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_binding_conservation AFTER INSERT ON service_workload_binding_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_binding_conservation();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workload_allocation_conservation AFTER INSERT ON service_workload_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_workload_binding_conservation();
--> statement-breakpoint
CREATE TRIGGER project_workloads_no_truncate BEFORE TRUNCATE ON project_workloads FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER project_workload_mappings_no_truncate BEFORE TRUNCATE ON project_workload_mappings FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER service_workload_bindings_no_truncate BEFORE TRUNCATE ON service_workload_bindings FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER service_workload_binding_revisions_no_truncate BEFORE TRUNCATE ON service_workload_binding_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER service_workload_allocations_no_truncate BEFORE TRUNCATE ON service_workload_allocations FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
