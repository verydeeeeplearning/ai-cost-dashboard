-- 실제 registry의 v2 보존/현재 artifact만 허용하며 기존 의미·원문·hash 검사는 유지합니다.
CREATE OR REPLACE FUNCTION validate_portfolio_workflow_evaluation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb:=NEW.payload;r jsonb;m jsonb;p enterprise_portfolio_revisions%ROWTYPE;a enterprise_decision_alternative_revisions%ROWTYPE;e enterprise_decision_evaluations%ROWTYPE;
 c jsonb; o jsonb; ref jsonb; t tca_evaluations%ROWTYPE;b tca_boundary_revisions%ROWTYPE;l tca_ledger_revisions%ROWTYPE;pin jsonb;alt_result jsonb;expected jsonb;events jsonb;parents jsonb;
 sc jsonb;sc_fixed jsonb;sc_context jsonb;
 choices jsonb:='[]';overlays jsonb:='[]';lines jsonb:='[]';line jsonb;component jsonb;res record;line_cost jsonb;basis text;costs jsonb;actual jsonb;scope text:='full_tca';os text;currency text;scale numeric;key text;dedup jsonb:='{}';matching jsonb;event_groups jsonb;item jsonb;groups text[];overlap boolean;overlay_count integer:=0;pin_count integer;synthetic boolean:=false;
