# R1 소비 계약

신규 src/domain/enterprise/decision-readiness.ts의 assessDecisionReadiness(input: DecisionBaselineReadinessInput): DecisionReadiness를 소비한다. 입력은 기존 DecisionCaseRevision의 baselineAlternativeRevisionId와 alternativeRevisionIds만 읽는 Pick이다. 전체 안건·이전 평가를 변경하거나 저장하지 않는다.

## nullable 입력과 잘못된 참조

baselineAlternativeRevisionId=null은 기준안 미지정이다. undefined, 빈 문자열, candidate key, 잘못된 UUID는 형식 오류다. alternativeRevisionIds는 명시적인 중복 없는 UUID 배열이며 빈 배열은 draft에서 허용한다. UUID 대소문자로 같은 개정은 인정하지만 입력의 원문을 바꾸지 않는다.

유효한 기준안 UUID라도 목록에 없으면 InvalidInputError(field=baselineAlternativeRevisionId)로 거부한다. 잘못된 참조·외부 조직/서비스 참조를 누락으로 숨기지 않는다. null에서 첫 후보·유일 후보·후보 순서·최신 개정을 기준안으로 추정하지 않는다.

## 반환 타입

항상 scope=baseline_selection, draftDisposition=preserve다. 다음 두 형태의 판별 union을 제공한다.

- 누락: status=undetermined, reasonCode=BASELINE_MISSING, baselineAlternativeRevisionId=null, fixedEvaluation={status:blocked, reasonCode:BASELINE_MISSING}.
- 명시 기준안이 목록에 있음: status=ready, reasonCode=null, baselineAlternativeRevisionId=입력 원문, nextInput=null, fixedEvaluation={status:baseline_ready, reasonCode:null}.

누락의 nextInput은 field=baselineAlternativeRevisionId와 candidateAlternativeRevisionIds의 복사본을 포함한다. 후보가 있으면 action=select_baseline_alternative, 없으면 action=add_baseline_alternative다. UI는 각각 “비교 기준안으로 사용할 대안을 선택한다”, “비교 기준안 대안을 먼저 추가한다”로 안내할 수 있다. 생성·선택을 자동 실행하지 않는다.

draftDisposition는 입력 초안을 보존하라는 도메인 안내다. 실제 저장 권한·저장 성공을 뜻하지 않는다. baseline_ready도 전체 고정 허가를 뜻하지 않는다. 나머지 평가 요구사항을 기존 validator/evaluator·권한·포트·동일 tx에서 검증한 뒤에만 고정한다.

## 통합 담당의 연결 지점

1. API/DTO의 draft 기준안 미지정 표현을 정한다. 기존 strict schema의 필수 baselineKey와 신규 nullable UUID를 leaf가 직접 바꾸지 않는다.
2. key를 같은 안건의 고정 대안 UUID로 대사한다. 기준안 미지정은 null로 넘긴다. 기존 baselineKey=missing 반례는 실제 후보 key가 없다는 상태를 사용자에게 안내하도록 mapper·응답 계약을 조정해야 한다. 형식·외부 범위·변조 오류는 정상 누락과 구분한다.
3. 초안 저장이 승인된 경로에서는 원래 입력·후보·과거 평가를 보존하고 readiness를 함께 반환한다. 저장 요청의 idempotency·audit·권한·rollback은 기존 경계를 유지한다.
4. 평가 고정 경로는 readiness.fixedEvaluation.status=blocked일 때 evaluateDecisionCase나 고정 저장으로 진행하지 않는다. reasonCode와 nextInput을 구조화해서 반환한다. blocked를 generic message만 있는 422로 축약하지 않는다.
5. baseline_ready에서 기존 모든 고정 요구사항을 계속 검사한다. explicit 기준안이 없는 초안을 최신/첫 후보로 대체하지 않는다. 과거 evaluation manifest·선택 사건의 불변성을 유지한다.
6. UI는 undetermined·BASELINE_MISSING과 다음 입력을 표시하고 초안 재방문·수정·뒤로가기·반복 고정 클릭을 확인한다.

반환 후보는 UUID 개정 ID다. 화면이 임시 candidate key를 사용한다면 같은 저장 개정과의 key/ID 대응을 통합 DTO에서 제공해야 한다. leaf에서 임의 UUID를 만들지 않는다.

## 남은 통합 시험

원래 EE-FLOW-02의 baselineKey=missing 합성 HTTP 요청을 다시 실행한다. 누락 상태와 nextInput이 응답에 있고 새 baseline/evaluation/선택 사건이 생기지 않는지, 이전 고정 hash가 같은지 확인한다. 초안 저장→재방문→명시 기준안 선택→고정, 누락 반복 클릭과 감사 실패 rollback, 외부 조직/서비스 참조 거부를 확인한다.

현재 독립 시험은 실제 순수 도메인 validator/evaluator만 소비했다. 보호 HTTP factory와 DB 저장·브라우저·실제 고객 경로의 완료는 UNRUN이다.
