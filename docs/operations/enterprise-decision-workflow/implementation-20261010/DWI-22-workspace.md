# DWI-22 D02 고정 안건 조회와 그래프 상세

상태는 `in_progress`입니다. D02의 고정 평가·안건 개정·G03/G04·표·근거 상세를 조회하는 첫 API를 연결했습니다. G01·G02·G05와 분석 작업 조회는 아직 제공하지 않습니다. DWI-22 전체 완료 증거가 아닙니다.

## API 계약

| 경로 | query | 응답 |
| --- | --- | --- |
| `GET /api/organizations/:organizationId/enterprise/views/decision-cases/:caseId` | `dataMode`, `evaluationRunId` 필수 | `ai-cost-dashboard/decision-view`, version 1, `workspace` |
| `GET .../views/decision-cases/:caseId/graphs/:graphId/details` | 위 두 필드와 `pointId` 필수 | 같은 고정 평가의 `ai-cost-dashboard/decision-graph-detail`, version 1 |

이번 query 이름은 기존 명령과 같은 `evaluationRunId`로 통일합니다. 별도 평가 ID를 생성하지 않습니다. 요청 금액·임의 source URL·수식은 받지 않으며 query 중복·미등록 필드·잘못된 UUID를 거부합니다. UUID는 정규화합니다. 고정 평가가 없는 첫 진입은 기존 안건 조회 경로를 사용해야 합니다. GET은 평가 생성이나 원천 수집을 수행하지 않습니다.

상세의 `pointId`는 고정 대안 개정 ID입니다. G03·G04에서 해당 평가에 있는 point만 조회합니다. 다른 안건·평가의 point, 없는 graph, 미구현 graph 상세는 404입니다. workspace·상세 응답은 `private, no-store`입니다.

## 고정 문맥과 현재 상태

`EnterpriseDecisions.readWorkflowEvaluation`로 고정 평가와 현재 원천 권한을 검사하고, `EnterpriseDecisions.read`에 고정 `revisionId`를 전달해 당시 이름·질문·대안·기준안을 읽습니다. 이후 current 안건·서비스 head와 현재 DB 역할을 조회합니다. 응답 직전에 기존 고정 평가 reader를 다시 호출하여 현재 원천 접근과 fingerprint를 확인합니다.

- `context`·`basis`·`comparisonScope`는 평가·안건·모드·조직·기간·통화·인식 기준·입력 manifest·정책·엔진·hash를 보존합니다.
- `decisionCase.revision`과 `alternatives`는 고정 개정입니다. `decisionCase.decisionCase`와 `freshness.currentCaseRevisionId`는 현재 identity입니다. head 변경이 있어도 과거 이름·비용·원천을 최신 값으로 교체하지 않습니다.
- `table`, G03/G04 points와 상세 point는 기존 그래프 mapper의 같은 정밀 값을 사용합니다. 부분합·비교 제한·미확인 품질·추정 범위 없음·합성 의존을 그대로 남깁니다. 클라이언트가 전체 TCA 순위나 비용을 재계산할 필요가 없습니다.
- G01·G02·G05는 `status:not_available`와 `GRAPH_NOT_IMPLEMENTED`입니다. 정상 빈 그래프나 0으로 제공하지 않습니다. 정량 G04도 남아 있어 workspace `availability`는 항상 `partial`입니다. 이 상태는 평가의 비용 완전성과 구분합니다.
- 자료의 최신 수집 종료 시각은 이 경로에 연결하지 않았습니다. `dataThrough:null`, `sourceStatus:not_checked`, `SOURCE_FRESHNESS_NOT_CONNECTED`로 표시합니다. 평가 생성 시각이나 현재 조회 시각을 자료 기준일로 바꾸지 않습니다.
- `evidenceNeeds`는 대안별 누락 비용 필드·비교 차이·필수 제약 미확인·정량 품질/시나리오 범위 미고정을 제공합니다.

