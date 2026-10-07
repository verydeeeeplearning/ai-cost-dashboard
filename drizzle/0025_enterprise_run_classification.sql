CREATE TABLE "enterprise_decision_run_classification_refs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"binding_revision_id" uuid NOT NULL,
	CONSTRAINT "enterprise_decision_run_classification_refs_alternative_revision_id_component_id_binding_revision_id_pk" PRIMARY KEY("alternative_revision_id","component_id","binding_revision_id")
);

--> statement-breakpoint

ALTER TABLE "enterprise_decision_run_classification_refs" ADD CONSTRAINT "fk_decision_classification_component" FOREIGN KEY ("organization_id","alternative_revision_id","data_mode","component_id") REFERENCES "public"."enterprise_decision_alternative_components"("organization_id","alternative_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

ALTER TABLE "enterprise_decision_run_classification_refs" ADD CONSTRAINT "fk_decision_classification_binding" FOREIGN KEY ("organization_id","data_mode","binding_revision_id") REFERENCES "public"."service_workload_binding_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER enterprise_decision_run_classification_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_run_classification_refs FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER enterprise_decision_run_classification_no_truncate BEFORE TRUNCATE ON enterprise_decision_run_classification_refs FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
