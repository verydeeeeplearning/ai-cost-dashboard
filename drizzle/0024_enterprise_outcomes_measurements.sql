CREATE TABLE "business_service_outcome_definitions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	"definition_revision_id" uuid NOT NULL,
	CONSTRAINT "pk_service_outcome_definition" PRIMARY KEY("service_revision_id","definition_revision_id")
);

--> statement-breakpoint

CREATE TABLE "business_service_requirements" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid PRIMARY KEY NOT NULL,
	"requirement_revision_id" uuid NOT NULL
);

--> statement-breakpoint

CREATE TABLE "measurement_dataset_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"definition_revision_id" uuid NOT NULL,
	"source_import_id" uuid NOT NULL,
	"source_hash" text NOT NULL,
	"mapping_revision_id" uuid NOT NULL,
	"supersedes_revision_id" uuid,
	"datum_basis" text NOT NULL,
	"synthetic_dependency" boolean NOT NULL,
	CONSTRAINT "ck_measurement_revision_version" CHECK ("measurement_dataset_revisions"."schema_version"=1 and "measurement_dataset_revisions"."revision_no">=1),
	CONSTRAINT "ck_measurement_revision_parent" CHECK (("measurement_dataset_revisions"."revision_no"=1)=("measurement_dataset_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_measurement_revision_hash" CHECK ("measurement_dataset_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_measurement_revision_basis" CHECK ("measurement_dataset_revisions"."datum_basis" in ('assumed','observed') and not ("measurement_dataset_revisions"."datum_basis"='observed' and ("measurement_dataset_revisions"."synthetic_dependency" or "measurement_dataset_revisions"."data_mode"='demo')))
);

--> statement-breakpoint

CREATE TABLE "measurement_datasets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"definition_revision_id" uuid NOT NULL,
	"measurement_kind" text NOT NULL,
	"population_id" text NOT NULL,
	"unit" text NOT NULL,
	"cohort_id" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ck_measurement_dataset_head" CHECK (("measurement_datasets"."current_revision_id" is null)=("measurement_datasets"."generation"=0) and "measurement_datasets"."generation">=0)
);

--> statement-breakpoint

CREATE TABLE "measurement_imports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"definition_revision_id" uuid NOT NULL,
	"measurement_kind" text NOT NULL,
	"source_hash" text NOT NULL,
	"mapping_revision_id" uuid NOT NULL,
	"state" text NOT NULL,
	"generation" integer NOT NULL,
	"validation_hash" text,
	"raw_bytes" "bytea" NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_measurement_import_state" CHECK ("measurement_imports"."state" in ('preview','validated','confirmed','rejected') and "measurement_imports"."generation">=0),
	CONSTRAINT "ck_measurement_import_kind" CHECK ("measurement_imports"."measurement_kind" in ('outcome','quality','labor')),
	CONSTRAINT "ck_measurement_import_hash" CHECK ("measurement_imports"."source_hash" ~ '^[a-f0-9]{64}$')
);

--> statement-breakpoint

