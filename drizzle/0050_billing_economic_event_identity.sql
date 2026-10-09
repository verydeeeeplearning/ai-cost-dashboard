-- Preserve immutable v1 documents. New v2 documents pin the declared economic event.
CREATE FUNCTION billing_fixed_economic_event_identity(p jsonb, r jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE m jsonb:=p->'binding'->'mapping'; event text:=r->>'mappedEconomicEventId'; refs jsonb:='[]'::jsonb; kind text:='declared_billing_alias'; period jsonb;
BEGIN
 period:=jsonb_build_object('start',r->'original'->>'periodStart'||'T00:00:00.000Z','end',r->'original'->>'periodEnd'||'T00:00:00.000Z','timeZone','UTC');
 IF event IS NULL OR length(event) NOT BETWEEN 1 AND 200 OR btrim(event)<>event OR
  r->'original'->>'component' NOT IN ('charge','tax','credit','refund') OR
  NOT EXISTS(SELECT 1 FROM enterprise_billing_mapping_revisions mr WHERE mr.organization_id=(p->>'organizationId')::uuid AND mr.data_mode=p->>'dataMode' AND mr.id=(m->>'id')::uuid AND mr.payload=m) OR
  NOT EXISTS(SELECT 1 FROM tca_ledger_revisions l WHERE l.organization_id=(p->>'organizationId')::uuid AND l.data_mode=p->>'dataMode' AND l.id=(m->'ledger'->>'id')::uuid AND l.payload_hash=m->'ledger'->>'payloadHash')
 THEN RAISE EXCEPTION 'fixed billing event source required' USING ERRCODE='23514'; END IF;
 IF event ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' THEN
  kind:='fixed_cost_line'; event:=lower(event);
  SELECT jsonb_agg(jsonb_build_object('id',l.id,'payloadHash',l.payload_hash) ORDER BY l.id::text COLLATE "C") INTO refs
  FROM jsonb_array_elements(m->'costLines') pin
  JOIN tca_cost_line_revisions l ON l.organization_id=(p->>'organizationId')::uuid AND l.data_mode=p->>'dataMode' AND l.id=(pin->>'id')::uuid AND l.payload_hash=pin->>'payloadHash'
  JOIN tca_ledger_revisions plan ON plan.organization_id=l.organization_id AND plan.data_mode=l.data_mode AND plan.id=(m->'ledger'->>'id')::uuid
  WHERE l.economic_event_id=event::uuid AND l.payload->>'chargeType'=r->'original'->>'component' AND l.payload->'servicePeriod'=period
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(plan.payload->'lines') selected WHERE selected->>'id'=l.id::text AND selected->>'payloadHash'=l.payload_hash);
  IF refs IS NULL OR jsonb_array_length(refs)=0 OR
   jsonb_array_length(refs)<>(SELECT count(*) FROM jsonb_array_elements(m->'costLines') pin JOIN tca_cost_line_revisions l ON l.organization_id=(p->>'organizationId')::uuid AND l.data_mode=p->>'dataMode' AND l.id=(pin->>'id')::uuid WHERE l.economic_event_id=event::uuid)
  THEN RAISE EXCEPTION 'selected fixed event period/component/hash required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN jsonb_build_object('policyVersion','mapped-economic-event/1','kind',kind,'organizationId',lower(p->>'organizationId'),'dataMode',p->>'dataMode','serviceId',lower(m->>'serviceId'),'provider',m->>'provider','externalAccountId',m->>'externalAccountId','period',period,'component',r->'original'->>'component','declaredEvent',event,'references',refs);
END $$;
--> statement-breakpoint
CREATE FUNCTION billing_fixed_economic_event_uuid(identity jsonb) RETURNS uuid LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE h text;
BEGIN
 IF identity->>'kind'='fixed_cost_line' THEN RETURN (identity->>'declaredEvent')::uuid; END IF;
 h:=encode(sha256(convert_to(catalog_canonical_json(identity),'UTF8')),'hex');
 RETURN (substr(h,1,8)||'-'||substr(h,9,4)||'-8'||substr(h,14,3)||'-8'||substr(h,18,3)||'-'||substr(h,21,12))::uuid;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_billing_ledger_materialization() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.payload; r jsonb; expected jsonb; event uuid; keys text[];
