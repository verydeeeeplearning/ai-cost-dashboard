# 저장과 상태 및 권한 설계

[전체 설계](../DESIGN_enterprise-decision-backend.md)의 저장 책임과 동시성 명세입니다. 기존 업무·안건·원장·평가·선택·투자·관측 엔터티를 유지합니다. 새 화면을 위해 같은 원천이나 평가를 별도 원장으로 복제하지 않습니다.

## 1 저장 책임

| 자료 | 저장 방식 | 불변성 |
| --- | --- | --- |
| 업무·대안·정책·원천 | 기존 identity와 revision 사용 | 채택한 revision은 고정, 변경은 새 개정 |
| 평가·manifest·결과 | 기존 평가 저장과 hash 사용 | 고정 평가 수정 금지 |
| 선택·투자 승인·예산 연결 | 기존 사건과 현재 참조 사용 | 새 결정은 대체 관계를 남김 |
| 업무 배정·검토 요청 | 신규 수명주기 기록 제안 | 기대 generation 검사, 변경 이력 보존 |
| 실행 계획·측정 계획 | 기존 관측과 연결한 typed 개정 제안 | 실제 실행 증거와 계획 변경 구분 |
| 계산 작업 | 내구성 있는 job 기록 제안 | 처리 상태는 변경 가능, 입력·성공 receipt는 고정 |
| 화면 집계 | 재생성 가능한 projection 제안 | 원본 아님. 기준 개정과 생성 버전 필요 |

신규 물리 테이블은 아래 논리 책임이 기존 schema에 없는지 확인한 뒤 정합니다. 이름은 제안이며 migration 번호·DDL은 아직 발행하지 않습니다. 모든 DB 패키지와 구현은 `src/infrastructure/db/`에 둡니다.

## 2 추가 저장 모델

### 2.1 DecisionWorkItem

필드는 id, organizationId, dataMode, caseId 또는 typed target, kind, assigneeUserId, ownerRole, dueAt, state, sourceSignalRefs, reviewRequestId, deferConditionRef, expectedGeneration, createdAt, updatedAt입니다. 개인 배정과 역할 기반 미배정을 구분합니다. kind는 review/approve/verify/execute/follow_up의 업무 목적을 나타냅니다.

상태는 open/in_progress/waiting/resolved/dismissed를 제안합니다. 상태 변경에는 현재 action 권한과 사유가 필요합니다. 동일 원인 사건의 작업은 자연키로 중복을 막되 이전에 종료한 작업의 재발은 정책에 따라 새 발생 회차를 만듭니다. dismissed는 원천 증거 삭제가 아닙니다.

조회 index 후보는 `(organizationId, dataMode, assigneeUserId, state, dueAt, id)`, `(organizationId, dataMode, caseId, state)`입니다. null 기한과 미배정 역할의 정렬을 명시합니다. 실제 index는 query plan과 자료량 측정 후 확정합니다.

### 2.2 DecisionReviewRequest

필드는 id, scope, caseRevisionId, evaluationRunId, proposedAlternativeRevisionId, reviewPolicyRevisionId, requestedBy, assignedTo/Role, dueAt, state, generation, replacesRequestId, timestamps입니다. 평가 ID만 저장하고 금액을 편집 가능한 별도 필드로 복사하지 않습니다. 검토 상태의 승인과 투자 한도 승인은 별도입니다.

검토 사건은 requestId, fromState, toState, actor, reason, conditionRefs, recordedAt, commandId를 갖습니다. 오래된 요청에 대한 수정은 generation 충돌로 처리합니다. 요청을 대체해도 과거 의견·선택 기록은 보존합니다.

### 2.3 ExecutionPlan과 관측 연결

계획 개정은 DecisionRecord, 대상 업무·대안, 담당, 단계, 계획 기간, 완료 증거 요구, 관측 정의·기간, 중단 조건을 참조합니다. actualExecutionEvidenceRef는 검증된 별도 자료입니다. 계획 완료 체크와 외부 적용 사실을 구분합니다.

실제 변경이 취소되거나 롤백되면 사건을 추가하고 적용 기간을 나눕니다. 과거 효과를 삭제하지 않고 어느 운영 구성이 어느 기간에 적용됐는지 추적합니다. 계획 자체의 보류와 평가 자료 부족을 하나의 상태로 합치지 않습니다.

### 2.4 AnalysisJob

필드는 id, scope, kind, requestedBy, inputRefs, inputHash, policyVersion, engineVersion, state, attempt, maxAttempts, availableAt, leaseOwner, leaseExpiresAt, resultRef, errorCode, createdAt, completedAt입니다. 요청자의 과거 role 문자열을 영구 권한으로 저장하지 않습니다.

멱등 키는 조직·mode·작업 종류·정규화 입력·엔진·정책을 포함합니다. worker는 짧은 트랜잭션으로 lease를 얻고 외부 I/O나 긴 계산은 트랜잭션 밖에서 수행합니다. 완료 저장 시 입력·현재 처리 권리·lease 소유와 상태를 다시 확인합니다. 같은 결과를 두 worker가 저장해도 하나의 receipt에 수렴해야 합니다.

