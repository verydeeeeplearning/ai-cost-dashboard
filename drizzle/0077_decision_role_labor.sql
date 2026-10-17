-- 모델1/2·과거 엔진의 함수와 고정 원문을 보존하고 역할 모델3만 별도 검증합니다.
CREATE FUNCTION validate_decision_role_phase_binding_v3(b jsonb,org_id uuid,mode text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE op enterprise_operating_revisions%ROWTYPE; ev enterprise_evidence_revisions%ROWTYPE; capture enterprise_evidence_capture_revisions%ROWTYPE; blob enterprise_evidence_raw_blobs%ROWTYPE; source enterprise_evidence_source_revisions%ROWTYPE; raw jsonb; role jsonb; keys text[];
BEGIN
 keys:=ARRAY['organizationId','dataMode','serviceId','period','operatingRevisionId','operatingHash','phases','syntheticDependency','sourcePin'];
 IF jsonb_typeof(b) IS DISTINCT FROM 'object' OR NOT(b ?& keys) OR b-keys<>'{}'::jsonb OR b->>'organizationId' IS DISTINCT FROM org_id::text OR b->>'dataMode' IS DISTINCT FROM mode OR mode<>'demo' OR b->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb OR jsonb_typeof(b->'phases') IS DISTINCT FROM 'array' OR jsonb_array_length(b->'phases')<>4 OR (SELECT count(DISTINCT item->>'phase') FROM jsonb_array_elements(b->'phases') item)<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(b->'phases') item WHERE item->>'phase' NOT IN ('review','accepted_adjustment','fallback','operations') OR jsonb_typeof(item->'roleId') IS DISTINCT FROM 'string') THEN RAISE EXCEPTION 'strict scoped declared role phase source required' USING ERRCODE='23514'; END IF;
 SELECT * INTO op FROM enterprise_operating_revisions WHERE id=(b->>'operatingRevisionId')::uuid AND organization_id=org_id AND data_mode=mode AND kind='operating_model';
 IF op.id IS NULL OR op.payload_hash IS DISTINCT FROM b->>'operatingHash' OR op.service_id::text IS DISTINCT FROM b->>'serviceId' OR op.payload->'model'->'period' IS DISTINCT FROM b->'period' OR EXISTS(SELECT 1 FROM jsonb_array_elements(b->'phases') item WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(op.payload->'model'->'steps') step WHERE step->>'executionMode'<>'automated' AND step->>'roleId'=item->>'roleId')) THEN RAISE EXCEPTION 'exact operating revision and declared role required' USING ERRCODE='23514'; END IF;
 SELECT * INTO ev FROM enterprise_evidence_revisions WHERE id=(b->'sourcePin'->>'id')::uuid AND organization_id=org_id AND data_mode=mode;
 SELECT * INTO capture FROM enterprise_evidence_capture_revisions WHERE id=ev.capture_revision_id AND scope_key=ev.scope_key;
 SELECT * INTO blob FROM enterprise_evidence_raw_blobs WHERE id=capture.blob_id AND scope_key=capture.scope_key;
 SELECT * INTO source FROM enterprise_evidence_source_revisions WHERE id=ev.source_revision_id AND scope_key=ev.scope_key;
 IF ev.id IS NULL OR ev.payload_hash IS DISTINCT FROM b->'sourcePin'->>'payloadHash' OR ev.synthetic_dependency IS DISTINCT FROM true OR ev.payload->>'method' IS DISTINCT FROM 'synthetic-company-declared-role-phases/1' OR ev.payload->>'population' IS DISTINCT FROM b->>'serviceId' OR source.payload->>'sourceSchemaVersion' IS DISTINCT FROM 'synthetic-company-declared-role-phases/1' OR source.payload->>'sourceKind' IS DISTINCT FROM 'synthetic_fixture' OR capture.storage_kind IS DISTINCT FROM 'native' OR blob.raw_bytes IS NULL OR encode(sha256(blob.raw_bytes),'hex') IS DISTINCT FROM capture.raw_bytes_hash THEN RAISE EXCEPTION 'fixed native E02 role evidence and retained raw bytes required' USING ERRCODE='23514'; END IF;
 raw:=convert_from(blob.raw_bytes,'UTF8')::jsonb;
 IF raw-'dataReferences' IS DISTINCT FROM b-'sourcePin' OR jsonb_typeof(raw->'dataReferences') IS DISTINCT FROM 'array' OR EXISTS(SELECT 1 FROM jsonb_array_elements(raw->'dataReferences') ref WHERE ref->>'kind'='organization' AND ref->>'organizationId' IS DISTINCT FROM org_id::text) THEN RAISE EXCEPTION 'role phase source bytes must match fixed adoption' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_decision_analysis_role_labor_basis_v3(b jsonb,s jsonb,org_id uuid,mode text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE chosen jsonb; binding jsonb; op enterprise_operating_revisions%ROWTYPE; roles jsonb;
 expected_reference jsonb:='{"id":"moel-labor-2025-2026-02-26:all-occupations-covered-industries-national","contentHash":"2011114a3e7f73e0da03bdfa4cba3c7ffff2a4075c12c85d76bc222c7da04d54","sourceRef":"https://www.korea.kr/briefing/pressReleaseView.do?newsId=156746270","sourcePeriod":{"start":"2025-01-01T00:00:00+09:00","end":"2026-01-01T00:00:00+09:00","timeZone":"Asia/Seoul"},"currency":"KRW","population":{"occupation":"전체 직무(직무별 통계 아님)","industry":"비농 조사대상 전산업(농림어업·공공행정·가사서비스·국제 및 외국기관 제외)","companySize":"상용근로자 1인 이상 사업체(기업 규모별 통계 아님)","region":"전국"},"unit":"month","timeBasis":"worked","payComponents":["정액급여","초과급여","특별급여"],"employerBurden":"excluded","syntheticDependency":false,"values":{"low":null,"base":"4205000","high":null},"rangeBasis":null,"monthlyHours":{"value":"153.8","timeBasis":"worked","sourcePeriod":{"start":"2025-01-01T00:00:00+09:00","end":"2026-01-01T00:00:00+09:00","timeZone":"Asia/Seoul"},"sourceRef":"https://www.korea.kr/common/download.do?fileId=198370701&tblKey=GMN"}}'::jsonb;
 expected_source jsonb:='{"revisionId":"moel-labor-2025-2026-02-26","itemId":"all-occupations-covered-industries-national","normalizedHash":"2011114a3e7f73e0da03bdfa4cba3c7ffff2a4075c12c85d76bc222c7da04d54","publisher":"고용노동부","sourceLocation":"https://www.korea.kr/briefing/pressReleaseView.do?newsId=156746270","evidenceDocumentId":"document:korea-gov-moel-press-156746270","documentLocation":"https://www.korea.kr/common/download.do?fileId=198370701&tblKey=GMN","rawBytesHash":"dfff0e4902754c4c54eab79109811a7949274f2ff15598b681bfb4684a799fa7","attribution":"고용노동부, 2026년 1월 사업체노동력조사 및 2025년 10월 지역별사업체노동력조사 결과(2026.02.26), 2025년 연간 월평균 임금·근로시간, 대한민국 정책브리핑 제공, 공공누리 제1유형","licenseEvidenceLocation":"https://www.korea.kr/briefing/pressReleaseView.do?newsId=156746270","licenseEvidenceCapturedAt":"2026-10-10T21:55:05.084856+00:00","licenseEvidenceRawBytesHash":"a2f0806efaa57f113363422fc7cd50df54afcc49d15f7cee7fd1581b1b5ee716","licenseLocation":"https://www.kogl.or.kr/info/licenseType1.do","licenseName":"공공누리 제1유형(출처표시)","restrictions":["텍스트 통계 사실만 사용; 사진·이미지·일러스트·동영상 제외","출처와 통계 기간·모집단 표시","직무별 임금·고객 급여·사용자 총부담·현금 절감으로 표시하지 않음"],"publishedAt":"2026-02-26","retrievedAt":"2026-10-10T21:51:37.000Z","observedAt":null,"sourcePeriod":{"start":"2025-01-01T00:00:00+09:00","end":"2026-01-01T00:00:00+09:00","timeZone":"Asia/Seoul"},"effectivePeriod":null,"workerPopulation":"상용근로자와 임시일용근로자의 가중평균; 기타종사자 제외","hoursDefinition":"소정실근로시간과 초과근로시간의 합계; 실제 근로시간이며 유급시간·생산시간 아님","wagePage":20,"hoursPage":25,"definitionPages":[59,61,63],"limitations":["직무·기업·개인별 실제 급여 아님","사용자 사회보험·퇴직·복리후생 부담 미포함","공표 범위·분위수 없음; 임의 low/high 없음","2025년 관측 대표값이며 다른 기간 적용은 명시 참조 가정","브리핑 속기자료의 402.5만원 표기는 PDF 20쪽 420.5만원과 달라 계산에서 제외"]}'::jsonb;
BEGIN
 IF NOT (b->'selection' ? 'phases') THEN PERFORM validate_decision_analysis_labor_basis(b,s,org_id,mode); RETURN; END IF;
 IF jsonb_typeof(b) IS DISTINCT FROM 'object' OR NOT(b ?& ARRAY['selection','reference','sourceRevisionId','source','pinHash']) OR b-ARRAY['selection','reference','sourceRevisionId','source','pinHash']<>'{}'::jsonb OR
 jsonb_typeof(b->'selection') IS DISTINCT FROM 'object' OR NOT((b->'selection') ?& ARRAY['alternativeRevisionId','reference','roleId','population','timeBasis','reason','phases']) OR (b->'selection')-ARRAY['alternativeRevisionId','reference','roleId','population','timeBasis','reason','phases']<>'{}'::jsonb OR
 b->'selection'->>'timeBasis' IS DISTINCT FROM 'worked' OR b->'selection'->'population' IS DISTINCT FROM expected_reference->'population' OR
 b->'selection'->'reference' IS DISTINCT FROM jsonb_build_object('revisionId','moel-labor-2025-2026-02-26','itemId','all-occupations-covered-industries-national','normalizedHash','2011114a3e7f73e0da03bdfa4cba3c7ffff2a4075c12c85d76bc222c7da04d54') OR
 jsonb_typeof(b->'selection'->'roleId') IS DISTINCT FROM 'string' OR jsonb_typeof(b->'selection'->'reason') IS DISTINCT FROM 'string' OR jsonb_typeof(b->'selection'->'roleId') IS DISTINCT FROM 'string' OR jsonb_typeof(b->'selection'->'reason') IS DISTINCT FROM 'string' OR length(btrim(coalesce(b->'selection'->>'roleId',''))) NOT BETWEEN 1 AND 200 OR length(btrim(coalesce(b->'selection'->>'reason',''))) NOT BETWEEN 1 AND 1000 OR
 b->'reference' IS DISTINCT FROM expected_reference OR b->'source' IS DISTINCT FROM expected_source||jsonb_build_object('sourceRevisionId',b->>'sourceRevisionId') OR
 coalesce(b->>'pinHash','') !~ '^[a-f0-9]{64}$' OR encode(sha256(convert_to(catalog_canonical_json((b-'pinHash')||jsonb_build_object('policyVersion','decision-analysis-public-labor/1')),'UTF8')),'hex') IS DISTINCT FROM b->>'pinHash'
 THEN RAISE EXCEPTION 'exact public wage reference source population and pin required' USING ERRCODE='23514'; END IF;
 SELECT value INTO chosen FROM jsonb_array_elements(s->'laborSelections') ref WHERE ref->>'alternativeRevisionId'=b->'selection'->>'alternativeRevisionId' AND ref->>'roleId'=b->'selection'->>'roleId';
 SELECT value INTO binding FROM jsonb_array_elements(s->'alternatives') ref WHERE ref->>'alternativeRevisionId'=b->'selection'->>'alternativeRevisionId';
 IF chosen IS DISTINCT FROM b->'selection' OR binding IS NULL OR binding->>'operatingRevisionId' IS NULL THEN RAISE EXCEPTION 'explicit selected alternative labor basis required' USING ERRCODE='23514'; END IF;
 SELECT * INTO op FROM enterprise_operating_revisions WHERE id=(binding->>'operatingRevisionId')::uuid AND organization_id=org_id AND data_mode=mode AND kind='operating_model';
 IF NOT EXISTS(SELECT 1 FROM enterprise_decision_case_revisions c,jsonb_array_elements(c.payload->'targets') target WHERE c.id::text=s->>'caseRevisionId' AND c.organization_id=org_id AND c.data_mode=mode AND target->>'type'='service' AND target->>'serviceId'=op.service_id::text AND target->>'serviceRevisionId'=op.service_revision_id::text AND op.payload->'model'->'period'=c.payload->'period' AND op.payload->'assisted'->'demand'->'period'=c.payload->'period') THEN RAISE EXCEPTION 'fixed case service and operating period required for public labor' USING ERRCODE='23514'; END IF;
 SELECT jsonb_agg(role ORDER BY role) INTO roles FROM (SELECT DISTINCT step->>'roleId' role FROM jsonb_array_elements(op.payload->'model'->'steps') step WHERE step->>'executionMode'<>'automated') refs;
 IF op.id IS NULL OR NOT (roles ? (b->'selection'->>'roleId')) OR NOT EXISTS(
 SELECT 1 FROM enterprise_evidence_source_revisions ref WHERE ref.scope_key='public' AND ref.organization_id IS NULL AND ref.data_mode IS NULL AND ref.id::text=b->>'sourceRevisionId' AND
 ref.payload->>'sourceKind'='public_statistics' AND ref.payload->>'publisher'='고용노동부' AND ref.payload->>'sourceLocation'='document:korea-gov-moel-press-156746270' AND
 ref.payload->>'sourceSchemaVersion'='published-public-economic/1:moel-labor-2025-2026-02-26:2011114a3e7f73e0da03bdfa4cba3c7ffff2a4075c12c85d76bc222c7da04d54')
 THEN RAISE EXCEPTION 'scoped operating role and exact public source registration required' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(b->'selection'->'phases') IS DISTINCT FROM 'array' OR jsonb_array_length(b->'selection'->'phases') NOT BETWEEN 1 AND 4 OR (SELECT count(DISTINCT phase) FROM jsonb_array_elements_text(b->'selection'->'phases') phase)<>jsonb_array_length(b->'selection'->'phases') OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(b->'selection'->'phases') phase WHERE phase NOT IN ('review','accepted_adjustment','fallback','operations')) THEN RAISE EXCEPTION 'unique typed role phases required' USING ERRCODE='23514'; END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION analysis_model_validate_roles_v3() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; s jsonb:=p->'selection'; pin jsonb; a jsonb; keys text[]; manifest jsonb; segment jsonb; derived jsonb; labor jsonb; labor_count integer; expected_version text; phase_binding jsonb; chosen jsonb; roles jsonb;
