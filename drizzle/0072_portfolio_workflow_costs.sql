-- 기존 portfolio v1 원문·재현 계약은 유지합니다. v2의 고정 원천과 금액만 추가 검증합니다.
CREATE FUNCTION portfolio_v2_scaled_cost(c jsonb,s numeric,currency text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE n numeric; result jsonb:=c;
BEGIN
 IF (c->>'status')='calculated' THEN
  IF (c->'value'->>'currency') IS DISTINCT FROM currency THEN RAISE EXCEPTION 'portfolio cost currency mismatch' USING ERRCODE='23514';END IF;
  n:=tca_model_rational12(((c->'value'->>'amount'))::numeric*s,1);
  result:=jsonb_build_object('status','calculated','value',tca_model_money(n,currency));
 ELSIF (c->>'status')='unknown' AND c ? 'knownPartial' THEN
  IF (c->'knownPartial'->>'currency') IS DISTINCT FROM currency THEN RAISE EXCEPTION 'portfolio partial currency mismatch' USING ERRCODE='23514';END IF;
  n:=tca_model_rational12(((c->'knownPartial'->>'amount'))::numeric*s,1);
  result:=jsonb_set(c,'{knownPartial}',tca_model_money(n,currency));
 ELSIF (c->>'status') NOT IN ('unknown','not_applicable') THEN RAISE EXCEPTION 'portfolio cost state required' USING ERRCODE='23514';END IF;
 RETURN result;
END $$;
--> statement-breakpoint
CREATE FUNCTION portfolio_v2_sum_costs(costs jsonb,currency text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE c jsonb;f jsonb; reasons text[]:=ARRAY[]::text[];fields jsonb:='[]';total numeric:=0;has_known boolean:=false;has_unknown boolean:=false;common text;result jsonb;
BEGIN
 IF jsonb_array_length(costs)=0 THEN RETURN jsonb_build_object('status','not_applicable','reasonCode','NO_COMPONENTS');END IF;
 FOR c IN SELECT value FROM jsonb_array_elements(costs) LOOP
  IF (c->>'status')='unknown' THEN
   has_unknown:=true;reasons:=array_append(reasons,(c->>'reasonCode'));
   FOR f IN SELECT value FROM jsonb_array_elements((c->'missingFields')) LOOP IF NOT(fields @> jsonb_build_array(f)) THEN fields:=fields||jsonb_build_array(f);END IF;END LOOP;
  END IF;
  IF (c->>'status')='calculated' THEN
   IF (c->'value'->>'currency') IS DISTINCT FROM currency THEN RAISE EXCEPTION 'portfolio aggregate currency mismatch' USING ERRCODE='23514';END IF;
   total:=total+((c->'value'->>'amount'))::numeric;has_known:=true;
  ELSIF (c->>'status')='unknown' AND c ? 'knownPartial' THEN
   IF (c->'knownPartial'->>'currency') IS DISTINCT FROM currency THEN RAISE EXCEPTION 'portfolio aggregate partial currency mismatch' USING ERRCODE='23514';END IF;
   total:=total+((c->'knownPartial'->>'amount'))::numeric;has_known:=true;
  END IF;
 END LOOP;
 IF has_unknown THEN
  SELECT CASE WHEN count(DISTINCT r)=1 THEN min(r) ELSE 'INCOMPLETE_COMPONENTS' END INTO common FROM unnest(reasons) r;
  result:=jsonb_build_object('status','unknown','reasonCode',common,'missingFields',fields);
  IF has_known THEN result:=result||jsonb_build_object('knownPartial',tca_model_money(total,currency));END IF;RETURN result;
 END IF;
 IF has_known THEN RETURN jsonb_build_object('status','calculated','value',tca_model_money(total,currency));END IF;
 SELECT CASE WHEN count(DISTINCT (v->>'reasonCode'))=1 THEN min((v->>'reasonCode')) ELSE 'ALL_COMPONENTS_NOT_APPLICABLE' END INTO common FROM jsonb_array_elements(costs) v;
 RETURN jsonb_build_object('status','not_applicable','reasonCode',common);
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_portfolio_workflow_evaluation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb:=NEW.payload;r jsonb;m jsonb;p enterprise_portfolio_revisions%ROWTYPE;a enterprise_decision_alternative_revisions%ROWTYPE;e enterprise_decision_evaluations%ROWTYPE;
 c jsonb; o jsonb; ref jsonb; t tca_evaluations%ROWTYPE;b tca_boundary_revisions%ROWTYPE;l tca_ledger_revisions%ROWTYPE;pin jsonb;alt_result jsonb;expected jsonb;events jsonb;parents jsonb;
 choices jsonb:='[]';overlays jsonb:='[]';lines jsonb:='[]';line jsonb;component jsonb;res record;line_cost jsonb;basis text;costs jsonb;actual jsonb;scope text:='full_tca';os text;currency text;scale numeric;key text;dedup jsonb:='{}';matching jsonb;event_groups jsonb;item jsonb;groups text[];overlap boolean;overlay_count integer:=0;pin_count integer;synthetic boolean:=false;
BEGIN
 IF NEW.version=1 THEN RETURN NEW;END IF;
 r:=(d->'result');m:=(r->'inputManifest');currency:=(m->>'currency');
 IF NEW.version<>2 OR NEW.format<>'ai-cost-dashboard/portfolio-evaluation' OR NEW.engine_version<>'enterprise-portfolio-2.0.0' OR (d->>'format') IS DISTINCT FROM NEW.format OR (d->>'version') IS DISTINCT FROM '2' OR (d->>'engineVersion') IS DISTINCT FROM NEW.engine_version OR
 (d->>'engineArtifactHash') IS DISTINCT FROM 'e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293' OR (m->>'engineArtifactHash') IS DISTINCT FROM (d->>'engineArtifactHash') OR (m->>'engineVersion') IS DISTINCT FROM NEW.engine_version OR
 (d->>'fingerprint') IS DISTINCT FROM NEW.fingerprint OR (d->>'inputManifestHash') IS DISTINCT FROM NEW.input_manifest_hash OR (d->>'resultHash') IS DISTINCT FROM NEW.result_hash OR
 encode(sha256(convert_to(catalog_canonical_json(m),'UTF8')),'hex') IS DISTINCT FROM NEW.input_manifest_hash OR encode(sha256(convert_to(catalog_canonical_json(r),'UTF8')),'hex') IS DISTINCT FROM NEW.result_hash OR
 encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('engineVersion',NEW.engine_version,'engineArtifactHash',(d->>'engineArtifactHash'),'inputManifestHash',NEW.input_manifest_hash,'resultHash',NEW.result_hash)),'UTF8')),'hex') IS DISTINCT FROM NEW.fingerprint OR
 ((r->>'organizationId'))::uuid IS DISTINCT FROM NEW.organization_id OR (r->>'dataMode') IS DISTINCT FROM NEW.data_mode OR (r->'claimEligibility') IS DISTINCT FROM '{"optimal":false,"organizationUnitCost":false,"technicalSloValidated":false,"realizedRoi":false}'::jsonb
 THEN RAISE EXCEPTION 'fixed portfolio v2 engine scope hash and claims required' USING ERRCODE='23514';END IF;
 SELECT * INTO p FROM enterprise_portfolio_revisions WHERE id=NEW.portfolio_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
 IF p.id IS NULL OR ((m->>'portfolioRevisionId'))::uuid IS DISTINCT FROM p.id OR (m->>'portfolioPayloadHash') IS DISTINCT FROM p.payload_hash OR (m->'period') IS DISTINCT FROM (p.payload->'period') OR (m->>'currency') IS DISTINCT FROM (p.payload->>'currency') OR (m->'baselineRevisionId') IS DISTINCT FROM (p.payload->'baselineRevisionId')
 THEN RAISE EXCEPTION 'fixed portfolio revision required' USING ERRCODE='23514';END IF;
 FOR c IN SELECT v FROM jsonb_array_elements((p.payload->'choices')) v WHERE EXISTS(SELECT 1 FROM jsonb_array_elements_text((p.payload->'selectedChoiceIds')) s WHERE s::uuid=((v->>'id'))::uuid) ORDER BY (v->>'id') COLLATE "C" LOOP
  SELECT * INTO a FROM enterprise_decision_alternative_revisions WHERE id=((c->>'alternativeRevisionId'))::uuid AND case_revision_id=((c->>'caseRevisionId'))::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  SELECT * INTO e FROM enterprise_decision_evaluations WHERE id=((c->>'evaluationRunId'))::uuid AND case_revision_id=((c->>'caseRevisionId'))::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
  IF a.id IS NULL OR e.id IS NULL OR e.fingerprint IS DISTINCT FROM (c->>'evaluationFingerprint') THEN RAISE EXCEPTION 'same fixed case alternative evaluation required' USING ERRCODE='23514';END IF;
  choices:=choices||jsonb_build_array(c||jsonb_build_object('alternativePayloadHash',a.payload_hash,'scale',tca_service_decimal_text(((c->>'scale'))::numeric),'dependsOnChoiceIds',(SELECT coalesce(jsonb_agg(v ORDER BY v #>> '{}' COLLATE "C"),'[]') FROM jsonb_array_elements((c->'dependsOnChoiceIds')) v),'resourceUsageRevisionIds',(SELECT coalesce(jsonb_agg(v ORDER BY v #>> '{}' COLLATE "C"),'[]') FROM jsonb_array_elements((c->'resourceUsageRevisionIds')) v)));
  synthetic:=synthetic OR a.synthetic_dependency;scale:=((c->>'scale'))::numeric;
  SELECT v INTO o FROM jsonb_array_elements((m->'workflowCostOverlays')) v WHERE ((v->>'choiceId'))::uuid=((c->>'id'))::uuid;
  IF e.format='ai-cost-dashboard/decision-workflow-evaluation' THEN
   overlay_count:=overlay_count+1;
   IF o IS NULL OR (SELECT count(*) FROM jsonb_array_elements((m->'workflowCostOverlays')) v WHERE ((v->>'choiceId'))::uuid=((c->>'id'))::uuid)<>1 OR
    ((o->>'organizationId'))::uuid IS DISTINCT FROM NEW.organization_id OR (o->>'dataMode') IS DISTINCT FROM NEW.data_mode OR ((o->>'alternativeRevisionId'))::uuid IS DISTINCT FROM a.id OR (o->>'alternativePayloadHash') IS DISTINCT FROM a.payload_hash OR ((o->>'evaluationRunId'))::uuid IS DISTINCT FROM e.id OR (o->>'evaluationFingerprint') IS DISTINCT FROM e.fingerprint OR
    (o->>'inputManifestHash') IS DISTINCT FROM e.input_manifest_hash OR (o->>'resultHash') IS DISTINCT FROM e.result_hash OR (o->>'engineArtifactHash') IS DISTINCT FROM (e.payload->>'engineArtifactHash') OR (o->'period') IS DISTINCT FROM (e.payload->'result'->'inputManifest'->'comparisonScope'->'period') OR
    ((o->'period'->>'start'))::timestamptz IS DISTINCT FROM ((m->'period'->>'start'))::timestamptz OR ((o->'period'->>'end'))::timestamptz IS DISTINCT FROM ((m->'period'->>'end'))::timestamptz OR (o->'period'->>'timeZone') IS DISTINCT FROM (m->'period'->>'timeZone') OR
    (o->>'currency') IS DISTINCT FROM currency OR (o->>'recognitionBasis') IS DISTINCT FROM (e.payload->'result'->'inputManifest'->'comparisonScope'->>'costBasis') OR (o->>'recognitionBasis') NOT IN ('cash','period_cost') OR scale<>1 OR ((c->>'startsAt'))::timestamptz IS DISTINCT FROM ((o->'period'->>'start'))::timestamptz
   THEN RAISE EXCEPTION 'exact workflow cost selection and unscaled fixed period required' USING ERRCODE='23514';END IF;
   pin_count:=0;os:='full_tca';
   FOR ref IN SELECT v FROM jsonb_array_elements((e.payload->'result'->'inputManifest'->'tcaInputs')) v WHERE ((v->>'alternativeRevisionId'))::uuid=a.id LOOP
    SELECT * INTO t FROM tca_evaluations WHERE id=((ref->>'runId'))::uuid AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
    SELECT * INTO b FROM tca_boundary_revisions WHERE id=t.boundary_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
    SELECT * INTO l FROM tca_ledger_revisions WHERE id=t.ledger_revision_id AND organization_id=NEW.organization_id AND data_mode=NEW.data_mode;
    IF t.id IS NULL OR b.id IS NULL OR l.id IS NULL OR t.fingerprint IS DISTINCT FROM (ref->>'fingerprint') OR t.input_hash IS DISTINCT FROM (ref->>'inputHash') OR t.result_hash IS DISTINCT FROM (ref->>'resultHash') OR t.engine_version IS DISTINCT FROM (ref->>'engineVersion') OR t.policy_version IS DISTINCT FROM (ref->>'policyVersion') OR coalesce((t.document->'engineArtifactHash'),'null'::jsonb) IS DISTINCT FROM (ref->'engineArtifactHash') OR b.id IS DISTINCT FROM ((ref->>'boundaryRevisionId'))::uuid OR b.payload_hash IS DISTINCT FROM (ref->>'boundaryHash') OR l.boundary_revision_id IS DISTINCT FROM b.id
    THEN RAISE EXCEPTION 'actual fixed workflow TCA ledger required' USING ERRCODE='23514';END IF;
    IF (CASE b.recognition_basis WHEN 'nominal_cash' THEN 'cash' ELSE 'period_cost' END)<>(o->>'recognitionBasis') THEN CONTINUE;END IF;
    pin_count:=pin_count+1;
    SELECT coalesce(jsonb_agg(v ORDER BY v #>> '{}' COLLATE "C"),'[]') INTO events FROM (SELECT DISTINCT (x->'economicEventId') v FROM jsonb_array_elements((l.payload->'lines')) x) q;
    SELECT coalesce(jsonb_agg(v ORDER BY v #>> '{}' COLLATE "C"),'[]') INTO parents FROM (SELECT DISTINCT (parent->'economicEventId') v FROM jsonb_array_elements((l.payload->'lines')) child JOIN jsonb_array_elements((l.payload->'lines')) parent ON ((parent->>'entityId'))::uuid=((child->>'includedInLineId'))::uuid WHERE (child->>'includedInLineId') IS NOT NULL) q;
    expected:=ref||jsonb_build_object('ledgerRevisionId',l.id::text,'ledgerHash',l.payload_hash,'economicEventIds',events,'includedInEconomicEventIds',parents);
    SELECT v INTO pin FROM jsonb_array_elements((o->'tcaInputs')) v WHERE ((v->>'runId'))::uuid=t.id;
    IF pin IS DISTINCT FROM expected THEN RAISE EXCEPTION 'immutable ledger and economic inclusion pins required' USING ERRCODE='23514';END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements((b.payload->'categoryScope')) q WHERE (q->>'status')='unknown') THEN os:='unknown';
    ELSIF os<>'unknown' AND (EXISTS(SELECT 1 FROM jsonb_array_elements((b.payload->'categoryScope')) q WHERE (q->>'status')='excluded') OR EXISTS(SELECT 1 FROM jsonb_array_elements((l.payload->'lines')) q WHERE (q->'sourceDecisionModel'->>'costScope')='direct_only')) THEN os:='direct_only';END IF;
   END LOOP;
   IF jsonb_array_length((o->'tcaInputs'))<>pin_count THEN RAISE EXCEPTION 'exact cost basis TCA pins required' USING ERRCODE='23514';END IF;
   SELECT v INTO alt_result FROM jsonb_array_elements((e.payload->'result'->'alternativeResults')) v WHERE ((v->>'alternativeRevisionId'))::uuid=a.id;
   expected:=CASE WHEN pin_count=0 THEN '{"status":"unknown","reasonCode":"TCA_SOURCE_UNCONFIRMED","missingFields":["workflowTcaSources"]}'::jsonb ELSE (alt_result->'totalCost') END;
   IF pin_count=0 THEN os:='unknown';END IF;
   IF (o->'cost') IS DISTINCT FROM expected OR (o->>'costScope') IS DISTINCT FROM os OR (o->'syntheticDependency') IS DISTINCT FROM (e.payload->'result'->'syntheticDependency') THEN RAISE EXCEPTION 'workflow amount state partial and direct cost scope must match fixed source' USING ERRCODE='23514';END IF;
   synthetic:=synthetic OR ((o->>'syntheticDependency'))::boolean;
   overlays:=overlays||jsonb_build_array(o);
  ELSE
   IF o IS NOT NULL THEN RAISE EXCEPTION 'legacy decision cannot carry workflow overlay' USING ERRCODE='23514';END IF;
   os:=CASE WHEN (a.payload->>'costCoverage')='unknown' OR jsonb_array_length((a.payload->'missingCostFields'))>0 THEN 'unknown' ELSE (a.payload->>'costCoverage') END;
   FOR component IN SELECT value FROM jsonb_array_elements((a.payload->'components')) LOOP
    FOR line IN SELECT value FROM jsonb_array_elements((component->'costLines')) LOOP
     IF (line->>'inclusion')='excluded' THEN CONTINUE;END IF;
     key:=((line->>'recognitionBasis'))||':'||lower((line->>'economicEventId'));
     line:=jsonb_set(line,'{cost}',portfolio_v2_scaled_cost((line->'cost'),scale,currency));
     IF dedup ? key AND ((dedup->key->'cost') IS DISTINCT FROM (line->'cost') OR (dedup->key->'includedInEconomicEventId') IS DISTINCT FROM (line->'includedInEconomicEventId') OR (dedup->key->>'inclusion') IS DISTINCT FROM (line->>'inclusion')) THEN RAISE EXCEPTION 'duplicate economic event with conflicting amount or inclusion' USING ERRCODE='23514';END IF;
     dedup:=jsonb_set(dedup,ARRAY[key],line,true);
    END LOOP;
   END LOOP;
  END IF;
  IF os='unknown' THEN scope:='unknown';ELSIF scope<>'unknown' AND os='direct_only' THEN scope:='direct_only';END IF;
 END LOOP;
 IF (m->'choices') IS DISTINCT FROM choices OR jsonb_array_length((m->'workflowCostOverlays'))<>overlay_count OR (r->>'costScope') IS DISTINCT FROM scope THEN RAISE EXCEPTION 'exact selected choices overlays and cost scope required' USING ERRCODE='23514';END IF;
 FOR res IN SELECT * FROM enterprise_resource_pool_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND id IN (SELECT s::uuid FROM jsonb_array_elements_text((p.payload->'resourcePoolRevisionIds')) s) LOOP
  synthetic:=synthetic OR EXISTS(SELECT 1 FROM jsonb_array_elements((res.payload->'costLines')) q WHERE (q->'provenance'->>'syntheticDependency')='true');
  IF (res.payload->>'lifecycle')='available' OR EXISTS(SELECT 1 FROM jsonb_array_elements(choices) ch JOIN enterprise_decision_alternative_revisions al ON al.id=((ch->>'alternativeRevisionId'))::uuid,jsonb_array_elements((al.payload->'components')) cp WHERE (cp->'target'->>'type')='resource' AND ((cp->'target'->>'resourceRevisionId'))::uuid=res.id) THEN
   FOR line IN SELECT value FROM jsonb_array_elements((res.payload->'costLines')) LOOP
    IF (line->>'inclusion')='excluded' THEN CONTINUE;END IF;
    key:=((line->>'recognitionBasis'))||':'||lower((line->>'economicEventId'));
    line:=jsonb_set(line,'{cost}',portfolio_v2_scaled_cost((line->'cost'),1,currency));
    IF dedup ? key AND (dedup->key->'cost') IS DISTINCT FROM (line->'cost') THEN RAISE EXCEPTION 'shared event cannot duplicate different amounts' USING ERRCODE='23514';END IF;
    dedup:=jsonb_set(dedup,ARRAY[key],line,true);
    synthetic:=synthetic OR ((line->'provenance'->>'syntheticDependency'))::boolean;
   END LOOP;
  END IF;
 END LOOP;
 IF (r->'syntheticDependency') IS DISTINCT FROM to_jsonb(synthetic) THEN RAISE EXCEPTION 'fixed synthetic source dependency required' USING ERRCODE='23514';END IF;
 FOREACH basis IN ARRAY ARRAY['cash','period_cost','commitment','incremental','avoidable'] LOOP
  costs:='[]';matching:='[]';event_groups:='[]';overlap:=false;
  FOR item IN SELECT value FROM jsonb_each(dedup) WHERE (value->>'recognitionBasis')=basis LOOP
   matching:=matching||jsonb_build_array(item);
   costs:=costs||jsonb_build_array(CASE WHEN (item->>'inclusion')='unknown' THEN jsonb_build_object('status','unknown','reasonCode','INCLUSION_UNCONFIRMED','missingFields',jsonb_build_array((item->>'sourceLineKey'))) ELSE (item->'cost') END);
   event_groups:=event_groups||jsonb_build_array(jsonb_build_object('group','legacy','event',lower((item->>'economicEventId')),'parent',lower((item->>'includedInEconomicEventId'))));
  END LOOP;
  FOR o IN SELECT value FROM jsonb_array_elements(overlays) LOOP
   costs:=costs||jsonb_build_array(CASE WHEN (o->>'recognitionBasis')=basis THEN (o->'cost') ELSE jsonb_build_object('status','unknown','reasonCode','COST_SCOPE_UNCONFIRMED','missingFields',jsonb_build_array('workflowCost.'||basis)) END);
   IF (o->>'recognitionBasis')=basis THEN
    FOR item IN SELECT DISTINCT to_jsonb(v) FROM jsonb_array_elements((o->'tcaInputs')) native_pin,jsonb_array_elements_text((native_pin->'economicEventIds')) v LOOP event_groups:=event_groups||jsonb_build_array(jsonb_build_object('group',(o->>'choiceId'),'event',lower(item #>> '{}'),'parent',null));END LOOP;
    FOR item IN SELECT DISTINCT to_jsonb(v) FROM jsonb_array_elements((o->'tcaInputs')) native_pin,jsonb_array_elements_text((native_pin->'includedInEconomicEventIds')) v LOOP event_groups:=event_groups||jsonb_build_array(jsonb_build_object('group',(o->>'choiceId'),'event',null,'parent',lower(item #>> '{}')));END LOOP;
   END IF;
  END LOOP;
  SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(event_groups) x WHERE (x->>'event') IS NOT NULL GROUP BY (x->>'event') HAVING count(DISTINCT (x->>'group'))>1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(event_groups) x JOIN jsonb_array_elements(event_groups) y ON (x->>'parent')=(y->>'event') WHERE (x->>'group')<>(y->>'group')) INTO overlap;
  IF overlap THEN expected:=jsonb_build_object('status','unknown','reasonCode','ECONOMIC_EVENT_OVERLAP_UNCONFIRMED');
  ELSIF jsonb_array_length(costs)=0 THEN expected:=CASE WHEN jsonb_array_length(choices)=0 THEN jsonb_build_object('status','calculated','value',tca_model_money(0,currency)) ELSE jsonb_build_object('status','unknown','reasonCode','COST_SCOPE_UNCONFIRMED') END;
  ELSE
   expected:=portfolio_v2_sum_costs(costs,currency);
   IF scope='unknown' THEN expected:=jsonb_build_object('status','unknown','reasonCode','COST_BOUNDARY_UNCONFIRMED')||CASE WHEN (expected->>'status')='calculated' THEN jsonb_build_object('knownPartial',(expected->'value')) WHEN expected ? 'knownPartial' THEN jsonb_build_object('knownPartial',(expected->'knownPartial')) ELSE '{}'::jsonb END;END IF;
  END IF;
  actual:=(r->'costs'->basis);
  IF (actual->>'status') IS DISTINCT FROM (expected->>'status') OR (actual->'value') IS DISTINCT FROM (expected->'value') OR (actual->'knownPartial') IS DISTINCT FROM (expected->'knownPartial') OR (expected ? 'reasonCode' AND (actual->>'reasonCode') IS DISTINCT FROM (expected->>'reasonCode')) OR (expected ? 'missingFields' AND NOT((actual->'missingFields') @> (expected->'missingFields')))
  THEN RAISE EXCEPTION 'portfolio total cannot promote unknown duplicate sources or alter exact partial money' USING ERRCODE='23514';END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER portfolio_workflow_evaluation_check BEFORE INSERT ON enterprise_portfolio_evaluations FOR EACH ROW EXECUTE FUNCTION validate_portfolio_workflow_evaluation();