입력 변경과 영향받는 job 예약은 같은 트랜잭션으로 저장합니다. 전송용 별도 브로커를 도입하면 outbox가 필요하지만, 초기에는 기존 DB의 job 예약 자체를 내구성 있는 작업 원장으로 사용할 수 있습니다. 이는 새로운 큐 제품 도입을 요구하지 않는 제안입니다.

### 2.5 ScreenProjection

집계 key는 scope, viewKind, targetId, sourceManifestHash, projectionVersion, comparisonScopeHash입니다. payload는 재생성 가능한 요약이며 고정 평가·원천을 참조합니다. 현재 사용자에게 반환하는 권한 projection과 원본 계산 집계는 분리합니다.

읽기 권한이 없는 값을 포함한 집계가 캐시에 남아 있더라도 응답에서 그대로 반환하지 않습니다. 현재 권한 검사를 생략할 수 있는 캐시 hit는 없습니다. 표시에 필요한 actor별 범위가 다르면 범위별 key와 재검증을 사용합니다.

## 3 상태 전이

기존 안건의 draft/reviewing/closed, 선택 사건의 select/defer/reject는 유지합니다. 아래는 새 검토 요청과 실행 계획의 상태 제안입니다.

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted: 고정 평가와 담당 확인
  submitted --> changes_requested: 수정 요청
  changes_requested --> submitted: 새 개정 제출
  submitted --> reviewed: 검토 완료
  submitted --> rejected: 기각
  draft --> withdrawn: 철회
  submitted --> withdrawn: 철회
  reviewed --> superseded: 새 요청으로 대체
  rejected --> [*]
  withdrawn --> [*]
  superseded --> [*]
