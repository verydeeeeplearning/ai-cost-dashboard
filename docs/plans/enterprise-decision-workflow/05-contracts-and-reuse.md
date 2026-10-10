# 계약·파일·화면 연결 계획

[전체 구현계획](../PLAN_enterprise-decision-workflow-implementation.md)의 API·저장·화면 구현 계약입니다. 상세 의미는 [API 설계](../../design/enterprise-decision-backend/04-api-contracts.md)와 [저장 설계](../../design/enterprise-decision-backend/05-state-storage-and-security.md)를 따릅니다. 아래 신규 이름은 구현 제안이며 현재 API·테이블이 존재한다는 뜻이 아닙니다.

## 1 계층별 수정 책임

| 계층 | 기존 출발점 | 구현 책임 | 금지할 결합 |
| --- | --- | --- | --- |
| domain | `src/domain/enterprise/`, `src/domain/tca/` | 계산·상태 전이·비교 조건·보존식·권한에 필요한 의미 | DB/HTTP/React/외부 패키지 import |
| application | `src/application/enterprise/use-cases/`, `ports/`, `dtos/` | 인증된 문맥의 query/command·고정 입력·포트 조합 | infrastructure 직접 import, 같은 서버 API의 HTTP 연쇄 호출 |
| infrastructure | `src/infrastructure/db/`, `http/routes/`, `enterprise/` | SQL·외부 수집·합성 어댑터·라우트 입력 검증 | DB 패키지를 db 밖에서 import |
| 구성 루트 | `src/infrastructure/config/server-container.ts` | 실제/합성 포트와 서버 경계 구성 | 고객 연결 보류 flag 자동 해제 |
| presentation/app | `src/presentation/enterprise/`, `src/app/enterprise/` | 조회·행동·그래프·문맥·접근성 | 경제적 총액/우위/승인 한도를 화면에서 재계산 |

Next 코드 수정 전에 현재 설치 버전의 `node_modules/next/dist/docs/` 관련 가이드를 읽습니다. 라우팅·서버/클라이언트 경계는 현재 구현을 확인하며 과거 버전의 관례로 대체하지 않습니다. `server-only`와 기존 계층 검사를 유지합니다.

## 2 공통 view 계약을 고정할 때 확인할 필드

| 필드 | DWI-02의 확정 내용 | 검증 |
| --- | --- | --- |
| format/version | `ai-cost-dashboard/decision-view`, 정수1 제안. graph별 version 별도 | 알 수 없는 version 거부 또는 명시적 비호환 |
| context | organizationId, dataMode, service/case/evaluation 참조 | URL scope·현재 인증과 일치 |
| comparisonScope | 반개구간 기간, IANA 시간대, 통화, 비용 기준, 결과 단위, cohort, 품질 조건 개정 | 단위/기간 불일치에서 비교 제한 |
| basis | draft/live/frozen, 원천 revision, manifest/engine/policy | frozen 표시를 현재 head로 바꾸지 않음 |
| freshness | generatedAt와 원천 dataThrough/collectedAt, 지연 원인 | 조회 시각과 자료 기준일 구분 |
| availability | ready/partial/unavailable/restricted | stale과 독립적으로 표현 |
| syntheticDependency | 직접/간접 합성 입력 포함 여부 | public×synthetic도 true |
| summary/charts | 정밀 raw value·unit·state·범위·source 참조 | table/detail/export와 값 일치 |
| evidenceNeeds | 부족한 정보, 결론 영향, 담당 역할, 확인 방법 | 일일 수동 입력을 기본 해결책으로 제시하지 않음 |
| actions | 현재 허용 행동과 조건·이동 대상 | mutation에서 최종 재인가 |
| notices/requestId | 제한·충돌·새 자료·운영 추적 | 비밀 값·원천 전문 노출 없음 |

금액·수량은 Decimal 문자열입니다. `null`은 미확인 사유와 함께 보존합니다. 차트 좌표용 Number 변환이 필요해도 tooltip·표·CSV의 원값은 정밀 문자열에서 표시합니다. `cash`와 TCA의 `nominal_cash`처럼 이름이 다른 기준은 명시적 mapper를 만들고 같은 enum이라고 가정하지 않습니다.

## 3 기존 API를 유지하는 부분

기본 경로는 `/api/organizations/{organizationId}/enterprise`입니다. 다음 세 명령과 고정 결과 조회는 [현재 라우트](../../../src/infrastructure/http/routes/enterprise-decisions-api.ts)의 계약을 재사용합니다. 미리보기 경로는 `/previews`가 아닙니다.

