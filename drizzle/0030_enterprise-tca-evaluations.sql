CREATE TABLE "tca_evaluations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"ledger_revision_id" uuid NOT NULL,
	"definition_revision_id" uuid,
	"definition_service_id" uuid,
	"engine_version" text NOT NULL,
	"policy_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"result_hash" text NOT NULL,
	"fingerprint" text NOT NULL,
	"document" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_tca_evaluation_mode" CHECK ("tca_evaluations"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_tca_evaluation_definition" CHECK (("tca_evaluations"."definition_revision_id" is null)=("tca_evaluations"."definition_service_id" is null)),
	CONSTRAINT "ck_tca_evaluation_versions" CHECK ("tca_evaluations"."engine_version"='tca-1.0.0' and "tca_evaluations"."policy_version"='tca-recognition/1' and "tca_evaluations"."document"->>'format'='ai-cost-dashboard/result' and ("tca_evaluations"."document"->>'version')::integer=3),
	CONSTRAINT "ck_tca_evaluation_hashes" CHECK ("tca_evaluations"."input_hash" ~ '^[a-f0-9]{64}$' and "tca_evaluations"."result_hash" ~ '^[a-f0-9]{64}$' and "tca_evaluations"."fingerprint" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "tca_evaluations" ADD CONSTRAINT "tca_evaluations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_evaluations" ADD CONSTRAINT "tca_evaluations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_evaluations" ADD CONSTRAINT "fk_tca_evaluation_boundary" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_evaluations" ADD CONSTRAINT "fk_tca_evaluation_ledger" FOREIGN KEY ("organization_id","data_mode","ledger_revision_id","boundary_revision_id") REFERENCES "public"."tca_ledger_revisions"("organization_id","data_mode","id","boundary_revision_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tca_evaluations" ADD CONSTRAINT "fk_tca_evaluation_definition" FOREIGN KEY ("organization_id","data_mode","definition_service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_evaluation_scope" ON "tca_evaluations" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_tca_evaluation_input" ON "tca_evaluations" USING btree ("organization_id","data_mode","engine_version","policy_version","input_hash");
--> statement-breakpoint
CREATE TRIGGER tca_evaluation_immutable BEFORE UPDATE OR DELETE ON tca_evaluations FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER tca_evaluation_no_truncate BEFORE TRUNCATE ON tca_evaluations FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
