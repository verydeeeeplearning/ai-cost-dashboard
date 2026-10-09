# 공통 기대값 여섯 건의 원래 계약 근거

첫 전체 실행4702d275의 실패와 기존 오라클 원문은 보존했습니다. 수정 커밋9a06b9f5는 제품 수용 문구·독립 산술·coverage90/80/70·최소 글자13px·구형 artifact를 바꾸지 않았습니다. 이 문서는 계획의 요구와 현재 구현의 구체 필드/상태 코드를 구분합니다.

| 첫 실패(여섯 건) | 원래 요구/문서 | 수정이 요구를 보존하는 이유 |
|---|---|---|
| audit-action 두 시험 | [01 통합 계약 C12](../../../../plans/enterprise-ai-economics/01-integration-contracts.md), §7 API/감사 예시 및 §10 감사·목록 반례: 감사 동작과 details는 명시적 허용 목록이고 미등록 action/details·원문 로그를 거부. [04 검증](../../../../plans/enterprise-ai-economics/04-verification-and-delivery.md) §3 유스케이스의 원자 감사 | 106개 예상 목록을 실제 등록115개로 줄이는 대신 새9개를 이름·target·허용 details·before/after 요구와 함께 독립 기대표에 명시. 전체 key 동등성, 미등록 details 거부, revision 요구 검사를 유지. 실제 registry로 기대표를 생성하지 않음. 아래9개 필드는 구체 구현 계약이며 원래 계획이115개 이름을 미리 지정했다고 주장하지 않음 |
| support-consumer archive replay 한 시험 | [01 통합 계약 §4 형식·수치·해시](../../../../plans/enterprise-ai-economics/01-integration-contracts.md), §8 불변 결과; [C05 원문](../../../../plans/enterprise-ai-economics/acceptance-task-map.csv): 저장 run/예산/평가의 입력 개정·결과 바이트 불변. 지원료 문서의 source/policy/output 전체 고정 manifest | 서로 다른 발행 engineArtifactHash를 가진 953320과a9065의 inputHash/fingerprint를 서로 같게 만들라는 요구는 원래 계약에 없음. scenario/result/resultHash와 모든 fixed input refs는 같게 검사. 각 문서는 자신의 artifactHash를 포함한 inputHash/resultHash/fingerprint를 독립 계산하고 strict archived engine으로 각각 재현. 원문 bundle과 위조 거부 반례를 보존. 임의 필드를 광범위하게 빼지 않고 알려진 engineArtifactHash 한 항목만 비교 목적에서 분리 |
| J08 production material 두 시험 | [04 검증 §7 R1/R2](../../../../plans/enterprise-ai-economics/04-verification-and-delivery.md): 새 형식 reader와 추가 이행·복원 검증; [01 통합 계약 §3](../../../../plans/enterprise-ai-economics/01-integration-contracts.md): journal을 실제 확인하고 기존 SQL/새 schema의 전체 복원·직접 SQL 거부. 고정 테이블 수161은 수용 문구가 아님 | 최신 정식 journal에 해당하는 snapshot의 정확한 public table 이름 집합을 DB와 비교. 161을162로 치환하거나 최소 개수로 낮추지 않음. 원래 native Economic1 201/과거 read200/새 process422, 금액/해시/암호화복원/자기일치 손상 거부를 유지 |
| acceptance-service-cases 한 시험 | [EE-FLOW-02](../../../../plans/enterprise-ai-economics/acceptance-task-map.csv): 기준안 없으면 기준 미정과 다음 입력, 임의 기준 삽입 금지. [EE-FLOW-05](../../../../plans/enterprise-ai-economics/acceptance-task-map.csv): 부분 입력 초안 저장, 전체 결론 제한. [01 제품 흐름](../../../../design/enterprise-ai-economics/01-product-and-workflows.md) 부분 검토; EE-FLOW-01/04 과거 실행·결정 불변 | 미해결 기준 alias의 초안 저장을 일괄422로 막던 기대를201로 변경하되 baselineAlternativeRevisionId=null, 원 후보 유지, undetermined/BASELINE_MISSING/fixedEvaluation blocked를 요구. 저장 후 동일 read, freeze409 VALIDATION_REQUIRED+BASELINE_MISSING, 외부 고정 UUID422, 원래3개 frozen SQL JSON/fingerprint 불변까지 보강. 계획은 HTTP201/409 숫자를 지정하지 않으므로 이 코드는 기존 실제 R1 계약과 codebook에 따른 구체화이며 기준 미정을 정상 비교로 승격하지 않음 |

## 새 감사 동작의 구체 구현 출처

customer_review_created/materials_revised/evaluated는 customer review/material commands와 native economic dispatcher의 fixed review/material/input/result refs입니다. billing_demo_admitted/scope_mapping_revised는 BillingProduction.preview/save의 원자 시연 admission/매핑입니다. support_policy_revised/charge_recorded는 support policy/charge commands의 fixed source ledger/policy/output IDs입니다. evidence.retention_revised/raw_expired는 evidence retention command의 revision/hash와 capture count입니다. 금액·원문·개인정보를 details에 넣지 않습니다.

이름·target·details·before/after의 독립 기대표는 [audit-action.test.ts](../../../../../test/unit/domain/platform/audit/audit-action.test.ts)에 있고, 등록 원본은 [audit-action.ts](../../../../../src/domain/platform/audit/audit-action.ts)입니다. 해당 command source와 감사 실패 rollback 시험이 구체 연결을 검증합니다. 문서 원칙과 구현의115개 사전은 구분합니다.

## 증거와 남은 판정

[README](README.md) 및 native-manifest.json의 원래 RED·중간 RED·GREEN 원자료를 그대로 사용합니다. unit7 + J08 DB15 + service-case1 scoped PASS입니다. 여섯 수정이 전체 품질 통과를 뜻하지 않습니다. CSS12px 제품 결함은 기존13px oracle로 UI owner가 수정 중이며, 최신 whole coverage·최종 build/E2E·180개 whole 판정은 pending입니다.