| Method·경로 | 현재 body/query 핵심 | 책임 작업 |
| --- | --- | --- |
| POST `/decision-cases/{caseId}/evaluations/preview` | `dataMode`, `expectedCaseRevisionId` | DWI-16·27 |
| POST `/decision-cases/{caseId}/evaluations` | 위 필드 +64자리 hex `previewFingerprint` | DWI-27 |
| GET `/decision-cases/{caseId}/evaluations/{evaluationRunId}` | `dataMode`와 현재 범위·접근 검사 | DWI-22·27 |
| POST `/decision-cases/{caseId}/decisions` | `dataMode`, `expectedCaseRevisionId`, `evaluationRunId`, `expectedCurrentDecisionRecordId`, `selectionType`, `selectedAlternativeRevisionId`, `reason`, `conditions` | DWI-29 |

현재 선택 유형은 select/defer/reject입니다. reason은1~2000자, conditions 각 항목은1~1000자·최대1000개이며 변경이 필요하면 기존 클라이언트와 함께 호환 계획을 세웁니다. 기존 strict body와 멱등 wrapper를 보존하고 새 view를 위해 기존 명령의 body를 임의로 바꾸지 않습니다.

## 4 신규 조회 API 도입 순서

### 합성 원천 갱신 API의 현재 연결

DWI-10에서 `/fact-feeds`의 GET 상태 조회, `/fact-feeds/sync-runs`의 POST 실행 요청, `/fact-feeds/sync-runs/{runId}`의 GET 실행 조회, `/fact-feeds/sync-runs/{runId}/resume`의 POST 재개를 연결했습니다. 현재는 demo만 허용하고 새 writer의 기본값은 비활성입니다. 생성 요청은 UUID 명령 키·through·retryFailed를 저장하며 수집은 짧은 transaction으로 확정한 실행 ID 밖에서 수행합니다. [현재 HTTP·저장 계약과 미완료 범위](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-10-http.md)를 따릅니다. 다음 표의 화면 view 구현을 완료했다는 의미는 아닙니다.

### 화면 view 도입 순서

| API | query 계약에서 고정할 것 | 응답·참조 | 책임 |
| --- | --- | --- | --- |
| GET `/views/decision-cases/{caseId}` | dataMode, evaluationId 또는 head | D02 공통 문맥·G01~G05·확인 목록·actions | DWI-22 |
| GET `/views/decision-cases/{caseId}/graphs/{graphId}/details` | dataMode, evaluationId, 허용된 series/point key | 같은 고정 평가의 근거·계산 내역 | DWI-22 |
| GET `/analysis-jobs/{jobId}` | dataMode | 상태·안전한 오류·완료 receipt | DWI-21 |
| GET `/views/decision-home` | dataMode, 기간, 업무 범위, 담당, 유형, limit/cursor | G01·우선 안건·자료 상태 | DWI-26 |
| GET `/views/decision-cases/{caseId}/review` | dataMode, evaluationId, 선택적 reviewRequestId | G06·고정 선택·검토/승인/예산 상태 | DWI-31 |
| GET `/views/decision-cases/{caseId}/follow-up` | dataMode, decisionRecordId, 관측 기간 | 실행·관측·G07·후속 조건 | DWI-35 |
| GET `/views/portfolios/{portfolioId}` | dataMode, evaluationId 또는 revision | G08/G09·선택 조합·공유 근거 | DWI-36 |
| GET `/views/commercial-plans/{planId}` | dataMode, 고정 revision | G10·조건·원가·매출 범위 | DWI-37 |

view의 `evaluationId`는 기존 명령의 `evaluationRunId`와 같은 고정 평가를 가리키는 표현입니다. DWI-02에서 DTO alias/mapper를 명시하고 서로 다른 식별자를 생성하지 않습니다. query 이름을 통일하려면 설계·클라이언트·HTTP 시험을 동시에 갱신합니다.

목록 기본20·최대99는 현재 라우트 패턴과 같은 시작 제안입니다. cursor에 조직·mode·필터 hash·정렬 정책·읽기 기준·마지막 key를 묶습니다. snapshot 경계가 바뀌면 명시적으로 새 cursor를 요구합니다. 모든 원천 행을 첫 응답에 보내지 않고 상세를 지연 조회합니다.

GET은 조회·현재 접근 검사만 수행합니다. 자료 수집·신호 생성·확정·정정·lease 획득을 실행하지 않습니다. 단순 접근 로그는 허용하되 업무 상태 변경과 구분합니다. query 내 중복 key·미등록 필드·기간/배열 초과·임의 source URL·SQL·수식은 거부합니다.

