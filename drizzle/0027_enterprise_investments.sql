CREATE TABLE "enterprise_allocation_cash_refs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"allocation_id" uuid NOT NULL,
	"contract_revision_id" uuid NOT NULL,
	"cash_event_id" text NOT NULL,
	CONSTRAINT "enterprise_allocation_cash_refs_allocation_id_contract_revision_id_cash_event_id_pk" PRIMARY KEY("allocation_id","contract_revision_id","cash_event_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_baseline_mapping_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"baseline_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"source_snapshot_hash" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"budget_basis" text NOT NULL,
	"amount" text NOT NULL,
	"currency" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_enterprise_baseline_mapping_revisions_meta" CHECK ("enterprise_baseline_mapping_revisions"."schema_version"=1 and "enterprise_baseline_mapping_revisions"."revision_no">0 and "enterprise_baseline_mapping_revisions"."id"<>"enterprise_baseline_mapping_revisions"."entity_id" and "enterprise_baseline_mapping_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_baseline_mapping_revisions"."parent_revision_id" is null)=("enterprise_baseline_mapping_revisions"."revision_no"=1))
);
--> statement-breakpoint
CREATE TABLE "enterprise_baseline_mapping_sources" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"mapping_id" uuid PRIMARY KEY NOT NULL,
	"baseline_id" uuid NOT NULL,
	"project_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enterprise_baseline_mappings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_baseline_mappings_mode" CHECK ("enterprise_baseline_mappings"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_baseline_mappings_head" CHECK ("enterprise_baseline_mappings"."generation">=0 and ("enterprise_baseline_mappings"."current_revision_id" is null)=("enterprise_baseline_mappings"."generation"=0) and "enterprise_baseline_mappings"."updated_at">="enterprise_baseline_mappings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_budget_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"current_link_id" uuid
);
--> statement-breakpoint
CREATE TABLE "enterprise_budget_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"allocation_id" uuid NOT NULL,
	"authorization_id" uuid NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"supersedes_link_id" uuid,
	"split_group_id" uuid,
	"baseline_mapping_revision_id" uuid,
	"baseline_id" uuid,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"amount" text NOT NULL,
	"currency" text NOT NULL,
	"budget_basis" text NOT NULL,
	"status" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_budget_link_status" CHECK ("enterprise_budget_links"."status" in ('reserved','linked','released') and ("enterprise_budget_links"."status"='linked')=("enterprise_budget_links"."baseline_id" is not null) and ("enterprise_budget_links"."baseline_id" is null)=("enterprise_budget_links"."baseline_mapping_revision_id" is null))
);
--> statement-breakpoint
CREATE TABLE "enterprise_commercial_cash_events" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"contract_revision_id" uuid NOT NULL,
	"id" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"amount" text NOT NULL,
	"currency" text NOT NULL,
	"kind" text NOT NULL,
	"payment_status" text NOT NULL,
	"confidence" text NOT NULL,
	CONSTRAINT "enterprise_commercial_cash_events_contract_revision_id_id_pk" PRIMARY KEY("contract_revision_id","id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_commercial_contract_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"currency" text NOT NULL,
	"status" text NOT NULL,
	"public_price_release_id" text,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_enterprise_commercial_contract_revisions_meta" CHECK ("enterprise_commercial_contract_revisions"."schema_version"=1 and "enterprise_commercial_contract_revisions"."revision_no">0 and "enterprise_commercial_contract_revisions"."id"<>"enterprise_commercial_contract_revisions"."entity_id" and "enterprise_commercial_contract_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_commercial_contract_revisions"."parent_revision_id" is null)=("enterprise_commercial_contract_revisions"."revision_no"=1))
);
--> statement-breakpoint
CREATE TABLE "enterprise_commercial_contracts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_commercial_contracts_mode" CHECK ("enterprise_commercial_contracts"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_commercial_contracts_head" CHECK ("enterprise_commercial_contracts"."generation">=0 and ("enterprise_commercial_contracts"."current_revision_id" is null)=("enterprise_commercial_contracts"."generation"=0) and "enterprise_commercial_contracts"."updated_at">="enterprise_commercial_contracts"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_commercial_source_refs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"scope_key" text NOT NULL,
	"contract_revision_id" uuid NOT NULL,
	"evidence_revision_id" uuid NOT NULL,
	"applicability_id" uuid NOT NULL,
	CONSTRAINT "enterprise_commercial_source_refs_contract_revision_id_evidence_revision_id_applicability_id_pk" PRIMARY KEY("contract_revision_id","evidence_revision_id","applicability_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_authorization_heads" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_id" uuid PRIMARY KEY NOT NULL,
	"authorization_id" uuid,
	"decision_record_id" uuid
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_authorizations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"supersedes_authorization_id" uuid,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"budget_basis" text NOT NULL,
	"currency" text NOT NULL,
	"limit" text NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	"approved_by" uuid NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_choices" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"selected" boolean NOT NULL,
	"evaluation_fingerprint" text NOT NULL,
	CONSTRAINT "enterprise_portfolio_choices_portfolio_revision_id_id_pk" PRIMARY KEY("portfolio_revision_id","id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_decisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"supersedes_record_id" uuid,
	"recorded_at" timestamp with time zone NOT NULL,
	"recorded_by" uuid NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_dependencies" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"choice_id" uuid NOT NULL,
	"prerequisite_choice_id" uuid NOT NULL,
	CONSTRAINT "enterprise_portfolio_dependencies_portfolio_revision_id_choice_id_prerequisite_choice_id_pk" PRIMARY KEY("portfolio_revision_id","choice_id","prerequisite_choice_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_evaluations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"input_manifest_hash" text NOT NULL,
	"result_hash" text NOT NULL,
	"format" text NOT NULL,
	"version" integer NOT NULL,
	"engine_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_resource_refs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"pool_revision_id" uuid NOT NULL,
	CONSTRAINT "enterprise_portfolio_resource_refs_portfolio_revision_id_pool_revision_id_pk" PRIMARY KEY("portfolio_revision_id","pool_revision_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"currency" text NOT NULL,
	"baseline_revision_id" uuid,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_enterprise_portfolio_revisions_meta" CHECK ("enterprise_portfolio_revisions"."schema_version"=1 and "enterprise_portfolio_revisions"."revision_no">0 and "enterprise_portfolio_revisions"."id"<>"enterprise_portfolio_revisions"."entity_id" and "enterprise_portfolio_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_portfolio_revisions"."parent_revision_id" is null)=("enterprise_portfolio_revisions"."revision_no"=1))
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolio_usage_refs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"portfolio_revision_id" uuid NOT NULL,
	"choice_id" uuid NOT NULL,
	"usage_revision_id" uuid NOT NULL,
	CONSTRAINT "enterprise_portfolio_usage_refs_portfolio_revision_id_choice_id_usage_revision_id_pk" PRIMARY KEY("portfolio_revision_id","choice_id","usage_revision_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_portfolios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_portfolios_mode" CHECK ("enterprise_portfolios"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_portfolios_head" CHECK ("enterprise_portfolios"."generation">=0 and ("enterprise_portfolios"."current_revision_id" is null)=("enterprise_portfolios"."generation"=0) and "enterprise_portfolios"."updated_at">="enterprise_portfolios"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_allocation_recipients" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"allocation_revision_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	"weight" text NOT NULL,
	"amount" text NOT NULL,
	"unrounded_numerator" text NOT NULL,
	"unrounded_denominator" text NOT NULL,
	CONSTRAINT "enterprise_resource_allocation_recipients_allocation_revision_id_service_revision_id_pk" PRIMARY KEY("allocation_revision_id","service_revision_id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_allocation_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"pool_revision_id" uuid NOT NULL,
	"source_cost_line_id" uuid NOT NULL,
	"total_amount" text NOT NULL,
	"unallocated_amount" text NOT NULL,
	"currency" text NOT NULL,
	"unrounded_unallocated_numerator" text NOT NULL,
	"unrounded_unallocated_denominator" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_enterprise_resource_allocation_revisions_meta" CHECK ("enterprise_resource_allocation_revisions"."schema_version"=1 and "enterprise_resource_allocation_revisions"."revision_no">0 and "enterprise_resource_allocation_revisions"."id"<>"enterprise_resource_allocation_revisions"."entity_id" and "enterprise_resource_allocation_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_resource_allocation_revisions"."parent_revision_id" is null)=("enterprise_resource_allocation_revisions"."revision_no"=1))
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_allocation_sources" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"allocation_id" uuid PRIMARY KEY NOT NULL,
	"pool_revision_id" uuid NOT NULL,
	"source_cost_line_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_resource_allocations_mode" CHECK ("enterprise_resource_allocations"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_resource_allocations_head" CHECK ("enterprise_resource_allocations"."generation">=0 and ("enterprise_resource_allocations"."current_revision_id" is null)=("enterprise_resource_allocations"."generation"=0) and "enterprise_resource_allocations"."updated_at">="enterprise_resource_allocations"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_cost_lines" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"pool_revision_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"economic_event_id" uuid NOT NULL,
	"recognition_basis" text NOT NULL,
	"source_line_key" text NOT NULL,
	"cost_status" text NOT NULL,
	"amount" text,
	"currency" text NOT NULL,
	"inclusion" text NOT NULL,
	"included_in_economic_event_id" uuid,
	CONSTRAINT "enterprise_resource_cost_lines_pool_revision_id_id_pk" PRIMARY KEY("pool_revision_id","id")
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_pool_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"currency" text NOT NULL,
	"lifecycle" text NOT NULL,
	"unit" text NOT NULL,
	"population_id" text NOT NULL,
	"capacity" text,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_enterprise_resource_pool_revisions_meta" CHECK ("enterprise_resource_pool_revisions"."schema_version"=1 and "enterprise_resource_pool_revisions"."revision_no">0 and "enterprise_resource_pool_revisions"."id"<>"enterprise_resource_pool_revisions"."entity_id" and "enterprise_resource_pool_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_resource_pool_revisions"."parent_revision_id" is null)=("enterprise_resource_pool_revisions"."revision_no"=1))
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_pools" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_resource_pools_mode" CHECK ("enterprise_resource_pools"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_resource_pools_head" CHECK ("enterprise_resource_pools"."generation">=0 and ("enterprise_resource_pools"."current_revision_id" is null)=("enterprise_resource_pools"."generation"=0) and "enterprise_resource_pools"."updated_at">="enterprise_resource_pools"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_usage_identities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"current_revision_id" uuid,
	"generation" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "ck_enterprise_resource_usage_identities_mode" CHECK ("enterprise_resource_usage_identities"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_enterprise_resource_usage_identities_head" CHECK ("enterprise_resource_usage_identities"."generation">=0 and ("enterprise_resource_usage_identities"."current_revision_id" is null)=("enterprise_resource_usage_identities"."generation"=0) and "enterprise_resource_usage_identities"."updated_at">="enterprise_resource_usage_identities"."created_at")
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_usage_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"pool_revision_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	"source_usage_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_enterprise_resource_usage_revisions_meta" CHECK ("enterprise_resource_usage_revisions"."schema_version"=1 and "enterprise_resource_usage_revisions"."revision_no">0 and "enterprise_resource_usage_revisions"."id"<>"enterprise_resource_usage_revisions"."entity_id" and "enterprise_resource_usage_revisions"."payload_hash" ~ '^[a-f0-9]{64}$' and ("enterprise_resource_usage_revisions"."parent_revision_id" is null)=("enterprise_resource_usage_revisions"."revision_no"=1))
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_usage_source_refs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"usage_revision_id" uuid PRIMARY KEY NOT NULL,
	"source_usage_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enterprise_resource_usage_sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"pool_revision_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"measurement_dataset_revision_id" uuid,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "ck_resource_usage_source_actual" CHECK (("kind"='actual' and "measurement_dataset_revision_id" is not null) or ("kind"<>'actual' and "measurement_dataset_revision_id" is null) or ("kind"='actual' and "data_mode"='demo' and "measurement_dataset_revision_id" is null and "payload"->>'datumBasis'='assumed' and "payload"->>'syntheticDependency'='true'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_allocation_paid_source_once" ON "enterprise_allocation_cash_refs" USING btree ("organization_id","data_mode","contract_revision_id","cash_event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_baseline_mapping_revisions_scope" ON "enterprise_baseline_mapping_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_baseline_mapping_revisions_owner_id" ON "enterprise_baseline_mapping_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_baseline_mapping_revisions_number" ON "enterprise_baseline_mapping_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_baseline_mapping_source" ON "enterprise_baseline_mapping_sources" USING btree ("organization_id","data_mode","baseline_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_baseline_mappings_scope" ON "enterprise_baseline_mappings" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_budget_allocation_scope" ON "enterprise_budget_allocations" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_budget_link_scope" ON "enterprise_budget_links" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_budget_link_allocation" ON "enterprise_budget_links" USING btree ("organization_id","data_mode","allocation_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_commercial_cash_event_scope" ON "enterprise_commercial_cash_events" USING btree ("organization_id","data_mode","contract_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_commercial_contract_revisions_scope" ON "enterprise_commercial_contract_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_commercial_contract_revisions_owner_id" ON "enterprise_commercial_contract_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_commercial_contract_revisions_number" ON "enterprise_commercial_contract_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_commercial_contracts_scope" ON "enterprise_commercial_contracts" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_portfolio_authorization_scope" ON "enterprise_portfolio_authorizations" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_portfolio_authorization_owner" ON "enterprise_portfolio_authorizations" USING btree ("organization_id","data_mode","portfolio_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_portfolio_choice_scope" ON "enterprise_portfolio_choices" USING btree ("organization_id","data_mode","portfolio_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_portfolio_decision_scope" ON "enterprise_portfolio_decisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_portfolio_evaluation_scope" ON "enterprise_portfolio_evaluations" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_portfolio_evaluation_revision" ON "enterprise_portfolio_evaluations" USING btree ("organization_id","data_mode","portfolio_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_portfolio_revisions_scope" ON "enterprise_portfolio_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_portfolio_revisions_owner_id" ON "enterprise_portfolio_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_portfolio_revisions_number" ON "enterprise_portfolio_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_portfolios_scope" ON "enterprise_portfolios" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_allocation_revisions_scope" ON "enterprise_resource_allocation_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_allocation_revisions_owner_id" ON "enterprise_resource_allocation_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_allocation_revisions_number" ON "enterprise_resource_allocation_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_resource_allocation_source_once" ON "enterprise_resource_allocation_sources" USING btree ("organization_id","data_mode","pool_revision_id","source_cost_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_allocations_scope" ON "enterprise_resource_allocations" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_resource_cost_line_scope" ON "enterprise_resource_cost_lines" USING btree ("organization_id","data_mode","pool_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_resource_cost_event_basis" ON "enterprise_resource_cost_lines" USING btree ("pool_revision_id","economic_event_id","recognition_basis");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_pool_revisions_scope" ON "enterprise_resource_pool_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_pool_revisions_owner_id" ON "enterprise_resource_pool_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_pool_revisions_number" ON "enterprise_resource_pool_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_pools_scope" ON "enterprise_resource_pools" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_usage_identities_scope" ON "enterprise_resource_usage_identities" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_usage_revisions_scope" ON "enterprise_resource_usage_revisions" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_usage_revisions_owner_id" ON "enterprise_resource_usage_revisions" USING btree ("organization_id","data_mode","entity_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_enterprise_resource_usage_revisions_number" ON "enterprise_resource_usage_revisions" USING btree ("entity_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_resource_source_once" ON "enterprise_resource_usage_source_refs" USING btree ("organization_id","data_mode","source_usage_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_resource_usage_source_scope" ON "enterprise_resource_usage_sources" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_resource_usage_source_refs" ON "enterprise_resource_usage_sources" USING btree ("organization_id","data_mode","pool_revision_id","service_revision_id","kind","id");--> statement-breakpoint
ALTER TABLE "enterprise_allocation_cash_refs" ADD CONSTRAINT "fk_investments_042" FOREIGN KEY ("organization_id","data_mode","allocation_id") REFERENCES "public"."enterprise_budget_allocations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_allocation_cash_refs" ADD CONSTRAINT "fk_investments_043" FOREIGN KEY ("organization_id","data_mode","contract_revision_id","cash_event_id") REFERENCES "public"."enterprise_commercial_cash_events"("organization_id","data_mode","contract_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mapping_revisions" ADD CONSTRAINT "enterprise_baseline_mapping_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mapping_revisions" ADD CONSTRAINT "enterprise_baseline_mapping_revisions_owner_fk" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_baseline_mappings"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mapping_revisions" ADD CONSTRAINT "enterprise_baseline_mapping_revisions_parent_fk" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_baseline_mapping_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mapping_sources" ADD CONSTRAINT "fk_investments_034" FOREIGN KEY ("organization_id","data_mode","mapping_id") REFERENCES "public"."enterprise_baseline_mappings"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mapping_sources" ADD CONSTRAINT "fk_investments_035" FOREIGN KEY ("project_id","baseline_id") REFERENCES "public"."budget_baselines"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mapping_sources" ADD CONSTRAINT "fk_investments_036" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mappings" ADD CONSTRAINT "enterprise_baseline_mappings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_baseline_mappings" ADD CONSTRAINT "enterprise_baseline_mappings_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_budget_allocations" ADD CONSTRAINT "fk_investments_037" FOREIGN KEY ("organization_id","data_mode","portfolio_id") REFERENCES "public"."enterprise_portfolios"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_budget_links" ADD CONSTRAINT "enterprise_budget_links_baseline_id_budget_baselines_id_fk" FOREIGN KEY ("baseline_id") REFERENCES "public"."budget_baselines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_budget_links" ADD CONSTRAINT "fk_investments_038" FOREIGN KEY ("organization_id","data_mode","allocation_id") REFERENCES "public"."enterprise_budget_allocations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_budget_links" ADD CONSTRAINT "fk_investments_039" FOREIGN KEY ("organization_id","data_mode","authorization_id") REFERENCES "public"."enterprise_portfolio_authorizations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_budget_links" ADD CONSTRAINT "fk_investments_040" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_budget_links" ADD CONSTRAINT "fk_investments_041" FOREIGN KEY ("organization_id","data_mode","baseline_mapping_revision_id") REFERENCES "public"."enterprise_baseline_mapping_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_cash_events" ADD CONSTRAINT "fk_investments_014" FOREIGN KEY ("organization_id","data_mode","contract_revision_id") REFERENCES "public"."enterprise_commercial_contract_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_contract_revisions" ADD CONSTRAINT "enterprise_commercial_contract_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_contract_revisions" ADD CONSTRAINT "enterprise_commercial_contract_revisions_public_price_release_id_reference_releases_id_fk" FOREIGN KEY ("public_price_release_id") REFERENCES "public"."reference_releases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_contract_revisions" ADD CONSTRAINT "enterprise_commercial_contract_revisions_owner_fk" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_commercial_contracts"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_contract_revisions" ADD CONSTRAINT "enterprise_commercial_contract_revisions_parent_fk" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_commercial_contract_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_contracts" ADD CONSTRAINT "enterprise_commercial_contracts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_contracts" ADD CONSTRAINT "enterprise_commercial_contracts_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_commercial_source_refs" ADD CONSTRAINT "fk_investments_015" FOREIGN KEY ("organization_id","data_mode","contract_revision_id") REFERENCES "public"."enterprise_commercial_contract_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_authorization_heads" ADD CONSTRAINT "fk_investments_031" FOREIGN KEY ("organization_id","data_mode","portfolio_id") REFERENCES "public"."enterprise_portfolios"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_authorization_heads" ADD CONSTRAINT "fk_investments_032" FOREIGN KEY ("organization_id","data_mode","portfolio_id","authorization_id") REFERENCES "public"."enterprise_portfolio_authorizations"("organization_id","data_mode","portfolio_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_authorization_heads" ADD CONSTRAINT "fk_investments_033" FOREIGN KEY ("organization_id","data_mode","decision_record_id") REFERENCES "public"."enterprise_portfolio_decisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_authorizations" ADD CONSTRAINT "enterprise_portfolio_authorizations_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_authorizations" ADD CONSTRAINT "fk_investments_029" FOREIGN KEY ("organization_id","data_mode","portfolio_id","portfolio_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_authorizations" ADD CONSTRAINT "fk_investments_030" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id","evaluation_run_id") REFERENCES "public"."enterprise_portfolio_evaluations"("organization_id","data_mode","portfolio_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_choices" ADD CONSTRAINT "fk_investments_016" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_choices" ADD CONSTRAINT "fk_investments_017" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_choices" ADD CONSTRAINT "fk_investments_018" FOREIGN KEY ("organization_id","alternative_revision_id","data_mode") REFERENCES "public"."enterprise_decision_alternative_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_choices" ADD CONSTRAINT "fk_investments_019" FOREIGN KEY ("organization_id","data_mode","evaluation_run_id") REFERENCES "public"."enterprise_decision_evaluations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_decisions" ADD CONSTRAINT "enterprise_portfolio_decisions_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_decisions" ADD CONSTRAINT "fk_investments_027" FOREIGN KEY ("organization_id","data_mode","portfolio_id","portfolio_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_decisions" ADD CONSTRAINT "fk_investments_028" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id","evaluation_run_id") REFERENCES "public"."enterprise_portfolio_evaluations"("organization_id","data_mode","portfolio_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_dependencies" ADD CONSTRAINT "fk_investments_020" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id","choice_id") REFERENCES "public"."enterprise_portfolio_choices"("organization_id","data_mode","portfolio_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_dependencies" ADD CONSTRAINT "fk_investments_021" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id","prerequisite_choice_id") REFERENCES "public"."enterprise_portfolio_choices"("organization_id","data_mode","portfolio_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_evaluations" ADD CONSTRAINT "enterprise_portfolio_evaluations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_evaluations" ADD CONSTRAINT "fk_investments_026" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_resource_refs" ADD CONSTRAINT "fk_investments_022" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_resource_refs" ADD CONSTRAINT "fk_investments_023" FOREIGN KEY ("organization_id","data_mode","pool_revision_id") REFERENCES "public"."enterprise_resource_pool_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_revisions" ADD CONSTRAINT "enterprise_portfolio_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_revisions" ADD CONSTRAINT "enterprise_portfolio_revisions_owner_fk" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_portfolios"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_revisions" ADD CONSTRAINT "enterprise_portfolio_revisions_parent_fk" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_portfolio_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_usage_refs" ADD CONSTRAINT "fk_investments_024" FOREIGN KEY ("organization_id","data_mode","portfolio_revision_id","choice_id") REFERENCES "public"."enterprise_portfolio_choices"("organization_id","data_mode","portfolio_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolio_usage_refs" ADD CONSTRAINT "fk_investments_025" FOREIGN KEY ("organization_id","data_mode","usage_revision_id") REFERENCES "public"."enterprise_resource_usage_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolios" ADD CONSTRAINT "enterprise_portfolios_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_portfolios" ADD CONSTRAINT "enterprise_portfolios_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_recipients" ADD CONSTRAINT "fk_investments_012" FOREIGN KEY ("organization_id","data_mode","allocation_revision_id") REFERENCES "public"."enterprise_resource_allocation_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_recipients" ADD CONSTRAINT "fk_investments_013" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_revisions" ADD CONSTRAINT "enterprise_resource_allocation_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_revisions" ADD CONSTRAINT "enterprise_resource_allocation_revisions_owner_fk" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_resource_allocations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_revisions" ADD CONSTRAINT "enterprise_resource_allocation_revisions_parent_fk" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_resource_allocation_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_sources" ADD CONSTRAINT "fk_investments_010" FOREIGN KEY ("organization_id","data_mode","allocation_id") REFERENCES "public"."enterprise_resource_allocations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocation_sources" ADD CONSTRAINT "fk_investments_011" FOREIGN KEY ("organization_id","data_mode","pool_revision_id","source_cost_line_id") REFERENCES "public"."enterprise_resource_cost_lines"("organization_id","data_mode","pool_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocations" ADD CONSTRAINT "enterprise_resource_allocations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_allocations" ADD CONSTRAINT "enterprise_resource_allocations_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_cost_lines" ADD CONSTRAINT "fk_investments_004" FOREIGN KEY ("organization_id","data_mode","pool_revision_id") REFERENCES "public"."enterprise_resource_pool_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_pool_revisions" ADD CONSTRAINT "enterprise_resource_pool_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_pool_revisions" ADD CONSTRAINT "enterprise_resource_pool_revisions_owner_fk" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_resource_pools"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_pool_revisions" ADD CONSTRAINT "enterprise_resource_pool_revisions_parent_fk" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_resource_pool_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_pools" ADD CONSTRAINT "enterprise_resource_pools_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_pools" ADD CONSTRAINT "enterprise_resource_pools_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_identities" ADD CONSTRAINT "enterprise_resource_usage_identities_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_identities" ADD CONSTRAINT "enterprise_resource_usage_identities_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_revisions" ADD CONSTRAINT "enterprise_resource_usage_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_revisions" ADD CONSTRAINT "enterprise_resource_usage_revisions_owner_fk" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."enterprise_resource_usage_identities"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_revisions" ADD CONSTRAINT "enterprise_resource_usage_revisions_parent_fk" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."enterprise_resource_usage_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_source_refs" ADD CONSTRAINT "fk_investments_008" FOREIGN KEY ("organization_id","data_mode","usage_revision_id") REFERENCES "public"."enterprise_resource_usage_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_source_refs" ADD CONSTRAINT "fk_investments_009" FOREIGN KEY ("organization_id","data_mode","source_usage_id") REFERENCES "public"."enterprise_resource_usage_sources"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_sources" ADD CONSTRAINT "fk_investments_005" FOREIGN KEY ("organization_id","data_mode","pool_revision_id") REFERENCES "public"."enterprise_resource_pool_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_sources" ADD CONSTRAINT "fk_investments_006" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_resource_usage_sources" ADD CONSTRAINT "fk_investments_007" FOREIGN KEY ("organization_id","data_mode","service_id","measurement_dataset_revision_id") REFERENCES "public"."measurement_dataset_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION protect_investment_identity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE next_revision record;
BEGIN
 IF (NEW.id,NEW.organization_id,NEW.data_mode,NEW.created_at,NEW.created_by) IS DISTINCT FROM (OLD.id,OLD.organization_id,OLD.data_mode,OLD.created_at,OLD.created_by) OR NEW.updated_at<OLD.updated_at THEN RAISE EXCEPTION 'investment identity is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.current_revision_id IS DISTINCT FROM OLD.current_revision_id THEN
  EXECUTE format('select entity_id,revision_no,parent_revision_id,created_at from %I where id=$1 and organization_id=$2 and data_mode=$3',TG_ARGV[0]) INTO next_revision USING NEW.current_revision_id,NEW.organization_id,NEW.data_mode;
  IF next_revision.entity_id IS DISTINCT FROM NEW.id OR next_revision.revision_no IS DISTINCT FROM OLD.generation+1 OR next_revision.parent_revision_id IS DISTINCT FROM OLD.current_revision_id OR NEW.generation<>OLD.generation+1 OR NEW.updated_at<>next_revision.created_at THEN RAISE EXCEPTION 'investment head requires next fixed revision' USING ERRCODE='23514'; END IF;
 ELSIF NEW.generation<>OLD.generation THEN RAISE EXCEPTION 'generation requires new head' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE FUNCTION validate_investment_revision_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous_no integer;
BEGIN
 IF NEW.parent_revision_id IS NOT NULL THEN
  EXECUTE format('select revision_no from %I where id=$1 and entity_id=$2 and organization_id=$3 and data_mode=$4',TG_TABLE_NAME) INTO previous_no USING NEW.parent_revision_id,NEW.entity_id,NEW.organization_id,NEW.data_mode;
  IF previous_no IS NULL OR NEW.revision_no<>previous_no+1 THEN RAISE EXCEPTION 'revision parent requires preceding number' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
DO $$ DECLARE pair text[]; BEGIN
 FOREACH pair SLICE 1 IN ARRAY ARRAY[
  ['enterprise_resource_pools','enterprise_resource_pool_revisions'],['enterprise_resource_usage_identities','enterprise_resource_usage_revisions'],['enterprise_resource_allocations','enterprise_resource_allocation_revisions'],['enterprise_commercial_contracts','enterprise_commercial_contract_revisions'],['enterprise_portfolios','enterprise_portfolio_revisions'],['enterprise_baseline_mappings','enterprise_baseline_mapping_revisions']
 ] LOOP
  EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (organization_id,data_mode,id,current_revision_id) REFERENCES %I(organization_id,data_mode,entity_id,id) DEFERRABLE INITIALLY DEFERRED',pair[1],pair[1]||'_head_fk',pair[2]);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION protect_investment_identity(%L)',pair[1]||'_head_check',pair[1],pair[2]);
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION validate_investment_revision_parent()',pair[2]||'_parent_check',pair[2]);
  EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',pair[1]||'_no_delete',pair[1]);
 END LOOP;
END; $$;
--> statement-breakpoint
DO $$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY[
 'enterprise_resource_pool_revisions','enterprise_resource_cost_lines','enterprise_resource_usage_sources','enterprise_resource_usage_revisions','enterprise_resource_usage_source_refs','enterprise_resource_allocation_sources','enterprise_resource_allocation_revisions','enterprise_resource_allocation_recipients','enterprise_commercial_contract_revisions','enterprise_commercial_cash_events','enterprise_commercial_source_refs','enterprise_portfolio_revisions','enterprise_portfolio_choices','enterprise_portfolio_dependencies','enterprise_portfolio_resource_refs','enterprise_portfolio_usage_refs','enterprise_portfolio_evaluations','enterprise_portfolio_decisions','enterprise_portfolio_authorizations','enterprise_baseline_mapping_sources','enterprise_baseline_mapping_revisions','enterprise_budget_links','enterprise_allocation_cash_refs'
 ] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision()',name||'_immutable',name);
 END LOOP;
 FOREACH name IN ARRAY ARRAY[
 'enterprise_resource_pools','enterprise_resource_pool_revisions','enterprise_resource_cost_lines','enterprise_resource_usage_sources','enterprise_resource_usage_identities','enterprise_resource_usage_revisions','enterprise_resource_usage_source_refs','enterprise_resource_allocations','enterprise_resource_allocation_sources','enterprise_resource_allocation_revisions','enterprise_resource_allocation_recipients','enterprise_commercial_contracts','enterprise_commercial_contract_revisions','enterprise_commercial_cash_events','enterprise_commercial_source_refs','enterprise_portfolios','enterprise_portfolio_revisions','enterprise_portfolio_choices','enterprise_portfolio_dependencies','enterprise_portfolio_resource_refs','enterprise_portfolio_usage_refs','enterprise_portfolio_evaluations','enterprise_portfolio_decisions','enterprise_portfolio_authorizations','enterprise_portfolio_authorization_heads','enterprise_baseline_mappings','enterprise_baseline_mapping_sources','enterprise_baseline_mapping_revisions','enterprise_budget_allocations','enterprise_budget_links','enterprise_allocation_cash_refs'
 ] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate()',name||'_no_truncate',name);
 END LOOP;
END; $$;
--> statement-breakpoint
ALTER TABLE enterprise_resource_usage_revisions ADD CONSTRAINT fk_resource_usage_exact_source FOREIGN KEY (organization_id,data_mode,pool_revision_id,service_revision_id,kind,source_usage_id) REFERENCES enterprise_resource_usage_sources(organization_id,data_mode,pool_revision_id,service_revision_id,kind,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE FUNCTION validate_resource_allocation_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allocation_revision_id uuid; revision record; source record; total numeric;
BEGIN
 IF TG_TABLE_NAME='enterprise_resource_allocation_revisions' THEN allocation_revision_id=NEW.id; ELSE allocation_revision_id=NEW.allocation_revision_id; END IF;
 SELECT * INTO revision FROM enterprise_resource_allocation_revisions WHERE id=allocation_revision_id;
 SELECT c.*,s.allocation_id INTO source FROM enterprise_resource_cost_lines c JOIN enterprise_resource_allocation_sources s ON s.pool_revision_id=c.pool_revision_id AND s.source_cost_line_id=c.id AND s.organization_id=c.organization_id AND s.data_mode=c.data_mode WHERE s.allocation_id=revision.entity_id AND c.pool_revision_id=revision.pool_revision_id AND c.id=revision.source_cost_line_id;
 IF source.id IS NULL OR source.cost_status<>'calculated' OR source.inclusion<>'included' OR source.currency<>revision.currency OR source.amount::numeric<>revision.total_amount::numeric THEN RAISE EXCEPTION 'allocation requires exact calculated source' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(amount::numeric),0) INTO total FROM enterprise_resource_allocation_recipients recipient WHERE recipient.allocation_revision_id=revision.id;
 IF total+revision.unallocated_amount::numeric<>revision.total_amount::numeric THEN RAISE EXCEPTION 'allocated plus unallocated must conserve source' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER resource_allocation_total_check AFTER INSERT ON enterprise_resource_allocation_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_resource_allocation_conservation();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER resource_allocation_recipient_check AFTER INSERT ON enterprise_resource_allocation_recipients DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_resource_allocation_conservation();
--> statement-breakpoint
ALTER TABLE enterprise_portfolio_revisions ADD CONSTRAINT fk_portfolio_fixed_baseline FOREIGN KEY (organization_id,data_mode,entity_id,baseline_revision_id) REFERENCES enterprise_portfolio_revisions(organization_id,data_mode,entity_id,id) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE enterprise_budget_allocations ADD CONSTRAINT fk_budget_allocation_current FOREIGN KEY (organization_id,data_mode,id,current_link_id) REFERENCES enterprise_budget_links(organization_id,data_mode,allocation_id,id) DEFERRABLE INITIALLY DEFERRED;

--> statement-breakpoint
CREATE FUNCTION validate_portfolio_event_chain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE head uuid; previous uuid; owner uuid;
BEGIN
 PERFORM 1 FROM enterprise_portfolios WHERE id=NEW.portfolio_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
 IF TG_TABLE_NAME='enterprise_portfolio_authorizations' THEN
  SELECT authorization_id INTO head FROM enterprise_portfolio_authorization_heads WHERE portfolio_id=NEW.portfolio_id;
  previous=NEW.supersedes_authorization_id;
  IF previous IS NULL AND EXISTS (SELECT 1 FROM enterprise_portfolio_authorizations WHERE portfolio_id=NEW.portfolio_id) THEN RAISE EXCEPTION 'initial approval_record already exists' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT decision_record_id INTO head FROM enterprise_portfolio_authorization_heads WHERE portfolio_id=NEW.portfolio_id;
  previous=NEW.supersedes_record_id;
  IF previous IS NULL AND EXISTS (SELECT 1 FROM enterprise_portfolio_decisions WHERE portfolio_id=NEW.portfolio_id) THEN RAISE EXCEPTION 'initial portfolio decision already exists' USING ERRCODE='23514'; END IF;
 END IF;
 IF head IS DISTINCT FROM previous THEN RAISE EXCEPTION 'portfolio event requires current head' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER portfolio_authorization_parent_check BEFORE INSERT ON enterprise_portfolio_authorizations FOR EACH ROW EXECUTE FUNCTION validate_portfolio_event_chain();
--> statement-breakpoint
CREATE TRIGGER portfolio_decision_parent_check BEFORE INSERT ON enterprise_portfolio_decisions FOR EACH ROW EXECUTE FUNCTION validate_portfolio_event_chain();
--> statement-breakpoint
CREATE FUNCTION protect_portfolio_event_heads() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event record;
BEGIN
 IF (NEW.organization_id,NEW.data_mode,NEW.portfolio_id) IS DISTINCT FROM (OLD.organization_id,OLD.data_mode,OLD.portfolio_id) THEN RAISE EXCEPTION 'portfolio head identity is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.authorization_id IS DISTINCT FROM OLD.authorization_id THEN
  SELECT portfolio_id,supersedes_authorization_id INTO event FROM enterprise_portfolio_authorizations WHERE id=NEW.authorization_id;
  IF event.portfolio_id IS DISTINCT FROM NEW.portfolio_id OR event.supersedes_authorization_id IS DISTINCT FROM OLD.authorization_id THEN RAISE EXCEPTION 'approval_record head requires next event' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.decision_record_id IS DISTINCT FROM OLD.decision_record_id THEN
  SELECT portfolio_id,supersedes_record_id INTO event FROM enterprise_portfolio_decisions WHERE id=NEW.decision_record_id;
  IF event.portfolio_id IS DISTINCT FROM NEW.portfolio_id OR event.supersedes_record_id IS DISTINCT FROM OLD.decision_record_id THEN RAISE EXCEPTION 'decision head requires next event' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER portfolio_event_head_check BEFORE UPDATE ON enterprise_portfolio_authorization_heads FOR EACH ROW EXECUTE FUNCTION protect_portfolio_event_heads();
--> statement-breakpoint
CREATE TRIGGER portfolio_event_heads_no_delete BEFORE DELETE ON enterprise_portfolio_authorization_heads FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION validate_budget_link_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE approval_record record; allocation record; previous record; current_authorization uuid;
BEGIN
 SELECT * INTO approval_record FROM enterprise_portfolio_authorizations WHERE id=NEW.authorization_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 PERFORM 1 FROM enterprise_portfolios WHERE id=approval_record.portfolio_id FOR UPDATE;
 SELECT authorization_id INTO current_authorization FROM enterprise_portfolio_authorization_heads WHERE portfolio_id=approval_record.portfolio_id;
 SELECT * INTO allocation FROM enterprise_budget_allocations WHERE id=NEW.allocation_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode FOR UPDATE;
 IF approval_record.id IS NULL OR allocation.id IS NULL OR allocation.portfolio_id<>approval_record.portfolio_id OR current_authorization IS DISTINCT FROM NEW.authorization_id OR NEW.portfolio_revision_id<>approval_record.portfolio_revision_id OR (NEW.period_start,NEW.period_end,NEW.time_zone,NEW.currency,NEW.budget_basis) IS DISTINCT FROM (approval_record.period_start,approval_record.period_end,approval_record.time_zone,approval_record.currency,approval_record.budget_basis) OR NEW.amount !~ '^-?[0-9]+(\.[0-9]+)?$' OR NEW.amount::numeric<0 THEN RAISE EXCEPTION 'budget link requires current scoped approval_record and period' USING ERRCODE='23514'; END IF;
 IF NEW.split_group_id IS NULL THEN
  IF NEW.supersedes_link_id IS DISTINCT FROM allocation.current_link_id THEN RAISE EXCEPTION 'budget link requires current allocation head' USING ERRCODE='23514'; END IF;
  IF allocation.current_link_id IS NULL AND EXISTS (SELECT 1 FROM enterprise_budget_links WHERE allocation_id=NEW.allocation_id) THEN RAISE EXCEPTION 'retired allocation cannot restart' USING ERRCODE='23514'; END IF;
  IF NEW.supersedes_link_id IS NOT NULL THEN
   SELECT * INTO previous FROM enterprise_budget_links WHERE id=NEW.supersedes_link_id;
   IF previous.amount::numeric<>NEW.amount::numeric OR previous.currency<>NEW.currency THEN RAISE EXCEPTION 'replacement preserves allocation amount' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  SELECT * INTO previous FROM enterprise_budget_links WHERE id=NEW.supersedes_link_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  IF previous.id IS NULL OR previous.status<>'reserved' OR previous.allocation_id=NEW.allocation_id OR previous.authorization_id<>NEW.authorization_id OR allocation.current_link_id IS NOT NULL OR NEW.amount::numeric<=0 OR EXISTS (SELECT 1 FROM enterprise_budget_links WHERE allocation_id=NEW.allocation_id) THEN RAISE EXCEPTION 'split requires new positive child allocation' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.baseline_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM enterprise_baseline_mapping_revisions mapping JOIN budget_baselines baseline ON baseline.id=mapping.baseline_id AND baseline.project_id=mapping.project_id AND baseline.organization_id=mapping.organization_id JOIN enterprise_baseline_mappings identity ON identity.id=mapping.entity_id AND identity.current_revision_id=mapping.id
  WHERE mapping.id=NEW.baseline_mapping_revision_id AND mapping.organization_id=NEW.organization_id AND mapping.data_mode=NEW.data_mode AND baseline.id=NEW.baseline_id AND baseline.status='approved' AND (mapping.period_start,mapping.period_end,mapping.time_zone,mapping.budget_basis,mapping.currency)=(NEW.period_start,NEW.period_end,NEW.time_zone,NEW.budget_basis,NEW.currency) AND mapping.amount::numeric=NEW.amount::numeric
 ) THEN RAISE EXCEPTION 'link requires exact current approved baseline mapping' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER budget_link_source_check BEFORE INSERT ON enterprise_budget_links FOR EACH ROW EXECUTE FUNCTION validate_budget_link_source();
--> statement-breakpoint
CREATE FUNCTION validate_portfolio_budget_limit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_portfolio_id uuid; approval_record record; total numeric;
BEGIN
 IF TG_TABLE_NAME='enterprise_budget_links' THEN SELECT a.portfolio_id INTO owner_portfolio_id FROM enterprise_budget_allocations a WHERE a.id=NEW.allocation_id;
 ELSE owner_portfolio_id=NEW.portfolio_id; END IF;
 PERFORM 1 FROM enterprise_portfolios p WHERE p.id=owner_portfolio_id FOR UPDATE;
 SELECT approval.* INTO approval_record FROM enterprise_portfolio_authorization_heads head JOIN enterprise_portfolio_authorizations approval ON approval.id=head.authorization_id WHERE head.portfolio_id=owner_portfolio_id;
 IF EXISTS (SELECT 1 FROM enterprise_budget_allocations allocation JOIN enterprise_budget_links link ON link.id=allocation.current_link_id WHERE allocation.portfolio_id=owner_portfolio_id AND link.status IN ('reserved','linked') AND link.authorization_id IS DISTINCT FROM approval_record.id) THEN RAISE EXCEPTION 'active allocations require same current approval_record' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(link.amount::numeric),0) INTO total FROM enterprise_budget_allocations allocation JOIN enterprise_budget_links link ON link.id=allocation.current_link_id WHERE allocation.portfolio_id=owner_portfolio_id AND link.status IN ('reserved','linked');
 IF total>0 AND (approval_record.id IS NULL OR total>approval_record."limit"::numeric) THEN RAISE EXCEPTION 'active allocations exceed approval_record limit' USING ERRCODE='23514'; END IF;
 IF EXISTS (SELECT 1 FROM enterprise_budget_allocations allocation JOIN enterprise_budget_links link ON link.id=allocation.current_link_id WHERE link.status='linked' GROUP BY link.baseline_id HAVING count(*)>1) THEN RAISE EXCEPTION 'approved baseline cannot be linked twice' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER budget_allocation_limit_check AFTER INSERT OR UPDATE ON enterprise_budget_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_portfolio_budget_limit();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER budget_link_limit_check AFTER INSERT ON enterprise_budget_links DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_portfolio_budget_limit();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER authorization_limit_check AFTER UPDATE ON enterprise_portfolio_authorization_heads DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_portfolio_budget_limit();
--> statement-breakpoint
CREATE FUNCTION validate_budget_split_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE previous record; total numeric; children integer; groups integer;
BEGIN
 IF NEW.split_group_id IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO previous FROM enterprise_budget_links WHERE id=NEW.supersedes_link_id;
 SELECT sum(amount::numeric),count(*),count(distinct split_group_id) INTO total,children,groups FROM enterprise_budget_links WHERE supersedes_link_id=previous.id;
 IF total<>previous.amount::numeric OR children<2 OR groups<>1 OR EXISTS (SELECT 1 FROM enterprise_budget_links WHERE supersedes_link_id=previous.id AND split_group_id IS NULL) OR EXISTS (SELECT 1 FROM enterprise_budget_allocations WHERE id=previous.allocation_id AND current_link_id IS NOT NULL) THEN RAISE EXCEPTION 'split children must conserve retired reservation' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER budget_split_total_check AFTER INSERT ON enterprise_budget_links DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_budget_split_conservation();
--> statement-breakpoint
CREATE TRIGGER budget_allocations_no_delete BEFORE DELETE ON enterprise_budget_allocations FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint

CREATE FUNCTION validate_allocation_cash_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fixed_contract record; paid_event record; fixed_link record;
BEGIN
 SELECT * INTO fixed_contract FROM enterprise_commercial_contract_revisions WHERE id=NEW.contract_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 PERFORM 1 FROM enterprise_commercial_contracts WHERE id=fixed_contract.entity_id FOR UPDATE;
 SELECT * INTO paid_event FROM enterprise_commercial_cash_events WHERE contract_revision_id=NEW.contract_revision_id AND id=NEW.cash_event_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 SELECT link.* INTO fixed_link FROM enterprise_budget_allocations allocation JOIN enterprise_budget_links link ON link.id=allocation.current_link_id WHERE allocation.id=NEW.allocation_id AND allocation.organization_id=NEW.organization_id AND allocation.data_mode=NEW.data_mode;
 IF fixed_contract.id IS NULL OR paid_event.id IS NULL OR paid_event.payment_status<>'paid' OR NOT ((NEW.data_mode='customer' AND fixed_contract.status='executed' AND paid_event.confidence='confirmed') OR (NEW.data_mode='demo' AND fixed_contract.status IN ('hypothesis','quote') AND paid_event.confidence='hypothesis')) OR paid_event.kind<>'payment' OR fixed_link.id IS NULL OR fixed_link.status<>'linked' OR paid_event.currency<>fixed_link.currency OR paid_event.at<fixed_link.period_start OR paid_event.at>=fixed_link.period_end THEN RAISE EXCEPTION 'cash reference requires fixed confirmed paid source and linked allocation' USING ERRCODE='23514'; END IF;
 IF EXISTS (SELECT 1 FROM enterprise_allocation_cash_refs prior JOIN enterprise_commercial_contract_revisions origin ON origin.id=prior.contract_revision_id WHERE origin.entity_id=fixed_contract.entity_id AND prior.cash_event_id=NEW.cash_event_id AND prior.organization_id=NEW.organization_id AND prior.data_mode=NEW.data_mode) THEN RAISE EXCEPTION 'same contract payment cannot be counted twice' USING ERRCODE='23514'; END IF;
 IF NEW.data_mode='customer' AND NOT EXISTS (
  SELECT 1 FROM enterprise_commercial_source_refs ref
   JOIN enterprise_applicability_revisions applicability ON applicability.scope_key=ref.scope_key AND applicability.id=ref.applicability_id AND applicability.evidence_revision_id=ref.evidence_revision_id
   JOIN enterprise_evidence_revisions evidence ON evidence.scope_key=ref.scope_key AND evidence.id=ref.evidence_revision_id
   JOIN enterprise_evidence_capture_revisions capture ON capture.scope_key=evidence.scope_key AND capture.id=evidence.capture_revision_id
   JOIN enterprise_evidence_source_controls control ON control.scope_key=evidence.scope_key AND control.source_revision_id=evidence.source_revision_id
   JOIN enterprise_evidence_rights_revisions rights ON rights.scope_key=control.scope_key AND rights.id=control.current_rights_revision_id
  WHERE ref.contract_revision_id=NEW.contract_revision_id AND applicability.status='exact' AND applicability.reviewed_as='executed_customer_contract' AND applicability.target_type='commercial_contract' AND applicability.target_entity_id=fixed_contract.entity_id AND applicability.target_revision_id=fixed_contract.id AND evidence.source_kind='commercial_contract' AND evidence.synthetic_dependency=false AND evidence.payload->>'completeness'='complete' AND capture.capture_mode='stored' AND capture.storage_kind='native' AND control.state='available' AND rights.payload->'permissions'->>'read'='allowed' AND rights.payload->'permissions'->>'store'='allowed' AND rights.payload->'permissions'->>'process'='allowed'
 ) THEN RAISE EXCEPTION 'paid source requires fixed customer proof and current rights' USING ERRCODE='23514'; END IF;
 IF NEW.data_mode='demo' AND EXISTS (SELECT 1 FROM enterprise_commercial_source_refs WHERE contract_revision_id=NEW.contract_revision_id) AND EXISTS (SELECT 1 FROM enterprise_commercial_source_refs ref JOIN enterprise_evidence_revisions evidence ON evidence.scope_key=ref.scope_key AND evidence.id=ref.evidence_revision_id LEFT JOIN enterprise_evidence_source_controls control ON control.scope_key=evidence.scope_key AND control.source_revision_id=evidence.source_revision_id LEFT JOIN enterprise_evidence_rights_revisions rights ON rights.scope_key=control.scope_key AND rights.id=control.current_rights_revision_id WHERE ref.contract_revision_id=NEW.contract_revision_id AND (control.state IS DISTINCT FROM 'available' OR rights.payload->'permissions'->>'read' IS DISTINCT FROM 'allowed' OR rights.payload->'permissions'->>'store' IS DISTINCT FROM 'allowed' OR rights.payload->'permissions'->>'process' IS DISTINCT FROM 'allowed')) THEN RAISE EXCEPTION 'mock protected source requires current rights' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER allocation_cash_source_check BEFORE INSERT ON enterprise_allocation_cash_refs FOR EACH ROW EXECUTE FUNCTION validate_allocation_cash_source();
