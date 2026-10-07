CREATE TABLE "enterprise_review_export_artifacts" (
	"receipt_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"mime_type" text NOT NULL,
	"artifact_base64" text NOT NULL,
	"byte_length" integer NOT NULL,
	"content_hash" text NOT NULL,
	CONSTRAINT "ck_review_export_artifact_bytes" CHECK ("enterprise_review_export_artifacts"."byte_length">0 and "enterprise_review_export_artifacts"."byte_length"<=10485760 and octet_length(decode("enterprise_review_export_artifacts"."artifact_base64",'base64'))="enterprise_review_export_artifacts"."byte_length" and "enterprise_review_export_artifacts"."content_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_review_export_artifact_mime" CHECK ("enterprise_review_export_artifacts"."mime_type" in ('application/pdf','text/csv'||chr(59)||' charset=utf-8'))
);
--> statement-breakpoint
CREATE TABLE "enterprise_review_export_receipts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"logical_command_id" uuid NOT NULL,
	"command_hash" text NOT NULL,
	"report_kind" text NOT NULL,
	"portfolio_evaluation_id" uuid,
	"decision_evaluation_id" uuid,
	"tca_evaluation_id" uuid,
	"economic_revision_id" uuid,
	"economic_service_id" uuid,
	"fixed_fingerprint" text NOT NULL,
	"projection_hash" text NOT NULL,
	"content_hash" text NOT NULL,
	"artifact_format" text NOT NULL,
	"projection" text NOT NULL,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_review_export_economic_service" CHECK (("economic_revision_id" is null)=("economic_service_id" is null)),
	CONSTRAINT "ck_review_export_scope" CHECK ("enterprise_review_export_receipts"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_review_export_kind" CHECK ("enterprise_review_export_receipts"."report_kind" in ('portfolio','decision','tca','economic') and num_nonnulls("enterprise_review_export_receipts"."portfolio_evaluation_id","enterprise_review_export_receipts"."decision_evaluation_id","enterprise_review_export_receipts"."tca_evaluation_id","enterprise_review_export_receipts"."economic_revision_id")=1 and ("enterprise_review_export_receipts"."report_kind"='portfolio')=("enterprise_review_export_receipts"."portfolio_evaluation_id" is not null) and ("enterprise_review_export_receipts"."report_kind"='decision')=("enterprise_review_export_receipts"."decision_evaluation_id" is not null) and ("enterprise_review_export_receipts"."report_kind"='tca')=("enterprise_review_export_receipts"."tca_evaluation_id" is not null) and ("enterprise_review_export_receipts"."report_kind"='economic')=("enterprise_review_export_receipts"."economic_revision_id" is not null)),
	CONSTRAINT "ck_review_export_policy" CHECK ("enterprise_review_export_receipts"."artifact_format" in ('csv','pdf') and "enterprise_review_export_receipts"."projection" in ('full','restricted')),
	CONSTRAINT "ck_review_export_hashes" CHECK ("enterprise_review_export_receipts"."command_hash" ~ '^[a-f0-9]{64}$' and "enterprise_review_export_receipts"."fixed_fingerprint" ~ '^[a-f0-9]{64}$' and "enterprise_review_export_receipts"."projection_hash" ~ '^[a-f0-9]{64}$' and "enterprise_review_export_receipts"."content_hash" ~ '^[a-f0-9]{64}$' and "enterprise_review_export_receipts"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_review_export_scope" ON "enterprise_review_export_receipts" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_review_export_command" ON "enterprise_review_export_receipts" USING btree ("organization_id","data_mode","actor_user_id","logical_command_id");--> statement-breakpoint
ALTER TABLE "enterprise_review_export_artifacts" ADD CONSTRAINT "fk_review_export_artifact" FOREIGN KEY ("organization_id","data_mode","receipt_id") REFERENCES "public"."enterprise_review_export_receipts"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_export_receipts" ADD CONSTRAINT "enterprise_review_export_receipts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_export_receipts" ADD CONSTRAINT "enterprise_review_export_receipts_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_export_receipts" ADD CONSTRAINT "fk_review_export_portfolio" FOREIGN KEY ("organization_id","data_mode","portfolio_evaluation_id") REFERENCES "public"."enterprise_portfolio_evaluations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_export_receipts" ADD CONSTRAINT "fk_review_export_decision" FOREIGN KEY ("organization_id","data_mode","decision_evaluation_id") REFERENCES "public"."enterprise_decision_evaluations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_export_receipts" ADD CONSTRAINT "fk_review_export_tca" FOREIGN KEY ("organization_id","data_mode","tca_evaluation_id") REFERENCES "public"."tca_evaluations"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_review_export_receipts" ADD CONSTRAINT "fk_review_export_economic" FOREIGN KEY ("organization_id","data_mode","economic_service_id","economic_revision_id") REFERENCES "public"."observation_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;

--> statement-breakpoint
CREATE FUNCTION validate_review_export_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb := NEW.payload; fixed jsonb; expected_run uuid; expected_fingerprint text; expected_keys text[];
BEGIN
 SELECT array_agg(k ORDER BY k) INTO expected_keys FROM jsonb_object_keys(p) k;
 IF expected_keys IS DISTINCT FROM ARRAY['actorUserId','artifactFormat','commandHash','contentHash','createdAt','dataMode','engineRefs','fixed','format','id','logicalCommandId','organizationId','outputPolicy','projectionHash','returnPosition','storageReference','syntheticDependency','version']
 OR (p->>'format',p->>'version',p->>'id',p->>'organizationId',p->>'dataMode',p->>'actorUserId',p->>'logicalCommandId',p->>'commandHash',p->>'projectionHash',p->>'contentHash',p->>'artifactFormat',p->'outputPolicy'->>'projection') IS DISTINCT FROM
 ('ai-cost-dashboard/enterprise-review-export','1',NEW.id::text,NEW.organization_id::text,NEW.data_mode,NEW.actor_user_id::text,NEW.logical_command_id::text,NEW.command_hash,NEW.projection_hash,NEW.content_hash,NEW.artifact_format,NEW.projection)
 OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->>'storageReference' IS DISTINCT FROM 'enterprise-review-export/'||NEW.id::text
 OR jsonb_typeof(p->'syntheticDependency') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p->'engineRefs') IS DISTINCT FROM 'array'
 OR p->'outputPolicy'->>'version' IS DISTINCT FROM 'enterprise-review-output/1'
 OR (p->'returnPosition'->'scope'->>'organizationId',p->'returnPosition'->'scope'->>'dataMode',p->'returnPosition'->'selection'->>'kind',p->'returnPosition'->'selection'->>'runId') IS DISTINCT FROM (NEW.organization_id::text,NEW.data_mode,NEW.report_kind,p->'fixed'->>'runId')
 THEN RAISE EXCEPTION 'fixed export metadata mismatch' USING ERRCODE='23514'; END IF;
 fixed:=p->'fixed';
 IF NEW.report_kind='portfolio' THEN expected_run:=NEW.portfolio_evaluation_id; SELECT fingerprint INTO expected_fingerprint FROM enterprise_portfolio_evaluations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=expected_run;
 ELSIF NEW.report_kind='decision' THEN expected_run:=NEW.decision_evaluation_id; SELECT fingerprint INTO expected_fingerprint FROM enterprise_decision_evaluations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=expected_run;
 ELSIF NEW.report_kind='tca' THEN expected_run:=NEW.tca_evaluation_id; SELECT fingerprint INTO expected_fingerprint FROM tca_evaluations WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=expected_run;
 ELSE expected_run:=NEW.economic_revision_id; SELECT payload_hash INTO expected_fingerprint FROM observation_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=expected_run AND service_id=NEW.economic_service_id AND record_kind='economic_evaluation'; END IF;
 IF expected_fingerprint IS NULL OR (fixed->>'kind',fixed->>'runId',fixed->>'fingerprint') IS DISTINCT FROM (NEW.report_kind,expected_run::text,expected_fingerprint) OR NEW.fixed_fingerprint IS DISTINCT FROM expected_fingerprint
 OR (NEW.report_kind='economic') IS DISTINCT FROM (fixed->>'fingerprintBasis'='revision_payload_hash')
 THEN RAISE EXCEPTION 'typed fixed export reference mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER review_export_receipt_metadata BEFORE INSERT ON enterprise_review_export_receipts FOR EACH ROW EXECUTE FUNCTION validate_review_export_receipt();
--> statement-breakpoint
CREATE FUNCTION validate_review_export_artifact() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r enterprise_review_export_receipts; a enterprise_review_export_artifacts;
BEGIN
 IF TG_TABLE_NAME='enterprise_review_export_receipts' THEN SELECT * INTO r FROM enterprise_review_export_receipts WHERE id=NEW.id;
 ELSE SELECT * INTO r FROM enterprise_review_export_receipts WHERE id=NEW.receipt_id; END IF;
 SELECT * INTO a FROM enterprise_review_export_artifacts WHERE receipt_id=r.id AND organization_id=r.organization_id AND data_mode=r.data_mode;
 IF a.receipt_id IS NULL OR a.content_hash IS DISTINCT FROM r.content_hash OR encode(sha256(decode(a.artifact_base64,'base64')),'hex') IS DISTINCT FROM r.content_hash
 OR (r.artifact_format='pdf') IS DISTINCT FROM (a.mime_type='application/pdf')
 THEN RAISE EXCEPTION 'atomic immutable export artifact required' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER review_export_receipt_artifact AFTER INSERT ON enterprise_review_export_receipts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_review_export_artifact();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER review_export_artifact_receipt AFTER INSERT ON enterprise_review_export_artifacts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_review_export_artifact();
--> statement-breakpoint
CREATE TRIGGER review_export_receipts_immutable BEFORE UPDATE OR DELETE ON enterprise_review_export_receipts FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER review_export_artifacts_immutable BEFORE UPDATE OR DELETE ON enterprise_review_export_artifacts FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER review_export_receipts_no_truncate BEFORE TRUNCATE ON enterprise_review_export_receipts FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER review_export_artifacts_no_truncate BEFORE TRUNCATE ON enterprise_review_export_artifacts FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