## 행동 권한

GET에서 `requireReadAccess`에 `enterprise.write` action을 전달하여 현재 역할의 쓰기 권한을 확인합니다. 쓰기 트랜잭션이나 행 잠금을 만들지 않습니다. 고정 자료를 읽을 수 있는 `budget_approver`도 자동 평가 권한이 없으면 action은 비활성입니다.

자동 평가 action은 현재 역할·writer capability·demo 모드·보관 여부·안건/서비스 head·현행 운영 기준안과 단일 서비스 범위를 확인합니다. `requiresMutationRecheck:true`는 제출 시 원천 처리 권리·입력 완전성·current head·기본 시나리오·저장 무결성을 다시 확인한다는 뜻입니다. action metadata는 승인이나 성공 평가를 보장하지 않습니다. 상세 조회도 매 요청 현재 접근을 다시 검사합니다.

현재 역할 조회 이후 청구 읽기 권한이 사라지면 마지막 고정 원천 재검사가 workspace와 상세의 파생 금액을 차단합니다. 현재 읽기 권한 거부를 이전 결과·캐시·0원으로 대체하지 않습니다.

## 검증 범위

전용 실제 SQL·HTTP 시험은 합성 feed→60% 배부→자동 고정 평가를 저장한 뒤 workspace와 상세를 읽습니다. 60원 부분합은 합성 fixture 값이며 고객 실제 비용이 아닙니다. 최종 `dwi22-workspace-green-5`에서 신규 7개 시험이 모두 통과했습니다. 확인한 내용은 다음과 같습니다.

- workspace·표·G03/G04·상세의 정밀 금액·평가·manifest 일치와 GET 쓰기 호출 0, DB 업무·감사 행 보존.
- 미구현 graph, 임의·다른 평가 point, 다른 조직·mode·안건, 중복/미등록 query 거부.
- 안건 개정과 120원 청구 정정·새 평가 뒤에도 과거 이름·대안·60원·hash 보존, 현재 head 변경 표시.
- 회원 권한 철회와 조회 도중 철회, action 조회 뒤 청구 읽기 역할 회수 시 금액 차단.
- 현재 DB의 쓰기 없는 역할에 대한 자동 평가 action 비활성.

RED는 기존 안건 GET이 고정 workspace query를 거부하는 상태에서 확인했습니다. 첫 GREEN의 병렬 lane 미생성 모듈, 후속 권한 회수 fixture의 PGlite 교착과 병렬 입력 snapshot parse 오류도 로그에 보존합니다. 교착 fixture는 기존 방식처럼 snapshot을 마친 뒤 별도 SQL로 권한을 회수하도록 수정했습니다. 최종 결과와 파일 hash는 `DWI-22-workspace/result.json` 및 `native/dwi22-workspace-*`를 따릅니다.

브라우저 연결용 `test/support/decision-workspace-browser-fixture.ts`는 Vitest runtime에 의존하지 않습니다. 같은 격리 SQL·HTTP 경로로 상담 지원 안건과 두 대안을 만들고 합성 100,000건 요청·11,000,000원 청구·100% 배부를 고정합니다. 실제 고정 부분합과 합성 의존을 assert하며 root의 별도 로컬 브라우저 서버에 handler와 bootstrap을 제공합니다. 이 표본은 60원 HTTP oracle과 구분하며 실제 고객 자료나 공식 가격이 아닙니다. 브라우저 실행과 UI 판정은 root의 별도 증거를 따릅니다.

실제 PostgreSQL 동시 경쟁·Next 브라우저·전체 품질 gate·G01/G02/G05·분석 작업 조회·보고/승인·원천 최신 수집 상태는 이번 완료 증거가 아닙니다. 기존 엔진·스키마·그래프 mapper·자동 평가 명령은 수정하지 않았습니다. 실제 고객 연결·운영 DB·배포·push도 실행하지 않았습니다.
