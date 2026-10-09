-- Existing project projection semantics are kept under their immutable v1 implementation.
ALTER FUNCTION validate_tca_legacy_projection(uuid,uuid,text,jsonb,timestamptz) RENAME TO validate_tca_project_legacy_projection_v1;
--> statement-breakpoint
CREATE FUNCTION tca_service_decimal_text(n numeric) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT CASE WHEN position('.' in n::text)>0 THEN rtrim(rtrim(n::text,'0'),'.') ELSE n::text END
$$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_legacy_projection(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE projection tca_legacy_plan_projections; fixed_row tca_legacy_projection_rows; boundary tca_boundary_revisions;
 r jsonb; tag text; pins text[]; share_text text; share numeric; b service_workload_binding_revisions; owner service_workload_bindings;
 allocation service_workload_allocations; expected_amount jsonb; seen_workloads uuid[]:=ARRAY[]::uuid[];
 ref jsonb; app enterprise_applicability_revisions; source_id uuid; source_scope text; control enterprise_evidence_source_controls; rights jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(line->'tags') t WHERE t LIKE 'legacy-service-%') THEN
  PERFORM validate_tca_project_legacy_projection_v1(boundary_id,org_id,mode,line,at_time); RETURN;
 END IF;
 SELECT * INTO projection FROM tca_legacy_plan_projections WHERE organization_id=org_id AND data_mode=mode AND id=(line->'sourceProjection'->>'projectionId')::uuid;
 SELECT * INTO fixed_row FROM tca_legacy_projection_rows WHERE organization_id=org_id AND data_mode=mode AND projection_id=projection.id AND row_key=line->'sourceProjection'->>'rowKey';
 SELECT * INTO boundary FROM tca_boundary_revisions WHERE organization_id=org_id AND data_mode=mode AND id=boundary_id;
 r:=fixed_row.payload;
 IF projection.id IS NULL OR fixed_row.projection_id IS NULL OR boundary.id IS NULL OR boundary.target_type<>'service'
 OR (line->'sourceProjection')-ARRAY['projectionId','rowKey']<>'{}'::jsonb OR line->>'origin'<>'engine_projection' OR line->'evidence'<>'[]'::jsonb
 OR line->>'evidenceLevel'<>'assumed' OR line->'provenance' IS DISTINCT FROM '{"sourceKind":"user_assumption","syntheticDependency":true}'::jsonb
 OR line->>'economicEventId'<>fixed_row.economic_event_id::text OR line->>'sourceLineKey'<>'legacy:'||fixed_row.row_key
 OR line->>'categoryId'<>r->>'categoryId' OR line->>'legacyComponent'<>r->>'legacyComponent'
 OR line->'servicePeriod' IS DISTINCT FROM r->'servicePeriod' OR line->'cashDate' IS DISTINCT FROM r->'cashDate'
 OR line->'quantity'<>'null'::jsonb OR line->'rate'<>'null'::jsonb OR line->'rateUnitQuantity'<>'null'::jsonb
 OR line->>'recurrence' IS DISTINCT FROM r->>'recurrence' OR line->>'recognitionPolicy'<>'as_reported' OR line->>'inclusion'<>'separate' OR at_time<projection.created_at
 OR (r->'source'->>'part'='direct' AND (jsonb_array_length(r->'projectWorkloadIds')<>1 OR line->'scope' IS DISTINCT FROM jsonb_build_object('kind','direct_workload','projectWorkloadId',r->'projectWorkloadIds'->>0)))
 OR (r->'source'->>'part'='shared' AND line->'scope' IS DISTINCT FROM '{"kind":"unallocated"}'::jsonb)
 OR (SELECT count(*) FROM jsonb_array_elements_text(line->'tags') t WHERE t='legacy-service-bindings/1')<>1
 OR (SELECT count(*) FROM jsonb_array_elements_text(line->'tags') t WHERE t LIKE 'legacy-service-share/%')<>1
 THEN RAISE EXCEPTION 'exact fixed service legacy source required' USING ERRCODE='23514'; END IF;
 SELECT substr(t,length('legacy-service-share/')+1) INTO share_text FROM jsonb_array_elements_text(line->'tags') t WHERE t LIKE 'legacy-service-share/%';
 IF share_text !~ '^(0[.][0-9]*[1-9]|1)$' THEN RAISE EXCEPTION 'canonical positive service fraction required' USING ERRCODE='23514'; END IF;
 share:=share_text::numeric;
 IF share<=0 OR share>1 THEN RAISE EXCEPTION 'service fraction range required' USING ERRCODE='23514'; END IF;
 SELECT array_agg(t ORDER BY t) INTO pins FROM jsonb_array_elements_text(line->'tags') t WHERE t LIKE 'legacy-service-binding/%';
 IF pins IS NULL OR cardinality(pins)<>jsonb_array_length(r->'projectWorkloadIds')
 OR (SELECT count(*) FROM jsonb_array_elements_text(line->'tags') t WHERE t LIKE 'legacy-service-%')<>cardinality(pins)+2
 OR (SELECT count(DISTINCT t) FROM unnest(pins) t)<>cardinality(pins) THEN RAISE EXCEPTION 'one fixed binding per source workload required' USING ERRCODE='23514'; END IF;
 FOREACH tag IN ARRAY pins LOOP
  IF tag !~ '^legacy-service-binding/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/[a-f0-9]{64}$' THEN RAISE EXCEPTION 'typed fixed binding tag required' USING ERRCODE='23514'; END IF;
  SELECT * INTO b FROM service_workload_binding_revisions WHERE organization_id=org_id AND data_mode=mode AND id=split_part(tag,'/',2)::uuid;
  SELECT * INTO owner FROM service_workload_bindings WHERE organization_id=org_id AND data_mode=mode AND id=b.binding_id;
  SELECT * INTO allocation FROM service_workload_allocations WHERE organization_id=org_id AND data_mode=mode AND binding_revision_id=b.id AND service_id=boundary.service_id AND service_revision_id=boundary.service_revision_id;
  IF b.id IS NULL OR owner.id IS NULL OR allocation.binding_revision_id IS NULL OR b.payload_hash<>split_part(tag,'/',3)
  OR owner.project_id<>projection.project_id OR owner.scenario_revision_id<>projection.scenario_revision_id
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(r->'projectWorkloadIds') ids WHERE ids::uuid=owner.project_workload_id) OR owner.project_workload_id=ANY(seen_workloads)
  OR b.created_at>projection.created_at OR allocation.share::numeric<>share
  OR b.payload->'sourceQuantity'->'period'->>'timeZone' IS DISTINCT FROM r->'servicePeriod'->>'timeZone'
  OR (b.payload->'sourceQuantity'->'period'->>'start')::timestamptz>(r->'servicePeriod'->>'start')::timestamptz
  OR (b.payload->'sourceQuantity'->'period'->>'end')::timestamptz<(r->'servicePeriod'->>'end')::timestamptz
  THEN RAISE EXCEPTION 'same scoped workload/service revision/fraction/period required' USING ERRCODE='23514'; END IF;
  seen_workloads:=array_append(seen_workloads,owner.project_workload_id);
  FOR ref IN SELECT value FROM jsonb_array_elements(b.payload->'evidence') LOOP
   IF NOT (ref ?& ARRAY['scope','dataType','revisionId','applicabilityRevisionId']) OR
    (ref->>'scope'='public' AND ref-ARRAY['scope','dataType','revisionId','applicabilityRevisionId']<>'{}'::jsonb) OR
    (ref->>'scope'='organization' AND (ref-ARRAY['scope','dataType','revisionId','applicabilityRevisionId','organizationId','dataMode']<>'{}'::jsonb OR (ref->>'organizationId')::uuid<>org_id OR ref->>'dataMode'<>mode)) OR
    ref->>'scope' NOT IN ('public','organization') THEN RAISE EXCEPTION 'same scoped typed mapping evidence required' USING ERRCODE='23514'; END IF;
   source_scope:=CASE WHEN ref->>'scope'='public' THEN 'public' ELSE 'org:'||org_id::text||':'||mode END;
   SELECT * INTO app FROM enterprise_applicability_revisions WHERE scope_key='org:'||org_id::text||':'||mode AND id=(ref->>'applicabilityRevisionId')::uuid AND evidence_scope_key=source_scope AND evidence_revision_id=(ref->>'revisionId')::uuid;
   SELECT e.source_revision_id INTO source_id FROM enterprise_evidence_revisions e JOIN enterprise_evidence_source_revisions s ON s.scope_key=e.scope_key AND s.id=e.source_revision_id
    JOIN enterprise_evidence_capture_revisions c ON c.scope_key=e.scope_key AND c.id=e.capture_revision_id AND c.source_revision_id=s.id AND c.rights_revision_id=e.rights_revision_id
    JOIN enterprise_evidence_rights_revisions cr ON cr.scope_key=e.scope_key AND cr.id=e.rights_revision_id AND cr.source_revision_id=s.id
    WHERE e.scope_key=source_scope AND e.id=(ref->>'revisionId')::uuid AND s.source_kind=ref->>'dataType';
   IF app.id IS NULL OR source_id IS NULL OR app.target_type<>'business_service' OR app.status='not_applicable'
    OR NOT EXISTS(SELECT 1 FROM service_workload_allocations a WHERE a.organization_id=org_id AND a.data_mode=mode AND a.binding_revision_id=b.id AND a.service_id=app.target_entity_id AND a.service_revision_id=app.target_revision_id)
   THEN RAISE EXCEPTION 'fixed mapping evidence applicability required' USING ERRCODE='23514'; END IF;
   SELECT * INTO control FROM enterprise_evidence_source_controls WHERE scope_key=source_scope AND source_revision_id=source_id FOR UPDATE;
   SELECT payload INTO rights FROM enterprise_evidence_rights_revisions WHERE scope_key=source_scope AND id=control.current_rights_revision_id AND source_revision_id=source_id;
   IF control.source_revision_id IS NULL OR control.state<>'available' OR rights IS NULL
    OR rights->'permissions'->>'read' IS DISTINCT FROM 'allowed' OR rights->'permissions'->>'process' IS DISTINCT FROM 'allowed' OR rights->'permissions'->>'internal_report' IS DISTINCT FROM 'allowed'
    OR rights->>'checkedAt' IS NULL OR (rights->>'checkedAt')::timestamptz>at_time
    OR (rights->>'validFrom' IS NOT NULL AND (rights->>'validFrom')::timestamptz>greatest(at_time,clock_timestamp()))
    OR (rights->>'validUntil' IS NOT NULL AND (rights->>'validUntil')::timestamptz<=greatest(at_time,clock_timestamp()))
   THEN RAISE EXCEPTION 'current mapping processing rights required' USING ERRCODE='23514'; END IF;
  END LOOP;
 END LOOP;
 expected_amount:=r->'calculation'->'cost';
 IF expected_amount->>'status'='calculated' THEN expected_amount:=jsonb_set(expected_amount,'{value,amount}',to_jsonb(tca_service_decimal_text((expected_amount->'value'->>'amount')::numeric*share)));
 ELSIF expected_amount->>'status'='unknown' AND expected_amount ? 'knownPartial' THEN expected_amount:=jsonb_set(expected_amount,'{knownPartial,amount}',to_jsonb(tca_service_decimal_text((expected_amount->'knownPartial'->>'amount')::numeric*share))); END IF;
 IF line->'originalAmount' IS DISTINCT FROM expected_amount THEN RAISE EXCEPTION 'exact derived service amount required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_service_mapping_adoption() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fixed_line tca_cost_line_revisions; ref jsonb;
BEGIN
 FOR ref IN SELECT value FROM jsonb_array_elements(NEW.document->'inputManifest'->'costLineRevisions') LOOP
  SELECT * INTO fixed_line FROM tca_cost_line_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id=(ref->>'id')::uuid AND payload_hash=ref->>'hash';
  IF fixed_line.id IS NOT NULL AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(fixed_line.payload->'tags') t WHERE t LIKE 'legacy-service-%') THEN
   PERFORM validate_tca_legacy_projection(NEW.boundary_revision_id,NEW.organization_id,NEW.data_mode,fixed_line.payload,NEW.created_at);
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER tca_service_mapping_adoption BEFORE INSERT ON tca_evaluations FOR EACH ROW EXECUTE FUNCTION validate_tca_service_mapping_adoption();
