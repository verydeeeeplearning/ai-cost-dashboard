CREATE TABLE "enterprise_customer_review_creations" (
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"logical_command_id" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "enterprise_customer_review_creations_organization_id_data_mode_id_pk" PRIMARY KEY("organization_id","data_mode","id"),
	CONSTRAINT "ck_customer_review_initial" CHECK ("enterprise_customer_review_creations"."data_mode"='customer' and "enterprise_customer_review_creations"."id"<>"enterprise_customer_review_creations"."revision_id"),
	CONSTRAINT "ck_customer_review_hash" CHECK ("enterprise_customer_review_creations"."request_hash" ~ '^[a-f0-9]{64}$' and "enterprise_customer_review_creations"."payload_hash" ~ '^[a-f0-9]{64}$' and jsonb_typeof("enterprise_customer_review_creations"."payload")='object')
);
--> statement-breakpoint
ALTER TABLE "enterprise_customer_review_creations" ADD CONSTRAINT "enterprise_customer_review_creations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_customer_review_creations" ADD CONSTRAINT "enterprise_customer_review_creations_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_customer_review_revision" ON "enterprise_customer_review_creations" USING btree ("organization_id","data_mode","revision_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_customer_review_command" ON "enterprise_customer_review_creations" USING btree ("organization_id","data_mode","actor_user_id","logical_command_id");
--> statement-breakpoint
CREATE FUNCTION validate_customer_review_creation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; need jsonb; ref jsonb;
 fields text[]:=ARRAY['id','revisionId','dataMode','status','customerConnection','derivedFrom','internalValues','observations','publicReferences','requirements','syntheticDependency','organizationId','schemaVersion','revisionNo','parentRevisionId','createdAt','createdBy','payloadHash','resultState'];
BEGIN
 IF NOT(p ?& fields) OR p-fields<>'{}'::jsonb OR
  p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'revisionId' IS DISTINCT FROM NEW.revision_id::text OR
  p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'createdBy' IS DISTINCT FROM NEW.actor_user_id::text OR
  p->>'dataMode' IS DISTINCT FROM 'customer' OR p->>'status' IS DISTINCT FROM 'connection_deferred' OR
  p->>'customerConnection' IS DISTINCT FROM 'CUSTOMER-01~03' OR p->>'resultState' IS DISTINCT FROM 'not_evaluated' OR
  p->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR p->'revisionNo' IS DISTINCT FROM '1'::jsonb OR
  p->'parentRevisionId' IS DISTINCT FROM 'null'::jsonb OR p->'syntheticDependency' IS DISTINCT FROM 'false'::jsonb OR
  p->'internalValues' IS DISTINCT FROM '{}'::jsonb OR p->'observations' IS DISTINCT FROM '[]'::jsonb OR
  (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR
  p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR
  encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR
  encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('scope',jsonb_build_object('organizationId',NEW.organization_id::text,'dataMode','customer'),'fixtureId',regexp_replace(substring(p->'derivedFrom'->>'fixtureRevisionId' from 6),'-r1$',''),'publicReferences',p->'publicReferences','logicalCommandId',NEW.logical_command_id::text)),'UTF8')),'hex') IS DISTINCT FROM NEW.request_hash OR
  jsonb_typeof(p->'derivedFrom') IS DISTINCT FROM 'object' OR (p->'derivedFrom')-ARRAY['fixtureRevisionId','relationship']<>'{}'::jsonb OR
  p->'derivedFrom'->>'relationship' IS DISTINCT FROM 'audit_only' OR
  COALESCE(p->'derivedFrom'->>'fixtureRevisionId','') !~ '^DEMO-(PF-Q4|B-CASH|OPS-MONTH|P-PRODUCT)-r1$' OR
  jsonb_typeof(p->'requirements') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'requirements') NOT BETWEEN 1 AND 64 OR
  jsonb_typeof(p->'publicReferences') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'publicReferences')>64
 THEN RAISE EXCEPTION 'empty customer review with fixed audit-only provenance required' USING ERRCODE='23514'; END IF;
 FOR need IN SELECT value FROM jsonb_array_elements(p->'requirements') LOOP
  IF jsonb_typeof(need) IS DISTINCT FROM 'object' OR
   NOT(need ?& ARRAY['key','question','ownerRole','missingReason','requiredFields','fixed','disposition','status']) OR
   need-ARRAY['key','question','ownerRole','missingReason','requiredFields','fixed','disposition','status']<>'{}'::jsonb OR
   need->>'status' IS DISTINCT FROM 'missing' OR need->'fixed' IS DISTINCT FROM 'null'::jsonb OR
   need->>'disposition' NOT IN ('required','not_applicable') OR
   COALESCE(length(btrim(need->>'key')),0)=0 OR COALESCE(length(btrim(need->>'question')),0)=0 OR
   COALESCE(length(btrim(need->>'ownerRole')),0)=0 OR COALESCE(length(btrim(need->>'missingReason')),0)=0 OR
   jsonb_typeof(need->'requiredFields') IS DISTINCT FROM 'array' OR jsonb_array_length(need->'requiredFields') NOT BETWEEN 1 AND 64
  THEN RAISE EXCEPTION 'field-level missing customer requirements required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR ref IN SELECT value FROM jsonb_array_elements(p->'publicReferences') LOOP
  IF jsonb_typeof(ref) IS DISTINCT FROM 'object' OR COALESCE(ref->>'revisionId','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$' OR
   COALESCE(ref->>'revisionId','') ~* '^(latest|current|head)$|^(demo|synthetic|organization):' OR
   (CASE ref->>'kind'
    WHEN 'gpu_price' THEN NOT(ref ?& ARRAY['kind','revisionId','entryId']) OR ref-ARRAY['kind','revisionId','entryId']<>'{}'::jsonb
    WHEN 'benchmark' THEN NOT(ref ?& ARRAY['kind','revisionId','curveId']) OR ref-ARRAY['kind','revisionId','curveId']<>'{}'::jsonb
    WHEN 'exchange_rate' THEN NOT(ref ?& ARRAY['kind','revisionId','currency']) OR ref-ARRAY['kind','revisionId','currency']<>'{}'::jsonb
    ELSE true END)
  THEN RAISE EXCEPTION 'public reference pointer only; customer values and rights grants forbidden' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER customer_review_creation_payload BEFORE INSERT ON enterprise_customer_review_creations FOR EACH ROW EXECUTE FUNCTION validate_customer_review_creation();
--> statement-breakpoint
CREATE TRIGGER customer_review_creation_immutable BEFORE UPDATE OR DELETE ON enterprise_customer_review_creations FOR EACH ROW EXECUTE FUNCTION protect_enterprise_revision();
--> statement-breakpoint
CREATE TRIGGER customer_review_creation_no_truncate BEFORE TRUNCATE ON enterprise_customer_review_creations FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
