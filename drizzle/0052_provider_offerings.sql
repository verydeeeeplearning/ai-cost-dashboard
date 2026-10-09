CREATE TABLE "provider_application_heads" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"entity_id" uuid PRIMARY KEY NOT NULL,
	"offering_id" uuid NOT NULL,
	"offering_revision_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"current_revision_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	CONSTRAINT "ck_pah_mode" CHECK ("provider_application_heads"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_pah_channel" CHECK ("provider_application_heads"."channel" in ('public_assessment','technical_measurement') and "provider_application_heads"."generation">0)
);
--> statement-breakpoint
CREATE TABLE "provider_application_revisions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"offering_revision_id" uuid NOT NULL,
	"channel" text NOT NULL,
	CONSTRAINT "ck_par_mode" CHECK ("provider_application_revisions"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_par_revision" CHECK ("provider_application_revisions"."schema_version"=1 and "provider_application_revisions"."revision_no">0 and ("provider_application_revisions"."revision_no"=1)=("provider_application_revisions"."parent_revision_id" is null) and "provider_application_revisions"."id"<>"provider_application_revisions"."entity_id" and "provider_application_revisions"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_par_channel" CHECK ("provider_application_revisions"."channel" in ('public_assessment','technical_measurement'))
);
--> statement-breakpoint
CREATE TABLE "provider_frozen_inputs" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"offering_revision_id" uuid NOT NULL,
	"price_revision_id" uuid NOT NULL,
	"public_assessment_revision_id" uuid,
	"technical_measurement_revision_id" uuid,
	"public_assessment_channel" text GENERATED ALWAYS AS ('public_assessment'::text) STORED,
	"technical_measurement_channel" text GENERATED ALWAYS AS ('technical_measurement'::text) STORED,
	CONSTRAINT "ck_pfi_mode" CHECK ("provider_frozen_inputs"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_pfi_revision" CHECK ("provider_frozen_inputs"."schema_version"=1 and "provider_frozen_inputs"."revision_no">0 and ("provider_frozen_inputs"."revision_no"=1)=("provider_frozen_inputs"."parent_revision_id" is null) and "provider_frozen_inputs"."id"<>"provider_frozen_inputs"."entity_id" and "provider_frozen_inputs"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "provider_offering_revisions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_por_mode" CHECK ("provider_offering_revisions"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_por_revision" CHECK ("provider_offering_revisions"."schema_version"=1 and "provider_offering_revisions"."revision_no">0 and ("provider_offering_revisions"."revision_no"=1)=("provider_offering_revisions"."parent_revision_id" is null) and "provider_offering_revisions"."id"<>"provider_offering_revisions"."entity_id" and "provider_offering_revisions"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "provider_offerings" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"current_revision_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "ck_po_mode" CHECK ("provider_offerings"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_po_generation" CHECK ("provider_offerings"."generation">0)
);
--> statement-breakpoint
CREATE TABLE "provider_price_revisions" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"schema_version" integer NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"offering_revision_id" uuid NOT NULL,
	CONSTRAINT "ck_ppr_mode" CHECK ("provider_price_revisions"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_ppr_revision" CHECK ("provider_price_revisions"."schema_version"=1 and "provider_price_revisions"."revision_no">0 and ("provider_price_revisions"."revision_no"=1)=("provider_price_revisions"."parent_revision_id" is null) and "provider_price_revisions"."id"<>"provider_price_revisions"."entity_id" and "provider_price_revisions"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_pah_channel" ON "provider_application_heads" USING btree ("organization_id","data_mode","offering_revision_id","channel");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_pah_scope" ON "provider_application_heads" USING btree ("organization_id","data_mode","entity_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_pah_binding" ON "provider_application_heads" USING btree ("organization_id","data_mode","entity_id","offering_revision_id","channel");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_par_scope" ON "provider_application_revisions" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_par_entity_id" ON "provider_application_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_par_revision" ON "provider_application_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_par_fixed_channel" ON "provider_application_revisions" USING btree ("organization_id","data_mode","offering_id","offering_revision_id","channel","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_par_binding" ON "provider_application_revisions" USING btree ("organization_id","data_mode","entity_id","offering_revision_id","channel","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_pfi_scope" ON "provider_frozen_inputs" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_pfi_entity_id" ON "provider_frozen_inputs" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_pfi_revision" ON "provider_frozen_inputs" USING btree ("organization_id","data_mode","entity_id","revision_no");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_por_scope" ON "provider_offering_revisions" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_por_entity_id" ON "provider_offering_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_por_revision" ON "provider_offering_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_po_scope" ON "provider_offerings" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_ppr_scope" ON "provider_price_revisions" USING btree ("organization_id","data_mode","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_ppr_entity_id" ON "provider_price_revisions" USING btree ("organization_id","data_mode","entity_id","id");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_ppr_revision" ON "provider_price_revisions" USING btree ("organization_id","data_mode","entity_id","revision_no");
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_ppr_fixed" ON "provider_price_revisions" USING btree ("organization_id","data_mode","offering_id","offering_revision_id","id");
--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" DROP CONSTRAINT "ck_evidence_applicability_target";
--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD COLUMN "provider_offering_entity_id" uuid GENERATED ALWAYS AS (CASE WHEN target_type='provider_offering' THEN target_entity_id END) STORED;
--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD COLUMN "provider_offering_revision_id" uuid GENERATED ALWAYS AS (CASE WHEN target_type='provider_offering' THEN target_revision_id END) STORED;
--> statement-breakpoint
ALTER TABLE "provider_application_heads" ADD CONSTRAINT "fk_pah_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_heads" ADD CONSTRAINT "fk_pah_offering" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_heads" ADD CONSTRAINT "fk_pah_fixed_current" FOREIGN KEY ("organization_id","data_mode","entity_id","offering_revision_id","channel","current_revision_id") REFERENCES "public"."provider_application_revisions"("organization_id","data_mode","entity_id","offering_revision_id","channel","id") ON DELETE restrict ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "provider_application_revisions" ADD CONSTRAINT "fk_par_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_revisions" ADD CONSTRAINT "fk_par_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_revisions" ADD CONSTRAINT "fk_par_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."provider_application_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_revisions" ADD CONSTRAINT "fk_par_fixed_head" FOREIGN KEY ("organization_id","data_mode","entity_id","offering_revision_id","channel") REFERENCES "public"."provider_application_heads"("organization_id","data_mode","entity_id","offering_revision_id","channel") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_revisions" ADD CONSTRAINT "fk_par_offering" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_application_revisions" ADD CONSTRAINT "fk_par_head" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."provider_application_heads"("organization_id","data_mode","entity_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."provider_frozen_inputs"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_offering" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_price" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id","price_revision_id") REFERENCES "public"."provider_price_revisions"("organization_id","data_mode","offering_id","offering_revision_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_public" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id","public_assessment_channel","public_assessment_revision_id") REFERENCES "public"."provider_application_revisions"("organization_id","data_mode","offering_id","offering_revision_id","channel","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_frozen_inputs" ADD CONSTRAINT "fk_pfi_technical" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id","technical_measurement_channel","technical_measurement_revision_id") REFERENCES "public"."provider_application_revisions"("organization_id","data_mode","offering_id","offering_revision_id","channel","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offering_revisions" ADD CONSTRAINT "fk_por_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offering_revisions" ADD CONSTRAINT "fk_por_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offering_revisions" ADD CONSTRAINT "fk_por_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offering_revisions" ADD CONSTRAINT "fk_por_owner" FOREIGN KEY ("organization_id","data_mode","entity_id") REFERENCES "public"."provider_offerings"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offerings" ADD CONSTRAINT "fk_po_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offerings" ADD CONSTRAINT "fk_po_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_offerings" ADD CONSTRAINT "fk_po_current" FOREIGN KEY ("organization_id","data_mode","id","current_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "provider_price_revisions" ADD CONSTRAINT "fk_ppr_org" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_price_revisions" ADD CONSTRAINT "fk_ppr_actor" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_price_revisions" ADD CONSTRAINT "fk_ppr_offering" FOREIGN KEY ("organization_id","data_mode","offering_id","offering_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "provider_price_revisions" ADD CONSTRAINT "fk_ppr_parent" FOREIGN KEY ("organization_id","data_mode","entity_id","parent_revision_id") REFERENCES "public"."provider_price_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "fk_ee_app_provider" FOREIGN KEY ("organization_id","data_mode","provider_offering_entity_id","provider_offering_revision_id") REFERENCES "public"."provider_offering_revisions"("organization_id","data_mode","entity_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "enterprise_applicability_revisions" ADD CONSTRAINT "ck_evidence_applicability_target" CHECK (("enterprise_applicability_revisions"."target_type"='catalog_reference' and "enterprise_applicability_revisions"."scope_key"='public' and "enterprise_applicability_revisions"."target_entity_id" is null and "enterprise_applicability_revisions"."catalog_target_revision_id" is not null and "enterprise_applicability_revisions"."catalog_target_scope_key" is not null and "enterprise_applicability_revisions"."catalog_target_revision_id"="enterprise_applicability_revisions"."target_revision_id" and "enterprise_applicability_revisions"."catalog_target_scope_key"='public' and "enterprise_applicability_revisions"."service_entity_id" is null and "enterprise_applicability_revisions"."service_revision_id" is null) or ("enterprise_applicability_revisions"."target_type"='business_service' and "enterprise_applicability_revisions"."organization_id" is not null and "enterprise_applicability_revisions"."target_entity_id" is not null and "enterprise_applicability_revisions"."service_entity_id" is not null and "enterprise_applicability_revisions"."service_revision_id" is not null and "enterprise_applicability_revisions"."service_entity_id"="enterprise_applicability_revisions"."target_entity_id" and "enterprise_applicability_revisions"."service_revision_id"="enterprise_applicability_revisions"."target_revision_id" and "enterprise_applicability_revisions"."catalog_target_revision_id" is null and "enterprise_applicability_revisions"."catalog_target_scope_key" is null) or ("enterprise_applicability_revisions"."target_type" in ('commercial_contract','resource_pool','provider_offering') and "enterprise_applicability_revisions"."organization_id" is not null and "enterprise_applicability_revisions"."target_entity_id" is not null and "enterprise_applicability_revisions"."service_entity_id" is null and "enterprise_applicability_revisions"."service_revision_id" is null and "enterprise_applicability_revisions"."catalog_target_revision_id" is null and "enterprise_applicability_revisions"."catalog_target_scope_key" is null));

--> statement-breakpoint
-- Append-only provider payload, fixed-source and current-rights guards.
CREATE FUNCTION provider_require_keys(v jsonb, keys text[]) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR NOT(v ?& keys) OR v-keys<>'{}'::jsonb THEN RAISE EXCEPTION 'strict provider object keys required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_require_text(v jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR length(v#>>'{}') NOT BETWEEN 1 AND 1000 OR btrim(v#>>'{}')='' THEN RAISE EXCEPTION 'provider text required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_nonnegative(v jsonb) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE result numeric;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR length(v#>>'{}')>1000 OR (v#>>'{}')!~'^[+]?[0-9]+([.][0-9]+)?$' THEN RAISE EXCEPTION 'provider decimal string required' USING ERRCODE='23514'; END IF;
 result:=(v#>>'{}')::numeric;
 IF result<0 THEN RAISE EXCEPTION 'nonnegative provider value required' USING ERRCODE='23514'; END IF;
 RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_require_ref(v jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM provider_require_keys(v,ARRAY['id','hash']);
 IF jsonb_typeof(v->'id') IS DISTINCT FROM 'string' OR (v->>'id')!~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' OR jsonb_typeof(v->'hash') IS DISTINCT FROM 'string' OR (v->>'hash')!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'fixed provider ID/hash required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_validate_binding(org uuid, mode text, offering uuid, revision uuid, b jsonb, role text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE evidence_scope text; org_scope text:='org:'||org::text||':'||mode; s enterprise_evidence_source_revisions%ROWTYPE; c enterprise_evidence_capture_revisions%ROWTYPE; e enterprise_evidence_revisions%ROWTYPE; r enterprise_evidence_rights_revisions%ROWTYPE; cr enterprise_evidence_rights_revisions%ROWTYPE; a enterprise_applicability_revisions%ROWTYPE; control enterprise_evidence_source_controls%ROWTYPE; expected jsonb; at_time timestamptz:=clock_timestamp(); ref jsonb;
BEGIN
 PERFORM provider_require_keys(b,ARRAY['context','evidenceRevisionId','applicabilityRevisionId','role','source','capture','captureRights','processingRights','evidence','applicability','syntheticDependency']);
 IF b->'context'->>'scope'='public' THEN
  PERFORM provider_require_keys(b->'context',ARRAY['scope']); evidence_scope:='public';
 ELSIF b->'context'->>'scope'='organization' THEN
  PERFORM provider_require_keys(b->'context',ARRAY['scope','organizationId','dataMode']);
  IF (b->'context'->>'organizationId')::uuid IS DISTINCT FROM org OR b->'context'->>'dataMode' IS DISTINCT FROM mode THEN RAISE EXCEPTION 'same provider evidence scope required' USING ERRCODE='23514'; END IF;
  evidence_scope:=org_scope;
 ELSE RAISE EXCEPTION 'typed provider evidence context required' USING ERRCODE='23514'; END IF;
 FOR ref IN SELECT value FROM jsonb_array_elements(jsonb_build_array(b->'source',b->'captureRights',b->'processingRights',b->'evidence',b->'applicability')) LOOP PERFORM provider_require_ref(ref); END LOOP;
 PERFORM provider_require_keys(b->'capture',ARRAY['id','hash','mode','rawBytesHash']);
 SELECT * INTO e FROM enterprise_evidence_revisions WHERE scope_key=evidence_scope AND id=(b->>'evidenceRevisionId')::uuid;
 SELECT * INTO s FROM enterprise_evidence_source_revisions WHERE scope_key=evidence_scope AND id=e.source_revision_id;
 SELECT * INTO c FROM enterprise_evidence_capture_revisions WHERE scope_key=evidence_scope AND id=e.capture_revision_id AND source_revision_id=s.id AND rights_revision_id=e.rights_revision_id;
 SELECT * INTO r FROM enterprise_evidence_rights_revisions WHERE scope_key=evidence_scope AND id=e.rights_revision_id AND source_revision_id=s.id;
 SELECT * INTO a FROM enterprise_applicability_revisions WHERE scope_key=org_scope AND id=(b->>'applicabilityRevisionId')::uuid AND evidence_scope_key=evidence_scope AND evidence_revision_id=e.id AND target_type='provider_offering' AND target_entity_id=offering AND target_revision_id=revision;
 IF e.id IS NULL OR s.id IS NULL OR c.id IS NULL OR r.id IS NULL OR a.id IS NULL OR r.source_kind<>s.source_kind OR e.payload->'provenance'->>'sourceKind' IS DISTINCT FROM s.source_kind THEN RAISE EXCEPTION 'exact provider source capture rights applicability chain required' USING ERRCODE='23514'; END IF;
 IF role='price' AND s.source_kind NOT IN ('official_price','commercial_contract','user_assumption','synthetic_fixture') OR role='public_assessment' AND s.source_kind NOT IN ('editorial_assessment','public_statistics','synthetic_fixture') OR role='technical_measurement' AND s.source_kind NOT IN ('public_benchmark','telemetry','synthetic_fixture') OR role NOT IN ('price','public_assessment','technical_measurement') THEN RAISE EXCEPTION 'provider source kind belongs to this channel' USING ERRCODE='23514'; END IF;
 SELECT * INTO control FROM enterprise_evidence_source_controls WHERE scope_key=evidence_scope AND source_revision_id=s.id FOR UPDATE;
 IF control.source_revision_id IS NULL OR control.state<>'available' OR control.current_rights_revision_id IS NULL THEN RAISE EXCEPTION 'current source state prohibits new provider adoption' USING ERRCODE='23514'; END IF;
 SELECT * INTO cr FROM enterprise_evidence_rights_revisions WHERE scope_key=evidence_scope AND id=control.current_rights_revision_id AND source_revision_id=s.id;
 IF cr.id IS NULL OR cr.source_kind<>s.source_kind OR cr.payload->'permissions'->>'read' IS DISTINCT FROM 'allowed' OR cr.payload->'permissions'->>'process' IS DISTINCT FROM 'allowed' OR cr.payload->'permissions'->>'internal_report' IS DISTINCT FROM 'allowed' OR cr.payload->>'checkedAt' IS NULL OR (cr.payload->>'checkedAt')::timestamptz>at_time OR (cr.payload->>'validFrom' IS NOT NULL AND (cr.payload->>'validFrom')::timestamptz>at_time) OR (cr.payload->>'validUntil' IS NOT NULL AND (cr.payload->>'validUntil')::timestamptz<=at_time) THEN RAISE EXCEPTION 'current rights prohibit new provider adoption' USING ERRCODE='23514'; END IF;
 expected:=jsonb_build_object('context',b->'context','evidenceRevisionId',e.id::text,'applicabilityRevisionId',a.id::text,'role',role,'source',jsonb_build_object('id',s.id::text,'hash',s.payload_hash),'capture',jsonb_build_object('id',c.id::text,'hash',c.payload_hash,'mode',c.capture_mode,'rawBytesHash',c.raw_bytes_hash),'captureRights',jsonb_build_object('id',r.id::text,'hash',r.payload_hash),'processingRights',jsonb_build_object('id',cr.id::text,'hash',cr.payload_hash),'evidence',jsonb_build_object('id',e.id::text,'hash',e.payload_hash),'applicability',jsonb_build_object('id',a.id::text,'hash',a.payload_hash),'syntheticDependency',e.payload->'provenance'->'syntheticDependency');
 IF b IS DISTINCT FROM expected THEN RAISE EXCEPTION 'provider fixed binding ID/hash/current-rights mismatch' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_validate_payload() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; row jsonb:=to_jsonb(NEW); keys text[]:=ARRAY['id','entityId','organizationId','dataMode','revisionNo','parentRevisionId','schemaVersion','payloadHash','createdAt','createdBy']; previous jsonb; item jsonb; price provider_price_revisions%ROWTYPE; app provider_application_revisions%ROWTYPE; offering provider_offering_revisions%ROWTYPE; expected_bindings jsonb:='[]'::jsonb; selected jsonb; expected jsonb; role text; synthetic boolean;
BEGIN
 IF tg_table_name='provider_offering_revisions' THEN keys:=keys||ARRAY['providerKey','providerName','region','sku','gpuModel','supportScope','supportDetails','provenance'];
 ELSIF tg_table_name='provider_price_revisions' THEN keys:=keys||ARRAY['offeringId','offeringRevisionId','priceBasis','catalogId','unitPrice','period','evidence','binding'];
 ELSIF tg_table_name='provider_application_revisions' THEN keys:=keys||ARRAY['offeringId','offeringRevisionId','channel','status','reason','differences','evidence','assessment','measurement','binding'];
 ELSE keys:=keys||ARRAY['offeringId','offeringRevisionId','purpose','quantity','unit','priceSubtotal','inputManifest','inputManifestHash','syntheticDependency']; END IF;
 PERFORM provider_require_keys(p,keys);
 FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(p->'id',p->'entityId',p->'organizationId',p->'dataMode',p->'payloadHash',p->'createdAt',p->'createdBy')) LOOP PERFORM provider_require_text(item); END LOOP;
 IF jsonb_typeof(p->'revisionNo') IS DISTINCT FROM 'number' OR jsonb_typeof(p->'schemaVersion') IS DISTINCT FROM 'number' OR (p->'parentRevisionId'<>'null'::jsonb AND jsonb_typeof(p->'parentRevisionId') IS DISTINCT FROM 'string') THEN RAISE EXCEPTION 'typed provider revision metadata required' USING ERRCODE='23514'; END IF;
 IF (NEW.id,NEW.entity_id,NEW.organization_id,NEW.data_mode,NEW.revision_no,NEW.parent_revision_id,NEW.schema_version,NEW.payload_hash,NEW.created_at,NEW.created_by) IS DISTINCT FROM ((p->>'id')::uuid,(p->>'entityId')::uuid,(p->>'organizationId')::uuid,p->>'dataMode',(p->>'revisionNo')::integer,(p->>'parentRevisionId')::uuid,(p->>'schemaVersion')::integer,p->>'payloadHash',(p->>'createdAt')::timestamptz,(p->>'createdBy')::uuid) OR NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') THEN RAISE EXCEPTION 'strict provider payload/column/hash mismatch' USING ERRCODE='23514'; END IF;
 IF NEW.parent_revision_id IS NOT NULL THEN
  EXECUTE format('select to_jsonb(r) from %I r where organization_id=$1 and data_mode=$2 and entity_id=$3 and id=$4',tg_table_name) INTO previous USING NEW.organization_id,NEW.data_mode,NEW.entity_id,NEW.parent_revision_id;
  IF previous IS NULL OR (previous->>'revision_no')::integer+1<>NEW.revision_no OR (previous->>'created_at')::timestamptz>NEW.created_at OR (tg_table_name<>'provider_offering_revisions' AND previous->>'offering_id' IS DISTINCT FROM row->>'offering_id') OR (tg_table_name='provider_application_revisions' AND (previous->>'channel' IS DISTINCT FROM row->>'channel' OR previous->>'offering_revision_id' IS DISTINCT FROM row->>'offering_revision_id')) THEN RAISE EXCEPTION 'provider parent sequence/scope/channel mismatch' USING ERRCODE='23514'; END IF;
 END IF;
 IF tg_table_name='provider_offering_revisions' THEN
  FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(p->'providerKey',p->'providerName',p->'region',p->'sku',p->'gpuModel')) LOOP PERFORM provider_require_text(item); END LOOP;
  IF (p->>'supportScope' IN ('included','excluded','unknown')) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'typed support scope required' USING ERRCODE='23514'; END IF;
  IF p->'supportDetails'<>'null'::jsonb THEN PERFORM provider_require_text(p->'supportDetails'); END IF;
  PERFORM provider_require_keys(p->'provenance',ARRAY['sourceKind','syntheticDependency']);
  IF jsonb_typeof(p->'provenance'->'sourceKind') IS DISTINCT FROM 'string' OR p->'provenance'->>'sourceKind' NOT IN ('official_price','public_benchmark','public_statistics','editorial_assessment','organization_invoice','telemetry','labor_record','commercial_contract','user_assumption','synthetic_fixture') OR jsonb_typeof(p->'provenance'->'syntheticDependency') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'typed provider provenance required' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF (p->>'offeringId')::uuid IS DISTINCT FROM (row->>'offering_id')::uuid OR (p->>'offeringRevisionId')::uuid IS DISTINCT FROM (row->>'offering_revision_id')::uuid THEN RAISE EXCEPTION 'fixed provider offering mismatch' USING ERRCODE='23514'; END IF;
 IF tg_table_name='provider_price_revisions' THEN
  PERFORM provider_require_keys(p->'unitPrice',ARRAY['amount','currency','unit']); PERFORM provider_nonnegative(p->'unitPrice'->'amount'); PERFORM provider_require_text(p->'unitPrice'->'unit');
  PERFORM provider_require_keys(p->'period',ARRAY['start','end','timeZone']);
  IF (p->'unitPrice'->>'currency'~'^[A-Z]{3}$') IS DISTINCT FROM TRUE OR jsonb_typeof(p->'unitPrice'->'currency') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'period'->'start') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'period'->'end') IS DISTINCT FROM 'string' OR (p->'period'->>'start')::timestamptz>=(p->'period'->>'end')::timestamptz OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=p->'period'->>'timeZone') THEN RAISE EXCEPTION 'typed provider money/period required' USING ERRCODE='23514'; END IF;
  IF p->'catalogId'<>'null'::jsonb THEN PERFORM provider_require_text(p->'catalogId'); END IF;
  PERFORM provider_validate_binding(NEW.organization_id,NEW.data_mode,(row->>'offering_id')::uuid,(row->>'offering_revision_id')::uuid,p->'binding','price');
  IF p->'evidence' IS DISTINCT FROM (p->'binding')-ARRAY['role','source','capture','captureRights','processingRights','evidence','applicability','syntheticDependency'] THEN RAISE EXCEPTION 'price evidence and binding must match' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM enterprise_applicability_revisions a JOIN enterprise_evidence_source_revisions s ON s.id=(p->'binding'->'source'->>'id')::uuid AND s.scope_key=a.evidence_scope_key WHERE a.id=(p->'binding'->'applicability'->>'id')::uuid AND a.scope_key='org:'||NEW.organization_id::text||':'||NEW.data_mode AND a.status NOT IN ('unknown','not_applicable') AND (p->>'priceBasis'='public_reference' AND s.source_kind='official_price' AND a.evidence_scope_key='public' OR p->>'priceBasis'='reviewed_quote' AND s.source_kind='commercial_contract' AND a.reviewed_as='executed_customer_contract' AND a.status='exact' AND a.evidence_scope_key=a.scope_key OR p->>'priceBasis'='hypothesis' AND s.source_kind IN ('user_assumption','synthetic_fixture'))) THEN RAISE EXCEPTION 'price basis must match fixed provider source review' USING ERRCODE='23514'; END IF;
 ELSIF tg_table_name='provider_application_revisions' THEN
  IF p->>'channel' IS DISTINCT FROM row->>'channel' OR (p->>'status' IN ('exact','compatible','approximate','unknown','not_applicable')) IS DISTINCT FROM TRUE OR jsonb_typeof(p->'differences') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'differences')>100 THEN RAISE EXCEPTION 'typed independent provider channel required' USING ERRCODE='23514'; END IF;
  PERFORM provider_require_text(p->'reason'); FOR item IN SELECT value FROM jsonb_array_elements(p->'differences') LOOP PERFORM provider_require_text(item); END LOOP;
  IF p->>'status'='unknown' AND (p->'evidence'<>'null'::jsonb OR p->'binding'<>'null'::jsonb OR p->'assessment'<>'null'::jsonb OR p->'measurement'<>'null'::jsonb) OR p->>'status'='not_applicable' AND (p->'assessment'<>'null'::jsonb OR p->'measurement'<>'null'::jsonb) OR p->>'channel'='public_assessment' AND p->'measurement'<>'null'::jsonb OR p->>'channel'='technical_measurement' AND p->'assessment'<>'null'::jsonb THEN RAISE EXCEPTION 'unknown and separate provider channels must preserve null' USING ERRCODE='23514'; END IF;
  IF p->>'status'<>'unknown' THEN
   PERFORM provider_validate_binding(NEW.organization_id,NEW.data_mode,(row->>'offering_id')::uuid,(row->>'offering_revision_id')::uuid,p->'binding',p->>'channel');
   IF p->'evidence' IS DISTINCT FROM (p->'binding')-ARRAY['role','source','capture','captureRights','processingRights','evidence','applicability','syntheticDependency'] OR NOT EXISTS(SELECT 1 FROM enterprise_applicability_revisions a WHERE a.scope_key='org:'||NEW.organization_id::text||':'||NEW.data_mode AND a.id=(p->'binding'->'applicability'->>'id')::uuid AND a.status=p->>'status') THEN RAISE EXCEPTION 'provider application must match fixed applicability' USING ERRCODE='23514'; END IF;
  END IF;
  IF p->'assessment'<>'null'::jsonb THEN PERFORM provider_require_keys(p->'assessment',ARRAY['score','grade']); IF p->'assessment'->'score'='null'::jsonb AND p->'assessment'->'grade'='null'::jsonb THEN RAISE EXCEPTION 'absent provider rating stays null' USING ERRCODE='23514'; END IF; IF p->'assessment'->'score'<>'null'::jsonb THEN PERFORM provider_nonnegative(p->'assessment'->'score'); END IF; IF p->'assessment'->'grade'<>'null'::jsonb THEN PERFORM provider_require_text(p->'assessment'->'grade'); END IF; END IF;
  IF p->'measurement'<>'null'::jsonb THEN PERFORM provider_require_keys(p->'measurement',ARRAY['name','value','unit']); PERFORM provider_require_text(p->'measurement'->'name'); PERFORM provider_nonnegative(p->'measurement'->'value'); PERFORM provider_require_text(p->'measurement'->'unit'); END IF;
 ELSE
  PERFORM provider_require_keys(p->'inputManifest',ARRAY['offering','price','publicAssessment','technicalMeasurement','evidenceBindings']); PERFORM provider_require_ref(p->'inputManifest'->'offering'); PERFORM provider_require_ref(p->'inputManifest'->'price');
  PERFORM provider_nonnegative(p->'quantity'); PERFORM provider_require_text(p->'unit'); PERFORM provider_require_keys(p->'priceSubtotal',ARRAY['amount','currency']); PERFORM provider_nonnegative(p->'priceSubtotal'->'amount');
  IF (p->>'purpose' IN ('calculation_input','approval_input')) IS DISTINCT FROM TRUE OR jsonb_typeof(p->'syntheticDependency') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p->'inputManifest'->'evidenceBindings') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'inputManifest'->'evidenceBindings') NOT BETWEEN 1 AND 3 OR p->>'inputManifestHash' IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p->'inputManifest'),'UTF8')),'hex') THEN RAISE EXCEPTION 'strict provider frozen manifest required' USING ERRCODE='23514'; END IF;
  SELECT * INTO offering FROM provider_offering_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=(row->>'offering_id')::uuid AND id=(row->>'offering_revision_id')::uuid;
  SELECT * INTO price FROM provider_price_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=(row->>'price_revision_id')::uuid AND offering_id=(row->>'offering_id')::uuid AND offering_revision_id=offering.id;
  IF offering.id IS NULL OR price.id IS NULL OR p->'inputManifest'->'offering' IS DISTINCT FROM jsonb_build_object('id',offering.id::text,'hash',offering.payload_hash) OR p->'inputManifest'->'price' IS DISTINCT FROM jsonb_build_object('id',price.id::text,'hash',price.payload_hash) OR p->>'unit' IS DISTINCT FROM price.payload->'unitPrice'->>'unit' OR p->'priceSubtotal'->>'currency' IS DISTINCT FROM price.payload->'unitPrice'->>'currency' OR provider_nonnegative(p->'priceSubtotal'->'amount')<>provider_nonnegative(price.payload->'unitPrice'->'amount')*provider_nonnegative(p->'quantity') THEN RAISE EXCEPTION 'provider frozen price/hash/subtotal mismatch' USING ERRCODE='23514'; END IF;
  expected_bindings:=jsonb_build_array(price.payload->'binding'); synthetic:=(offering.payload->'provenance'->>'syntheticDependency')::boolean;
  FOREACH role IN ARRAY ARRAY['public_assessment','technical_measurement'] LOOP
   selected:=CASE WHEN role='public_assessment' THEN p->'inputManifest'->'publicAssessment' ELSE p->'inputManifest'->'technicalMeasurement' END;
   IF selected='null'::jsonb THEN
    IF (CASE WHEN role='public_assessment' THEN row->>'public_assessment_revision_id' ELSE row->>'technical_measurement_revision_id' END) IS NOT NULL THEN RAISE EXCEPTION 'frozen provider null channel must match row' USING ERRCODE='23514'; END IF;
   ELSE
    PERFORM provider_require_ref(selected);
    SELECT * INTO app FROM provider_application_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND offering_id=offering.entity_id AND offering_revision_id=offering.id AND channel=role AND id=(selected->>'id')::uuid;
    IF app.id IS NULL OR app.id IS DISTINCT FROM (CASE WHEN role='public_assessment' THEN row->>'public_assessment_revision_id' ELSE row->>'technical_measurement_revision_id' END)::uuid OR app.payload_hash IS DISTINCT FROM selected->>'hash' THEN RAISE EXCEPTION 'frozen provider channel/ref/hash mismatch' USING ERRCODE='23514'; END IF;
    IF app.payload->'binding'<>'null'::jsonb THEN expected_bindings:=expected_bindings||jsonb_build_array(app.payload->'binding'); END IF;
   END IF;
  END LOOP;
  IF jsonb_array_length(expected_bindings)<>jsonb_array_length(p->'inputManifest'->'evidenceBindings') THEN RAISE EXCEPTION 'provider frozen binding count mismatch' USING ERRCODE='23514'; END IF;
  FOR expected IN SELECT value FROM jsonb_array_elements(expected_bindings) LOOP
   SELECT value INTO selected FROM jsonb_array_elements(p->'inputManifest'->'evidenceBindings') WHERE value->>'role'=expected->>'role';
   IF (SELECT count(*) FROM jsonb_array_elements(p->'inputManifest'->'evidenceBindings') WHERE value->>'role'=expected->>'role')<>1 OR selected-'processingRights' IS DISTINCT FROM expected-'processingRights' THEN RAISE EXCEPTION 'provider frozen fixed binding mismatch' USING ERRCODE='23514'; END IF;
   PERFORM provider_validate_binding(NEW.organization_id,NEW.data_mode,offering.entity_id,offering.id,selected,expected->>'role'); synthetic:=synthetic OR (selected->>'syntheticDependency')::boolean;
  END LOOP;
  IF p->'syntheticDependency' IS DISTINCT FROM to_jsonb(synthetic) THEN RAISE EXCEPTION 'provider frozen synthetic provenance mismatch' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_validate_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fixed jsonb;
