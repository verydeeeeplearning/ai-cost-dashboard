CREATE TABLE "enterprise_applicability_revisions" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"evidence_scope_key" text NOT NULL,
	"evidence_revision_id" uuid NOT NULL,
	"target_type" text NOT NULL,
	"target_entity_id" uuid,
	"target_revision_id" uuid NOT NULL,
	"status" text NOT NULL,
	"reviewed_as" text NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"reviewed_at" timestamp with time zone NOT NULL,
	"service_entity_id" uuid,
	"service_revision_id" uuid,
	"catalog_target_revision_id" uuid,
	"catalog_target_scope_key" text,
	CONSTRAINT "ck_evidence_applicability_scope" CHECK (("enterprise_applicability_revisions"."scope_key"='public' and "enterprise_applicability_revisions"."organization_id" is null and "enterprise_applicability_revisions"."data_mode" is null) or ("enterprise_applicability_revisions"."organization_id" is not null and "enterprise_applicability_revisions"."data_mode" is not null and "enterprise_applicability_revisions"."data_mode" in ('demo','customer') and "enterprise_applicability_revisions"."scope_key"='org:'||"enterprise_applicability_revisions"."organization_id"::text||':'||"enterprise_applicability_revisions"."data_mode")),
	CONSTRAINT "ck_evidence_applicability_source_scope" CHECK ("enterprise_applicability_revisions"."evidence_scope_key"='public' or "enterprise_applicability_revisions"."evidence_scope_key"="enterprise_applicability_revisions"."scope_key"),
	CONSTRAINT "ck_evidence_applicability_status" CHECK ("enterprise_applicability_revisions"."status" in ('exact','compatible','approximate','unknown','not_applicable') and "enterprise_applicability_revisions"."reviewed_as" in ('general_reference','executed_customer_contract','observed_resource_usage')),
	CONSTRAINT "ck_evidence_applicability_target" CHECK (("enterprise_applicability_revisions"."target_type"='catalog_reference' and "enterprise_applicability_revisions"."scope_key"='public' and "enterprise_applicability_revisions"."target_entity_id" is null and "enterprise_applicability_revisions"."catalog_target_revision_id" is not null and "enterprise_applicability_revisions"."catalog_target_scope_key" is not null and "enterprise_applicability_revisions"."catalog_target_revision_id"="enterprise_applicability_revisions"."target_revision_id" and "enterprise_applicability_revisions"."catalog_target_scope_key"='public' and "enterprise_applicability_revisions"."service_entity_id" is null and "enterprise_applicability_revisions"."service_revision_id" is null) or ("enterprise_applicability_revisions"."target_type"='business_service' and "enterprise_applicability_revisions"."organization_id" is not null and "enterprise_applicability_revisions"."target_entity_id" is not null and "enterprise_applicability_revisions"."service_entity_id" is not null and "enterprise_applicability_revisions"."service_revision_id" is not null and "enterprise_applicability_revisions"."service_entity_id"="enterprise_applicability_revisions"."target_entity_id" and "enterprise_applicability_revisions"."service_revision_id"="enterprise_applicability_revisions"."target_revision_id" and "enterprise_applicability_revisions"."catalog_target_revision_id" is null and "enterprise_applicability_revisions"."catalog_target_scope_key" is null) or ("enterprise_applicability_revisions"."target_type" in ('commercial_contract','resource_pool') and "enterprise_applicability_revisions"."organization_id" is not null and "enterprise_applicability_revisions"."target_entity_id" is not null and "enterprise_applicability_revisions"."service_entity_id" is null and "enterprise_applicability_revisions"."service_revision_id" is null and "enterprise_applicability_revisions"."catalog_target_revision_id" is null and "enterprise_applicability_revisions"."catalog_target_scope_key" is null))
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_capture_revisions" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"source_revision_id" uuid NOT NULL,
	"rights_revision_id" uuid NOT NULL,
	"capture_mode" text NOT NULL,
	"storage_kind" text NOT NULL,
	"blob_id" uuid,
	"catalog_evidence_id" uuid,
	"catalog_scope_key" text,
	"raw_bytes_hash" text,
	"byte_length" integer,
	CONSTRAINT "ck_evidence_capture_scope" CHECK (("enterprise_evidence_capture_revisions"."scope_key"='public' and "enterprise_evidence_capture_revisions"."organization_id" is null and "enterprise_evidence_capture_revisions"."data_mode" is null) or ("enterprise_evidence_capture_revisions"."organization_id" is not null and "enterprise_evidence_capture_revisions"."data_mode" is not null and "enterprise_evidence_capture_revisions"."data_mode" in ('demo','customer') and "enterprise_evidence_capture_revisions"."scope_key"='org:'||"enterprise_evidence_capture_revisions"."organization_id"::text||':'||"enterprise_evidence_capture_revisions"."data_mode")),
	CONSTRAINT "ck_evidence_capture_body" CHECK (("enterprise_evidence_capture_revisions"."capture_mode"='link_only' and "enterprise_evidence_capture_revisions"."storage_kind"='none' and "enterprise_evidence_capture_revisions"."blob_id" is null and "enterprise_evidence_capture_revisions"."catalog_evidence_id" is null and "enterprise_evidence_capture_revisions"."catalog_scope_key" is null and "enterprise_evidence_capture_revisions"."raw_bytes_hash" is null and "enterprise_evidence_capture_revisions"."byte_length" is null) or ("enterprise_evidence_capture_revisions"."capture_mode"='stored' and "enterprise_evidence_capture_revisions"."raw_bytes_hash" is not null and "enterprise_evidence_capture_revisions"."byte_length" is not null and "enterprise_evidence_capture_revisions"."raw_bytes_hash" ~ '^[a-f0-9]{64}$' and "enterprise_evidence_capture_revisions"."byte_length">=0 and (("enterprise_evidence_capture_revisions"."storage_kind"='native' and "enterprise_evidence_capture_revisions"."blob_id" is not null and "enterprise_evidence_capture_revisions"."catalog_evidence_id" is null and "enterprise_evidence_capture_revisions"."catalog_scope_key" is null) or ("enterprise_evidence_capture_revisions"."storage_kind"='catalog' and "enterprise_evidence_capture_revisions"."blob_id" is null and "enterprise_evidence_capture_revisions"."catalog_evidence_id" is not null and "enterprise_evidence_capture_revisions"."catalog_scope_key" is not null and "enterprise_evidence_capture_revisions"."catalog_scope_key"='public' and "enterprise_evidence_capture_revisions"."scope_key"='public'))))
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_raw_blobs" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"raw_bytes_hash" text NOT NULL,
	"byte_length" integer NOT NULL,
	"raw_bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_evidence_blob_scope" CHECK (("enterprise_evidence_raw_blobs"."scope_key"='public' and "enterprise_evidence_raw_blobs"."organization_id" is null and "enterprise_evidence_raw_blobs"."data_mode" is null) or ("enterprise_evidence_raw_blobs"."organization_id" is not null and "enterprise_evidence_raw_blobs"."data_mode" is not null and "enterprise_evidence_raw_blobs"."data_mode" in ('demo','customer') and "enterprise_evidence_raw_blobs"."scope_key"='org:'||"enterprise_evidence_raw_blobs"."organization_id"::text||':'||"enterprise_evidence_raw_blobs"."data_mode")),
	CONSTRAINT "ck_evidence_blob_bytes" CHECK ("enterprise_evidence_raw_blobs"."byte_length" between 0 and 5242880 and octet_length("enterprise_evidence_raw_blobs"."raw_bytes")="enterprise_evidence_raw_blobs"."byte_length" and encode(sha256("enterprise_evidence_raw_blobs"."raw_bytes"),'hex')="enterprise_evidence_raw_blobs"."raw_bytes_hash")
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_revisions" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"source_revision_id" uuid NOT NULL,
	"capture_revision_id" uuid NOT NULL,
	"rights_revision_id" uuid NOT NULL,
	"source_kind" text NOT NULL,
	"synthetic_dependency" boolean NOT NULL,
	"reference_revision_id" uuid,
	"reference_scope_key" text,
	CONSTRAINT "ck_enterprise_evidence_scope" CHECK (("enterprise_evidence_revisions"."scope_key"='public' and "enterprise_evidence_revisions"."organization_id" is null and "enterprise_evidence_revisions"."data_mode" is null) or ("enterprise_evidence_revisions"."organization_id" is not null and "enterprise_evidence_revisions"."data_mode" is not null and "enterprise_evidence_revisions"."data_mode" in ('demo','customer') and "enterprise_evidence_revisions"."scope_key"='org:'||"enterprise_evidence_revisions"."organization_id"::text||':'||"enterprise_evidence_revisions"."data_mode")),
	CONSTRAINT "ck_enterprise_evidence_reference" CHECK (("enterprise_evidence_revisions"."reference_revision_id" is null)=("enterprise_evidence_revisions"."reference_scope_key" is null) and ("enterprise_evidence_revisions"."reference_scope_key" is null or ("enterprise_evidence_revisions"."reference_scope_key"='public' and "enterprise_evidence_revisions"."scope_key"='public'))),
	CONSTRAINT "ck_enterprise_evidence_synthetic" CHECK (("enterprise_evidence_revisions"."source_kind"<>'synthetic_fixture' or "enterprise_evidence_revisions"."synthetic_dependency"=true))
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_rights_revisions" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"source_revision_id" uuid NOT NULL,
	"source_kind" text NOT NULL,
	CONSTRAINT "ck_evidence_rights_scope" CHECK (("enterprise_evidence_rights_revisions"."scope_key"='public' and "enterprise_evidence_rights_revisions"."organization_id" is null and "enterprise_evidence_rights_revisions"."data_mode" is null) or ("enterprise_evidence_rights_revisions"."organization_id" is not null and "enterprise_evidence_rights_revisions"."data_mode" is not null and "enterprise_evidence_rights_revisions"."data_mode" in ('demo','customer') and "enterprise_evidence_rights_revisions"."scope_key"='org:'||"enterprise_evidence_rights_revisions"."organization_id"::text||':'||"enterprise_evidence_rights_revisions"."data_mode"))
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_source_controls" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"source_revision_id" uuid PRIMARY KEY NOT NULL,
	"current_rights_revision_id" uuid,
	"rights_generation" integer DEFAULT 0 NOT NULL,
	"current_state_revision_id" uuid,
	"state_generation" integer DEFAULT 0 NOT NULL,
	"state" text DEFAULT 'unconfirmed' NOT NULL,
	CONSTRAINT "ck_evidence_control_scope" CHECK (("enterprise_evidence_source_controls"."scope_key"='public' and "enterprise_evidence_source_controls"."organization_id" is null and "enterprise_evidence_source_controls"."data_mode" is null) or ("enterprise_evidence_source_controls"."organization_id" is not null and "enterprise_evidence_source_controls"."data_mode" is not null and "enterprise_evidence_source_controls"."data_mode" in ('demo','customer') and "enterprise_evidence_source_controls"."scope_key"='org:'||"enterprise_evidence_source_controls"."organization_id"::text||':'||"enterprise_evidence_source_controls"."data_mode")),
	CONSTRAINT "ck_evidence_control_head" CHECK ("enterprise_evidence_source_controls"."rights_generation">=0 and "enterprise_evidence_source_controls"."state_generation">=0 and ("enterprise_evidence_source_controls"."rights_generation"=0)=("enterprise_evidence_source_controls"."current_rights_revision_id" is null) and ("enterprise_evidence_source_controls"."state_generation"=0)=("enterprise_evidence_source_controls"."current_state_revision_id" is null) and "enterprise_evidence_source_controls"."state" in ('unconfirmed','available','withdrawn','access_restricted','superseded') and ("enterprise_evidence_source_controls"."state_generation">0 or "enterprise_evidence_source_controls"."state"='unconfirmed'))
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_source_revisions" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"source_kind" text NOT NULL,
	"catalog_source_id" uuid,
	"catalog_scope_key" text,
	CONSTRAINT "ck_evidence_source_revision_scope" CHECK (("enterprise_evidence_source_revisions"."scope_key"='public' and "enterprise_evidence_source_revisions"."organization_id" is null and "enterprise_evidence_source_revisions"."data_mode" is null) or ("enterprise_evidence_source_revisions"."organization_id" is not null and "enterprise_evidence_source_revisions"."data_mode" is not null and "enterprise_evidence_source_revisions"."data_mode" in ('demo','customer') and "enterprise_evidence_source_revisions"."scope_key"='org:'||"enterprise_evidence_source_revisions"."organization_id"::text||':'||"enterprise_evidence_source_revisions"."data_mode")),
	CONSTRAINT "ck_evidence_source_catalog" CHECK (("enterprise_evidence_source_revisions"."catalog_source_id" is null)=("enterprise_evidence_source_revisions"."catalog_scope_key" is null) and ("enterprise_evidence_source_revisions"."catalog_scope_key" is null or ("enterprise_evidence_source_revisions"."catalog_scope_key"='public' and "enterprise_evidence_source_revisions"."scope_key"='public'))),
	CONSTRAINT "ck_evidence_source_kind" CHECK ("enterprise_evidence_source_revisions"."source_kind" in ('official_price','public_benchmark','public_statistics','editorial_assessment','organization_invoice','telemetry','labor_record','commercial_contract','user_assumption','synthetic_fixture') and ("enterprise_evidence_source_revisions"."scope_key"<>'public' or "enterprise_evidence_source_revisions"."source_kind" not in ('organization_invoice','telemetry','labor_record','commercial_contract')))
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_source_states" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"source_revision_id" uuid NOT NULL,
	"state" text NOT NULL,
	"replacement_revision_id" uuid,
	CONSTRAINT "ck_evidence_state_scope" CHECK (("enterprise_evidence_source_states"."scope_key"='public' and "enterprise_evidence_source_states"."organization_id" is null and "enterprise_evidence_source_states"."data_mode" is null) or ("enterprise_evidence_source_states"."organization_id" is not null and "enterprise_evidence_source_states"."data_mode" is not null and "enterprise_evidence_source_states"."data_mode" in ('demo','customer') and "enterprise_evidence_source_states"."scope_key"='org:'||"enterprise_evidence_source_states"."organization_id"::text||':'||"enterprise_evidence_source_states"."data_mode")),
	CONSTRAINT "ck_evidence_state_replacement" CHECK ("enterprise_evidence_source_states"."state" in ('unconfirmed','available','withdrawn','access_restricted','superseded') and ("enterprise_evidence_source_states"."state"='superseded')=("enterprise_evidence_source_states"."replacement_revision_id" is not null) and "enterprise_evidence_source_states"."replacement_revision_id" is distinct from "enterprise_evidence_source_states"."source_revision_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_evidence_sources" (
	"scope_key" text NOT NULL,
	"organization_id" uuid,
	"data_mode" text,
	"id" uuid PRIMARY KEY NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_evidence_source_scope" CHECK (("enterprise_evidence_sources"."scope_key"='public' and "enterprise_evidence_sources"."organization_id" is null and "enterprise_evidence_sources"."data_mode" is null) or ("enterprise_evidence_sources"."organization_id" is not null and "enterprise_evidence_sources"."data_mode" is not null and "enterprise_evidence_sources"."data_mode" in ('demo','customer') and "enterprise_evidence_sources"."scope_key"='org:'||"enterprise_evidence_sources"."organization_id"::text||':'||"enterprise_evidence_sources"."data_mode")),
	CONSTRAINT "ck_evidence_source_head" CHECK ("enterprise_evidence_sources"."generation">=0 and ("enterprise_evidence_sources"."generation"=0)=("enterprise_evidence_sources"."current_revision_id" is null) and "enterprise_evidence_sources"."created_at"<="enterprise_evidence_sources"."updated_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_applicability_scope" ON "enterprise_applicability_revisions" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_applicability_binding" ON "enterprise_applicability_revisions" USING btree ("scope_key","evidence_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_applicability_org" ON "enterprise_applicability_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_applicability_parent" ON "enterprise_applicability_revisions" USING btree ("scope_key","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_applicability_number" ON "enterprise_applicability_revisions" USING btree ("scope_key","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_capture_scope" ON "enterprise_evidence_capture_revisions" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_capture_source" ON "enterprise_evidence_capture_revisions" USING btree ("scope_key","source_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_capture_parent" ON "enterprise_evidence_capture_revisions" USING btree ("scope_key","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_capture_number" ON "enterprise_evidence_capture_revisions" USING btree ("scope_key","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_blob_scope" ON "enterprise_evidence_raw_blobs" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_blob_hash" ON "enterprise_evidence_raw_blobs" USING btree ("scope_key","raw_bytes_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_evidence_scope" ON "enterprise_evidence_revisions" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_evidence_org" ON "enterprise_evidence_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_evidence_parent" ON "enterprise_evidence_revisions" USING btree ("scope_key","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_evidence_number" ON "enterprise_evidence_revisions" USING btree ("scope_key","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_rights_scope" ON "enterprise_evidence_rights_revisions" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_rights_source" ON "enterprise_evidence_rights_revisions" USING btree ("scope_key","source_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_rights_parent" ON "enterprise_evidence_rights_revisions" USING btree ("scope_key","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_rights_number" ON "enterprise_evidence_rights_revisions" USING btree ("scope_key","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_control_scope" ON "enterprise_evidence_source_controls" USING btree ("scope_key","source_revision_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_source_revision_scope" ON "enterprise_evidence_source_revisions" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_source_revision_parent" ON "enterprise_evidence_source_revisions" USING btree ("scope_key","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_source_revision_number" ON "enterprise_evidence_source_revisions" USING btree ("scope_key","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_source_revision_org" ON "enterprise_evidence_source_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_state_scope" ON "enterprise_evidence_source_states" USING btree ("scope_key","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_state_source" ON "enterprise_evidence_source_states" USING btree ("scope_key","source_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_state_parent" ON "enterprise_evidence_source_states" USING btree ("scope_key","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_state_number" ON "enterprise_evidence_source_states" USING btree ("scope_key","entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_evidence_source_scope" ON "enterprise_evidence_sources" USING btree ("scope_key","id");--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_ee_applicability_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_ee_applicability_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_ee_applicability_reviewer" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_evidence_applicability_source" FOREIGN KEY ("evidence_scope_key","evidence_revision_id") REFERENCES "public"."enterprise_evidence_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_evidence_applicability_service" FOREIGN KEY ("organization_id","service_entity_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_evidence_applicability_catalog" FOREIGN KEY ("catalog_target_revision_id","catalog_target_scope_key") REFERENCES "public"."reference_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_capture_revisions" ADD CONSTRAINT "fk_ee_capture_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_capture_revisions" ADD CONSTRAINT "fk_ee_capture_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_capture_revisions" ADD CONSTRAINT "fk_evidence_capture_source" FOREIGN KEY ("scope_key","source_revision_id") REFERENCES "public"."enterprise_evidence_source_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_capture_revisions" ADD CONSTRAINT "fk_evidence_capture_rights" FOREIGN KEY ("scope_key","source_revision_id","rights_revision_id") REFERENCES "public"."enterprise_evidence_rights_revisions"("scope_key","source_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_capture_revisions" ADD CONSTRAINT "fk_evidence_capture_blob" FOREIGN KEY ("scope_key","blob_id") REFERENCES "public"."enterprise_evidence_raw_blobs"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_capture_revisions" ADD CONSTRAINT "fk_evidence_capture_catalog" FOREIGN KEY ("catalog_evidence_id","catalog_scope_key") REFERENCES "public"."source_evidence"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_raw_blobs" ADD CONSTRAINT "fk_ee_blob_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_revisions" ADD CONSTRAINT "fk_ee_evidence_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_revisions" ADD CONSTRAINT "fk_ee_evidence_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_revisions" ADD CONSTRAINT "fk_enterprise_evidence_capture" FOREIGN KEY ("scope_key","source_revision_id","capture_revision_id") REFERENCES "public"."enterprise_evidence_capture_revisions"("scope_key","source_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_revisions" ADD CONSTRAINT "fk_enterprise_evidence_rights" FOREIGN KEY ("scope_key","source_revision_id","rights_revision_id") REFERENCES "public"."enterprise_evidence_rights_revisions"("scope_key","source_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_revisions" ADD CONSTRAINT "fk_enterprise_evidence_reference" FOREIGN KEY ("reference_revision_id","reference_scope_key") REFERENCES "public"."reference_revisions"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_rights_revisions" ADD CONSTRAINT "fk_ee_rights_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_rights_revisions" ADD CONSTRAINT "fk_ee_rights_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_rights_revisions" ADD CONSTRAINT "fk_evidence_rights_source" FOREIGN KEY ("scope_key","source_revision_id") REFERENCES "public"."enterprise_evidence_source_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_controls" ADD CONSTRAINT "fk_ee_control_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_controls" ADD CONSTRAINT "fk_evidence_control_source" FOREIGN KEY ("scope_key","source_revision_id") REFERENCES "public"."enterprise_evidence_source_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_revisions" ADD CONSTRAINT "fk_ee_source_rev_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_revisions" ADD CONSTRAINT "fk_ee_source_rev_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_revisions" ADD CONSTRAINT "fk_evidence_source_identity" FOREIGN KEY ("scope_key","entity_id") REFERENCES "public"."enterprise_evidence_sources"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_revisions" ADD CONSTRAINT "fk_evidence_existing_catalog_source" FOREIGN KEY ("catalog_source_id","catalog_scope_key") REFERENCES "public"."catalog_sources"("id","scope_key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_states" ADD CONSTRAINT "fk_ee_state_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_states" ADD CONSTRAINT "fk_ee_state_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_states" ADD CONSTRAINT "fk_evidence_state_source" FOREIGN KEY ("scope_key","source_revision_id") REFERENCES "public"."enterprise_evidence_source_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_source_states" ADD CONSTRAINT "fk_evidence_state_replacement" FOREIGN KEY ("scope_key","replacement_revision_id") REFERENCES "public"."enterprise_evidence_source_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_sources" ADD CONSTRAINT "fk_ee_source_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_evidence_sources" ADD CONSTRAINT "fk_ee_source_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_source_refs" ADD CONSTRAINT "fk_commercial_source_evidence" FOREIGN KEY ("scope_key","evidence_revision_id") REFERENCES "public"."enterprise_evidence_revisions"("scope_key","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_source_refs" ADD CONSTRAINT "fk_commercial_source_applicability" FOREIGN KEY ("scope_key","evidence_revision_id","applicability_id") REFERENCES "public"."enterprise_applicability_revisions"("scope_key","evidence_revision_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- 생성 열은 계약·자원 target을 JSON 밖의 정확한 typed FK로 연결합니다.
ALTER TABLE enterprise_applicability_revisions ADD COLUMN contract_entity_id uuid GENERATED ALWAYS AS (CASE WHEN target_type='commercial_contract' THEN target_entity_id END) STORED;
--> statement-breakpoint
ALTER TABLE enterprise_applicability_revisions ADD COLUMN contract_revision_id uuid GENERATED ALWAYS AS (CASE WHEN target_type='commercial_contract' THEN target_revision_id END) STORED;
--> statement-breakpoint
ALTER TABLE enterprise_applicability_revisions ADD COLUMN resource_entity_id uuid GENERATED ALWAYS AS (CASE WHEN target_type='resource_pool' THEN target_entity_id END) STORED;
--> statement-breakpoint
ALTER TABLE enterprise_applicability_revisions ADD COLUMN resource_revision_id uuid GENERATED ALWAYS AS (CASE WHEN target_type='resource_pool' THEN target_revision_id END) STORED;
--> statement-breakpoint
ALTER TABLE enterprise_applicability_revisions ADD CONSTRAINT fk_ee_app_contract FOREIGN KEY(organization_id,data_mode,contract_entity_id,contract_revision_id) REFERENCES enterprise_commercial_contract_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_applicability_revisions ADD CONSTRAINT fk_ee_app_resource FOREIGN KEY(organization_id,data_mode,resource_entity_id,resource_revision_id) REFERENCES enterprise_resource_pool_revisions(organization_id,data_mode,entity_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_evidence_sources ADD CONSTRAINT fk_ee_source_head FOREIGN KEY(scope_key,id,current_revision_id) REFERENCES enterprise_evidence_source_revisions(scope_key,entity_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_evidence_source_controls ADD CONSTRAINT fk_ee_rights_head FOREIGN KEY(scope_key,source_revision_id,current_rights_revision_id) REFERENCES enterprise_evidence_rights_revisions(scope_key,source_revision_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_evidence_source_controls ADD CONSTRAINT fk_ee_state_head FOREIGN KEY(scope_key,source_revision_id,current_state_revision_id) REFERENCES enterprise_evidence_source_states(scope_key,source_revision_id,id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['enterprise_evidence_source_revisions','enterprise_evidence_rights_revisions','enterprise_evidence_source_states','enterprise_evidence_capture_revisions','enterprise_evidence_revisions','enterprise_applicability_revisions'] LOOP
  EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY(scope_key,entity_id,parent_revision_id) REFERENCES %I(scope_key,entity_id,id) ON DELETE RESTRICT',t,'fk_'||replace(t,'enterprise_','')||'_parent',t);
  EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK(schema_version=1 AND revision_no>=1 AND (revision_no=1)=(parent_revision_id IS NULL) AND id<>entity_id AND id IS DISTINCT FROM parent_revision_id AND payload_hash~''^[a-f0-9]{64}$'' AND jsonb_typeof(payload)=''object'')',t,'ck_'||replace(t,'enterprise_','')||'_meta');
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',t||'_immutable',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['enterprise_evidence_sources','enterprise_evidence_source_controls','enterprise_evidence_source_revisions','enterprise_evidence_rights_revisions','enterprise_evidence_source_states','enterprise_evidence_raw_blobs','enterprise_evidence_capture_revisions','enterprise_evidence_revisions','enterprise_applicability_revisions'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',t||'_no_truncate',t);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE TRIGGER ee_blobs_immutable BEFORE UPDATE OR DELETE ON enterprise_evidence_raw_blobs FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER ee_sources_no_delete BEFORE DELETE ON enterprise_evidence_sources FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER ee_controls_no_delete BEFORE DELETE ON enterprise_evidence_source_controls FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION ee_validate_revision_metadata() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; scope_name text; previous_no integer; previous_time timestamptz; keys text[]; owner enterprise_evidence_sources%ROWTYPE; control enterprise_evidence_source_controls%ROWTYPE; src enterprise_evidence_source_revisions%ROWTYPE;
BEGIN
 keys:=ARRAY['id','entityId','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy'];
 IF TG_TABLE_NAME='enterprise_evidence_rights_revisions' THEN
  keys:=keys||ARRAY['sourceKind','sourceRevisionId','checkedAt','evidenceLocation','permissions','validFrom','validUntil','attribution','restrictions'];
  SELECT * INTO src FROM enterprise_evidence_source_revisions WHERE id=NEW.source_revision_id;
  scope_name:=src.scope_key;
 ELSE
  keys:=keys||ARRAY['context'];
  scope_name:=CASE WHEN p->'context'->>'scope'='public' THEN 'public' ELSE 'org:'||lower(p->'context'->>'organizationId')||':'||(p->'context'->>'dataMode') END;
  IF TG_TABLE_NAME='enterprise_evidence_source_revisions' THEN keys:=keys||ARRAY['sourceKind','publisher','sourceLocation','accessMethod','sourceUnit','sourceSchemaVersion','catalogSourceId'];
  ELSIF TG_TABLE_NAME='enterprise_evidence_source_states' THEN keys:=keys||ARRAY['sourceRevisionId','state','replacementRevisionId','reasonCode'];
  ELSIF TG_TABLE_NAME='enterprise_evidence_capture_revisions' THEN keys:=keys||ARRAY['sourceRevisionId','rightsRevisionId','capture','storage'];
  ELSIF TG_TABLE_NAME='enterprise_evidence_revisions' THEN keys:=keys||ARRAY['sourceRevisionId','captureRevisionId','rightsRevisionId','provenance','obtainedBy','method','population','measurementBoundary','originalUnit','completeness','missingScope','referenceRevisionId'];
  ELSE keys:=keys||ARRAY['evidenceContext','evidenceRevisionId','target','status','reviewedAs','differences','reason','reviewerId','reviewedAt']; END IF;
 END IF;
 IF NOT (p ?& keys) OR p-keys<>'{}'::jsonb OR NEW.scope_key IS DISTINCT FROM scope_name OR
 (NEW.id,NEW.entity_id,NEW.revision_no,NEW.parent_revision_id,NEW.schema_version,NEW.payload_hash,NEW.created_by,NEW.created_at) IS DISTINCT FROM ((p->>'id')::uuid,(p->>'entityId')::uuid,(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,(p->>'schemaVersion')::integer,p->>'payloadHash',(p->>'createdBy')::uuid,(p->>'createdAt')::timestamptz) OR NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') THEN RAISE EXCEPTION 'strict evidence metadata and canonical hash required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME<>'enterprise_evidence_rights_revisions' AND (NEW.organization_id,NEW.data_mode) IS DISTINCT FROM ((p->'context'->>'organizationId')::uuid,p->'context'->>'dataMode') THEN RAISE EXCEPTION 'fixed public or organization context required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='enterprise_evidence_rights_revisions' AND (NEW.organization_id,NEW.data_mode) IS DISTINCT FROM (src.organization_id,src.data_mode) THEN RAISE EXCEPTION 'rights source scope required' USING ERRCODE='23514'; END IF;
 IF NEW.revision_no>1 THEN
  EXECUTE format('select revision_no,created_at from %I where id=$1 and entity_id=$2 and scope_key=$3',TG_TABLE_NAME) INTO previous_no,previous_time USING NEW.parent_revision_id,NEW.entity_id,NEW.scope_key;
  IF previous_no IS DISTINCT FROM NEW.revision_no-1 OR previous_time>NEW.created_at THEN RAISE EXCEPTION 'previous same-scope evidence revision required' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_TABLE_NAME='enterprise_evidence_source_revisions' THEN
  SELECT * INTO owner FROM enterprise_evidence_sources WHERE id=NEW.entity_id AND scope_key=NEW.scope_key FOR UPDATE;
  IF owner.id IS NULL OR NEW.revision_no<>owner.generation+1 OR NEW.parent_revision_id IS DISTINCT FROM owner.current_revision_id OR NEW.created_at<owner.updated_at OR NEW.source_kind IS DISTINCT FROM p->>'sourceKind' OR NEW.catalog_source_id IS DISTINCT FROM (p->>'catalogSourceId')::uuid THEN RAISE EXCEPTION 'locked next source revision required' USING ERRCODE='23514'; END IF;
  IF NEW.catalog_source_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM catalog_sources c WHERE c.id=NEW.catalog_source_id AND c.scope_key='public' AND ((NEW.source_kind='official_price' AND c.kind='price') OR (NEW.source_kind='public_benchmark' AND c.kind IN ('throughput','model_performance')) OR (NEW.source_kind='public_statistics' AND c.kind='fx'))) THEN RAISE EXCEPTION 'exact registered public source kind required' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME IN ('enterprise_evidence_rights_revisions','enterprise_evidence_source_states') THEN
  SELECT * INTO control FROM enterprise_evidence_source_controls WHERE source_revision_id=NEW.source_revision_id AND scope_key=NEW.scope_key FOR UPDATE;
  IF control.source_revision_id IS NULL OR NEW.source_revision_id IS DISTINCT FROM (p->>'sourceRevisionId')::uuid THEN RAISE EXCEPTION 'exact source control required' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='enterprise_evidence_rights_revisions' THEN
   IF NEW.revision_no<>control.rights_generation+1 OR NEW.parent_revision_id IS DISTINCT FROM control.current_rights_revision_id OR NEW.source_kind IS DISTINCT FROM src.source_kind OR NEW.source_kind IS DISTINCT FROM p->>'sourceKind' OR jsonb_typeof(p->'permissions') IS DISTINCT FROM 'object' OR (p->'permissions')-ARRAY['read','store','process','internal_report','external_report','redistribute']<>'{}'::jsonb OR NOT ((p->'permissions') ?& ARRAY['read','store','process','internal_report','external_report','redistribute']) OR EXISTS(SELECT 1 FROM jsonb_each_text(p->'permissions') e WHERE e.value NOT IN ('allowed','denied','unconfirmed')) THEN RAISE EXCEPTION 'locked typed source rights required' USING ERRCODE='23514'; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_each_text(p->'permissions') e WHERE e.value<>'unconfirmed') AND (p->>'checkedAt' IS NULL OR p->>'evidenceLocation' IS NULL) THEN RAISE EXCEPTION 'reviewed rights need timestamp and evidence location' USING ERRCODE='23514'; END IF;
   IF p->>'validFrom' IS NOT NULL AND p->>'validUntil' IS NOT NULL AND (p->>'validUntil')::timestamptz<=(p->>'validFrom')::timestamptz THEN RAISE EXCEPTION 'rights validity interval required' USING ERRCODE='23514'; END IF;
  ELSE
   IF NEW.revision_no<>control.state_generation+1 OR NEW.parent_revision_id IS DISTINCT FROM control.current_state_revision_id OR (NEW.state,NEW.replacement_revision_id) IS DISTINCT FROM (p->>'state',(p->>'replacementRevisionId')::uuid) OR p->>'reasonCode'!~'^[A-Z][A-Z0-9_]{0,99}$' THEN RAISE EXCEPTION 'locked next source state required' USING ERRCODE='23514'; END IF;
   IF NEW.replacement_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_revisions a JOIN enterprise_evidence_source_revisions b ON b.entity_id=a.entity_id AND b.scope_key=a.scope_key WHERE a.id=NEW.source_revision_id AND b.id=NEW.replacement_revision_id AND b.revision_no>a.revision_no) THEN RAISE EXCEPTION 'correction must name same-source later revision' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['enterprise_evidence_source_revisions','enterprise_evidence_rights_revisions','enterprise_evidence_source_states','enterprise_evidence_capture_revisions','enterprise_evidence_revisions','enterprise_applicability_revisions'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION ee_validate_revision_metadata()',t||'_metadata',t);
 END LOOP;
END $$;
--> statement-breakpoint
CREATE FUNCTION ee_protect_source_heads() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rights_row enterprise_evidence_rights_revisions%ROWTYPE; state_row enterprise_evidence_source_states%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='enterprise_evidence_sources' THEN
  IF TG_OP='INSERT' THEN IF NEW.current_revision_id IS NOT NULL OR NEW.generation<>0 THEN RAISE EXCEPTION 'source starts empty' USING ERRCODE='23514'; END IF;
  ELSE
   IF (NEW.scope_key,NEW.organization_id,NEW.data_mode,NEW.id,NEW.created_at,NEW.created_by) IS DISTINCT FROM (OLD.scope_key,OLD.organization_id,OLD.data_mode,OLD.id,OLD.created_at,OLD.created_by) THEN RAISE EXCEPTION 'source scope identity is immutable' USING ERRCODE='23514'; END IF;
   IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
    IF NEW.generation<>OLD.generation+1 OR NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_revisions WHERE id=NEW.current_revision_id AND entity_id=NEW.id AND scope_key=NEW.scope_key AND revision_no=NEW.generation AND parent_revision_id IS NOT DISTINCT FROM OLD.current_revision_id AND created_at=NEW.updated_at AND created_at>=OLD.updated_at) THEN RAISE EXCEPTION 'source head requires next fixed revision' USING ERRCODE='23514'; END IF;
   ELSIF NEW.generation<>OLD.generation OR NEW.updated_at<>OLD.updated_at THEN RAISE EXCEPTION 'source generation requires head' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  IF TG_OP='INSERT' THEN
   IF NEW.current_rights_revision_id IS NOT NULL OR NEW.current_state_revision_id IS NOT NULL OR NEW.rights_generation<>0 OR NEW.state_generation<>0 OR NEW.state<>'unconfirmed' THEN RAISE EXCEPTION 'new source is unconfirmed' USING ERRCODE='23514'; END IF;
  ELSE
   IF (NEW.scope_key,NEW.organization_id,NEW.data_mode,NEW.source_revision_id) IS DISTINCT FROM (OLD.scope_key,OLD.organization_id,OLD.data_mode,OLD.source_revision_id) THEN RAISE EXCEPTION 'source controls scope is immutable' USING ERRCODE='23514'; END IF;
   IF NEW.current_rights_revision_id IS DISTINCT FROM OLD.current_rights_revision_id THEN
    SELECT * INTO rights_row FROM enterprise_evidence_rights_revisions WHERE id=NEW.current_rights_revision_id AND scope_key=NEW.scope_key AND source_revision_id=NEW.source_revision_id;
    IF rights_row.id IS NULL OR NEW.rights_generation<>OLD.rights_generation+1 OR rights_row.revision_no<>NEW.rights_generation OR rights_row.parent_revision_id IS DISTINCT FROM OLD.current_rights_revision_id THEN RAISE EXCEPTION 'rights head requires next same-source revision' USING ERRCODE='23514'; END IF;
   ELSIF NEW.rights_generation<>OLD.rights_generation THEN RAISE EXCEPTION 'rights generation requires head' USING ERRCODE='23514'; END IF;
   IF NEW.current_state_revision_id IS DISTINCT FROM OLD.current_state_revision_id THEN
    SELECT * INTO state_row FROM enterprise_evidence_source_states WHERE id=NEW.current_state_revision_id AND scope_key=NEW.scope_key AND source_revision_id=NEW.source_revision_id;
    IF state_row.id IS NULL OR NEW.state_generation<>OLD.state_generation+1 OR state_row.revision_no<>NEW.state_generation OR state_row.parent_revision_id IS DISTINCT FROM OLD.current_state_revision_id OR state_row.state<>NEW.state OR (OLD.state IN ('withdrawn','superseded') AND NEW.state IN ('available','unconfirmed')) THEN RAISE EXCEPTION 'source state head requires explicit next revision' USING ERRCODE='23514'; END IF;
   ELSIF NEW.state_generation<>OLD.state_generation OR NEW.state<>OLD.state THEN RAISE EXCEPTION 'source state requires fixed event' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER ee_source_head BEFORE INSERT OR UPDATE ON enterprise_evidence_sources FOR EACH ROW EXECUTE FUNCTION ee_protect_source_heads();
--> statement-breakpoint
CREATE TRIGGER ee_control_head BEFORE INSERT OR UPDATE ON enterprise_evidence_source_controls FOR EACH ROW EXECUTE FUNCTION ee_protect_source_heads();
--> statement-breakpoint
-- 원문 저장과 가공에는 현재 고정 권리를 확인하며, link_only는 원문을 저장했다고 주장하지 않습니다.
CREATE FUNCTION ee_validate_fixed_content() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE src enterprise_evidence_source_revisions%ROWTYPE; rights_row enterprise_evidence_rights_revisions%ROWTYPE; control enterprise_evidence_source_controls%ROWTYPE; cap enterprise_evidence_capture_revisions%ROWTYPE; ev enterprise_evidence_revisions%ROWTYPE; blob enterprise_evidence_raw_blobs%ROWTYPE; legacy source_evidence%ROWTYPE; p jsonb:=NEW.payload; required_uses text[]; use_name text;
BEGIN
 IF TG_TABLE_NAME='enterprise_applicability_revisions' THEN
  SELECT * INTO ev FROM enterprise_evidence_revisions WHERE id=NEW.evidence_revision_id AND scope_key=NEW.evidence_scope_key;
  SELECT * INTO cap FROM enterprise_evidence_capture_revisions WHERE id=ev.capture_revision_id AND scope_key=ev.scope_key;
  SELECT * INTO src FROM enterprise_evidence_source_revisions WHERE id=ev.source_revision_id AND scope_key=ev.scope_key;
  IF ev.id IS NULL OR cap.id IS NULL OR src.id IS NULL OR (NEW.evidence_scope_key,NEW.evidence_revision_id,NEW.target_type,NEW.target_entity_id,NEW.target_revision_id,NEW.status,NEW.reviewed_as,NEW.reviewer_id,NEW.reviewed_at) IS DISTINCT FROM (CASE WHEN p->'evidenceContext'->>'scope'='public' THEN 'public' ELSE 'org:'||lower(p->'evidenceContext'->>'organizationId')||':'||(p->'evidenceContext'->>'dataMode') END,(p->>'evidenceRevisionId')::uuid,p->'target'->>'type',(p->'target'->>'entityId')::uuid,(p->'target'->>'revisionId')::uuid,p->>'status',p->>'reviewedAs',(p->>'reviewerId')::uuid,(p->>'reviewedAt')::timestamptz) OR NEW.reviewer_id<>NEW.created_by OR NEW.reviewed_at<>NEW.created_at THEN RAISE EXCEPTION 'fixed evidence target and server review identity required' USING ERRCODE='23514'; END IF;
  IF NEW.reviewed_as<>'general_reference' AND (NEW.data_mode IS DISTINCT FROM 'customer' OR NEW.evidence_scope_key<>NEW.scope_key OR NEW.status<>'exact' OR cap.capture_mode<>'stored' OR cap.byte_length<=0 OR ev.synthetic_dependency OR (NEW.reviewed_as='executed_customer_contract' AND (NEW.target_type<>'commercial_contract' OR ev.source_kind<>'commercial_contract')) OR (NEW.reviewed_as='observed_resource_usage' AND (NEW.target_type<>'resource_pool' OR ev.source_kind<>'telemetry'))) THEN RAISE EXCEPTION 'actual customer capture and exact contract or resource review required' USING ERRCODE='23514'; END IF;
  required_uses:=CASE WHEN cap.capture_mode='link_only' AND NEW.reviewed_as='general_reference' AND NEW.status IN ('unknown','not_applicable') THEN ARRAY[]::text[] ELSE ARRAY['read','process'] END;
 ELSE
  SELECT * INTO src FROM enterprise_evidence_source_revisions WHERE id=NEW.source_revision_id AND scope_key=NEW.scope_key;
  SELECT * INTO rights_row FROM enterprise_evidence_rights_revisions WHERE id=NEW.rights_revision_id AND scope_key=NEW.scope_key AND source_revision_id=NEW.source_revision_id;
  IF src.id IS NULL OR rights_row.id IS NULL OR NEW.source_revision_id IS DISTINCT FROM (p->>'sourceRevisionId')::uuid OR NEW.rights_revision_id IS DISTINCT FROM (p->>'rightsRevisionId')::uuid THEN RAISE EXCEPTION 'exact same-scope source and rights required' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='enterprise_evidence_capture_revisions' THEN
   IF (NEW.capture_mode,NEW.storage_kind,NEW.raw_bytes_hash,NEW.byte_length) IS DISTINCT FROM (p->'capture'->>'mode',p->'storage'->>'kind',p->'capture'->>'rawBytesHash',(p->'capture'->>'byteLength')::integer) OR p->'capture'->>'sourceLocation' IS DISTINCT FROM src.payload->>'sourceLocation' THEN RAISE EXCEPTION 'strict capture metadata required' USING ERRCODE='23514'; END IF;
   IF NEW.capture_mode='stored' THEN
    IF p->'capture'->'bodyStored' IS DISTINCT FROM 'true'::jsonb OR p->'capture'->>'capturedAt' IS NULL THEN RAISE EXCEPTION 'actual stored capture required' USING ERRCODE='23514'; END IF;
    IF NEW.storage_kind='native' THEN
     SELECT * INTO blob FROM enterprise_evidence_raw_blobs WHERE id=NEW.blob_id AND scope_key=NEW.scope_key;
     IF blob.id IS NULL OR blob.raw_bytes_hash<>NEW.raw_bytes_hash OR blob.byte_length<>NEW.byte_length OR p->'capture'->>'storageLocation'<>'native:'||blob.raw_bytes_hash THEN RAISE EXCEPTION 'actual native raw bytes hash and length required' USING ERRCODE='23514'; END IF;
    ELSE
     SELECT * INTO legacy FROM source_evidence WHERE id=NEW.catalog_evidence_id AND scope_key='public';
     IF legacy.id IS NULL OR legacy.source_id IS DISTINCT FROM src.catalog_source_id OR legacy.raw_hash<>NEW.raw_bytes_hash OR legacy.byte_length<>NEW.byte_length OR legacy.source_url IS DISTINCT FROM src.payload->>'sourceLocation' OR legacy.content_type IS DISTINCT FROM p->'capture'->>'mimeType' OR legacy.observed_at IS DISTINCT FROM (p->'capture'->>'capturedAt')::timestamptz OR p->'capture'->>'storageLocation' IS DISTINCT FROM 'catalog:'||legacy.id::text OR NEW.catalog_evidence_id IS DISTINCT FROM (p->'storage'->>'evidenceId')::uuid THEN RAISE EXCEPTION 'exact existing public raw evidence required' USING ERRCODE='23514'; END IF;
    END IF;
    required_uses:=ARRAY['read','store'];
   ELSE
    IF p->'capture'->'bodyStored' IS DISTINCT FROM 'false'::jsonb OR p->'capture' ? 'storageLocation' OR p->'capture'->'rawBytesHash' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'link_only has no raw body or hash' USING ERRCODE='23514'; END IF;
    required_uses:=ARRAY[]::text[];
   END IF;
  ELSE
   SELECT * INTO cap FROM enterprise_evidence_capture_revisions WHERE id=NEW.capture_revision_id AND scope_key=NEW.scope_key;
   IF cap.id IS NULL OR cap.source_revision_id<>src.id OR cap.rights_revision_id<>rights_row.id OR NEW.capture_revision_id IS DISTINCT FROM (p->>'captureRevisionId')::uuid OR NEW.source_kind IS DISTINCT FROM p->'provenance'->>'sourceKind' OR NEW.source_kind<>src.source_kind OR NEW.synthetic_dependency IS DISTINCT FROM (p->'provenance'->>'syntheticDependency')::boolean OR NEW.reference_revision_id IS DISTINCT FROM (p->>'referenceRevisionId')::uuid THEN RAISE EXCEPTION 'exact capture and provenance required' USING ERRCODE='23514'; END IF;
   IF NEW.reference_revision_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM reference_revisions r JOIN reference_revision_evidence l ON l.revision_id=r.id AND l.scope_key=r.scope_key WHERE r.id=NEW.reference_revision_id AND r.scope_key='public' AND l.evidence_id=cap.catalog_evidence_id AND r.content_hash=encode(sha256(convert_to(catalog_canonical_json(r.payload),'UTF8')),'hex') AND ((NEW.source_kind='official_price' AND r.kind='price') OR (NEW.source_kind='public_benchmark' AND r.kind IN ('throughput','model_performance')) OR (NEW.source_kind='public_statistics' AND r.kind='fx'))) THEN RAISE EXCEPTION 'exact existing normalized reference and original source link required' USING ERRCODE='23514'; END IF;
   IF cap.capture_mode='link_only' THEN
    IF p->>'obtainedBy'<>'unknown' OR p->>'completeness'<>'unknown' OR EXISTS(SELECT 1 FROM unnest(ARRAY['method','population','measurementBoundary','originalUnit','missingScope','referenceRevisionId']) k WHERE p->k IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'link reference cannot claim numeric acquisition' USING ERRCODE='23514'; END IF;
    required_uses:=ARRAY[]::text[];
   ELSE required_uses:=ARRAY['read','process']; END IF;
  END IF;
 END IF;
 SELECT * INTO control FROM enterprise_evidence_source_controls WHERE source_revision_id=src.id AND scope_key=src.scope_key FOR UPDATE;
 IF control.source_revision_id IS NULL OR control.state IN ('withdrawn','superseded','access_restricted') THEN RAISE EXCEPTION 'current source access or withdrawal restriction' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='enterprise_applicability_revisions' THEN
  IF array_length(required_uses,1) IS NOT NULL AND control.state<>'available' THEN RAISE EXCEPTION 'source availability review required' USING ERRCODE='23514'; END IF;
  SELECT * INTO rights_row FROM enterprise_evidence_rights_revisions WHERE id=control.current_rights_revision_id AND scope_key=control.scope_key;
 ELSE
  IF control.current_rights_revision_id IS DISTINCT FROM rights_row.id THEN RAISE EXCEPTION 'capture and processing use current rights' USING ERRCODE='23514'; END IF;
 END IF;
 FOREACH use_name IN ARRAY required_uses LOOP
  IF rights_row.id IS NULL OR rights_row.payload->'permissions'->>use_name IS DISTINCT FROM 'allowed' OR rights_row.payload->>'checkedAt' IS NULL OR (rights_row.payload->>'checkedAt')::timestamptz>NEW.created_at OR ((rights_row.payload->>'validFrom')::timestamptz>NEW.created_at) OR ((rights_row.payload->>'validUntil')::timestamptz<=NEW.created_at) THEN RAISE EXCEPTION 'current confirmed effective source use required' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER ee_capture_content BEFORE INSERT ON enterprise_evidence_capture_revisions FOR EACH ROW EXECUTE FUNCTION ee_validate_fixed_content();
--> statement-breakpoint
CREATE TRIGGER ee_evidence_content BEFORE INSERT ON enterprise_evidence_revisions FOR EACH ROW EXECUTE FUNCTION ee_validate_fixed_content();
--> statement-breakpoint
CREATE TRIGGER ee_applicability_content BEFORE INSERT ON enterprise_applicability_revisions FOR EACH ROW EXECUTE FUNCTION ee_validate_fixed_content();
--> statement-breakpoint
CREATE FUNCTION ee_revision_head_commit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pointer uuid; head_generation integer;
BEGIN
 IF TG_TABLE_NAME='enterprise_evidence_source_revisions' THEN
  SELECT s.current_revision_id,s.generation INTO pointer,head_generation FROM enterprise_evidence_sources s WHERE id=NEW.entity_id AND scope_key=NEW.scope_key;
  IF head_generation<NEW.revision_no OR NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_revisions WHERE id=pointer AND entity_id=NEW.entity_id AND scope_key=NEW.scope_key AND revision_no=head_generation) OR NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_controls WHERE source_revision_id=NEW.id AND scope_key=NEW.scope_key) THEN RAISE EXCEPTION 'source revision, control and head commit together' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='enterprise_evidence_rights_revisions' THEN
  SELECT current_rights_revision_id,rights_generation INTO pointer,head_generation FROM enterprise_evidence_source_controls WHERE source_revision_id=NEW.source_revision_id AND scope_key=NEW.scope_key;
  IF head_generation<NEW.revision_no OR NOT EXISTS(SELECT 1 FROM enterprise_evidence_rights_revisions WHERE id=pointer AND entity_id=NEW.entity_id AND scope_key=NEW.scope_key AND source_revision_id=NEW.source_revision_id AND revision_no=head_generation) THEN RAISE EXCEPTION 'rights revision and current head commit together' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT current_state_revision_id,state_generation INTO pointer,head_generation FROM enterprise_evidence_source_controls WHERE source_revision_id=NEW.source_revision_id AND scope_key=NEW.scope_key;
  IF head_generation<NEW.revision_no OR NOT EXISTS(SELECT 1 FROM enterprise_evidence_source_states WHERE id=pointer AND entity_id=NEW.entity_id AND scope_key=NEW.scope_key AND source_revision_id=NEW.source_revision_id AND revision_no=head_generation) THEN RAISE EXCEPTION 'state revision and current head commit together' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ee_source_commit AFTER INSERT ON enterprise_evidence_source_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ee_revision_head_commit();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ee_rights_commit AFTER INSERT ON enterprise_evidence_rights_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ee_revision_head_commit();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ee_state_commit AFTER INSERT ON enterprise_evidence_source_states DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ee_revision_head_commit();
