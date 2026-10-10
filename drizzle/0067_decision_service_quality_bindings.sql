CREATE TABLE "enterprise_service_quality_binding_states" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"binding_revision_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"parent_revision_id" uuid,
	"state" text NOT NULL,
	"payload_hash" text NOT NULL,
	"document" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_quality_binding_state" CHECK ("enterprise_service_quality_binding_states"."id"<>"enterprise_service_quality_binding_states"."binding_revision_id" and (("enterprise_service_quality_binding_states"."revision_no"=1 and "enterprise_service_quality_binding_states"."state"='active' and "enterprise_service_quality_binding_states"."parent_revision_id" is null) or ("enterprise_service_quality_binding_states"."revision_no"=2 and "enterprise_service_quality_binding_states"."state"='withdrawn' and "enterprise_service_quality_binding_states"."parent_revision_id" is not null and "enterprise_service_quality_binding_states"."id"<>"enterprise_service_quality_binding_states"."parent_revision_id"))),
	CONSTRAINT "ck_quality_binding_state_hash" CHECK ("enterprise_service_quality_binding_states"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "enterprise_service_quality_bindings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"data_mode" text NOT NULL,
	"service_id" uuid NOT NULL,
	"service_revision_id" uuid NOT NULL,
	"definition_revision_id" uuid NOT NULL,
	"requirement_revision_id" uuid NOT NULL,
	"definition_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"document" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ck_quality_binding_mode" CHECK ("enterprise_service_quality_bindings"."data_mode" in ('demo','customer')),
	CONSTRAINT "ck_quality_binding_hash" CHECK ("enterprise_service_quality_bindings"."payload_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "ck_quality_binding_key" CHECK (char_length(btrim("enterprise_service_quality_bindings"."definition_key")) between 1 and 200)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ux_quality_binding_state_no" ON "enterprise_service_quality_binding_states" USING btree ("organization_id","data_mode","binding_revision_id","revision_no");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_quality_binding_state_scope" ON "enterprise_service_quality_binding_states" USING btree ("organization_id","data_mode","binding_revision_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_quality_binding_scope" ON "enterprise_service_quality_bindings" USING btree ("organization_id","data_mode","id");--> statement-breakpoint
CREATE UNIQUE INDEX "ux_quality_binding_pair" ON "enterprise_service_quality_bindings" USING btree ("organization_id","data_mode","service_revision_id","definition_revision_id","requirement_revision_id","definition_key");

--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_binding_states" ADD CONSTRAINT "enterprise_service_quality_binding_states_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_binding_states" ADD CONSTRAINT "fk_quality_binding_state_policy" FOREIGN KEY ("organization_id","data_mode","binding_revision_id") REFERENCES "public"."enterprise_service_quality_bindings"("organization_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_binding_states" ADD CONSTRAINT "fk_quality_binding_state_parent" FOREIGN KEY ("organization_id","data_mode","binding_revision_id","parent_revision_id") REFERENCES "public"."enterprise_service_quality_binding_states"("organization_id","data_mode","binding_revision_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_bindings" ADD CONSTRAINT "enterprise_service_quality_bindings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_bindings" ADD CONSTRAINT "fk_quality_binding_service" FOREIGN KEY ("organization_id","service_id","data_mode","service_revision_id") REFERENCES "public"."business_service_revisions"("organization_id","service_id","data_mode","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_bindings" ADD CONSTRAINT "fk_quality_binding_definition" FOREIGN KEY ("organization_id","data_mode","service_id","definition_revision_id") REFERENCES "public"."outcome_definition_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enterprise_service_quality_bindings" ADD CONSTRAINT "fk_quality_binding_requirement" FOREIGN KEY ("organization_id","data_mode","service_id","requirement_revision_id") REFERENCES "public"."workload_requirement_revisions"("organization_id","data_mode","service_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
--> statement-breakpoint
CREATE FUNCTION quality_binding_validate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; d outcome_definition_revisions; r workload_requirement_revisions; s business_service_revisions;
 keys text[]:=ARRAY['organizationId','dataMode','format','version','id','serviceId','serviceRevisionId','definitionKey','definitionRevisionId','definitionHash','requirementRevisionId','requirementHash','policyVersion','unit','populationId','period','reason','createdBy','createdAt','payloadHash'];
BEGIN
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/service-quality-binding' OR p->>'version' IS DISTINCT FROM '1' OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'serviceId' IS DISTINCT FROM NEW.service_id::text OR p->>'serviceRevisionId' IS DISTINCT FROM NEW.service_revision_id::text OR p->>'definitionRevisionId' IS DISTINCT FROM NEW.definition_revision_id::text OR p->>'requirementRevisionId' IS DISTINCT FROM NEW.requirement_revision_id::text OR p->>'definitionKey' IS DISTINCT FROM NEW.definition_key OR p->>'policyVersion' IS DISTINCT FROM 'decision-service-quality-binding/1' OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR char_length(btrim(p->>'reason')) NOT BETWEEN 1 AND 200 OR encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash THEN RAISE EXCEPTION 'strict immutable quality policy required' USING ERRCODE='23514'; END IF;
 SELECT * INTO d FROM outcome_definition_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND id=NEW.definition_revision_id;
 SELECT * INTO r FROM workload_requirement_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND id=NEW.requirement_revision_id;
 SELECT * INTO s FROM business_service_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND service_id=NEW.service_id AND id=NEW.service_revision_id;
 IF d.id IS NULL OR r.id IS NULL OR s.id IS NULL OR d.status<>'complete' OR d.outcome_kind<>'joint_quality_slo' OR r.status<>'complete' OR r.definition_revision_id<>d.id OR d.payload_hash IS DISTINCT FROM p->>'definitionHash' OR r.payload_hash IS DISTINCT FROM p->>'requirementHash' OR d.unit IS DISTINCT FROM p->>'unit' OR r.unit<>d.unit OR d.population_id IS DISTINCT FROM p->>'populationId' OR r.population_id<>d.population_id OR p->'period' IS DISTINCT FROM d.payload->'period' OR r.payload->'period' IS DISTINCT FROM d.payload->'period' OR d.period_start<s.period_start OR d.period_end>s.period_end OR d.time_zone IS DISTINCT FROM s.payload->'effectivePeriod'->>'timeZone' THEN RAISE EXCEPTION 'exact quality definition requirement and service scope required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER quality_binding_validate BEFORE INSERT ON enterprise_service_quality_bindings FOR EACH ROW EXECUTE FUNCTION quality_binding_validate();
--> statement-breakpoint
CREATE FUNCTION quality_binding_state_validate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; prior enterprise_service_quality_binding_states;
 keys text[]:=ARRAY['organizationId','dataMode','format','version','id','bindingRevisionId','revisionNo','parentRevisionId','state','reason','createdBy','createdAt','payloadHash'];
BEGIN
 PERFORM id FROM enterprise_service_quality_bindings WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=NEW.binding_revision_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'quality policy required' USING ERRCODE='23514'; END IF;
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/service-quality-binding-state' OR p->>'version' IS DISTINCT FROM '1' OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'bindingRevisionId' IS DISTINCT FROM NEW.binding_revision_id::text OR (p->>'revisionNo')::int IS DISTINCT FROM NEW.revision_no OR (p->>'parentRevisionId')::uuid IS DISTINCT FROM NEW.parent_revision_id OR p->>'state' IS DISTINCT FROM NEW.state OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR char_length(btrim(p->>'reason')) NOT BETWEEN 1 AND 200 OR encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash THEN RAISE EXCEPTION 'strict quality policy state required' USING ERRCODE='23514'; END IF;
 SELECT * INTO prior FROM enterprise_service_quality_binding_states WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND binding_revision_id=NEW.binding_revision_id ORDER BY revision_no DESC LIMIT 1;
 IF prior.id IS NULL THEN
  IF NEW.revision_no<>1 OR NEW.parent_revision_id IS NOT NULL OR NEW.state<>'active' THEN RAISE EXCEPTION 'initial quality policy state required' USING ERRCODE='23514'; END IF;
 ELSE
  IF prior.state<>'active' OR NEW.state<>'withdrawn' OR NEW.revision_no<>prior.revision_no+1 OR NEW.parent_revision_id IS DISTINCT FROM prior.id OR NEW.created_at<prior.created_at THEN RAISE EXCEPTION 'quality policy withdrawal CAS required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER quality_binding_state_validate BEFORE INSERT ON enterprise_service_quality_binding_states FOR EACH ROW EXECUTE FUNCTION quality_binding_state_validate();
--> statement-breakpoint
CREATE FUNCTION quality_binding_initial_state_required() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM enterprise_service_quality_binding_states WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND binding_revision_id=NEW.id AND revision_no=1 AND state='active') THEN RAISE EXCEPTION 'quality policy registration and initial state must be atomic' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER quality_binding_initial_state_required AFTER INSERT ON enterprise_service_quality_bindings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION quality_binding_initial_state_required();
--> statement-breakpoint
CREATE TRIGGER quality_binding_immutable BEFORE UPDATE OR DELETE ON enterprise_service_quality_bindings FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER quality_binding_no_truncate BEFORE TRUNCATE ON enterprise_service_quality_bindings FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
CREATE TRIGGER quality_binding_state_immutable BEFORE UPDATE OR DELETE ON enterprise_service_quality_binding_states FOR EACH ROW EXECUTE FUNCTION reject_modification();
--> statement-breakpoint
CREATE TRIGGER quality_binding_state_no_truncate BEFORE TRUNCATE ON enterprise_service_quality_binding_states FOR EACH STATEMENT EXECUTE FUNCTION reject_truncate();
--> statement-breakpoint