## 5 신규 명령의 입력·권한·원자성

아래 body는 필드 책임의 제안입니다. 정확한 필드명·길이·오류 코드는 각 책임 작업의 contract_ready에서 기존 command wrapper와 함께 고정합니다. 모든 명령은 조직·mode·현재 actor·멱등 key·기대 revision 검사를 포함합니다.

| API | 업무 입력 | 권한의 출발점 | 같은 transaction에 둘 것 | 책임 |
| --- | --- | --- | --- | --- |
| POST `/decision-cases/{caseId}/analysis-jobs` | case revision, 분석 종류, 검증된 scenario 정책 | `enterprise.write`+입력 근거 접근 | job·manifest 참조·audit·receipt | DWI-21 |
| POST `/work-items/{id}/assignments` | 담당 개인/역할, expected revision, 이유 | `enterprise.write`+배정 대상 범위 | 새 배정·workitem revision·audit·receipt | DWI-25 |
| POST `/work-items/{id}/deferrals` | until 또는 재개 조건, 이유, expected revision | `enterprise.write`+작업 범위 | 보류·재개 조건·audit·receipt | DWI-25 |
| POST `/review-requests` | frozen evaluation, 담당, 이유 | `enterprise.write`+평가 읽기 | 요청·workitem·audit·receipt | DWI-28 |
| POST `/review-requests/{id}/transitions` | 기대 revision, 전이, 이유 | 현재 조직 권한과 지정 검토 책임의 조합; DWI-03/28 확정 | 상태 사건·필요 작업·audit·receipt | DWI-28 |
| POST `/execution-plans` | decision record, 대상/일정, 담당, 확인 기준 | `enterprise.write`+결정/대상 접근 | 계획 revision·audit·receipt | DWI-32 |
| POST `/execution-plans/{id}/observations` | source 사건, 적용 시각/범위, 결과·정정 참조 | `measurement.manage` 등 기존 관측 계약 대조 | 불변 관측·실행 상태·audit·receipt | DWI-32 |

이 표는 새로운 권한 enum을 미리 추가하라는 의미가 아닙니다. 역할별 책임으로 기존 action을 우회하지 않도록 최종 행렬을 시험합니다. 특히 `platform_admin`에는 조직 권한이 없습니다. 투자 승인은 기존 `portfolio.approve`, 프로젝트 예산 승인은 `budget.approve`, 선택은 `decision.record`의 각각의 계약을 유지합니다. DWI-30에서 기존 use-case의 복합 조건을 그대로 적용합니다.

validation/forbidden/not found/conflict/현재 근거 접근 불가/계산 불가/일시 실패를 구분합니다. 존재 정보가 유출되지 않도록 기존 HTTP 오류 정책을 따릅니다. 실제 status와 error code는 계약 시험으로 고정하며 모든 오류를200+문자열로 감싸지 않습니다. 재시도 가능한 오류에는 retry 여부와 requestId만 반환하고 stack·secret·원문은 숨깁니다.

## 6 저장 모델의 추가 여부를 결정하는 표

| 논리 책임 | 최소 필드/제약 | 우선 재사용·조회 대상 | 새 저장이 필요할 조건 |
| --- | --- | --- | --- |
| Fact ingestion receipt | org/mode/source/natural key/source revision/hash, 상태, watermark | evidence·observation revision과 기존 멱등 | batch 단위 cursor/receipt가 기존 저장에 없는 경우 |
| Feed sync run | org/demo/actor/command key·through·생성기/정책·상태·lease/세대·시도·receipt 참조 | 기존 batch 수집과 UoW·audit | 외부 수집 중 transaction을 유지하지 않고 명령 재전송·중단 후 재개를 보장하기 위해 0060에 추가. 실제 고객 연결과 별도 |
| DecisionWorkItem | scope, case/signal 참조, 상태, 담당, 기한, reason, generation | review condition·후속 신호·배정 정보 | 개인 배정·보류/재개·동시 수정 책임이 독립적으로 필요한 경우 |
| DecisionReviewRequest | fixed evaluation, requester/assignee, status, expected revision, supersedes | decision record·현재 검토 저장 | 의견·수정 요청 수명주기를 기존 결정과 구분해야 하는 경우 |
| ExecutionPlan/revisions | 결정·대안·대상·예정일·기준·head | 현재 운영/관측·고정 decision | 적용 계획과 실제 적용 관측의 고정 관계가 없는 경우 |
| Execution observation | source event·시각·범위·상태·이전 정정·lineage | observation/measurement dataset | 기존 관측 envelope로 표현할 수 없는 최소 차이만 추가 |
| AnalysisJob | fixed input refs, state, actor, key, attempts, lease owner/until/generation, result receipt | 기존 DB와 scheduler | durable 작업 상태가 필요한 고비용 분석 |
| ScreenProjection | scope, view kind, evaluation refs, filter hash, policy version, freshness/generation | query composition | 성능 측정상 반복 계산 비용이 큰 경우. 재구축 가능해야 함 |