BEGIN
 expected_version:='3';
 keys:=ARRAY['organizationId','dataMode','format','version','id','createdAt','createdBy','selection','evaluationFingerprint','sourcePins','publicSnapshotHash','publicConversion','publicSources','modelPolicy','model','policy','sourceManifestHash','payloadHash'];
 manifest:=jsonb_build_object('selection',s,'evaluationFingerprint',p->'evaluationFingerprint','sourcePins',p->'sourcePins','publicSnapshotHash',p->'publicSnapshotHash','publicSources',p->'publicSources','publicConversion',p->'publicConversion','modelPolicy',p->'modelPolicy','model',p->'model','policy',p->'policy');
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-analysis-model' OR jsonb_typeof(p->'version') IS DISTINCT FROM 'number' OR p->'version' IS DISTINCT FROM '3'::jsonb OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR s->>'caseRevisionId' IS DISTINCT FROM NEW.case_revision_id::text OR s->>'evaluationRunId' IS DISTINCT FROM NEW.evaluation_run_id::text OR s->'scope'->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR s->'scope'->>'dataMode' IS DISTINCT FROM NEW.data_mode OR s->>'temporalPolicy' IS DISTINCT FROM 'snapshot_reference' OR p->>'modelPolicy' IS DISTINCT FROM 'decision-analysis-model/'||expected_version OR p->>'sourceManifestHash' IS DISTINCT FROM NEW.source_manifest_hash OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR encode(sha256(convert_to(catalog_canonical_json(manifest),'UTF8')),'hex') IS DISTINCT FROM NEW.source_manifest_hash THEN RAISE EXCEPTION 'strict fixed model and manifest required' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM enterprise_decision_evaluations e JOIN enterprise_decision_case_revisions c ON c.id=e.case_revision_id WHERE e.organization_id=NEW.organization_id AND e.data_mode=NEW.data_mode AND e.id=NEW.evaluation_run_id AND e.case_revision_id=NEW.case_revision_id AND e.format='ai-cost-dashboard/decision-workflow-evaluation' AND e.fingerprint=p->>'evaluationFingerprint' AND c.case_id::text=s->>'caseId') THEN RAISE EXCEPTION 'exact fixed model evaluation required' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(s->'alternatives') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'alternatives')<2 OR jsonb_array_length(s->'alternatives')>16 OR (SELECT count(*) FROM enterprise_decision_case_alternatives r WHERE r.case_revision_id=NEW.case_revision_id)<>jsonb_array_length(s->'alternatives') OR (SELECT count(DISTINCT x->>'alternativeRevisionId') FROM jsonb_array_elements(s->'alternatives') x)<>jsonb_array_length(s->'alternatives') THEN RAISE EXCEPTION 'all case alternatives required' USING ERRCODE='23514'; END IF;
 FOR a IN SELECT * FROM jsonb_array_elements(s->'alternatives') LOOP
  IF NOT EXISTS(SELECT 1 FROM enterprise_decision_case_alternatives r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.case_revision_id=NEW.case_revision_id AND r.alternative_revision_id::text=a->>'alternativeRevisionId') THEN RAISE EXCEPTION 'fixed scoped alternative required' USING ERRCODE='23514'; END IF;
  IF a->>'operatingRevisionId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM enterprise_operating_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.id::text=a->>'operatingRevisionId' AND r.kind='operating_model') THEN RAISE EXCEPTION 'fixed scoped operating revision required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR pin IN SELECT * FROM jsonb_array_elements(p->'sourcePins') LOOP
  IF pin->>'kind'='operating' AND NOT EXISTS(SELECT 1 FROM enterprise_operating_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.id::text=pin->>'id' AND r.payload_hash=pin->>'hash') THEN RAISE EXCEPTION 'operating pin hash required' USING ERRCODE='23514'; END IF;
  IF pin->>'kind'='alternative' AND NOT EXISTS(SELECT 1 FROM enterprise_decision_alternative_revisions r WHERE r.organization_id=NEW.organization_id AND r.data_mode=NEW.data_mode AND r.case_revision_id=NEW.case_revision_id AND r.id::text=pin->>'id' AND r.payload_hash=pin->>'hash') THEN RAISE EXCEPTION 'alternative pin hash required' USING ERRCODE='23514'; END IF;
 END LOOP;

 IF expected_version='1' AND (s ? 'laborSelections' OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'model'->'segments') seg,jsonb_array_elements(seg->'alternatives') alt_ref WHERE alt_ref ? 'laborBasis')) THEN RAISE EXCEPTION 'legacy model must not acquire labor basis' USING ERRCODE='23514'; END IF;
 IF expected_version='2' THEN
  IF p->'policy'->>'currency' IS DISTINCT FROM 'KRW' OR p->'model'->'template'->>'sourceCurrency' IS DISTINCT FROM 'KRW' OR p->'model'->'template'->>'reportCurrency' IS DISTINCT FROM 'KRW' THEN RAISE EXCEPTION 'public wage model requires original KRW currency' USING ERRCODE='23514'; END IF;
  IF jsonb_typeof(s->'laborSelections') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'laborSelections') NOT BETWEEN 1 AND 16 OR (SELECT count(DISTINCT x->>'alternativeRevisionId') FROM jsonb_array_elements(s->'laborSelections') x)<>jsonb_array_length(s->'laborSelections') THEN RAISE EXCEPTION 'bounded unique explicit labor selections required' USING ERRCODE='23514'; END IF;
  FOR segment IN SELECT value FROM jsonb_array_elements(p->'model'->'segments') LOOP
   labor_count:=0;
   FOR derived IN SELECT value FROM jsonb_array_elements(segment->'alternatives') LOOP
    labor:=derived->'laborBasis';
    IF labor IS NOT NULL THEN
     PERFORM validate_decision_analysis_labor_basis(labor,s,NEW.organization_id,NEW.data_mode);
     IF derived->>'id' IS DISTINCT FROM labor->'selection'->>'alternativeRevisionId' OR (SELECT count(*) FROM jsonb_array_elements(p->'sourcePins') pin_ref WHERE pin_ref->>'kind'='public_labor' AND pin_ref->>'id'=derived->>'id' AND pin_ref->>'hash'=labor->>'pinHash')<>1 THEN RAISE EXCEPTION 'labor basis alternative and immutable pin required' USING ERRCODE='23514'; END IF;
     labor_count:=labor_count+1;
    END IF;
   END LOOP;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(s->'laborSelections') chosen WHERE (SELECT count(*) FROM jsonb_array_elements(segment->'alternatives') alt_ref WHERE alt_ref->'laborBasis'->'selection'->>'alternativeRevisionId'=chosen->>'alternativeRevisionId')<>1) THEN RAISE EXCEPTION 'one exact basis per selected alternative required' USING ERRCODE='23514'; END IF;
   IF labor_count<>jsonb_array_length(s->'laborSelections') THEN RAISE EXCEPTION 'all selected labor bases required in every segment' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM jsonb_array_elements(p->'sourcePins') pin_ref WHERE pin_ref->>'kind'='public_labor')<>jsonb_array_length(s->'laborSelections') THEN RAISE EXCEPTION 'exact public labor pin count required' USING ERRCODE='23514'; END IF;
 END IF;
 IF jsonb_typeof(s->'rolePhaseBindings') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'rolePhaseBindings') NOT BETWEEN 1 AND 16 OR jsonb_typeof(s->'laborSelections') IS DISTINCT FROM 'array' OR jsonb_array_length(s->'laborSelections') NOT BETWEEN 1 AND 64 OR (SELECT count(DISTINCT (selected_role.value->>'alternativeRevisionId')||':'||(selected_role.value->>'roleId')) FROM jsonb_array_elements(s->'laborSelections') AS selected_role(value))<>jsonb_array_length(s->'laborSelections') OR p->'model'->'syntheticDependency' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'bounded distinct role wage adoption required' USING ERRCODE='23514'; END IF;
 FOR phase_binding IN SELECT value FROM jsonb_array_elements(s->'rolePhaseBindings') LOOP
  PERFORM validate_decision_role_phase_binding_v3(phase_binding,NEW.organization_id,NEW.data_mode);
  IF (SELECT count(*) FROM jsonb_array_elements(p->'sourcePins') AS role_source_pin(value) WHERE role_source_pin.value->>'kind'='role_phase_binding' AND role_source_pin.value->>'id'=phase_binding->'sourcePin'->>'id' AND role_source_pin.value->>'hash'=phase_binding->'sourcePin'->>'payloadHash')<>1 THEN RAISE EXCEPTION 'fixed role phase source pin required' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOR segment IN SELECT value FROM jsonb_array_elements(p->'model'->'segments') LOOP
  labor_count:=0;
  FOR derived IN SELECT value FROM jsonb_array_elements(segment->'alternatives') LOOP
   roles:=CASE WHEN derived ? 'roleLaborBases' THEN derived->'roleLaborBases' WHEN derived ? 'laborBasis' THEN jsonb_build_array(derived->'laborBasis') ELSE '[]'::jsonb END;
   IF derived ? 'roleLaborBases' THEN
    phase_binding:=derived->'rolePhaseBinding';
    PERFORM validate_decision_role_phase_binding_v3(phase_binding,NEW.organization_id,NEW.data_mode);
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s->'rolePhaseBindings') b WHERE b=phase_binding) OR jsonb_array_length(roles) NOT BETWEEN 1 AND 4 OR derived ? 'laborBasis' THEN RAISE EXCEPTION 'exact bound role basis array required' USING ERRCODE='23514'; END IF;
   END IF;
   FOR labor IN SELECT value FROM jsonb_array_elements(roles) LOOP
    PERFORM validate_decision_analysis_role_labor_basis_v3(labor,s,NEW.organization_id,NEW.data_mode);
    IF derived->>'id' IS DISTINCT FROM labor->'selection'->>'alternativeRevisionId' OR (SELECT count(*) FROM jsonb_array_elements(p->'sourcePins') pin_ref WHERE pin_ref->>'kind'='public_labor' AND pin_ref->>'id'=(derived->>'id')||':'||(labor->'selection'->>'roleId') AND pin_ref->>'hash'=labor->>'pinHash')<>1 THEN RAISE EXCEPTION 'exact role wage source pin required' USING ERRCODE='23514'; END IF;
    IF derived ? 'roleLaborBases' AND (SELECT jsonb_agg(item->'phase' ORDER BY item->>'phase') FROM jsonb_array_elements(phase_binding->'phases') item WHERE item->>'roleId'=labor->'selection'->>'roleId') IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(item) ORDER BY item) FROM jsonb_array_elements_text(labor->'selection'->'phases') item) THEN RAISE EXCEPTION 'role phase ownership must match fixed source' USING ERRCODE='23514'; END IF;
    labor_count:=labor_count+1;
   END LOOP;
  END LOOP;
  IF labor_count<>jsonb_array_length(s->'laborSelections') THEN RAISE EXCEPTION 'all selected role wages required in each segment' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION analysis_job_validate_result_roles_v3() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb:=NEW.document; revision enterprise_workflow_revisions%ROWTYPE; f jsonb; d jsonb:=NEW.document->'output'->'document'; keys text[];