```

`reviewed`는 검토 요청의 처리 완료입니다. 투자 승인이나 예산 집행의 성공 상태가 아닙니다. 선택 사건과 필요한 투자 승인이 별도로 존재해야 해당 상태를 화면에 표시합니다.

| 실행 상태 제안 | 진입 조건 | 다음 전이 |
| --- | --- | --- |
| planned | 고정 선택과 담당·범위 연결 | in_progress/cancelled |
| in_progress | 시작 근거 또는 권한 있는 시작 기록 | applied/failed/cancelled |
| applied | 대상 운영 변경의 검증된 증거 | observing/rolled_back |
| observing | 측정 가능한 적용 기간과 관측 정의 | completed/rolled_back |
| completed | 정한 관측·후속 처리 완료 | 새 검토로 연결. 과거 완료 기록 보존 |
| failed/cancelled/rolled_back | 사유와 대상·시각 기록 | 새 계획 또는 새 개정으로 재시도 |

실행 완료와 기대한 성과 달성은 별도입니다. 관측을 완료했지만 비용·품질 목표에 미달할 수 있습니다. 기대한 결과가 나오지 않았다고 실제 실행 사건을 없애지 않습니다.

## 4 트랜잭션과 명령 순서

1. 인증과 strict 입력 검증, 요청 범위·멱등 키를 확인합니다.
2. 기존 writeSnapshot과 멱등 처리 경로를 사용합니다.
3. 현재 actor·membership·action 권한과 필요한 자료 사용권을 검사합니다.
4. 기존 잠금 순서와 정렬된 대상 head 순서로 충돌 자원을 잠급니다.
5. expectedRevision/generation과 고정 평가·선택·승인 참조를 검증합니다.
6. 외부 호출 없이 도메인 불변식과 금액·한도·비교 기준을 검사합니다.
7. 새 사건/개정, head CAS, 작업 예약, 감사, 멱등 성공을 같은 트랜잭션에 저장합니다.
8. 성공 후 response를 반환하고 화면은 필요하면 같은 참조로 다시 조회합니다.

하위 유스케이스는 전달받은 트랜잭션을 사용하고 독립 트랜잭션을 중첩해 부분 성공을 만들지 않습니다. serialization failure와 deadlock은 전체 명령 단위로 제한적으로 재시도합니다. 외부 부작용을 포함한 작업은 동일 키의 재실행으로 중복 전송되지 않아야 하며 현재 범위에서는 실제 구매·지급·고객 시스템 write를 수행하지 않습니다.

## 5 동시성 반례

| 반례 | 기대 결과 |
| --- | --- |
| A가 미리본 뒤 B가 대안 수요 변경 | A의 고정 명령에서 개정/fingerprint 차이를 감지 |
| 같은 선택 버튼 두 번 클릭 | 같은 멱등 키는 같은 사건, 새 키도 현재 head 검사를 적용 |
| 두 담당자가 같은 잔여 예산에 배정 | 현재 승인·배정 잠금과 한도 검사로 초과 배정 거부 |
| 승인 직전 membership 제거 | 현재 DB 권한 검사와 잠금으로 이전 역할만 믿고 승인하지 않음 |
| job lease 만료 후 다른 worker 재처리 | 하나의 완료 receipt, 늦게 끝난 worker는 현재 lease 확인 |
| 공개 근거 철회 중 계산 | 새 채택/처리·반환을 현재 권리 정책으로 제한, 과거 문서 hash는 보존 |
| 청구 정정과 홈 조회 경합 | 일관된 이전 또는 새 개정 결과. 서로 다른 버전의 합계 혼합 금지 |

## 6 권한과 자료 경계

기존 [permissions.ts](../../../src/domain/platform/access/permissions.ts)의 action 권한을 재사용합니다. 현재 업무 역할 이름을 신규 로그인 권한으로 추가하지 않습니다. 원문과 파생값에 필요한 추가 자료 권한도 함께 검사합니다.

| 기능 | 기본 권한 연결 | 추가 조건 |
| --- | --- | --- |
| 홈·안건 기본 조회 | enterprise.read | 참조 자료의 현재 읽기 허용 범위 |
| 안건 변경·가정 개정 | enterprise.write | 조직·mode·부모 자원과 process 권리 |
| 대안 선택 | decision.record | 같은 고정 평가, 기대 선택 head |
| 투자 조합 변경 | portfolio.write | 고정 후보·공유 자원 접근 |
| 투자 승인 | portfolio.approve | 고정 평가·선택·정책·한도 |
| 예산 관련 승인 | budget.approve | 기존 예산·승인 연결 규칙 |
| 계약 상세 | commercial_contract.read/manage | 민감 계약 파생값의 접근 교집합 |
| 실적·측정 | measurement.read/manage, billing.read/manage | 자료군별 원천·조직·scope |
| 가치 주장·검토 | value.read/write/review | 합성·잠재 효과를 실제 확인으로 승격 금지 |

정확한 신규 검토 요청·업무 배정 권한은 기존 action 조합과 정책으로 contract_ready 단계에서 확정합니다. 플랫폼 관리자 역할에 조직 자료 접근을 암묵적으로 부여하지 않습니다.

제한된 단가를 숨기고 총액·수량을 모두 반환하거나, 제한된 대안 금액을 숨기고 정확한 차액·순위를 반환하면 원문을 유추할 수 있습니다. 그래프·툴팁·요약·CSV·오류·count에도 현재 접근 교집합을 적용합니다. 삭제된 항목을 제외한 합계는 허용 범위 부분합으로 표시합니다.

## 7 캐시와 최신성

공개 비개인 기준정보와 조직별 경제성 결과를 같은 공용 캐시 key로 저장하지 않습니다. 최소 구분은 organizationId, dataMode, target, fixed input/manifest, policy/engine version, 현재 반환 범위입니다. 원천 개정 변경은 새 key 또는 명시적 무효화를 유발합니다.

페이지 조회는 원천 수집을 기다리지 않습니다. 오래된 결과를 보여줄 때 `dataThrough`, 기준 개정과 영향받는 지표를 표시합니다. 권한·사용권이 없어진 결과는 오래된 자료 표시를 붙여서 계속 노출하지 않습니다. 공개 가격 갱신과 과거 검토 재현은 별도 경로입니다.

큰 계산은 작업 상태와 마지막 완료 결과를 분리합니다. 과거 결과를 최신 미리보기로 오인하지 않도록 evaluationId와 생성 시점을 함께 반환합니다. 계산 대기 중 승인 버튼은 실제 승인 대상과 필요한 freshness 정책을 확인합니다.

## 8 감사와 관측 가능성

감사에는 actor, scope, commandId, target, 이전/새 revision, action, 결과, requestId를 기록합니다. 로그에는 비밀·DB 주소·원문 prompt·고객 파일 본문을 기록하지 않습니다. 운영 지표는 자료 지연, 수집 실패 종류, mapping 미배부, 계산 실패·시간, job 대기·재시도, projection 지연, 권한 거부, 중복 방지 결과를 포함합니다.

알림은 기존 제품 안의 작업·상태를 기본으로 합니다. 이메일·Slack 전송이나 외부 티켓 생성은 이번 문서만으로 활성화하지 않습니다. 실제 고객 메시징을 연결할 때 수신 대상·내용·권한을 별도로 정의합니다.

## 9 보존과 복원

원천·개정·평가·선택·승인·실행 증거는 기존 보존 정책을 따릅니다. 이번 설계가 기존 raw 증거·스냅숏·사용자 output을 삭제할 권한을 만들지 않습니다. 재생성 가능한 캐시와 업무 증거의 보존 기간을 구분합니다.

백업·복원은 새 저장 책임과 참조를 strict schema에 포함하고 조직·mode·FK·hash·head 일관성을 검증합니다. 복원 직후 실행 중이던 job은 lease 상태를 대사해 재실행 가능 여부를 판단합니다. 이미 성공한 명령·작업의 receipt를 복원해 중복 사건을 만들지 않습니다.

UI 문제로 기능을 되돌릴 때 기존 화면·reader를 유지하는 점진적 전환을 사용합니다. 새 테이블을 즉시 삭제하는 rollback은 기본으로 두지 않습니다. 운영 DB 적용·main push·배포는 기존 명시 승인 규칙을 유지합니다.
