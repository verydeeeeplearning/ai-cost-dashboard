CREATE TABLE "tca_legacy_plan_projections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"project_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"scenario_revision_id" uuid NOT NULL,
	"source_run_id" uuid NOT NULL,
	"selection" text NOT NULL,
	"projection_artifact_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_legacy_projection_mode" CHECK ("tca_legacy_plan_projections"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_legacy_projection_selection" CHECK ("tca_legacy_plan_projections"."selection" in ('selected','baseline')),
	CONSTRAINT "ck_legacy_projection_hash" CHECK ("tca_legacy_plan_projections"."payload_hash" ~ '^[a-f0-9]{64}$' and "tca_legacy_plan_projections"."projection_artifact_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "tca_legacy_projection_classifications" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"projection_id" uuid NOT NULL,
	"registration_revision_id" uuid NOT NULL,
	"registration_hash" text NOT NULL,
	CONSTRAINT "tca_legacy_projection_classifications_organization_id_data_mode_projection_id_registration_revision_id_pk" PRIMARY KEY("organization_id","data_mode","projection_id","registration_revision_id"),
	CONSTRAINT "ck_legacy_class_hash" CHECK ("tca_legacy_projection_classifications"."registration_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "tca_legacy_projection_rows" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"projection_id" uuid NOT NULL,
	"row_key" text NOT NULL,
	"economic_event_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "tca_legacy_projection_rows_organization_id_data_mode_projection_id_row_key_pk" PRIMARY KEY("organization_id","data_mode","projection_id","row_key"),
	CONSTRAINT "ck_legacy_row_hash" CHECK ("tca_legacy_projection_rows"."row_key" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_legacy_projection_scope" ON "tca_legacy_plan_projections" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
ALTER TABLE "tca_legacy_plan_projections" ADD CONSTRAINT "tca_legacy_plan_projections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_plan_projections" ADD CONSTRAINT "fk_legacy_projection_project" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_plan_projections" ADD CONSTRAINT "fk_legacy_projection_scenario" FOREIGN KEY ("project_id","scenario_id") REFERENCES "public"."scenarios"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_plan_projections" ADD CONSTRAINT "fk_legacy_projection_revision" FOREIGN KEY ("scenario_id","scenario_revision_id") REFERENCES "public"."scenario_revisions"("scenario_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_plan_projections" ADD CONSTRAINT "fk_legacy_projection_run_org" FOREIGN KEY ("organization_id","source_run_id") REFERENCES "public"."calculation_runs"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_plan_projections" ADD CONSTRAINT "fk_legacy_projection_run_revision" FOREIGN KEY ("scenario_revision_id","source_run_id") REFERENCES "public"."calculation_runs"("revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_projection_classifications" ADD CONSTRAINT "tca_legacy_projection_classifications_registration_revision_id_project_workload_registration_revisions_id_fk" FOREIGN KEY ("registration_revision_id") REFERENCES "public"."project_workload_registration_revisions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_projection_classifications" ADD CONSTRAINT "fk_legacy_class_projection" FOREIGN KEY ("organization_id","data_mode","projection_id") REFERENCES "public"."tca_legacy_plan_projections"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_legacy_projection_rows" ADD CONSTRAINT "fk_legacy_row_projection" FOREIGN KEY ("organization_id","data_mode","projection_id") REFERENCES "public"."tca_legacy_plan_projections"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

--> statement-breakpoint
CREATE FUNCTION validate_legacy_projection_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; keys text[]; source calculation_runs;
BEGIN
 SELECT array_agg(k ORDER BY k) INTO keys FROM jsonb_object_keys(p) k;
 SELECT * INTO source FROM calculation_runs WHERE organization_id=NEW.organization_id AND id=NEW.source_run_id AND revision_id=NEW.scenario_revision_id;
 IF keys IS DISTINCT FROM ARRAY['calculationCurrency','classificationRevisions','createdAt','createdBy','dataMode','declaredScopes','format','id','nativeInputHash','organizationId','payloadHash','periods','projectId','projectionArtifactHash','quantityBasis','referenceSnapshot','revisionInputHash','rows','scenarioId','scenarioRevisionId','selection','sourceDocumentHash','sourceEngineArtifactTag','sourceEngineVersion','sourceManifestHash','sourceResultHash','sourceRunId','syntheticDependency','version']
 OR (p->>'id',p->>'organizationId',p->>'dataMode',p->>'projectId',p->>'scenarioId',p->>'scenarioRevisionId',p->>'sourceRunId',p->>'selection',p->>'projectionArtifactHash',p->>'payloadHash',p->>'createdBy') IS DISTINCT FROM (NEW.id::text,NEW.organization_id::text,NEW.data_mode,NEW.project_id::text,NEW.scenario_id::text,NEW.scenario_revision_id::text,NEW.source_run_id::text,NEW.selection,NEW.projection_artifact_hash,NEW.payload_hash,NEW.created_by::text)
 OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->>'format'<>'ai-cost-dashboard/legacy-plan-projection' OR p->>'version'<>'1'
 OR p->>'quantityBasis'<>'declared_assumption' OR p->>'syntheticDependency'<>'true'
 OR NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex')
 OR source.status<>'completed' OR source.input_hash IS DISTINCT FROM p->>'nativeInputHash' OR source.result_hash IS DISTINCT FROM p->>'sourceResultHash' OR source.engine_version IS DISTINCT FROM p->>'sourceEngineVersion' OR source.engine_artifact_hash IS DISTINCT FROM p->>'sourceEngineArtifactTag'
 THEN RAISE EXCEPTION 'fixed legacy projection metadata mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER legacy_projection_metadata BEFORE INSERT ON tca_legacy_plan_projections FOR EACH ROW EXECUTE FUNCTION validate_legacy_projection_metadata();
--> statement-breakpoint
CREATE FUNCTION validate_legacy_projection_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent tca_legacy_plan_projections; registration project_workload_registration_revisions;
BEGIN
 SELECT * INTO parent FROM tca_legacy_plan_projections WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.projection_id;
 IF parent.id IS NULL THEN RAISE EXCEPTION 'projection parent missing' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='tca_legacy_projection_rows' THEN
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(parent.payload->'rows') r WHERE r=NEW.payload AND r->>'rowKey'=NEW.row_key AND r->>'economicEventId'=NEW.economic_event_id::text)
  THEN RAISE EXCEPTION 'fixed legacy row mismatch' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO registration FROM project_workload_registration_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.registration_revision_id AND scenario_revision_id=parent.scenario_revision_id AND project_id=parent.project_id;
  IF registration.id IS NULL OR registration.payload_hash IS DISTINCT FROM NEW.registration_hash OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(parent.payload->'classificationRevisions') c WHERE c->>'id'=registration.id::text AND c->>'hash'=registration.payload_hash AND c->>'projectWorkloadId'=registration.project_workload_id::text)
  THEN RAISE EXCEPTION 'fixed legacy classification mismatch' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER legacy_projection_row_metadata BEFORE INSERT ON tca_legacy_projection_rows FOR EACH ROW EXECUTE FUNCTION validate_legacy_projection_child();
--> statement-breakpoint
CREATE TRIGGER legacy_projection_class_metadata BEFORE INSERT ON tca_legacy_projection_classifications FOR EACH ROW EXECUTE FUNCTION validate_legacy_projection_child();

--> statement-breakpoint
CREATE TRIGGER tca_legacy_plan_projections_immutable BEFORE UPDATE OR DELETE ON tca_legacy_plan_projections FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER tca_legacy_plan_projections_no_truncate BEFORE TRUNCATE ON tca_legacy_plan_projections FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER tca_legacy_projection_rows_immutable BEFORE UPDATE OR DELETE ON tca_legacy_projection_rows FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER tca_legacy_projection_rows_no_truncate BEFORE TRUNCATE ON tca_legacy_projection_rows FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER tca_legacy_projection_classifications_immutable BEFORE UPDATE OR DELETE ON tca_legacy_projection_classifications FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER tca_legacy_projection_classifications_no_truncate BEFORE TRUNCATE ON tca_legacy_projection_classifications FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
