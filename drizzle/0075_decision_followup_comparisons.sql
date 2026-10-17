CREATE TABLE "enterprise_decision_application_coverages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"decision_record_id" uuid NOT NULL,
	"execution_plan_revision_id" uuid NOT NULL,
	"execution_observation_revision_id" uuid NOT NULL,
	"producer_event_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_decision_application_coverage_envelope" CHECK ("enterprise_decision_application_coverages"."data_mode" in ('demo','customer') and "enterprise_decision_application_coverages"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "enterprise_decision_followup_comparisons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"decision_record_id" uuid NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"evaluation_fingerprint" text NOT NULL,
	"parent_comparison_id" uuid,
	"logical_command_id" text NOT NULL,
	"command_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_decision_followup_comparison_envelope" CHECK ("enterprise_decision_followup_comparisons"."data_mode" in ('demo','customer') and "enterprise_decision_followup_comparisons"."payload_hash" ~ '^[a-f0-9]{64}$' and "enterprise_decision_followup_comparisons"."command_hash" ~ '^[a-f0-9]{64}$' and "enterprise_decision_followup_comparisons"."evaluation_fingerprint" ~ '^[a-f0-9]{64}$' and ("enterprise_decision_followup_comparisons"."parent_comparison_id" is null or "enterprise_decision_followup_comparisons"."parent_comparison_id"<>"enterprise_decision_followup_comparisons"."id"))
);
--> statement-breakpoint
CREATE TABLE "enterprise_decision_value_attributions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"comparison_id" uuid NOT NULL,
	"value_claim_revision_id" uuid NOT NULL,
	"effect_key" text NOT NULL,
	"logical_command_id" text NOT NULL,
	"command_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_decision_value_attribution_envelope" CHECK ("enterprise_decision_value_attributions"."data_mode" in ('demo','customer') and "enterprise_decision_value_attributions"."payload_hash" ~ '^[a-f0-9]{64}$' and "enterprise_decision_value_attributions"."command_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "enterprise_decision_value_effect_owners" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"effect_key" text NOT NULL,
	"case_id" uuid NOT NULL,
	"value_entity_id" uuid NOT NULL,
	CONSTRAINT "ck_decision_value_effect_owner_mode" CHECK ("enterprise_decision_value_effect_owners"."data_mode" in ('demo','customer') and "enterprise_decision_value_effect_owners"."effect_key" ~ '^effect:[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "enterprise_decision_application_coverages" ADD CONSTRAINT "enterprise_decision_application_coverages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_application_coverages" ADD CONSTRAINT "enterprise_decision_application_coverages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_followup_comparisons" ADD CONSTRAINT "enterprise_decision_followup_comparisons_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_followup_comparisons" ADD CONSTRAINT "enterprise_decision_followup_comparisons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_value_attributions" ADD CONSTRAINT "enterprise_decision_value_attributions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_value_attributions" ADD CONSTRAINT "enterprise_decision_value_attributions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_decision_value_effect_owners" ADD CONSTRAINT "enterprise_decision_value_effect_owners_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_application_coverage_scope" ON "enterprise_decision_application_coverages" USING btree ("organization_id","data_mode","service_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_application_coverage_event" ON "enterprise_decision_application_coverages" USING btree ("organization_id","data_mode","case_id","producer_event_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_followup_comparison_scope" ON "enterprise_decision_followup_comparisons" USING btree ("organization_id","data_mode","service_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_followup_comparison_command" ON "enterprise_decision_followup_comparisons" USING btree ("organization_id","data_mode","case_id","created_by","logical_command_id");--> statement-breakpoint
CREATE INDEX "ix_decision_followup_comparison_candidates" ON "enterprise_decision_followup_comparisons" USING btree ("organization_id","data_mode","case_id","decision_record_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_value_attribution_scope" ON "enterprise_decision_value_attributions" USING btree ("organization_id","data_mode","service_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_value_attribution_command" ON "enterprise_decision_value_attributions" USING btree ("organization_id","data_mode","case_id","created_by","logical_command_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_decision_value_effect_owner" ON "enterprise_decision_value_effect_owners" USING btree ("organization_id","data_mode","effect_key");
--> statement-breakpoint
CREATE FUNCTION validate_decision_followup_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb:=NEW.payload; chosen enterprise_decision_records%ROWTYPE; fixed_case enterprise_decision_case_revisions%ROWTYPE; plan enterprise_workflow_revisions%ROWTYPE; obs observation_revisions%ROWTYPE; cmp enterprise_decision_followup_comparisons%ROWTYPE; claim observation_revisions%ROWTYPE;
BEGIN
 IF (d->>'id')::uuid IS DISTINCT FROM NEW.id OR (d->>'organizationId')::uuid IS DISTINCT FROM NEW.organization_id OR d->>'dataMode' IS DISTINCT FROM NEW.data_mode OR d->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR (d->>'createdBy')::uuid IS DISTINCT FROM NEW.created_by OR (d->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR d->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR NEW.data_mode<>'demo' OR d->>'schemaVersion' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'fixed synthetic followup envelope required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='enterprise_decision_value_attributions' THEN
  SELECT * INTO cmp FROM enterprise_decision_followup_comparisons WHERE id=NEW.comparison_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND case_id=NEW.case_id;
  IF NOT FOUND OR d->>'comparisonPayloadHash' IS DISTINCT FROM cmp.payload_hash OR (d->>'comparisonId')::uuid IS DISTINCT FROM NEW.comparison_id OR (d->>'serviceId')::uuid IS DISTINCT FROM NEW.service_id OR d->>'effectKey' IS DISTINCT FROM NEW.effect_key OR d->>'commandHash' IS DISTINCT FROM NEW.command_hash OR d->>'logicalCommandId' IS DISTINCT FROM NEW.logical_command_id OR d->>'policyVersion' IS DISTINCT FROM 'decision-value-attribution/1' THEN RAISE EXCEPTION 'matching fixed comparison attribution required' USING ERRCODE='23514'; END IF;
  SELECT * INTO claim FROM observation_revisions WHERE id=NEW.value_claim_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND record_kind='value_claim';
  IF NOT FOUND OR claim.payload_hash IS DISTINCT FROM d->>'valueClaimPayloadHash' OR claim.payload->>'effectKey' IS DISTINCT FROM NEW.effect_key OR claim.payload->>'duplicateResolution' IS DISTINCT FROM d->>'resolution' OR claim.payload->>'state'='finance_confirmed' OR (d->>'valueEntityId')::uuid IS DISTINCT FROM claim.entity_id THEN RAISE EXCEPTION 'matching synthetic reviewed value required' USING ERRCODE='23514'; END IF;
  IF d->>'resolution'='representative' AND (claim.payload->>'state'<>'reviewed' OR NOT EXISTS(SELECT 1 FROM enterprise_decision_value_effect_owners WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND effect_key=NEW.effect_key AND case_id=NEW.case_id AND value_entity_id=claim.entity_id)) THEN RAISE EXCEPTION 'one reviewed representative effect owner required' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO chosen FROM enterprise_decision_records WHERE id=NEW.decision_record_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND selection_type='select';
 IF NOT FOUND THEN RAISE EXCEPTION 'fixed selection required' USING ERRCODE='23514'; END IF;
 SELECT * INTO fixed_case FROM enterprise_decision_case_revisions WHERE id=chosen.case_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND case_id=NEW.case_id;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(fixed_case.payload->'targets') t WHERE t->>'type'='service' AND (t->>'serviceId')::uuid=NEW.service_id) THEN RAISE EXCEPTION 'matching case and service required' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='enterprise_decision_application_coverages' THEN
  IF d->>'policyVersion' IS DISTINCT FROM 'decision-application-coverage/1' OR (d->>'serviceId')::uuid IS DISTINCT FROM NEW.service_id OR (d->>'caseId')::uuid IS DISTINCT FROM NEW.case_id OR (d->>'decisionRecordId')::uuid IS DISTINCT FROM NEW.decision_record_id OR (d->>'executionPlanRevisionId')::uuid IS DISTINCT FROM NEW.execution_plan_revision_id OR (d->>'executionObservationRevisionId')::uuid IS DISTINCT FROM NEW.execution_observation_revision_id OR d->>'producerEventKey' IS DISTINCT FROM NEW.producer_event_key OR d->>'appliedCount' !~ '^[0-9]+$' OR d->>'targetCount' !~ '^[0-9]+$' OR (d->>'targetCount')::numeric<=0 OR (d->>'appliedCount')::numeric>(d->>'targetCount')::numeric OR length(btrim(d->>'countUnit')) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'explicit coverage counts and source pins required' USING ERRCODE='23514'; END IF;
  SELECT * INTO plan FROM enterprise_workflow_revisions WHERE id=NEW.execution_plan_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND kind='execution_plan' AND decision_record_id=chosen.id;
  IF NOT FOUND OR NOT(plan.payload->'fields'->'observationRevisionIds' ? NEW.execution_observation_revision_id::text) THEN RAISE EXCEPTION 'fixed execution coverage membership required' USING ERRCODE='23514'; END IF;
  SELECT * INTO obs FROM observation_revisions WHERE id=NEW.execution_observation_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND record_kind='execution_observation';
  IF NOT FOUND OR obs.payload->>'executionPlanId' IS DISTINCT FROM plan.entity_id::text OR (d->>'actualAppliedAt')::timestamptz>(obs.payload->>'occurredAt')::timestamptz THEN RAISE EXCEPTION 'fixed application timestamp required' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM enterprise_fact_records f WHERE f.id=(d->>'sourceFactRevisionId')::uuid AND f.organization_id=NEW.organization_id AND f.data_mode=NEW.data_mode AND f.source_id=d->>'sourceId' AND f.source_record_key=d->>'sourceRecordKey' AND f.source_revision=d->>'sourceRevision' AND f.payload_hash=d->>'sourceFactPayloadHash' AND f.kind='execution' AND f.payload->'data'->>'appliedAt'=d->>'actualAppliedAt') THEN RAISE EXCEPTION 'fixed execution fact required' USING ERRCODE='23514'; END IF;
 ELSE
  IF d->>'policyVersion' IS DISTINCT FROM 'decision-followup-comparison/1' OR (d->'result'->'basis'->>'serviceId')::uuid IS DISTINCT FROM NEW.service_id OR (d->>'caseRevisionId')::uuid IS DISTINCT FROM chosen.case_revision_id OR NEW.case_revision_id IS DISTINCT FROM chosen.case_revision_id OR NEW.evaluation_run_id IS DISTINCT FROM chosen.evaluation_run_id OR d->>'evaluationFingerprint' IS DISTINCT FROM NEW.evaluation_fingerprint OR d->>'commandHash' IS DISTINCT FROM NEW.command_hash OR d->'selection'->>'logicalCommandId' IS DISTINCT FROM NEW.logical_command_id OR d->'result'->'claimEligibility' IS DISTINCT FROM '{"causalEffect":false,"realizedSavings":false,"financeConfirmed":false}'::jsonb THEN RAISE EXCEPTION 'fixed comparison selection and bounded claim eligibility required' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM enterprise_decision_evaluations e WHERE e.id=NEW.evaluation_run_id AND e.organization_id=NEW.organization_id AND e.data_mode=NEW.data_mode AND e.case_revision_id=NEW.case_revision_id AND e.fingerprint=NEW.evaluation_fingerprint) THEN RAISE EXCEPTION 'fixed evaluation fingerprint required' USING ERRCODE='23514'; END IF;
  IF NEW.parent_comparison_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_decision_followup_comparisons p WHERE p.id=NEW.parent_comparison_id AND p.organization_id=NEW.organization_id AND p.data_mode=NEW.data_mode AND p.service_id=NEW.service_id AND p.case_id=NEW.case_id AND p.decision_record_id=NEW.decision_record_id AND p.evaluation_fingerprint=NEW.evaluation_fingerprint) THEN RAISE EXCEPTION 'immutable matching comparison parent required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER decision_followup_comparison_validate BEFORE INSERT ON enterprise_decision_followup_comparisons FOR EACH ROW EXECUTE FUNCTION validate_decision_followup_document();
--> statement-breakpoint
CREATE TRIGGER decision_application_coverage_validate BEFORE INSERT ON enterprise_decision_application_coverages FOR EACH ROW EXECUTE FUNCTION validate_decision_followup_document();
--> statement-breakpoint
CREATE TRIGGER decision_value_attribution_validate BEFORE INSERT ON enterprise_decision_value_attributions FOR EACH ROW EXECUTE FUNCTION validate_decision_followup_document();
--> statement-breakpoint
CREATE TRIGGER decision_followup_comparison_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_followup_comparisons FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER decision_application_coverage_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_application_coverages FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER decision_value_attribution_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_value_attributions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER decision_value_effect_owner_immutable BEFORE UPDATE OR DELETE ON enterprise_decision_value_effect_owners FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE FUNCTION require_decision_followup_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected text;
BEGIN
 expected:=CASE TG_TABLE_NAME WHEN 'enterprise_decision_followup_comparisons' THEN 'enterprise.followup_comparison_recorded' WHEN 'enterprise_decision_application_coverages' THEN 'enterprise.application_coverage_recorded' ELSE 'enterprise.value_attribution_recorded' END;
 IF NOT EXISTS(SELECT 1 FROM audit_events WHERE organization_id=NEW.organization_id AND actor_user_id=NEW.created_by AND action=expected AND target_id=NEW.id::text AND after_revision_id=NEW.id) THEN RAISE EXCEPTION 'followup write and audit must share transaction' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER decision_followup_comparison_audit AFTER INSERT ON enterprise_decision_followup_comparisons DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_decision_followup_audit();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER decision_application_coverage_audit AFTER INSERT ON enterprise_decision_application_coverages DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_decision_followup_audit();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER decision_value_attribution_audit AFTER INSERT ON enterprise_decision_value_attributions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_decision_followup_audit();