BEGIN
 SELECT * INTO revision FROM enterprise_workflow_revisions WHERE organization_id=NEW.organization_id AND data_mode=NEW.data_mode AND entity_id=NEW.job_id AND id=NEW.completed_revision_id;
 f:=revision.payload->'fields';
 keys:=ARRAY['organizationId','dataMode','format','version','id','jobId','inputHash','engineArtifactHash','analysisKind','output','resultHash','payloadHash','createdBy','createdAt'];
 IF NOT(p ?& keys) OR p-keys<>'{}'::jsonb OR p->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-analysis-job-result' OR p->>'version' IS DISTINCT FROM '1' OR p->>'organizationId' IS DISTINCT FROM NEW.organization_id::text OR p->>'dataMode' IS DISTINCT FROM NEW.data_mode OR p->>'id' IS DISTINCT FROM NEW.id::text OR p->>'jobId' IS DISTINCT FROM NEW.job_id::text OR p->>'inputHash' IS DISTINCT FROM NEW.input_hash OR p->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR p->>'createdBy' IS DISTINCT FROM NEW.created_by::text OR (p->>'createdAt')::timestamptz IS DISTINCT FROM NEW.created_at OR revision.schema_version<>2 OR revision.state<>'completed' OR revision.created_at<>NEW.created_at OR revision.created_by<>NEW.created_by OR f->>'inputHash' IS DISTINCT FROM NEW.input_hash OR f->'resultRef'->>'id' IS DISTINCT FROM NEW.id::text OR f->'resultRef'->>'payloadHash' IS DISTINCT FROM NEW.payload_hash OR f->'input'->>'engineArtifactHash' IS DISTINCT FROM p->>'engineArtifactHash' OR f->'input'->>'analysisKind' IS DISTINCT FROM p->>'analysisKind' OR encode(sha256(convert_to(catalog_canonical_json(p-'payloadHash'),'UTF8')),'hex') IS DISTINCT FROM NEW.payload_hash OR encode(sha256(convert_to(catalog_canonical_json(p->'output'),'UTF8')),'hex') IS DISTINCT FROM p->>'resultHash' THEN RAISE EXCEPTION 'strict scoped immutable analysis result required' USING ERRCODE='23514'; END IF;
 IF p->>'analysisKind'='sensitivity' THEN
 IF p->'output'->>'analysisKind' IS DISTINCT FROM 'sensitivity' OR NOT(p->'output' ?& ARRAY['analysisKind','document']) OR (p->'output')-ARRAY['analysisKind','document']<>'{}'::jsonb OR d->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-sensitivity' OR d->>'version' IS DISTINCT FROM '1' OR d->>'engineVersion' IS DISTINCT FROM 'decision-sensitivity-search/1' OR d->>'engineVersion' IS DISTINCT FROM f->'input'->>'engineVersion' OR d->>'engineArtifactHash' IS DISTINCT FROM p->>'engineArtifactHash' OR f->'input'->>'policyVersion' NOT IN ('decision-analysis-model/1','decision-analysis-model/2','decision-analysis-model/3') OR d->>'accessValidation' IS DISTINCT FROM 'required_at_caller' OR encode(sha256(convert_to(catalog_canonical_json(d->'inputManifest'),'UTF8')),'hex') IS DISTINCT FROM d->>'inputManifestHash' OR encode(sha256(convert_to(catalog_canonical_json(d->'result'),'UTF8')),'hex') IS DISTINCT FROM d->>'resultHash' OR encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('engineVersion',d->'engineVersion','inputManifestHash',d->'inputManifestHash','resultHash',d->'resultHash')),'UTF8')),'hex') IS DISTINCT FROM d->>'fingerprint' OR NOT EXISTS(SELECT 1 FROM enterprise_analysis_models m WHERE m.organization_id=NEW.organization_id AND m.data_mode=NEW.data_mode AND m.evaluation_run_id=revision.evaluation_run_id AND m.case_revision_id=revision.case_revision_id AND m.source_manifest_hash=f->'input'->>'sourceManifestHash' AND m.document->>'modelPolicy'=f->'input'->>'policyVersion' AND m.document->'model'=d->'inputManifest'->'sourceManifest'->'model' AND m.document->'policy'=d->'inputManifest'->'policy') THEN RAISE EXCEPTION 'typed sensitivity bound to fixed server model required' USING ERRCODE='23514'; END IF;
 ELSE
 IF p->>'analysisKind'<>'cost_graphs' OR p->'output'->>'analysisKind'<>'cost_graphs' OR NOT(p->'output' ?& ARRAY['analysisKind','document']) OR (p->'output')-ARRAY['analysisKind','document']<>'{}'::jsonb OR d->>'format' IS DISTINCT FROM 'ai-cost-dashboard/decision-cost-graphs' OR d->>'version' IS DISTINCT FROM '1' OR d->>'engineVersion' IS DISTINCT FROM 'decision-cost-graphs/1' OR d->>'engineVersion' IS DISTINCT FROM f->'input'->>'engineVersion' OR d->>'engineArtifactHash' IS DISTINCT FROM p->>'engineArtifactHash' OR d->'inputManifest'->>'policyVersion' IS DISTINCT FROM f->'input'->>'policyVersion' OR d->'persisted' IS DISTINCT FROM 'false'::jsonb OR d->>'accessValidation' IS DISTINCT FROM 'required_at_hydration_and_return' OR encode(sha256(convert_to(catalog_canonical_json(d->'inputManifest'),'UTF8')),'hex') IS DISTINCT FROM d->>'inputManifestHash' OR encode(sha256(convert_to(catalog_canonical_json(d->'result'),'UTF8')),'hex') IS DISTINCT FROM d->>'resultHash' OR encode(sha256(convert_to(catalog_canonical_json(jsonb_build_object('inputManifestHash',d->'inputManifestHash','resultHash',d->'resultHash')),'UTF8')),'hex') IS DISTINCT FROM d->>'fingerprint' THEN RAISE EXCEPTION 'supported typed analysis output and exact hashes required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION validate_tca_decision_model_source_roles_v3(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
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
 NOT (s->>'analysisEngineArtifactHash'='e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83' OR s->>'analysisEngineArtifactHash'='f999b2b86fae790ee6816cb1c06d5a212f4b433277effc0c01038d9c4a3d0d99' OR (source_version='1' AND s->>'analysisEngineArtifactHash'='2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd')) OR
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
DROP TRIGGER analysis_model_validate ON enterprise_analysis_models;
--> statement-breakpoint
CREATE TRIGGER analysis_model_validate_legacy BEFORE INSERT ON enterprise_analysis_models FOR EACH ROW WHEN (NEW.document->>'version' IS DISTINCT FROM '3') EXECUTE FUNCTION analysis_model_validate();
--> statement-breakpoint
CREATE TRIGGER analysis_model_validate_roles_v3 BEFORE INSERT ON enterprise_analysis_models FOR EACH ROW WHEN (NEW.document->>'version'='3') EXECUTE FUNCTION analysis_model_validate_roles_v3();
--> statement-breakpoint
DROP TRIGGER analysis_job_result_validate ON enterprise_analysis_job_results;
--> statement-breakpoint
CREATE TRIGGER analysis_job_result_validate BEFORE INSERT ON enterprise_analysis_job_results FOR EACH ROW EXECUTE FUNCTION analysis_job_validate_result_roles_v3();
--> statement-breakpoint
ALTER FUNCTION validate_tca_decision_model_source(uuid,uuid,text,jsonb,timestamptz) RENAME TO validate_tca_decision_model_source_pre_roles;
--> statement-breakpoint
CREATE FUNCTION validate_tca_decision_model_source(boundary_id uuid,org_id uuid,mode text,line jsonb,at_time timestamptz) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF line->'sourceDecisionModel'->>'version'='3' OR line->'sourceDecisionModel'->>'analysisEngineArtifactHash'='e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83' THEN
  PERFORM validate_tca_decision_model_source_roles_v3(boundary_id,org_id,mode,line,at_time);
 ELSE PERFORM validate_tca_decision_model_source_pre_roles(boundary_id,org_id,mode,line,at_time); END IF;
END $$;
