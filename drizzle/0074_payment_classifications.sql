CREATE TABLE "enterprise_payment_classifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"case_revision_id" uuid NOT NULL,
	"evaluation_run_id" uuid NOT NULL,
	"evaluation_fingerprint" text NOT NULL,
	"parent_classification_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_payment_classification_version" CHECK ("enterprise_payment_classifications"."schema_version"=1 and "enterprise_payment_classifications"."payload_hash" ~ '^[a-f0-9]{64}$' and "enterprise_payment_classifications"."evaluation_fingerprint" ~ '^[a-f0-9]{64}$' and "enterprise_payment_classifications"."data_mode" in ('demo','customer') and ("enterprise_payment_classifications"."parent_classification_id" is null or "enterprise_payment_classifications"."parent_classification_id"<>"enterprise_payment_classifications"."id"))
);
--> statement-breakpoint
ALTER TABLE "enterprise_payment_classifications" ADD CONSTRAINT "enterprise_payment_classifications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_payment_classifications" ADD CONSTRAINT "enterprise_payment_classifications_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_payment_classifications" ADD CONSTRAINT "fk_payment_classification_case" FOREIGN KEY ("organization_id","case_revision_id","data_mode") REFERENCES "public"."enterprise_decision_case_revisions"("organization_id","id","data_mode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_payment_classification_fixed_scope" ON "enterprise_payment_classifications" USING btree ("organization_id","data_mode","case_revision_id","evaluation_run_id","evaluation_fingerprint","id");--> statement-breakpoint
ALTER TABLE "enterprise_payment_classifications" ADD CONSTRAINT "fk_payment_classification_parent" FOREIGN KEY ("organization_id","data_mode","case_revision_id","evaluation_run_id","evaluation_fingerprint","parent_classification_id") REFERENCES "public"."enterprise_payment_classifications"("organization_id","data_mode","case_revision_id","evaluation_run_id","evaluation_fingerprint","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_payment_classification_candidates" ON "enterprise_payment_classifications" USING btree ("organization_id","data_mode","evaluation_run_id","created_at");
--> statement-breakpoint
CREATE FUNCTION validate_payment_classification() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb:=NEW.payload; line jsonb; contract enterprise_commercial_contract_revisions%ROWTYPE; event jsonb;
BEGIN
 IF NOT(d ?& ARRAY['id','organizationId','dataMode','schemaVersion','policyVersion','caseRevisionId','evaluationRunId','evaluationFingerprint','parentClassificationId','payloadHash','lines','createdAt','createdBy','syntheticDependency']) OR d-ARRAY['id','organizationId','dataMode','schemaVersion','policyVersion','caseRevisionId','evaluationRunId','evaluationFingerprint','parentClassificationId','payloadHash','lines','createdAt','createdBy','syntheticDependency']<>'{}'::jsonb OR (d->>'id')::uuid IS DISTINCT FROM NEW.id OR (d->>'organizationId')::uuid IS DISTINCT FROM NEW.organization_id OR d->>'dataMode' IS DISTINCT FROM NEW.data_mode OR (d->>'schemaVersion')::integer IS DISTINCT FROM NEW.schema_version OR d->>'policyVersion' IS DISTINCT FROM 'fixed-payment-classification/1' OR (d->>'caseRevisionId')::uuid IS DISTINCT FROM NEW.case_revision_id OR (d->>'evaluationRunId')::uuid IS DISTINCT FROM NEW.evaluation_run_id OR d->>'evaluationFingerprint' IS DISTINCT FROM NEW.evaluation_fingerprint OR (d->>'parentClassificationId')::uuid IS DISTINCT FROM NEW.parent_classification_id OR d->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR (d->>'createdBy')::uuid IS DISTINCT FROM NEW.created_by OR (d->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR d->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR NEW.data_mode<>'demo' THEN RAISE EXCEPTION 'payment classification metadata and synthetic scope required' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM enterprise_decision_evaluations e WHERE e.id=NEW.evaluation_run_id AND e.organization_id=NEW.organization_id AND e.data_mode=NEW.data_mode AND e.case_revision_id=NEW.case_revision_id AND e.fingerprint=NEW.evaluation_fingerprint) THEN RAISE EXCEPTION 'matching fixed evaluation required' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(d->'lines')<>'array' OR jsonb_array_length(d->'lines') NOT BETWEEN 1 AND 10000 OR EXISTS(SELECT 1 FROM jsonb_array_elements(d->'lines') l GROUP BY lower(l->>'contractRevisionId'),l->>'cashEventId' HAVING count(*)>1) THEN RAISE EXCEPTION 'unique payment classification lines required' USING ERRCODE='23514'; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(d->'lines') LOOP
  IF NOT(line ?& ARRAY['contractRevisionId','cashEventId','phase','nature','evidence','reason']) OR line-ARRAY['contractRevisionId','cashEventId','phase','nature','evidence','reason']<>'{}'::jsonb OR line->>'phase' IS NULL OR line->>'phase' NOT IN ('initial','ongoing','unknown') OR line->>'nature' IS NULL OR line->>'nature' NOT IN ('capital','operating','unknown') OR line->>'reason' IS NULL OR length(btrim(line->>'reason')) NOT BETWEEN 1 AND 2000 OR jsonb_typeof(line->'evidence')<>'array' OR jsonb_array_length(line->'evidence')=0 THEN RAISE EXCEPTION 'independent dimensions and fixed evidence required' USING ERRCODE='23514'; END IF;
  SELECT * INTO contract FROM enterprise_commercial_contract_revisions c WHERE c.id=(line->>'contractRevisionId')::uuid AND c.organization_id=NEW.organization_id AND c.data_mode=NEW.data_mode;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM enterprise_decision_evaluation_alternatives r JOIN enterprise_decision_alternative_revisions a ON a.id=r.alternative_revision_id CROSS JOIN LATERAL jsonb_array_elements(a.payload->'components') component WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.evaluation_run_id=NEW.evaluation_run_id AND r.case_revision_id=NEW.case_revision_id AND component->'target'->>'type'='contract' AND (component->'target'->>'contractRevisionId')::uuid=contract.id) THEN RAISE EXCEPTION 'fixed alternative contract required' USING ERRCODE='23514'; END IF;
  SELECT value INTO event FROM jsonb_array_elements(contract.payload->'paymentEvents') WHERE value->>'id'=line->>'cashEventId';
  IF NOT FOUND OR event->>'kind'<>'payment' THEN RAISE EXCEPTION 'fixed payment event required, other cash kinds unsupported' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER validate_payment_classification BEFORE INSERT ON enterprise_payment_classifications FOR EACH ROW EXECUTE FUNCTION validate_payment_classification();
--> statement-breakpoint
CREATE TRIGGER payment_classification_immutable BEFORE UPDATE OR DELETE ON enterprise_payment_classifications FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