PK만으로 조직 경계를 검증하지 않습니다. 참조 row의 조직·mode 일치를 보장하는 FK/복합 제약 또는 transaction 검사를 둡니다. 자연키는 같은 조직·mode의 논리 사건을1회로 만들고 명시적 정정 revision은 허용합니다. 현재 head 갱신은 CAS로 수행합니다.

초기 인덱스 후보는 workitem `(organization, mode, status, assignee, due_at, id)`, job `(state, lease_until, id)`, source `(organization, mode, source, record_key, revision)`입니다. 실제 schema·nullable 처리·query plan을 확인한 뒤 선택하며 모든 후보를 무조건 추가하지 않습니다. 인덱스 비용과 쓰기 경합은 DWI-45에서 측정합니다.

외부 fetch·대규모 계산은 DB transaction 밖에서 실행합니다. 짧은 transaction에서 입력 고정 또는 결과 발행·head CAS·audit·receipt를 처리합니다. 오래된 lease 소유자는 결과를 발행할 수 없습니다. 재시도 요청도 현재 권한을 다시 확인합니다.

## 7 최소 연동의 구현 프로필

| 프로필 | 자동으로 받을 고객 사실 | 공개 자료로 보완 | 없을 때 제한 |
| --- | --- | --- | --- |
| A 기본 비용 검토 | 기존 gateway/FinOps 집계의 업무 key·기간·usage·청구·통화 | 공개 가격·FX, 추정 운영비 | 결과 단위가 없으면 token/처리 단위 비용만 비교 |
| B 품질·운영 확장 | A에 결과/성공/지연/검수·재작업/시간 집계 추가 | 임금·운영 가정 범위 | 업무 품질이 없으면 품질 통과/무조건 추천 불가 |
| C 계약·투자 확장 | 필요한 계약 조건·약정·예산·공유 자원 facts | 가격·전력·자본 가정 | 계약 미확인 시 갱신 기한·해지 현금·승인 가능성 단정 불가 |
| D 실행·성과 확장 | 실제 변경 사건·적용 범위·관측 집계 | 비교 가정·FX | 실행 증거 없으면 승인 이후 성과 달성 주장 불가 |
| E 상품 사업 확장 | 상품 단위·가격 정책·거래·환불 | 공급 원가·지원 가정 | 매출이 없으면 계획 단위 경제성까지만 제공 |

프로필은 별도 시스템 수를 뜻하지 않습니다. 고객의 한 집계원에 여러 프로필의 사실이 있으면 한 연결을 재사용합니다. 현재는 합성 어댑터가 이 계약을 구현합니다. 실제 연동을 다시 시작할 때에는 권한 설정·최초 매핑·백필·정정·모니터링·운영 지원을 포함한 전체 유지비를 비교합니다. 고객에게 새 DW/ETL을 요구해 당사 커넥터 수만 줄이는 방안은 채택하지 않습니다.

원천별 주기·품질 임계값·보유 기간은 계약에 포함하되 지금 임의의 운영 정책을 확정하지 않습니다. 고객 계약 금액·실제 품질·실행·지급·실현 성과는 공개 자료로 대체 추정해 확정할 수 없습니다. 한 번의 업무 매핑·목표/제약 설정은 허용하지만 반복 실적 입력은 기본 운영 흐름에서 제거합니다.

## 8 Main 재사용과 제거 gate