BEGIN
 IF NEW.version=1 THEN RETURN NEW;END IF;
 r:=(d->'result');m:=(r->'inputManifest');currency:=(m->>'currency');
 IF NEW.version<>2 OR NEW.format<>'ai-cost-dashboard/portfolio-evaluation' OR NEW.engine_version<>'enterprise-portfolio-2.0.0' OR (d->>'format') IS DISTINCT FROM NEW.format OR (d->>'version') IS DISTINCT FROM '2' OR (d->>'engineVersion') IS DISTINCT FROM NEW.engine_version OR
 ((d->>'engineArtifactHash') IS NULL OR (d->>'engineArtifactHash') NOT IN ('e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293','bc4e160fdf0b298367897cedd00c1d2a91beec2c84671051dcdf55dacfe16fbe','eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2')) OR (m->>'engineArtifactHash') IS DISTINCT FROM (d->>'engineArtifactHash') OR (m->>'engineVersion') IS DISTINCT FROM NEW.engine_version OR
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
  ELSIF e.format='ai-cost-dashboard/token-supply-chain-evaluation' THEN
   sc:=e.payload;sc_fixed:=sc->'inputManifest'->'input';sc_context:=sc->'result'->'context';
   PERFORM validate_token_supply_chain_draft_input(sc_fixed,NEW.organization_id,NEW.data_mode,e.case_revision_id);
   IF e.version<>1 OR e.engine_version<>'token-supply-chain/1' OR sc->>'format' IS DISTINCT FROM e.format OR sc->>'version' IS DISTINCT FROM '1' OR sc->>'engineVersion' IS DISTINCT FROM e.engine_version OR
    sc->>'engineArtifactHash' IS DISTINCT FROM sc_fixed->>'engineArtifactHash' OR sc->>'engineArtifactHash' IS DISTINCT FROM sc->'inputManifest'->'receipt'->>'engineArtifactHash' OR
    sc->>'fingerprint' IS DISTINCT FROM e.fingerprint OR sc->>'inputManifestHash' IS DISTINCT FROM e.input_manifest_hash OR sc->>'resultHash' IS DISTINCT FROM e.result_hash OR
    encode(sha256(convert_to(catalog_canonical_json(sc->'inputManifest'),'UTF8')),'hex') IS DISTINCT FROM e.input_manifest_hash OR encode(sha256(convert_to(catalog_canonical_json(sc->'result'),'UTF8')),'hex') IS DISTINCT FROM e.result_hash OR
    encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('engineVersion',e.engine_version,'inputManifestHash',e.input_manifest_hash,'resultHash',e.result_hash)),'UTF8')),'hex') IS DISTINCT FROM e.fingerprint OR
    sc_context->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR sc_context->>'dataMode' IS DISTINCT FROM NEW.data_mode OR sc_context->'period' IS DISTINCT FROM m->'period' OR sc_context->>'currency' IS DISTINCT FROM currency OR
    sc_context->>'costBasis' IS DISTINCT FROM sc_fixed->'canonicalInput'->'caseRevision'->>'costBasis' OR jsonb_typeof(sc->'result'->'syntheticDependency') IS DISTINCT FROM 'boolean' OR
    coalesce(sc_context->>'costBasis','') NOT IN ('cash','period_cost') OR scale<>1 OR ((c->>'startsAt'))::timestamptz IS DISTINCT FROM ((sc_context->'period'->>'start'))::timestamptz OR
    (SELECT count(*) FROM jsonb_array_elements(sc_fixed->'canonicalInput'->'alternatives') child WHERE child->>'id'=a.id::text AND child->>'payloadHash'=a.payload_hash)<>1 OR
    (SELECT count(*) FROM jsonb_array_elements(sc->'result'->'rows') child WHERE child->>'alternativeRevisionId'=a.id::text)<>1
   THEN RAISE EXCEPTION 'exact scoped supply chain source and immutable selected child required' USING ERRCODE='23514';END IF;
   expected:=jsonb_build_object('organizationId',NEW.organization_id::text,'dataMode',NEW.data_mode,'choiceId',c->>'id','alternativeRevisionId',a.id::text,'alternativePayloadHash',a.payload_hash,
    'evaluationRunId',e.id::text,'evaluationFingerprint',e.fingerprint,'inputManifestHash',e.input_manifest_hash,'resultHash',e.result_hash,'engineArtifactHash',sc->>'engineArtifactHash',
    'period',sc_context->'period','currency',sc_context->>'currency','recognitionBasis',sc_context->>'costBasis','costScope','unknown',
    'cost','{"status":"unknown","reasonCode":"TCA_SOURCE_UNCONFIRMED","missingFields":["workflowTcaSources"]}'::jsonb,'syntheticDependency',sc->'result'->'syntheticDependency','tcaInputs','[]'::jsonb);
   IF o IS DISTINCT FROM expected OR (SELECT count(*) FROM jsonb_array_elements(m->'workflowCostOverlays') child WHERE child->>'choiceId'=c->>'id')<>1
   THEN RAISE EXCEPTION 'supply chain cannot promote provided cost or missing TCA pins to full TCA' USING ERRCODE='23514';END IF;
   overlay_count:=overlay_count+1;os:='unknown';synthetic:=synthetic OR ((o->>'syntheticDependency'))::boolean;overlays:=overlays||jsonb_build_array(o);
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
-- 원 모델/역할/통화/공수/금액 검사를 보존하며 확인한 version1/2/3 producer만 기존 역할 검증기로 전달합니다.
CREATE OR REPLACE FUNCTION validate_tca_decision_model_source_roles_v3(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s jsonb:=line->'sourceDecisionModel'; keys text[]; fixed_class jsonb; m enterprise_analysis_models%ROWTYPE;
 e enterprise_decision_evaluations%ROWTYPE; c enterprise_decision_case_revisions%ROWTYPE; alt enterprise_decision_alternative_revisions%ROWTYPE;
 boundary tca_boundary_revisions%ROWTYPE; doc jsonb; model jsonb; policy jsonb; selection jsonb; manifest jsonb;
 segment jsonb; alternative jsonb; operating jsonb; assumptions jsonb; cash jsonb; flow jsonb; pin jsonb;
 base numeric; demand numeric; multiplier numeric; retry numeric:=1; attempt_fraction numeric:=1; attempts integer; fraction numeric;
 calls numeric; accepted numeric; minutes numeric; input_amount numeric; output_amount numeric; personnel_amount numeric; fixed_amount numeric:=0; direct numeric; total_amount numeric;
 amounts jsonb; total jsonb; oracle jsonb; unclassified jsonb:='null'; missing jsonb:='[]'; expected_source jsonb; hash_input jsonb; projection_hash text; event_hash text; event_uuid text;
 category text; component text; expected_amount numeric; currency text; row_kind text; expected_provenance jsonb; expected_assumptions jsonb; labor jsonb; expected_original jsonb; source_version text; role_bases jsonb; role_rows jsonb:='[]'; role_basis jsonb; role_binding jsonb; role_cost jsonb; role_cost_total jsonb; role_minutes numeric; role_amount numeric; role_phase text; covered text[]:=ARRAY[]::text[]; uncovered text[]:=ARRAY[]::text[]; phase_minutes jsonb; has_labor boolean; role_reason text;
BEGIN
 source_version:=s->>'version';
 keys:=ARRAY['format','version','model','sourceEvaluation','case','alternativeRevisionId','projectionPolicyVersion','analysisEngineArtifactHash','projectionHash','rowKind','baseDemand','costScope','recognitionBasis','purpose','fixedCostClassification'];
 IF line->>'schemaVersion' IS DISTINCT FROM '4' OR jsonb_typeof(s) IS DISTINCT FROM 'object' OR NOT(s ?& keys) OR s-keys<>'{}'::jsonb OR
 s->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-model-cost-source' OR s->'version' NOT IN ('1'::jsonb,'2'::jsonb,'3'::jsonb) OR
 s->>'projectionPolicyVersion' IS DISTINCT FROM 'decision-model-costs/'||source_version OR s->>'costScope' IS DISTINCT FROM 'direct_only' OR
 s->>'recognitionBasis' IS DISTINCT FROM 'period_cost' OR s->>'purpose' IS DISTINCT FROM 'conditional_operating_estimate' OR
 coalesce(s->>'projectionHash','') !~ '^[a-f0-9]{64}$' OR
 s->>'analysisEngineArtifactHash' IS NULL OR NOT (s->>'analysisEngineArtifactHash'='e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83' OR s->>'analysisEngineArtifactHash'='b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4' OR s->>'analysisEngineArtifactHash'='042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000' OR s->>'analysisEngineArtifactHash'='f999b2b86fae790ee6816cb1c06d5a212f4b433277effc0c01038d9c4a3d0d99' OR (source_version='1' AND s->>'analysisEngineArtifactHash'='2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd')) OR
 jsonb_typeof(s->'model') IS DISTINCT FROM 'object' OR NOT((s->'model') ?& ARRAY['id','hash','sourceManifestHash']) OR (s->'model')-ARRAY['id','hash','sourceManifestHash']<>'{}'::jsonb OR
 jsonb_typeof(s->'sourceEvaluation') IS DISTINCT FROM 'object' OR NOT((s->'sourceEvaluation') ?& ARRAY['id','fingerprint']) OR (s->'sourceEvaluation')-ARRAY['id','fingerprint']<>'{}'::jsonb OR
 jsonb_typeof(s->'case') IS DISTINCT FROM 'object' OR NOT((s->'case') ?& ARRAY['id','revisionId']) OR (s->'case')-ARRAY['id','revisionId']<>'{}'::jsonb OR
 jsonb_typeof(s->'baseDemand') IS DISTINCT FROM 'object' OR NOT((s->'baseDemand') ?& ARRAY['value','multiplier','total','unit','populationId']) OR (s->'baseDemand')-ARRAY['value','multiplier','total','unit','populationId']<>'{}'::jsonb OR
 jsonb_typeof(s->'rowKind') IS DISTINCT FROM 'string' OR s->>'rowKind' NOT IN ('input_tokens','output_tokens','personnel','fixed_cost') OR line ? 'sourceDecisionFact' OR line ? 'unitCharge' OR line ? 'sourceProjection'
 THEN RAISE EXCEPTION 'strict supported model cost source required' USING ERRCODE='23514'; END IF;
 SELECT * INTO boundary FROM tca_boundary_revisions WHERE id=boundary_id AND organization_id=org_id AND data_mode=mode;
 SELECT * INTO m FROM enterprise_analysis_models WHERE id=(s->'model'->>'id')::uuid AND organization_id=org_id AND data_mode=mode;
 IF boundary.id IS NULL OR boundary.target_type<>'service' OR boundary.recognition_basis<>'period_cost' OR m.id IS NULL OR m.created_at>at_time OR
 m.payload_hash IS DISTINCT FROM s->'model'->>'hash' OR m.source_manifest_hash IS DISTINCT FROM s->'model'->>'sourceManifestHash'
 THEN RAISE EXCEPTION 'exact scoped fixed model and period boundary required' USING ERRCODE='23514'; END IF;
 doc:=m.document; model:=doc->'model'; policy:=doc->'policy'; selection:=doc->'selection';
 SELECT * INTO e FROM enterprise_decision_evaluations WHERE id=m.evaluation_run_id AND organization_id=org_id AND data_mode=mode AND case_revision_id=m.case_revision_id;
 SELECT * INTO c FROM enterprise_decision_case_revisions WHERE id=m.case_revision_id AND organization_id=org_id AND data_mode=mode;
 SELECT * INTO alt FROM enterprise_decision_alternative_revisions WHERE id=(s->>'alternativeRevisionId')::uuid AND organization_id=org_id AND data_mode=mode AND case_revision_id=m.case_revision_id;
 manifest:=e.payload->'result'->'inputManifest';
 IF e.id IS NULL OR c.id IS NULL OR alt.id IS NULL OR e.format<>'ai-cost-dashboard/decision-workflow-evaluation' OR
 e.created_at>at_time OR c.created_at>at_time OR alt.created_at>at_time OR
 s->'sourceEvaluation' IS DISTINCT FROM jsonb_build_object('id',e.id::text,'fingerprint',e.fingerprint) OR
 s->'case' IS DISTINCT FROM jsonb_build_object('id',c.case_id::text,'revisionId',c.id::text) OR
 selection->>'evaluationRunId' IS DISTINCT FROM e.id::text OR selection->>'caseId' IS DISTINCT FROM c.case_id::text OR selection->>'caseRevisionId' IS DISTINCT FROM c.id::text OR doc->>'evaluationFingerprint' IS DISTINCT FROM e.fingerprint OR
 e.payload->>'fingerprint' IS DISTINCT FROM e.fingerprint OR e.payload->>'inputManifestHash' IS DISTINCT FROM e.input_manifest_hash OR e.payload->>'resultHash' IS DISTINCT FROM e.result_hash OR
 manifest->'caseInput'->>'caseRevisionId' IS DISTINCT FROM c.id::text OR manifest->'caseInput'->>'casePayloadHash' IS DISTINCT FROM c.payload_hash OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(manifest->'caseInput'->'alternativeRevisions') ref WHERE ref->>'id'=alt.id::text AND ref->>'payloadHash'=alt.payload_hash) OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(selection->'alternatives') ref WHERE ref->>'alternativeRevisionId'=alt.id::text) OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(doc->'sourcePins') ref WHERE ref->>'kind'='alternative' AND ref->>'id'=alt.id::text AND ref->>'hash'=alt.payload_hash) OR
 c.payload->>'costBasis' IS DISTINCT FROM 'period_cost' OR c.payload->>'currency' IS DISTINCT FROM boundary.reporting_currency OR
 c.payload->'period' IS DISTINCT FROM policy->'period' OR line->'servicePeriod' IS DISTINCT FROM policy->'period' OR
 (boundary.period_start,boundary.period_end,boundary.time_zone) IS DISTINCT FROM ((policy->'period'->>'start')::timestamptz,(policy->'period'->>'end')::timestamptz,policy->'period'->>'timeZone') OR
 alt.payload->'period' IS DISTINCT FROM policy->'period' OR alt.payload->>'currency' IS DISTINCT FROM boundary.reporting_currency OR
 NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.payload->'targets') t WHERE t->>'type'='service' AND t->>'serviceId'=boundary.service_id::text AND t->>'serviceRevisionId'=boundary.service_revision_id::text) OR
 model->>'organizationId' IS DISTINCT FROM org_id::text OR model->>'dataMode' IS DISTINCT FROM mode OR policy->>'organizationId' IS DISTINCT FROM org_id::text OR policy->>'dataMode' IS DISTINCT FROM mode OR
 model->'template'->>'sourceCurrency' IS DISTINCT FROM boundary.reporting_currency OR model->'template'->>'reportCurrency' IS DISTINCT FROM boundary.reporting_currency OR
 model->'template'->>'exchangeRate' IS DISTINCT FROM '1' OR policy->>'currency' IS DISTINCT FROM boundary.reporting_currency OR policy->>'costScope' IS DISTINCT FROM 'direct_only' OR
 model->'template'->'demand'->'period' IS DISTINCT FROM policy->'period' OR doc->>'version' IS DISTINCT FROM source_version OR doc->>'modelPolicy' IS DISTINCT FROM 'decision-analysis-model/'||source_version OR selection->>'temporalPolicy' IS DISTINCT FROM 'snapshot_reference'
 THEN RAISE EXCEPTION 'fixed original workflow case alternative and comparison scope required' USING ERRCODE='23514'; END IF;
 currency:=boundary.reporting_currency;
 SELECT (p->'values'->>'base')::numeric INTO base FROM jsonb_array_elements(policy->'parameters') p WHERE p->>'id'='demand' AND p->>'unit'=model->>'axisUnit';
 multiplier:=(model->>'demandMultiplier')::numeric;
 IF base IS NULL OR base<0 OR multiplier<=0 THEN RAISE EXCEPTION 'fixed base demand required' USING ERRCODE='23514'; END IF;
 demand:=tca_model_decimal12(base,multiplier,false);
 IF s->'baseDemand' IS DISTINCT FROM jsonb_build_object('value',tca_service_decimal_text(base),'multiplier',model->>'demandMultiplier','total',tca_service_decimal_text(demand),'unit',model->'template'->'demand'->>'unit','populationId',model->'template'->'demand'->>'populationId') OR model->'template'->'demand'->>'unit' NOT IN ('item','request')
 THEN RAISE EXCEPTION 'exact fixed model base demand required' USING ERRCODE='23514'; END IF;
 SELECT value INTO segment FROM jsonb_array_elements(model->'segments') seg WHERE
 (base>(seg->>'min')::numeric OR (base=(seg->>'min')::numeric AND (seg->>'includeMin')::boolean)) AND
 (base<(seg->>'max')::numeric OR (base=(seg->>'max')::numeric AND (seg->>'includeMax')::boolean));
 SELECT value INTO alternative FROM jsonb_array_elements(segment->'alternatives') ref WHERE ref->>'id'=alt.id::text;
 operating:=alternative->'operating'; cash:=alternative->'fixedCash'; assumptions:=operating->'assumptions';
 -- 현 서버 모델은 자원 용량 미적용 대안만 조립합니다. 원천 없는 GPU나 별도 자원 모델은 승격하지 않습니다.
 IF segment IS NULL OR alternative IS NULL OR operating IS NULL OR operating='null'::jsonb OR cash IS NULL OR cash='null'::jsonb OR
 alternative->>'capacity' IS DISTINCT FROM 'not_applicable' OR operating->>'id' IS DISTINCT FROM alt.id::text OR
 (SELECT jsonb_agg(ref->'id' ORDER BY ord) FROM jsonb_array_elements(segment->'alternatives') WITH ORDINALITY refs(ref,ord)) IS DISTINCT FROM policy->'alternativeIds' OR
 assumptions->'scope' IS DISTINCT FROM jsonb_build_object('organizationId',org_id::text,'dataMode',mode) OR
 assumptions->'demand'->'period' IS DISTINCT FROM policy->'period' OR assumptions->'demand'->>'unit' IS DISTINCT FROM model->'template'->'demand'->>'unit' OR assumptions->'demand'->>'populationId' IS DISTINCT FROM model->'template'->'demand'->>'populationId' OR
 operating->'additionalCost' IS DISTINCT FROM tca_model_money(0,currency) OR cash->'reviewPeriod' IS DISTINCT FROM policy->'period' OR cash->>'currency' IS DISTINCT FROM currency OR cash->>'cashBasis' IS DISTINCT FROM 'nominal'
 THEN RAISE EXCEPTION 'supported fixed operating and nominal planned cash model required' USING ERRCODE='23514'; END IF;
 FOR pin IN SELECT value FROM jsonb_array_elements(jsonb_build_array(operating->'inputPricePerMillion',operating->'outputPricePerMillion',operating->'humanPricePerMinute')) LOOP
  IF pin->>'currency' IS DISTINCT FROM currency OR jsonb_typeof(pin->'amount') IS DISTINCT FROM 'string' OR coalesce(pin->>'amount','') !~ '^[0-9]+([.][0-9]{1,12})?$' OR length(pin->>'amount')>40 THEN RAISE EXCEPTION 'same reporting currency nonnegative prices required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR flow IN SELECT value FROM jsonb_array_elements(cash->'flows') LOOP
  IF jsonb_typeof(flow->'amount'->'amount') IS DISTINCT FROM 'string' OR coalesce(flow->'amount'->>'amount','') !~ '^-?[0-9]+([.][0-9]{1,12})?$' OR length(flow->'amount'->>'amount')>40 OR flow->>'currency' IS NOT NULL OR flow->'amount'->>'currency' IS DISTINCT FROM currency OR flow->>'organizationId' IS DISTINCT FROM org_id::text OR flow->>'dataMode' IS DISTINCT FROM mode THEN RAISE EXCEPTION 'same scoped fixed cash required' USING ERRCODE='23514'; END IF;
  IF (flow->>'at')::timestamptz>=boundary.period_start AND (flow->>'at')::timestamptz<boundary.period_end THEN fixed_amount:=fixed_amount-(flow->'amount'->>'amount')::numeric; END IF;
 END LOOP;
 IF fixed_amount<0 THEN RAISE EXCEPTION 'signed fixed cost unsupported' USING ERRCODE='23514'; END IF;
 fixed_class:=s->'fixedCostClassification';
 IF fixed_class IS DISTINCT FROM 'null'::jsonb THEN
  IF jsonb_typeof(fixed_class) IS DISTINCT FROM 'object' OR NOT(fixed_class ?& ARRAY['categoryId','policyVersion','reason','evidence']) OR fixed_class-ARRAY['categoryId','policyVersion','reason','evidence']<>'{}'::jsonb OR
   fixed_class->>'categoryId' NOT IN ('model_api','ai_seats','compute','facility_energy','data_search','platform','personnel','security_controls','model_development','change_management','maintenance_support') OR
   jsonb_typeof(fixed_class->'categoryId') IS DISTINCT FROM 'string' OR jsonb_typeof(fixed_class->'policyVersion') IS DISTINCT FROM 'string' OR jsonb_typeof(fixed_class->'reason') IS DISTINCT FROM 'string' OR length(coalesce(fixed_class->>'policyVersion','')) NOT BETWEEN 1 AND 200 OR length(btrim(coalesce(fixed_class->>'policyVersion',''))) = 0 OR length(coalesce(fixed_class->>'reason','')) NOT BETWEEN 1 AND 2000 OR length(btrim(coalesce(fixed_class->>'reason',''))) = 0 OR
   NOT EXISTS(SELECT 1 FROM jsonb_array_elements(cash->'flows') cf,jsonb_array_elements(cf->'evidence') ref WHERE ref=fixed_class->'evidence')
  THEN RAISE EXCEPTION 'classification must reference exact fixed model cash evidence' USING ERRCODE='23514'; END IF;
 END IF;
 FOREACH category IN ARRAY ARRAY['baselineMinutesPerItem','reviewMinutesPerItem','acceptedAdjustmentMinutesPerItem','fallbackMinutesPerItem','acceptedFraction','inputTokensPerCall','outputTokensPerCall','operationsMinutes'] LOOP
  IF jsonb_typeof(assumptions->category) IS DISTINCT FROM 'string' OR coalesce(assumptions->>category,'') !~ '^[0-9]+([.][0-9]{1,12})?$' OR length(assumptions->>category)>40 THEN RAISE EXCEPTION 'nonnegative decimal12 operating input required' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF jsonb_typeof(assumptions->'retryPolicy'->'maxAdditionalAttempts') IS DISTINCT FROM 'number' OR (assumptions->'retryPolicy'->>'maxAdditionalAttempts')::numeric IS DISTINCT FROM trunc((assumptions->'retryPolicy'->>'maxAdditionalAttempts')::numeric) OR jsonb_typeof(assumptions->'retryPolicy'->'retryFraction') IS DISTINCT FROM 'string' OR coalesce(assumptions->'retryPolicy'->>'retryFraction','') !~ '^[0-9]+([.][0-9]{1,12})?$' THEN RAISE EXCEPTION 'typed bounded retry input required' USING ERRCODE='23514'; END IF;
 attempts:=(assumptions->'retryPolicy'->>'maxAdditionalAttempts')::integer; fraction:=(assumptions->'retryPolicy'->>'retryFraction')::numeric;
 IF attempts IS NULL OR attempts NOT BETWEEN 0 AND 100 OR fraction IS NULL OR fraction NOT BETWEEN 0 AND 1 OR (assumptions->>'acceptedFraction')::numeric NOT BETWEEN 0 AND 1 THEN RAISE EXCEPTION 'bounded operating fractions required' USING ERRCODE='23514'; END IF;
 FOR i IN 1..attempts LOOP attempt_fraction:=tca_model_decimal12(attempt_fraction,fraction,false); retry:=retry+attempt_fraction; END LOOP;
 calls:=tca_model_decimal12(demand,retry,false);
 accepted:=tca_model_decimal12(demand,(assumptions->>'acceptedFraction')::numeric,false);
 minutes:=tca_model_decimal12(demand,(assumptions->>'reviewMinutesPerItem')::numeric,false)+tca_model_decimal12(accepted,(assumptions->>'acceptedAdjustmentMinutesPerItem')::numeric,false)+tca_model_decimal12(demand-accepted,(assumptions->>'fallbackMinutesPerItem')::numeric,false)+(assumptions->>'operationsMinutes')::numeric;
 input_amount:=tca_model_decimal12((operating->'inputPricePerMillion'->>'amount')::numeric,tca_model_decimal12(tca_model_decimal12(calls,(assumptions->>'inputTokensPerCall')::numeric,false),1000000,true),false);
 output_amount:=tca_model_decimal12((operating->'outputPricePerMillion'->>'amount')::numeric,tca_model_decimal12(tca_model_decimal12(calls,(assumptions->>'outputTokensPerCall')::numeric,false),1000000,true),false);
 labor:=alternative->'laborBasis'; role_bases:=alternative->'roleLaborBases'; has_labor:=labor IS NOT NULL OR role_bases IS NOT NULL;
 phase_minutes:=jsonb_build_object('review',tca_model_decimal12(demand,(assumptions->>'reviewMinutesPerItem')::numeric,false),'accepted_adjustment',tca_model_decimal12(accepted,(assumptions->>'acceptedAdjustmentMinutesPerItem')::numeric,false),'fallback',tca_model_decimal12(demand-accepted,(assumptions->>'fallbackMinutesPerItem')::numeric,false),'operations',(assumptions->>'operationsMinutes')::numeric);
 IF role_bases IS NOT NULL THEN
  IF source_version<>'3' OR labor IS NOT NULL OR currency<>'KRW' OR jsonb_typeof(role_bases)<>'array' OR jsonb_array_length(role_bases) NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'role wages require source3 model3' USING ERRCODE='23514'; END IF;
  role_binding:=alternative->'rolePhaseBinding';PERFORM validate_decision_role_phase_binding_v3(role_binding,org_id,mode);
  personnel_amount:=0;
  FOR role_basis IN SELECT value FROM jsonb_array_elements(role_bases) LOOP
   PERFORM validate_decision_analysis_role_labor_basis_v3(role_basis,selection,org_id,mode);
   role_minutes:=0;
   FOR role_phase IN SELECT value FROM jsonb_array_elements_text(role_basis->'selection'->'phases') LOOP
    IF role_phase=ANY(covered) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(role_binding->'phases') item WHERE item->>'phase'=role_phase AND item->>'roleId'=role_basis->'selection'->>'roleId') THEN RAISE EXCEPTION 'unique declared role phase owner required' USING ERRCODE='23514'; END IF;
    covered:=array_append(covered,role_phase);role_minutes:=role_minutes+(phase_minutes->>role_phase)::numeric;
   END LOOP;
   role_amount:=tca_model_rational12((role_basis->'reference'->'values'->>'base')::numeric*role_minutes,(role_basis->'reference'->'monthlyHours'->>'value')::numeric*60);
   personnel_amount:=personnel_amount+role_amount;
   role_cost:=jsonb_build_object('status','unknown','reasonCode','EMPLOYER_BURDEN_UNCONFIRMED','missingFields',jsonb_build_array('employerBurden'),'knownPartial',tca_model_money(role_amount,currency));
   role_rows:=role_rows||jsonb_build_array(jsonb_build_object('roleId',role_basis->'selection'->>'roleId','phases',role_basis->'selection'->'phases','minutes',tca_service_decimal_text(role_minutes),'cost',role_cost));
  END LOOP;
  FOREACH role_phase IN ARRAY ARRAY['review','accepted_adjustment','fallback','operations'] LOOP
   IF NOT(role_phase=ANY(covered)) AND (phase_minutes->>role_phase)::numeric<>0 THEN uncovered:=array_append(uncovered,role_phase); END IF;
  END LOOP;
  missing:=jsonb_build_array('employerBurden');
  FOREACH role_phase IN ARRAY uncovered LOOP missing:=missing||jsonb_build_array('rolePhase.'||role_phase); END LOOP;
  role_reason:=CASE WHEN cardinality(uncovered)>0 THEN 'LABOR_ROLE_PHASE_UNCONFIRMED' ELSE 'EMPLOYER_BURDEN_UNCONFIRMED' END;
  role_cost_total:=jsonb_build_object('status','unknown','reasonCode',role_reason,'missingFields',missing,'knownPartial',tca_model_money(personnel_amount,currency));
 ELSIF labor IS NOT NULL THEN
  IF source_version NOT IN ('2','3') OR currency<>'KRW' THEN RAISE EXCEPTION 'public wage source policy and currency required' USING ERRCODE='23514'; END IF;
  PERFORM validate_decision_analysis_labor_basis(labor,selection,org_id,mode);
  personnel_amount:=tca_model_rational12((labor->'reference'->'values'->>'base')::numeric*minutes,(labor->'reference'->'monthlyHours'->>'value')::numeric*60);
  missing:=jsonb_build_array('employerBurden');role_reason:='EMPLOYER_BURDEN_UNCONFIRMED';role_cost_total:=jsonb_build_object('status','unknown','reasonCode',role_reason,'missingFields',missing,'knownPartial',tca_model_money(personnel_amount,currency));
 ELSE personnel_amount:=tca_model_decimal12((operating->'humanPricePerMinute'->>'amount')::numeric,minutes,false); END IF;
 direct:=input_amount+output_amount+personnel_amount; total_amount:=direct+fixed_amount;
 IF has_labor THEN
  oracle:=jsonb_build_object('status','unknown','reasonCode',role_reason,'missingFields',missing,'knownPartial',tca_model_money(total_amount,currency));
 ELSE oracle:=jsonb_build_object('status','calculated','value',tca_model_money(total_amount,currency)); END IF; total:=oracle;
 amounts:=jsonb_build_array(jsonb_build_object('kind','input_tokens','categoryId','model_api','amount',tca_model_money(input_amount,currency)),jsonb_build_object('kind','output_tokens','categoryId','model_api','amount',tca_model_money(output_amount,currency)),jsonb_build_object('kind','personnel','categoryId','personnel','amount',tca_model_money(personnel_amount,currency)));
 IF fixed_amount<>0 THEN
  IF fixed_class='null'::jsonb THEN unclassified:=tca_model_money(fixed_amount,currency); missing:=missing||'["fixedCostClassification"]'::jsonb; total:=jsonb_build_object('status','unknown','reasonCode',CASE WHEN has_labor THEN 'INCOMPLETE_COMPONENTS' ELSE 'FIXED_COST_CLASSIFICATION_UNCONFIRMED' END,'missingFields',missing,'knownPartial',tca_model_money(direct,currency));
  ELSE amounts:=amounts||jsonb_build_array(jsonb_build_object('kind','fixed_cost','categoryId',fixed_class->>'categoryId','amount',tca_model_money(fixed_amount,currency))); END IF;
 END IF;
 expected_source:=s-ARRAY['format','version','projectionHash','rowKind'];
 hash_input:=expected_source||(CASE WHEN role_bases IS NOT NULL THEN jsonb_build_object('roleLaborRows',role_rows) ELSE '{}'::jsonb END)||jsonb_build_object('period',policy->'period','currency',currency,'amounts',amounts,'total',total,'oracleTotal',oracle,'unclassifiedFixedCost',unclassified,'missingFields',missing);
 projection_hash:=encode(sha256(convert_to(catalog_canonical_json(hash_input),'UTF8')),'hex');
 row_kind:=s->>'rowKind';
 event_hash:=encode(sha256(convert_to(m.source_manifest_hash||':decision-model:event:'||alt.id::text||':'||row_kind,'UTF8')),'hex');
 event_uuid:=substr(event_hash,1,8)||'-'||substr(event_hash,9,4)||'-5'||substr(event_hash,14,3)||'-a'||substr(event_hash,18,3)||'-'||substr(event_hash,21,12);
 SELECT ref->>'categoryId',(ref->'amount'->>'amount')::numeric INTO category,expected_amount FROM jsonb_array_elements(amounts) ref WHERE ref->>'kind'=row_kind;
 component:=CASE category WHEN 'model_api' THEN 'compute' WHEN 'ai_seats' THEN 'software' WHEN 'compute' THEN 'compute' WHEN 'facility_energy' THEN 'facility' WHEN 'data_search' THEN 'compute' WHEN 'platform' THEN 'software' WHEN 'personnel' THEN 'personnel' WHEN 'security_controls' THEN 'software' WHEN 'model_development' THEN 'compute' WHEN 'change_management' THEN 'personnel' WHEN 'maintenance_support' THEN 'maintenance' END;
 expected_provenance:=jsonb_build_object('sourceKind','user_assumption','syntheticDependency',mode='demo' OR (model->>'syntheticDependency')::boolean);
 expected_assumptions:=jsonb_build_array('고정 운영 모델의 기준 수요에 따른 조건부 직접비 추정입니다. 실제 청구·회피현금·실현 절감이 아닙니다.');
 IF has_labor THEN expected_assumptions:=expected_assumptions||jsonb_build_array('공개 임금 참조를 명시적으로 적용했습니다. 확인된 임금 부분만 포함하며 사용자 부담금과 실제 급여는 미확인입니다.'); END IF;
 IF fixed_class<>'null'::jsonb THEN expected_assumptions:=expected_assumptions||jsonb_build_array(fixed_class->>'reason'); END IF;
 expected_original:=CASE WHEN has_labor AND row_kind='personnel' THEN role_cost_total ELSE jsonb_build_object('status','calculated','value',tca_model_money(expected_amount,currency)) END;
 IF line->>'economicEventId' IS DISTINCT FROM event_uuid OR category IS NULL OR expected_amount IS NULL OR s->>'projectionHash' IS DISTINCT FROM projection_hash OR
 line->>'sourceLineKey' IS DISTINCT FROM 'decision-model:'||projection_hash||':'||row_kind OR line->>'categoryId' IS DISTINCT FROM category OR line->>'legacyComponent' IS DISTINCT FROM component OR
 line->'originalAmount' IS DISTINCT FROM expected_original OR
 line->>'origin' IS DISTINCT FROM 'engine_projection' OR line->'provenance' IS DISTINCT FROM expected_provenance OR line->>'evidenceLevel' IS DISTINCT FROM 'assumed' OR line->>'chargeType' IS DISTINCT FROM 'charge' OR
 line->'tags' IS DISTINCT FROM jsonb_build_array('decision-model-cost/'||source_version,'direct_only',row_kind) OR line->'assumptions' IS DISTINCT FROM expected_assumptions OR
 line->'fx' IS DISTINCT FROM 'null'::jsonb OR line->'quantity' IS DISTINCT FROM 'null'::jsonb OR line->'rate' IS DISTINCT FROM 'null'::jsonb OR line->'rateUnitQuantity' IS DISTINCT FROM 'null'::jsonb OR
 line->'cashDate' IS DISTINCT FROM 'null'::jsonb OR line->>'recognitionPolicy' IS DISTINCT FROM 'as_reported' OR line->>'recurrence' IS DISTINCT FROM (CASE WHEN row_kind='fixed_cost' THEN 'one_time' ELSE 'metered' END) OR
 line->>'inclusion' IS DISTINCT FROM 'separate' OR line->'includedInLineId' IS DISTINCT FROM 'null'::jsonb OR line->'scope' IS DISTINCT FROM '{"kind":"unallocated"}'::jsonb OR line->'taxRecoverable' IS DISTINCT FROM 'null'::jsonb OR line->'evidence' IS DISTINCT FROM '[]'::jsonb
 THEN RAISE EXCEPTION 'exact model projection amount source and classification required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION validate_tca_decision_model_source(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF line->'sourceDecisionModel'->>'analysisEngineArtifactHash' IS NULL THEN RAISE EXCEPTION 'explicit supported analysis artifact required' USING ERRCODE='23514';END IF;
 IF line->'sourceDecisionModel'->>'version'='3' OR line->'sourceDecisionModel'->>'analysisEngineArtifactHash' IN ('e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83','b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4','042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000') THEN
  PERFORM validate_tca_decision_model_source_roles_v3(boundary_id,org_id,mode,line,at_time);
 ELSE PERFORM validate_tca_decision_model_source_pre_roles(boundary_id,org_id,mode,line,at_time); END IF;
END $$;