CREATE TABLE "outcome_definition_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"outcome_kind" text NOT NULL,
	"outcome_unit" text NOT NULL,
	"unit" text NOT NULL,
	"population_id" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	CONSTRAINT "ck_outcome_definition_version" CHECK ("outcome_definition_revisions"."schema_version"=1 and "outcome_definition_revisions"."revision_no">=1),
	CONSTRAINT "ck_outcome_definition_parent" CHECK (("outcome_definition_revisions"."revision_no"=1)=("outcome_definition_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_outcome_definition_hash" CHECK ("outcome_definition_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_outcome_definition_period" CHECK ("outcome_definition_revisions"."period_start"<"outcome_definition_revisions"."period_end"),
	CONSTRAINT "ck_outcome_definition_status" CHECK ("outcome_definition_revisions"."status" in ('draft','complete') and "outcome_definition_revisions"."outcome_kind" in ('joint_quality_slo','completion','draft_acceptance') and "outcome_definition_revisions"."unit" in ('item','request'))
);

--> statement-breakpoint

CREATE TABLE "workload_requirement_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"definition_revision_id" uuid NOT NULL,
	"status" text NOT NULL,
	"unit" text NOT NULL,
	"population_id" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	CONSTRAINT "ck_requirement_version" CHECK ("workload_requirement_revisions"."schema_version"=1 and "workload_requirement_revisions"."revision_no">=1),
	CONSTRAINT "ck_requirement_parent" CHECK (("workload_requirement_revisions"."revision_no"=1)=("workload_requirement_revisions"."parent_revision_id" is null)),
	CONSTRAINT "ck_requirement_hash" CHECK ("workload_requirement_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_requirement_status" CHECK ("workload_requirement_revisions"."status" in ('draft','complete'))
);

--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_dataset_revision_owner" ON "measurement_dataset_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_dataset_revision_scope" ON "measurement_dataset_revisions" USING btree ("organization_id","data_mode","service_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_dataset_revision_no" ON "measurement_dataset_revisions" USING btree ("organization_id","entity_id","revision_no");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_dataset_scope" ON "measurement_datasets" USING btree ("organization_id","data_mode","service_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_dataset_window" ON "measurement_datasets" USING btree ("organization_id","data_mode","service_id","definition_revision_id","measurement_kind","population_id","cohort_id","period_start","period_end","time_zone","unit");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_import_source" ON "measurement_imports" USING btree ("organization_id","data_mode","service_id","measurement_kind","source_hash","mapping_revision_id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_measurement_import_scope" ON "measurement_imports" USING btree ("organization_id","data_mode","service_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_outcome_definition_scope" ON "outcome_definition_revisions" USING btree ("organization_id","data_mode","service_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_outcome_definition_parent" ON "outcome_definition_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_outcome_definition_number" ON "outcome_definition_revisions" USING btree ("organization_id","entity_id","revision_no");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_requirement_scope" ON "workload_requirement_revisions" USING btree ("organization_id","data_mode","service_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_requirement_parent" ON "workload_requirement_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint

CREATE UNIQUE INDEX "ux_requirement_number" ON "workload_requirement_revisions" USING btree ("organization_id","entity_id","revision_no");
--> statement-breakpoint

ALTER TABLE "business_service_outcome_definitions" ADD CONSTRAINT "fk_service_outcome_owner" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "business_service_outcome_definitions" ADD CONSTRAINT "fk_service_outcome_definition" FOREIGN KEY ("organization_id","data_mode","service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "business_service_requirements" ADD CONSTRAINT "fk_service_requirement_owner" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "business_service_requirements" ADD CONSTRAINT "fk_service_requirement_revision" FOREIGN KEY ("organization_id","data_mode","service_id","requirement_revision_id") REFERENCES "public"."workload_requirement_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_dataset_revisions" ADD CONSTRAINT "measurement_dataset_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_dataset_revisions" ADD CONSTRAINT "fk_measurement_revision_dataset" FOREIGN KEY ("organization_id","data_mode","service_id","entity_id") REFERENCES "public"."measurement_datasets"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_dataset_revisions" ADD CONSTRAINT "fk_measurement_revision_import" FOREIGN KEY ("organization_id","data_mode","service_id","source_import_id") REFERENCES "public"."measurement_imports"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_dataset_revisions" ADD CONSTRAINT "fk_measurement_revision_definition" FOREIGN KEY ("organization_id","data_mode","service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_datasets" ADD CONSTRAINT "fk_measurement_dataset_definition" FOREIGN KEY ("organization_id","data_mode","service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_imports" ADD CONSTRAINT "measurement_imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "measurement_imports" ADD CONSTRAINT "fk_measurement_import_definition" FOREIGN KEY ("organization_id","data_mode","service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "outcome_definition_revisions" ADD CONSTRAINT "outcome_definition_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "outcome_definition_revisions" ADD CONSTRAINT "fk_outcome_definition_service" FOREIGN KEY ("organization_id","service_id","data_mode") REFERENCES "public"."business_services"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "workload_requirement_revisions" ADD CONSTRAINT "workload_requirement_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "workload_requirement_revisions" ADD CONSTRAINT "fk_requirement_definition" FOREIGN KEY ("organization_id","data_mode","service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE outcome_definition_revisions ADD CONSTRAINT fk_outcome_definition_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES outcome_definition_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE workload_requirement_revisions ADD CONSTRAINT fk_workload_requirement_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES workload_requirement_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE measurement_dataset_revisions ADD CONSTRAINT fk_measurement_dataset_parent FOREIGN KEY(organization_id,data_mode,entity_id,parent_revision_id) REFERENCES measurement_dataset_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE measurement_dataset_revisions ADD CONSTRAINT fk_measurement_dataset_supersedes FOREIGN KEY(organization_id,data_mode,entity_id,supersedes_revision_id) REFERENCES measurement_dataset_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE measurement_datasets ADD CONSTRAINT fk_measurement_dataset_head FOREIGN KEY(organization_id,data_mode,id,current_revision_id) REFERENCES measurement_dataset_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER outcome_definition_revisions_immutable BEFORE UPDATE OR DELETE ON outcome_definition_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER workload_requirement_revisions_immutable BEFORE UPDATE OR DELETE ON workload_requirement_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER measurement_dataset_revisions_immutable BEFORE UPDATE OR DELETE ON measurement_dataset_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER business_service_outcome_definitions_immutable BEFORE UPDATE OR DELETE ON business_service_outcome_definitions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER business_service_requirements_immutable BEFORE UPDATE OR DELETE ON business_service_requirements FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER measurement_imports_no_delete BEFORE DELETE ON measurement_imports FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER measurement_datasets_no_delete BEFORE DELETE ON measurement_datasets FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION validate_enterprise_definition_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous_no integer; previous_service uuid;
BEGIN
 IF NEW.revision_no>1 THEN
  IF TG_TABLE_NAME='outcome_definition_revisions' THEN
   SELECT revision_no,service_id INTO previous_no,previous_service FROM outcome_definition_revisions WHERE id=NEW.parent_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.entity_id;
  ELSE
   SELECT revision_no,service_id INTO previous_no,previous_service FROM workload_requirement_revisions WHERE id=NEW.parent_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.entity_id;
  END IF;
  IF previous_no IS DISTINCT FROM NEW.revision_no-1 OR previous_service IS DISTINCT FROM NEW.service_id THEN RAISE EXCEPTION 'previous definition revision and service required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER outcome_definition_parent_check BEFORE INSERT ON outcome_definition_revisions FOR EACH ROW EXECUTE FUNCTION validate_enterprise_definition_parent();
--> statement-breakpoint
CREATE TRIGGER workload_requirement_parent_check BEFORE INSERT ON workload_requirement_revisions FOR EACH ROW EXECUTE FUNCTION validate_enterprise_definition_parent();
--> statement-breakpoint
CREATE FUNCTION validate_workload_requirement_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM outcome_definition_revisions d WHERE d.id=NEW.definition_revision_id AND d.organization_id=NEW.organization_id AND d.data_mode=NEW.data_mode AND d.service_id=NEW.service_id AND d.unit=NEW.unit AND d.population_id=NEW.population_id AND d.period_start=NEW.period_start AND d.period_end=NEW.period_end AND d.time_zone=NEW.time_zone AND (NEW.status<>'complete' OR d.status='complete')) THEN RAISE EXCEPTION 'exact definition scope and unit required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER workload_requirement_scope_check BEFORE INSERT ON workload_requirement_revisions FOR EACH ROW EXECUTE FUNCTION validate_workload_requirement_scope();
--> statement-breakpoint
CREATE FUNCTION protect_measurement_import() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'preview' OR NEW.generation<>0 OR NEW.validation_hash IS NOT NULL THEN RAISE EXCEPTION 'imports must start in preview' USING ERRCODE='23514'; END IF;
  IF encode(sha256(NEW.raw_bytes),'hex')<>NEW.source_hash THEN RAISE EXCEPTION 'actual raw bytes hash required' USING ERRCODE='23514'; END IF;
 ELSE
  IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.service_id,NEW.definition_revision_id,NEW.measurement_kind,NEW.source_hash,NEW.mapping_revision_id,NEW.raw_bytes,NEW.payload,NEW.created_at,NEW.created_by) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.service_id,OLD.definition_revision_id,OLD.measurement_kind,OLD.source_hash,OLD.mapping_revision_id,OLD.raw_bytes,OLD.payload,OLD.created_at,OLD.created_by) THEN RAISE EXCEPTION 'measurement source and mapping are immutable' USING ERRCODE='23514'; END IF;
  IF NEW.generation<>OLD.generation+1 OR NOT ((OLD.state='preview' AND NEW.state IN ('validated','rejected')) OR (OLD.state='validated' AND NEW.state IN ('confirmed','rejected'))) THEN RAISE EXCEPTION 'explicit import transition required' USING ERRCODE='23514'; END IF;
  IF NEW.state IN ('validated','confirmed') AND (NEW.validation_hash IS NULL OR NEW.validation_hash!~'^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'validation hash required' USING ERRCODE='23514'; END IF;
  IF OLD.state='validated' AND NEW.validation_hash IS DISTINCT FROM OLD.validation_hash THEN RAISE EXCEPTION 'validation hash is immutable after validation' USING ERRCODE='23514'; END IF;
  IF NEW.state='confirmed' AND NOT EXISTS(SELECT 1 FROM measurement_dataset_revisions r JOIN measurement_datasets d ON d.id=r.entity_id AND d.current_revision_id=r.id WHERE r.source_import_id=NEW.id AND r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.source_hash=NEW.source_hash AND r.mapping_revision_id=NEW.mapping_revision_id) THEN RAISE EXCEPTION 'confirmed import requires dataset head' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER measurement_import_state_check BEFORE INSERT OR UPDATE ON measurement_imports FOR EACH ROW EXECUTE FUNCTION protect_measurement_import();
--> statement-breakpoint
CREATE FUNCTION validate_measurement_dataset_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE i measurement_imports%ROWTYPE; d measurement_datasets%ROWTYPE; previous_no integer;
BEGIN
 SELECT * INTO i FROM measurement_imports WHERE id=NEW.source_import_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id;
 SELECT * INTO d FROM measurement_datasets WHERE id=NEW.entity_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id;
 IF i.id IS NULL OR i.state<>'validated' OR i.definition_revision_id<>NEW.definition_revision_id OR i.source_hash<>NEW.source_hash OR i.mapping_revision_id<>NEW.mapping_revision_id OR d.id IS NULL OR d.definition_revision_id<>NEW.definition_revision_id OR i.measurement_kind<>d.measurement_kind THEN RAISE EXCEPTION 'validated fixed source and dataset required' USING ERRCODE='23514'; END IF;
 IF NEW.revision_no>1 THEN
  SELECT revision_no INTO previous_no FROM measurement_dataset_revisions WHERE id=NEW.parent_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.entity_id AND service_id=NEW.service_id;
  IF previous_no IS DISTINCT FROM NEW.revision_no-1 OR NEW.supersedes_revision_id IS DISTINCT FROM NEW.parent_revision_id THEN RAISE EXCEPTION 'explicit previous dataset replacement required' USING ERRCODE='23514'; END IF;
 ELSIF NEW.supersedes_revision_id IS NOT NULL THEN RAISE EXCEPTION 'initial dataset has no superseded revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER measurement_dataset_revision_check BEFORE INSERT ON measurement_dataset_revisions FOR EACH ROW EXECUTE FUNCTION validate_measurement_dataset_revision();
--> statement-breakpoint
CREATE FUNCTION protect_measurement_dataset() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.service_id,NEW.definition_revision_id,NEW.measurement_kind,NEW.population_id,NEW.unit,NEW.cohort_id,NEW.period_start,NEW.period_end,NEW.time_zone) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.service_id,OLD.definition_revision_id,OLD.measurement_kind,OLD.population_id,OLD.unit,OLD.cohort_id,OLD.period_start,OLD.period_end,OLD.time_zone) THEN RAISE EXCEPTION 'dataset scope is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
  IF NEW.generation<>OLD.generation+1 OR NOT EXISTS(SELECT 1 FROM measurement_dataset_revisions WHERE id=NEW.current_revision_id AND entity_id=NEW.id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id) THEN RAISE EXCEPTION 'dataset head requires next revision' USING ERRCODE='23514'; END IF;
 ELSIF NEW.generation<>OLD.generation THEN RAISE EXCEPTION 'dataset generation requires head' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER measurement_dataset_head_check BEFORE UPDATE ON measurement_datasets FOR EACH ROW EXECUTE FUNCTION protect_measurement_dataset();
--> statement-breakpoint
CREATE TRIGGER outcome_definition_no_truncate BEFORE TRUNCATE ON outcome_definition_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER workload_requirement_no_truncate BEFORE TRUNCATE ON workload_requirement_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER measurement_imports_no_truncate BEFORE TRUNCATE ON measurement_imports FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER measurement_datasets_no_truncate BEFORE TRUNCATE ON measurement_datasets FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER measurement_dataset_revisions_no_truncate BEFORE TRUNCATE ON measurement_dataset_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER business_service_outcomes_no_truncate BEFORE TRUNCATE ON business_service_outcome_definitions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER business_service_requirements_no_truncate BEFORE TRUNCATE ON business_service_requirements FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE FUNCTION validate_service_definition_links() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision_id uuid; service_row business_service_revisions%ROWTYPE; required_id uuid; expected_ids jsonb; actual_count integer;
BEGIN
 revision_id:=coalesce((to_jsonb(NEW)->>'service_revision_id')::uuid,(to_jsonb(NEW)->>'id')::uuid);
 SELECT * INTO service_row FROM business_service_revisions WHERE id=revision_id;
 required_id:=(service_row.payload->>'requirementRevisionId')::uuid;
 expected_ids:=coalesce(service_row.payload->'outcomeDefinitionRevisionIds','[]'::jsonb);
 IF jsonb_typeof(expected_ids)<>'array' THEN RAISE EXCEPTION 'typed outcome list required' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO actual_count FROM business_service_outcome_definitions WHERE service_revision_id=revision_id;
 IF actual_count<>jsonb_array_length(expected_ids) OR EXISTS(
  SELECT 1 FROM jsonb_array_elements_text(expected_ids) expected WHERE NOT EXISTS(SELECT 1 FROM business_service_outcome_definitions l JOIN outcome_definition_revisions d ON d.id=l.definition_revision_id
   WHERE l.service_revision_id=revision_id AND d.id=expected::uuid AND d.organization_id=service_row.organization_id AND d.data_mode=service_row.data_mode AND d.service_id=service_row.service_id AND (service_row.lifecycle_state<>'active' OR d.status='complete'))
 ) THEN RAISE EXCEPTION 'exact typed service outcomes required' USING ERRCODE='23514'; END IF;
 IF required_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business_service_requirements l JOIN workload_requirement_revisions r ON r.id=l.requirement_revision_id
  WHERE l.service_revision_id=revision_id AND r.id=required_id AND r.organization_id=service_row.organization_id AND r.data_mode=service_row.data_mode AND r.service_id=service_row.service_id
   AND (service_row.lifecycle_state<>'active' OR r.status='complete') AND EXISTS(SELECT 1 FROM business_service_outcome_definitions d WHERE d.service_revision_id=revision_id AND d.definition_revision_id=r.definition_revision_id)) THEN RAISE EXCEPTION 'exact typed service requirement required' USING ERRCODE='23514'; END IF;
 IF required_id IS NULL AND EXISTS(SELECT 1 FROM business_service_requirements WHERE service_revision_id=revision_id) THEN RAISE EXCEPTION 'unexpected requirement link' USING ERRCODE='23514'; END IF;
 IF service_row.lifecycle_state='active' AND (required_id IS NULL OR actual_count=0) THEN RAISE EXCEPTION 'active service needs complete definitions' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER service_definition_links AFTER INSERT ON business_service_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_service_definition_links();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER service_outcome_links AFTER INSERT ON business_service_outcome_definitions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_service_definition_links();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER service_requirement_links AFTER INSERT ON business_service_requirements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_service_definition_links();