| 자산 | 현재/목표 | 작업 |
| --- | --- | --- |
| `AppShell`·Main 토큰 | 이미 Enterprise 재사용 완료; 새 화면도 그대로 사용 | DWI-23·26·38 |
| `PlatformTabs` | 기존8개 소비자+portfolio 전환 완료; panel ID·키보드 유지 | DWI-38·41 |
| `PageHeader`·`SideDrawer` | 질문/기한/상태·근거 상세를 기존 패턴으로 조합 | DWI-23·26·31·35 |
| Main 차트·view-model | period/sensitivity/crossover/scatter의 축·범례·상태 표현 재사용 | DWI-18~23·36·37 |
| 비용 표시 | 정밀 Decimal 의미를 지키는 기존 Enterprise formatter 재사용 | DWI-02·19·39 |
| 확인 dialog | 위험·확정 행동에는 Main ConfirmDialog; 편집 폼은 기존 dialog 책임 유지 | DWI-31·41 |
| NavRail | Main 구현 참고, Enterprise 네 화면의 문맥에 맞는 메뉴 유지 | DWI-38 |
| Main 계산/과거 reader | 기존 engine·입력·고정 결과 재현을 그대로 보존 | DWI-16·40·46 |
| 중복 화면 조립·CSS | 대체 view·정상/예외 상태·URL·출력·권한 시험 후 후보별 제거 | DWI-40 |

삭제 후보 기록에는 경로, 역할, 모든 소비자, 대체 위치, 남는 저장 형식, 검증 실행 ID, 복원 commit을 넣습니다. 원본 데이터·DB migration·배포 스냅숏·시험 로그·보존 자료는 코드 중복 정리 대상으로 넣지 않습니다. 새 기능과 대규모 파일 정리를 같은 commit에 섞지 않습니다.

## 9 기존 화면 책임을 잃지 않는 연결

| 기존 화면 | 새 기본 위치 | 반드시 남길 기능 | 책임 |
| --- | --- | --- | --- |
| S01 전사 현황 | D01 | 업무 범위·우선 안건·투자/후속 문맥 | DWI-26 |
| S02 업무 상세 | D01→D02 업무 문맥 | 지속 업무·결과 정의·프로젝트 연결 | DWI-05·23·26 |
| S03 대안 | D02 | 기준안·대안 revision·비교·보류·조건 | DWI-16·23·29 |
| S04 비용·결과 | D02 비용 상세 | TCA 범위·원가·분모·기술/공급 상세 | DWI-12~23 |
| S05 업무 운영 | D02 운영 상세 | 사람/AI 단계·공수·수요·재투입 | DWI-14~16·23 |
| S06 공유 자원 | D02/X01 상세 | 원천 비용·배부·미배부·용량·다른 업무 영향 | DWI-09·36 |
| S07 계약·현금 | D02→D03 상세 | 약정·소비·선납·해지·전환·자본 일정 | DWI-31 |
| S08 투자 조합 | X01 | 의존·상호 배제·공유 기반·저장 조합 비교 | DWI-36 |
| S09 고정 검토·승인 | D03 | 고정·선택·투자 승인·예산·취소/대체 | DWI-27~31 |
| S10 실적·후속 | D04 | 관측 확정/정정·비교·가치·재검토 | DWI-32~35 |
| S11 상품 제공 | X02 | 상품 조건·원가·수요·가격·환불·매출 | DWI-37 |

## 10 그래프 구현·검증 연결

| 그래프 | 계산/조립 | 화면 연결 | 추가 확인할 의미 |
| --- | --- | --- | --- |
| G01 비용 추이 | DWI-17·18 | DWI-23·26 | 관측/전망/부분 기간·자료 종료 시점 |
| G02 변화 워터폴 | DWI-18 | DWI-23 | 고정 분해 순서·음수·잔차·인과 주장 제한 |
| G03 대안 비용 범위 | DWI-16·19 | DWI-23 | 전체/부분합·범위 의미·비교 조건 |
| G04 품질/처리 조건 | DWI-19 | DWI-23 | 표본·모집단·미확인·공개 벤치와 구분 |
| G05 민감도 | DWI-20·21 | DWI-23·36·37 | 계단·복수 교차·계산 한도·유효 구간 |
| G06 현금 일정 | DWI-31 | DWI-31 | 현금/기간 원가/의무·승인 한도 차이 |
| G07 계획/실적 | DWI-33·34 | DWI-35 | 실제 적용·cohort·조정 기준·비인과 차이 |
| G08 예산·조합 | DWI-30·36 | DWI-36 | 전체 TCA·승인액·배정액 구분 |
| G09 공유 용량 | DWI-09·36 | DWI-36 | 원천1회·미배부·동시 용량 제약 |
| G10 상품 경제성 | DWI-37 | DWI-37 | 가정 매출/관측 매출·지원/환불·단위 |

모든 그래프는 DWI-39의 현재 접근과 DWI-41의 접근성 검증을 통과해야 합니다. 화면 예쁘게 그리기, 산술 정확성, 실제 HTTP/DB 연결, 사용자 판단 가능성은 각각 확인합니다.
