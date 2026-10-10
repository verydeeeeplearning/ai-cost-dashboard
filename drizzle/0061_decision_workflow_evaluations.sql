CREATE TABLE "enterprise_decision_evaluation_tca_inputs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"alternative_revision_id" uuid NOT NULL,
	"tca_run_id" uuid NOT NULL,
	"tca_fingerprint" text NOT NULL,
	CONSTRAINT "pk_decision_evaluation_tca_inputs" PRIMARY KEY("evaluation_run_id","alternative_revision_id","tca_run_id"),
	CONSTRAINT "ck_decision_tca_fingerprint" CHECK ("enterprise_decision_evaluation_tca_inputs"."tca_fingerprint" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "enterprise_decision_evaluations" DROP CONSTRAINT "ck_enterprise_evaluation_format";--> statement-breakpoint
ALTER TABLE "enterprise_decision_evaluation_tca_inputs" ADD CONSTRAINT "fk_decision_tca_evaluation" FOREIGN KEY ("organization_id","case_revision_id","data_mode","evaluation_run_id") REFERENCES "public"."enterprise_decision_evaluations"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_evaluation_tca_inputs" ADD CONSTRAINT "fk_decision_tca_alternative" FOREIGN KEY ("organization_id","case_revision_id","data_mode","alternative_revision_id") REFERENCES "public"."enterprise_decision_alternative_revisions"("organization_id","case_revision_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_evaluation_tca_inputs" ADD CONSTRAINT "fk_decision_tca_run" FOREIGN KEY ("organization_id","data_mode","tca_run_id") REFERENCES "public"."tca_evaluations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_decision_tca_source" ON "enterprise_decision_evaluation_tca_inputs" USING btree ("organization_id","data_mode","tca_run_id","evaluation_run_id");--> statement-breakpoint
ALTER TABLE "enterprise_decision_evaluations" ADD CONSTRAINT "ck_enterprise_evaluation_format" CHECK ("enterprise_decision_evaluations"."version" = 1 and (("enterprise_decision_evaluations"."format" = 'ai-cost-dashboard/decision-evaluation' and "enterprise_decision_evaluations"."engine_version" = 'enterprise-decision-1.0.0') or ("enterprise_decision_evaluations"."format" = 'ai-cost-dashboard/decision-workflow-evaluation' and "enterprise_decision_evaluations"."engine_version" = 'decision-workflow/1')));