BEGIN
 IF tg_op='DELETE' THEN RAISE EXCEPTION 'provider identities cannot be deleted' USING ERRCODE='23514'; END IF;
 IF tg_op='INSERT' AND NEW.generation<>1 THEN RAISE EXCEPTION 'provider starts at generation one' USING ERRCODE='23514'; END IF;
 IF tg_op='UPDATE' THEN
  IF NEW.organization_id<>OLD.organization_id OR NEW.data_mode<>OLD.data_mode OR NEW.generation<>OLD.generation+1 OR NEW.current_revision_id=OLD.current_revision_id OR (tg_table_name='provider_offerings' AND to_jsonb(NEW)-ARRAY['current_revision_id','generation'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['current_revision_id','generation']) OR (tg_table_name='provider_application_heads' AND to_jsonb(NEW)-ARRAY['current_revision_id','generation'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['current_revision_id','generation']) THEN RAISE EXCEPTION 'immutable provider identity and one generation advance required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION provider_validate_head_commit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fixed jsonb;
BEGIN
 IF tg_table_name='provider_offerings' THEN SELECT to_jsonb(r) INTO fixed FROM provider_offering_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.entity_id=NEW.id AND r.id=NEW.current_revision_id;
 ELSE SELECT to_jsonb(r) INTO fixed FROM provider_application_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.entity_id=NEW.entity_id AND r.offering_id=NEW.offering_id AND r.offering_revision_id=NEW.offering_revision_id AND r.channel=NEW.channel AND r.id=NEW.current_revision_id; END IF;
 IF fixed IS NULL OR (fixed->>'revision_no')::integer<>NEW.generation OR (tg_table_name='provider_offerings' AND tg_op='INSERT' AND ((fixed->>'created_at')::timestamptz<>(to_jsonb(NEW)->>'created_at')::timestamptz OR (fixed->>'created_by')::uuid<>(to_jsonb(NEW)->>'created_by')::uuid)) THEN RAISE EXCEPTION 'provider head generation and fixed revision commit together' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER provider_offerings_head BEFORE INSERT OR UPDATE OR DELETE ON provider_offerings FOR EACH ROW EXECUTE FUNCTION provider_validate_head();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER provider_offerings_head_commit AFTER INSERT OR UPDATE ON provider_offerings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION provider_validate_head_commit();
--> statement-breakpoint
CREATE TRIGGER provider_applications_head BEFORE INSERT OR UPDATE OR DELETE ON provider_application_heads FOR EACH ROW EXECUTE FUNCTION provider_validate_head();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER provider_applications_head_commit AFTER INSERT OR UPDATE ON provider_application_heads DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION provider_validate_head_commit();

--> statement-breakpoint
CREATE TRIGGER provider_offering_revisions_payload BEFORE INSERT ON provider_offering_revisions FOR EACH ROW EXECUTE FUNCTION provider_validate_payload();
--> statement-breakpoint
CREATE TRIGGER provider_offering_revisions_immutable BEFORE UPDATE OR DELETE ON provider_offering_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER provider_price_revisions_payload BEFORE INSERT ON provider_price_revisions FOR EACH ROW EXECUTE FUNCTION provider_validate_payload();
--> statement-breakpoint
CREATE TRIGGER provider_price_revisions_immutable BEFORE UPDATE OR DELETE ON provider_price_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER provider_application_revisions_payload BEFORE INSERT ON provider_application_revisions FOR EACH ROW EXECUTE FUNCTION provider_validate_payload();
--> statement-breakpoint
CREATE TRIGGER provider_application_revisions_immutable BEFORE UPDATE OR DELETE ON provider_application_revisions FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER provider_frozen_inputs_payload BEFORE INSERT ON provider_frozen_inputs FOR EACH ROW EXECUTE FUNCTION provider_validate_payload();
--> statement-breakpoint
CREATE TRIGGER provider_frozen_inputs_immutable BEFORE UPDATE OR DELETE ON provider_frozen_inputs FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();

--> statement-breakpoint
CREATE TRIGGER provider_offerings_no_truncate BEFORE TRUNCATE ON provider_offerings FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER provider_offering_revisions_no_truncate BEFORE TRUNCATE ON provider_offering_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER provider_price_revisions_no_truncate BEFORE TRUNCATE ON provider_price_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER provider_application_heads_no_truncate BEFORE TRUNCATE ON provider_application_heads FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER provider_application_revisions_no_truncate BEFORE TRUNCATE ON provider_application_revisions FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();

--> statement-breakpoint
CREATE TRIGGER provider_frozen_inputs_no_truncate BEFORE TRUNCATE ON provider_frozen_inputs FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
