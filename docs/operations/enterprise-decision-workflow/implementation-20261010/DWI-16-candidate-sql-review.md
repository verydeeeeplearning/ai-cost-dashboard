# 0068 v4 SQL 제약 최소 델타 검토 초안

0062의 기존 함수를 새 migration에서 확장하는 초안입니다. 기존 migration과 v1/v2/v3/legacy 의미는 보존합니다. 아래 내용은 아직 실행한 SQL이 아닙니다.

1. cost line schema_version CHECK에 4를 추가합니다. validate_tca_typed_revision의 정확 최상위 키 목록에 schema4일 때 sourceDecisionModel만 추가합니다. sourceDecisionFact/unitCharge/sourceProjection과 동시 존재는 거부합니다. validate_tca_unit_charge는 1/3/4에서 기존 비unit 검사를 유지합니다.
2. validate_tca_fixed_evidence는 sourceDecisionModel 존재 또는 schema4이면 validate_tca_decision_model_source로 먼저 분기합니다. engine_projection legacy 분기보다 앞에 둡니다. 모델 marker를 제거한 schema4도 거부합니다.
3. 새 함수는 source·model·sourceEvaluation·case·baseDemand·fixedCostClassification을 정확 키로 검사합니다. JSON null·누락·추가 필드를 구분하고 sourceMode 같은 미등록 필드는 거부합니다. 모든 hash는 64자리 소문자 hex이며 UUID는 실제 scoped row와 대조합니다.
4. enterprise_analysis_models를 source.model.id + organization_id + data_mode로 조회하여 payload_hash와 source_manifest_hash를 대조합니다. document.selection의 E0/case/caseRevision과 source 포인터가 같아야 합니다. 원래 enterprise_decision_evaluations의 format은 decision-workflow-evaluation이고 fingerprint와 scoped case_revision_id가 같아야 합니다. 모델/E0/current case를 새 최신 개정으로 치환하지 않습니다.
5. 고정 case revision의 period_cost, 기간/timeZone/통화와 boundary service target을 대조합니다. 고정 alternative revision은 같은 case revision이며 E0 manifest alternativeRevisions의 payloadHash와 맞아야 합니다. model.policy와 model.segments의 실제 대안 ID에 존재해야 합니다. 원천 없는 GPU를 계산 행으로 저장하지 않습니다.
6. v4 행은 engine_projection/user_assumption/assumed/charge, calculated amount, separate, unallocated, as_reported, cashDate/FX/quantity/rate/rateUnitQuantity 모두 null, evidence 빈 배열입니다. 인력은 personnel, token은 model_api, fixed는 명시 category와 같아야 합니다. scope direct_only/purpose conditional_operating_estimate/recognition period_cost를 강제합니다. line.sourceLineKey는 decision-model:<projectionHash>:<rowKind>입니다.
7. fixed 분류 evidence는 해당 선택 segment의 alternative.fixedCash.flows[*].evidence 안에 exact JSON ref로 존재해야 합니다. policyVersion/reason은 분류 가정이며 evidence가 분류를 사실로 입증한다고 단정하지 않습니다. 금액은 고정 현금 계획 합계에서 얻고 지급 실적으로 바꾸지 않습니다.
8. 원량·인력 비용을 SQL에서도 대사할 때는 Decimal의 12자리 half-even을 각 multiplication/division 단계마다 재현해야 합니다. PostgreSQL round(numeric,12)는 half-even이 아니므로 직접 대체하면 TS/SQL 경계가 달라집니다. 분기·retry 정책으로 산출하는 기존 operating trace까지 동일해야 하며 단순 demand×token oracle로 모든 모델을 허용하지 않습니다. 서비스 저장 경로의 reader 재현은 이미 exact draft 전체를 검증합니다. 직접 SQL 변조를 막으려면 SQL에서도 projection hash와 금액의 계산 근거를 함께 대사해야 합니다.

필수 SQL 회귀는 기존 v1/v2/v3와 legacy 삽입 유지, 실제 모델 4행 저장, marker 누락/추가키/존재하지 않는 model/scope-mode/E0 mismatch, amount 재해시 변조, 모델에 없는 classification evidence, nominal_cash와 지급일 추가 거부입니다.