BEGIN
 IF p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/billing-ledger-materialization' OR p->>'version' NOT IN ('1','2') OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'ledgerId' IS DISTINCT FROM NEW.ledger_id::text OR p->>'ledgerRevisionId' IS DISTINCT FROM NEW.ledger_revision_id::text OR p->>'boundaryRevisionId' IS DISTINCT FROM NEW.boundary_revision_id::text OR p->'binding'->'mapping'->>'id' IS DISTINCT FROM NEW.mapping_revision_id::text OR p->>'generation' IS DISTINCT FROM NEW.generation::text OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR p->>'bindingHash' IS DISTINCT FROM NEW.binding_hash OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines')=0 THEN
 RAISE EXCEPTION 'invalid fixed billing ledger payload' USING ERRCODE='23514'; END IF;
 IF p->>'version'='1' THEN
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'binding'->'rows') row WHERE row ? 'economicEventIdentity') THEN RAISE EXCEPTION 'v1 billing event shape is immutable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 keys:=ARRAY['format','version','organizationId','dataMode','id','createdAt','createdBy','payloadHash','ledgerId','ledgerRevisionId','boundaryRevisionId','generation','bindingHash','binding','lines'];
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR
  NEW.binding_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p->'binding'),'UTF8')),'hex') OR
  NEW.payload_hash IS DISTINCT FROM encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') OR
  jsonb_typeof(p->'binding'->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'binding'->'rows')<>jsonb_array_length(p->'lines')
 THEN RAISE EXCEPTION 'strict v2 billing document/hash required' USING ERRCODE='23514'; END IF;
 keys:=ARRAY['recordId','importId','sourceHash','parserVersion','original','mappedEconomicEventId','economicEventId','economicEventIdentity'];
 FOR r IN SELECT value FROM jsonb_array_elements(p->'binding'->'rows') LOOP
  expected:=billing_fixed_economic_event_identity(p,r); event:=billing_fixed_economic_event_uuid(expected);
  IF NOT(r ?& keys) OR r-keys<>'{}'::jsonb OR r->'economicEventIdentity' IS DISTINCT FROM expected OR r->>'economicEventId' IS DISTINCT FROM event::text OR
   NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'binding'->'mapping'->'rowRules') rule WHERE rule->>'sourceRecordId'=r->'original'->>'sourceRecordId' AND rule->>'economicEventId'=r->>'mappedEconomicEventId') OR
   NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p->'binding'->'admissions') a, jsonb_array_elements(a->'rows') original WHERE a->>'importId'=r->>'importId' AND a->>'rawBytesHash'=r->>'sourceHash' AND a->'parser'->>'version'=r->>'parserVersion' AND original->>'recordId'=r->>'recordId' AND original->'original'=r->'original')
  THEN RAISE EXCEPTION 'canonical fixed billing economic event required' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT row->>'economicEventId') FROM jsonb_array_elements(p->'binding'->'rows') row)<>jsonb_array_length(p->'binding'->'rows') THEN RAISE EXCEPTION 'one billing expression per economic event required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_billing_ledger_materialization_target() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pinned jsonb; actual tca_cost_line_revisions%ROWTYPE; row jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM tca_ledger_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.id=NEW.ledger_revision_id AND r.entity_id=NEW.ledger_id AND r.boundary_revision_id=NEW.boundary_revision_id AND r.revision_no=NEW.generation AND r.created_by=NEW.created_by AND r.created_at=NEW.created_at) THEN
 RAISE EXCEPTION 'fixed billing ledger target mismatch' USING ERRCODE='23514'; END IF;
 IF NEW.payload->>'version'='2' THEN
  FOR pinned IN SELECT value FROM jsonb_array_elements(NEW.payload->'lines') LOOP
   SELECT * INTO actual FROM tca_cost_line_revisions l WHERE l.organization_id=NEW.organization_id AND l.data_mode=NEW.data_mode AND l.id=(pinned->>'costLineRevisionId')::uuid;
   SELECT value INTO row FROM jsonb_array_elements(NEW.payload->'binding'->'rows') WHERE value->>'recordId'=pinned->>'recordId';
   IF actual.id IS NULL OR row IS NULL OR actual.payload_hash IS DISTINCT FROM pinned->>'payloadHash' OR actual.economic_event_id::text IS DISTINCT FROM row->>'economicEventId' OR actual.boundary_revision_id IS DISTINCT FROM NEW.boundary_revision_id OR
    NOT EXISTS(SELECT 1 FROM tca_ledger_revisions ledger,jsonb_array_elements(ledger.payload->'lines') l WHERE ledger.id=NEW.ledger_revision_id AND l->>'id'=actual.id::text AND l->>'payloadHash'=actual.payload_hash)
   THEN RAISE EXCEPTION 'fixed billing event output line mismatch' USING ERRCODE='23514'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_billing_event_adoption() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line jsonb; proof billing_ledger_materializations%ROWTYPE; original jsonb; event uuid; seen uuid[]:=ARRAY[]::uuid[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.payload->'lines') l WHERE l->>'sourceLineKey' LIKE 'billing:%' OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(l->'tags') t WHERE t LIKE 'billing_%')) THEN RETURN NEW; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(NEW.payload->'lines') WHERE value->>'inclusion' IN ('separate','unresolved') LOOP
  event:=(line->>'economicEventId')::uuid;
  IF line->>'sourceLineKey' LIKE 'billing:%' OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(line->'tags') tag WHERE tag LIKE 'billing_%') THEN
   SELECT * INTO proof FROM billing_ledger_materializations b WHERE b.organization_id=NEW.organization_id AND b.data_mode=NEW.data_mode AND EXISTS(SELECT 1 FROM jsonb_array_elements(b.payload->'lines') pin WHERE pin->>'costLineRevisionId'=line->>'id' AND pin->>'payloadHash'=line->>'payloadHash');
   IF proof.id IS NULL THEN RAISE EXCEPTION 'fixed billing event proof required' USING ERRCODE='23514'; END IF;
   -- Original v1 restore keeps its historical event UUID. Reusing that row in a new ledger resolves the alias.
   IF proof.payload->>'version'='2' OR proof.ledger_revision_id<>NEW.id THEN
    SELECT r INTO original FROM jsonb_array_elements(proof.payload->'binding'->'rows') r JOIN jsonb_array_elements(proof.payload->'lines') pin ON pin->>'recordId'=r->>'recordId' WHERE pin->>'costLineRevisionId'=line->>'id';
    IF original IS NULL THEN RAISE EXCEPTION 'fixed billing event row required' USING ERRCODE='23514'; END IF;
    event:=billing_fixed_economic_event_uuid(billing_fixed_economic_event_identity(proof.payload,original));
   END IF;
  END IF;
  IF event=ANY(seen) THEN RAISE EXCEPTION 'duplicate adopted billing economic event' USING ERRCODE='23514'; END IF;
  seen:=array_append(seen,event);
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_billing_event_adoption BEFORE INSERT ON tca_ledger_revisions FOR EACH ROW EXECUTE FUNCTION validate_tca_billing_event_adoption();
