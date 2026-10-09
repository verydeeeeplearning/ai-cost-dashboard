CREATE TABLE "billing_ledger_materializations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"ledger_id" uuid NOT NULL,
	"ledger_revision_id" uuid NOT NULL,
	"boundary_revision_id" uuid NOT NULL,
	"mapping_revision_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"binding_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_billing_ledger_materialization_demo" CHECK ("billing_ledger_materializations"."data_mode"='demo' and "billing_ledger_materializations"."generation">0 and "billing_ledger_materializations"."binding_hash" ~ '^[a-f0-9]{64}$' and "billing_ledger_materializations"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "billing_ledger_materializations" ADD CONSTRAINT "billing_ledger_materializations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_ledger_materializations" ADD CONSTRAINT "billing_ledger_materializations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_ledger_materializations" ADD CONSTRAINT "fk_billing_ledger_materialization_ledger" FOREIGN KEY ("organization_id","data_mode","ledger_revision_id","boundary_revision_id") REFERENCES "public"."tca_ledger_revisions"("organization_id","data_mode","id","boundary_revision_id") ON DELETE restrict ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "billing_ledger_materializations" ADD CONSTRAINT "fk_billing_ledger_materialization_boundary" FOREIGN KEY ("organization_id","data_mode","boundary_revision_id") REFERENCES "public"."tca_boundary_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_ledger_materializations" ADD CONSTRAINT "fk_billing_ledger_materialization_mapping" FOREIGN KEY ("organization_id","data_mode","mapping_revision_id") REFERENCES "public"."enterprise_billing_mapping_revisions"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_ledger_materialization_scope" ON "billing_ledger_materializations" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_billing_ledger_materialization_revision" ON "billing_ledger_materializations" USING btree ("organization_id","data_mode","ledger_revision_id");
--> statement-breakpoint
CREATE FUNCTION validate_billing_ledger_materialization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.payload->>'format' IS DISTINCT FROM 'ai-cost-dashboard/billing-ledger-materialization' OR NEW.payload->>'version' IS DISTINCT FROM '1' OR NEW.payload->>'id' IS DISTINCT FROM NEW.id::text OR NEW.payload->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR NEW.payload->>'dataMode' IS DISTINCT FROM NEW.data_mode OR NEW.payload->>'ledgerId' IS DISTINCT FROM NEW.ledger_id::text OR NEW.payload->>'ledgerRevisionId' IS DISTINCT FROM NEW.ledger_revision_id::text OR NEW.payload->>'boundaryRevisionId' IS DISTINCT FROM NEW.boundary_revision_id::text OR NEW.payload->'binding'->'mapping'->>'id' IS DISTINCT FROM NEW.mapping_revision_id::text OR NEW.payload->>'generation' IS DISTINCT FROM NEW.generation::text OR NEW.payload->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR NEW.payload->>'bindingHash' IS DISTINCT FROM NEW.binding_hash OR NEW.payload->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (NEW.payload->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR jsonb_typeof(NEW.payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.payload->'lines')=0 THEN
 RAISE EXCEPTION 'invalid fixed billing ledger payload' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER billing_ledger_materialization_payload BEFORE INSERT ON billing_ledger_materializations FOR EACH ROW EXECUTE FUNCTION validate_billing_ledger_materialization();
--> statement-breakpoint
CREATE TRIGGER billing_ledger_materialization_immutable BEFORE UPDATE OR DELETE ON billing_ledger_materializations FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER billing_ledger_materialization_no_truncate BEFORE TRUNCATE ON billing_ledger_materializations FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE FUNCTION validate_billing_ledger_materialization_target() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM tca_ledger_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.id=NEW.ledger_revision_id AND r.entity_id=NEW.ledger_id AND r.boundary_revision_id=NEW.boundary_revision_id AND r.revision_no=NEW.generation AND r.created_by=NEW.created_by AND r.created_at=NEW.created_at) THEN
 RAISE EXCEPTION 'fixed billing ledger target mismatch' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER billing_ledger_materialization_target AFTER INSERT ON billing_ledger_materializations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_billing_ledger_materialization_target();
