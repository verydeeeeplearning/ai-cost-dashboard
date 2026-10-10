# 01 상세 작업 명세

[전체 구현계획](../PLAN_enterprise-decision-workflow-implementation.md)의 실행 카드입니다. 모든 작업은 작성 시점에 planned입니다. 기존 기능의 재사용 여부와 실제 검증은 착수 후 증거로 갱신합니다.

기존 파일은 현재 통합 worktree에서 존재를 확인한 출발점입니다. 제안 파일은 미생성 경로이며, 기존 책임과 겹치면 새 파일을 만들지 않고 통합합니다. 본문의 RED/GREEN은 앞으로 수행할 절차입니다.

작업별 시험은 [검증·운영 계약](06-verification-and-rollout.md)의 Q0~Q5와 [연결표](acceptance-map.csv)를 함께 적용합니다. 파일 참조는 저장소 루트 기준입니다.

## DWI-01 현재 기준선과 호환 책임 고정

- [x] 완료 — 상태: `verified_local`. 단계: M0 기준선·계약. 책임: 기술 책임자.
- 착수 선행: 없음. 2026-10-10 사용자의 후속 구현 지시로 착수했습니다.
- 연결: 기존 E01-1, E01-3, E08-1 / 요구 R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [docs/operations/enterprise-ai-economics/main-reuse-20261010/README.md](../../../docs/operations/enterprise-ai-economics/main-reuse-20261010/README.md)
- 기존: [docs/operations/enterprise-ai-economics/resume-20261010/README.md](../../../docs/operations/enterprise-ai-economics/resume-20261010/README.md)
- 기존: [src/app/route-shell-client.tsx](../../../src/app/route-shell-client.tsx)

**작업·계약 영향**

현재 HEAD·dirty 경로·Main SHA와 기존 55/180 원장 해시를 기록합니다. Main 재사용 297개 회귀와 harness 확인, 전체 coverage 실패, P06 미완료를 분리합니다. 보존할 reader·URL·출력·시연 서버와 새로운 작업의 소유 파일을 목록화합니다.

**RED: 먼저 실패를 확인할 조건**

제품 RED 대상이 아닙니다. 증거 파일 누락, 원장 해시 변경, 다른 worktree를 기준으로 한 기록을 문서 검사에서 실패시킵니다. 과거 PASS를 현재 HEAD PASS로 옮기지 않습니다.

**GREEN과 REFACTOR**

기존 소스·시험을 재사용/확장/대체 후보/보존으로 분류합니다. 새로운 작업 상태는 모두 planned로 시작하고 착수 때 이미 충족한 부분을 코드와 증거로 대조합니다.

**완료 기준과 증거**

baseline.json에 SHA·원장 해시·실행 위치·시험별 적용 범위가 있고, 사용자 서버와 저장 자료를 수정하지 않았다는 작업 기록이 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-01/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 기준선·기존 원장과 호환 파일 hash·시연 서버·저장 예약을 확인했습니다. [실행 기록](../../operations/enterprise-decision-workflow/implementation-20261010/README.md)을 따릅니다. 제품 시험은 이 작업의 완료 범위가 아닙니다.

## DWI-02 비교 문맥과 화면 응답 계약

- [x] 완료 — 상태: `verified_local`. 단계: M0 기준선·계약. 책임: 애플리케이션 담당.
- 착수 선행: DWI-01
- 연결: 기존 E01-2, E03-1, E07-1 / 요구 R07, R09, R10 / 주 수용 기준 DBE-01, DBE-02.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/context.ts](../../../src/domain/enterprise/context.ts)
- 기존: [src/application/enterprise/dtos/screen-context.ts](../../../src/application/enterprise/dtos/screen-context.ts)
- 기존: [src/domain/enterprise/decision-case.ts](../../../src/domain/enterprise/decision-case.ts)
- 제안: `src/application/enterprise/dtos/decision-views.ts`
- 제안: `test/unit/application/enterprise/decision-view-contracts.test.ts`

**작업·계약 영향**

조직·mode·기간·시간대·통화·비용 기준·결과 단위·품질 조건을 한 문맥으로 정의합니다. 기존 CostValue를 화면 상태 known/estimated/unknown/not_applicable/restricted로 매핑하고 기존 저장 enum은 바꾸지 않습니다.

**RED: 먼저 실패를 확인할 조건**

기간·분모가 다른 두 대안을 전체 순위로 반환하면 실패합니다. 품질 null 또는 분모 0을 0%·통과로 표시하면 실패합니다. Decimal 문자열이 Number 변환으로 달라지는 큰 금액을 포함합니다.

**GREEN과 REFACTOR**

summary/charts/evidenceNeeds/actions/notices/requestId와 format/version을 정의합니다. 화면이 경제 수식을 다시 계산하지 않도록 원값·표시값·단위를 구분합니다. 기존 decisionType과 화면 템플릿의 매핑 표를 고정합니다.

**완료 기준과 증거**

정상/부분/미확인/제한 DTO fixture가 직렬화 왕복 후 의미를 유지합니다. 비교 제한 사유와 허용 행동을 서버 응답으로 검증합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-02/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 공통 DTO·값/비교 mapper와20개 신규 시험을 구현했습니다. 기존14개 포함34개 시험, typecheck·변경 lint/format·계층 검사 통과. [계약·한계](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-02-contract.md)에 기록했으며 실제 API·화면 연결은 DWI-22/23에서 진행합니다.

## DWI-03 현재 권한과 파생값 접근 계약

- [x] 완료 — 상태: `verified_local`. 단계: M0 기준선·계약. 책임: 권한 담당.
- 착수 선행: DWI-02
- 연결: 기존 E01-4, E02-3, E08-3 / 요구 R15 / 주 수용 기준 DBE-33.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/evidence-access.ts](../../../src/application/enterprise/evidence-access.ts)
- 기존: [src/application/enterprise/evidence-reference-access.ts](../../../src/application/enterprise/evidence-reference-access.ts)
- 기존: [src/domain/platform/access/permissions.ts](../../../src/domain/platform/access/permissions.ts)
- 제안: `test/unit/application/enterprise/decision-view-access.test.ts`

**작업·계약 영향**

업무 역할과 로그인 action 권한을 분리합니다. 금액·차액·범위·순위·전체 합계·signal·tooltip·CSV의 근거 접근 교집합을 정의합니다. actor는 서버 인증 문맥에서 결정하며 body의 actor를 신뢰하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

같은 ID를 다른 조직 또는 mode로 요청한 경우 내용과 존재 정보가 드러나면 실패합니다. 원가만 가렸는데 차액으로 원가를 역산할 수 있는 반례를 추가합니다.

**GREEN과 REFACTOR**

현재 access reader와 기존 권한 검사 함수를 확장합니다. 제한된 필드에서 파생되는 집계·정렬도 제한하고 허용된 부분 합계임을 명시합니다. action 노출과 mutation 권한 검사를 각각 둡니다.

**완료 기준과 증거**

조직 A/B×demo/customer fixture와 역할별 read/write/approve 거부 행렬이 통과합니다. customer fixture 사용은 실제 고객 연결 완료를 뜻하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-03/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 현재 역할·원천 이용권·자료 mode·파생 필드 접근을 검사하는 읽기 경계를 구현했습니다. 신규21개 포함104개 시험과 타입·변경 lint/format·계층 검사 통과. [계약·한계](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-03-contract.md)에 실제 SQL/HTTP·출력 연결의 남은 검증을 기록했습니다.

## DWI-04 추가 저장 책임과 UoW 계약

- [x] 완료 — 상태: `verified_local`. 단계: M0 기준선·계약. 책임: DB·백엔드 담당.
- 착수 선행: DWI-02, DWI-03
- 연결: 기존 E01-5, E01-6 / 요구 R12, R13, R15, R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/ports/enterprise-unit-of-work.ts](../../../src/application/enterprise/ports/enterprise-unit-of-work.ts)
- 기존: [src/infrastructure/db/enterprise-unit-of-work.ts](../../../src/infrastructure/db/enterprise-unit-of-work.ts)
- 기존: [src/infrastructure/db/schema/enterprise-decisions.ts](../../../src/infrastructure/db/schema/enterprise-decisions.ts)
- 제안: `src/application/enterprise/ports/decision-workflow-repository.ts`
- 제안: `src/infrastructure/db/schema/enterprise-decision-workflow.ts`
- 제안: `test/integration/infrastructure/enterprise-decision-workflow-storage.test.ts`

**작업·계약 영향**

WorkItem·ReviewRequest·ExecutionPlan·AnalysisJob·Projection의 필요한 필드를 기존 schema와 먼저 대조합니다. 기존 사건으로 충족되는 상태는 중복 테이블을 만들지 않고 조회로 조립합니다. 필요한 신규 책임만 추가형 schema로 설계합니다.

**RED: 먼저 실패를 확인할 조건**

다른 조직 참조, 중복 자연키, 기대 revision 불일치, 감사 저장 실패 때 부분 쓰기가 남는 사례를 실패시킵니다. projection 재생성으로 평가 원본이 바뀌면 실패합니다.

**GREEN과 REFACTOR**

같은 조직/mode 참조·CAS·유일키·멱등 receipt·audit를 하나의 transaction에 둡니다. 인덱스는 실제 조회 조건으로 설계하며 migration 번호는 착수 시 현재 journal 다음 값으로 생성합니다.

**완료 기준과 증거**

로컬 SQL adapter 계약과 rollback 시험이 통과하고 새/구 reader 공존 표가 있습니다. 운영 DB 적용은 하지 않습니다. 실제 PostgreSQL 동시성은 DWI-44에서 추가 확인합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-04/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 네 자료군의 typed revision·SQL adapter·기존 UoW 연결과0055 추가형 이행을 구현했습니다. 신규18개 포함71개 시험, 타입·변경 lint/format·DB 정합성·계층 검사 통과. 실제 시험은 `test/integration/db/enterprise/decision-workflow-*.test.ts`에 있습니다. [저장 계약과 남은 업무 전이](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-04-contract.md)를 따릅니다. 운영 DB는 적용하지 않았습니다.

## DWI-05 최소 자동 연동 프로필과 정규화 포트

- [x] 완료 — 상태: `verified_local`. 단계: M1 최소 자동 연동. 책임: 연동 담당.
- 착수 선행: DWI-02, DWI-03
- 연결: 기존 E02-4, E02-6, E03-1 / 요구 R02, R03, R06 / 주 수용 기준 DBE-06.
- 화면: D01, D02, D04. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/ports/enterprise-unit-of-work.ts](../../../src/application/enterprise/ports/enterprise-unit-of-work.ts)
- 기존: [src/domain/enterprise/workload-mapping.ts](../../../src/domain/enterprise/workload-mapping.ts)
- 기존: [src/application/enterprise/use-cases/list-required-evidence.ts](../../../src/application/enterprise/use-cases/list-required-evidence.ts)
- 제안: `src/application/enterprise/ports/decision-fact-feed.ts`
- 제안: `src/application/enterprise/dtos/decision-fact-feed.ts`
- 제안: `test/unit/application/enterprise/decision-feed-profile.test.ts`

**작업·계약 영향**

이미 있는 gateway/FinOps 집계원이 usage·청구·업무 key를 함께 제공하는 프로필을 우선 정의합니다. 결과·품질은 같은 원천에 있으면 재사용하고 없을 때만 두 번째 자동 원천을 요구합니다. 계약·예산·매출·실행은 해당 결정에 필요한 경우만 연결합니다.

**RED: 먼저 실패를 확인할 조건**

하나의 집계원이 필요한 사실을 모두 제공하는데 ERP·HR·GPU 계측 연결을 추가 필수로 요구하면 실패합니다. 품질 미제공을 자동 통과나 수동 일일 업로드로 대체하면 실패합니다.

**GREEN과 REFACTOR**

원천 capabilities, sourceRecordKey, revision, eventTime, observedAt, scope, unit, lineage, completeness, watermark를 계약화합니다. 필드별 공개 추정 대체/고객 사실 필수/기능 제한을 명시합니다.

**완료 기준과 증거**

합성 통합 프로필 1개와 품질 추가 프로필 1개가 같은 포트를 구현합니다. 새 고객 DW 구축·원천별 커넥터 총동원은 선행 조건이 아닙니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-05/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 최소 자동 연동 프로필·물리 연결 단위 공수 비교·정규화 포트를 구현했습니다. 통합 원천과 품질 분리 원천을 같은 포트에서 확인했습니다. 관련68개 시험·타입·변경 lint/format·계층 검사 통과. [계약과 검증 범위](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-05-contract.md)를 따릅니다.

## DWI-06 가상 기업의 재현 가능한 원천 생성기

- [ ] 완료 — 상태: `implemented_local`. 단계: M1 최소 자동 연동. 책임: 데이터·QA 담당.
- 착수 선행: DWI-05
- 연결: 기존 E02-4, E08-1 / 요구 R06, R07 / 주 수용 기준 DBE-03, DBE-04.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/demo-screen-data.ts](../../../src/application/enterprise/demo-screen-data.ts)
- 기존: [src/application/enterprise/evidence-demo-fixtures.ts](../../../src/application/enterprise/evidence-demo-fixtures.ts)
- 기존: [test/support/enterprise-acceptance/numeric-oracles.ts](../../../test/support/enterprise-acceptance/numeric-oracles.ts)
- 제안: `test/support/enterprise-decision-workflow/synthetic-company.ts`
- 제안: `src/infrastructure/enterprise/synthetic-decision-fact-feed.ts`
- 제안: `test/unit/infrastructure/enterprise/synthetic-decision-fact-feed.test.ts`

**작업·계약 영향**

국내 전자상거래 A의 상담·정책 검색·상품 콘텐츠 업무를 구성합니다. 6개월 원천 관측과 12/36개월 계획을 구분하고 generatorVersion·seed·fixed clock으로 사건을 재현합니다. 실제 공개 참조는 고정 출처 목록에서 연결합니다.

**RED: 먼저 실패를 확인할 조건**

생성 순서만 달라졌는데 같은 논리 사건의 키가 바뀌거나, 실제 공개 단가×합성 사용량 결과가 observed customer로 바뀌면 실패합니다. 고객 endpoint 호출 spy는 0회여야 합니다.

**GREEN과 REFACTOR**

합성 어댑터는 원천 사실만 만듭니다. 평가 총액·차트·품질 비율은 제품 엔진이 계산합니다. 화면 전용 정답 숫자 분기를 만들지 않습니다. 미확인 품질·늦은 청구·정정·권한 제한도 fixture로 제공합니다.

**완료 기준과 증거**

두 번 생성한 동일 seed의 정규화 hash가 같고 다른 seed는 충돌하지 않습니다. 저장·새로고침·CSV까지 syntheticDependency가 유지됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-06/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 3개 업무의 합성 사실·지연/정정·실행/롤백·고정 공개 참조를 구현했습니다. 단위 시험은 통과했으며 실제 SQL 수집과 화면/CSV의 합성 의존 검증은 DWI-07/39 이후에 완료합니다. 관련68개 시험·타입·변경 lint/format·계층 검사 통과. [계약과 검증 범위](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-06-contract.md)를 따릅니다.

## DWI-07 증분 수집과 재전송 처리

- [x] 완료 — 상태: `verified_local`. 단계: M1 최소 자동 연동. 책임: 연동·DB 담당.
- 착수 선행: DWI-04의 저장 계약과 DWI-06의 생성기·포트·단위 검증입니다. DWI-06의 최종 SQL/CSV 검증 완료를 기다리는 순환 조건이 아닙니다.
- 연결: 기존 E02-2, E06-1 / 요구 R02, R14 / 주 수용 기준 DBE-07.
- 화면: D01, D02, D04. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/revision.ts](../../../src/domain/enterprise/revision.ts)
- 기존: [src/infrastructure/db/enterprise-observation-unit-of-work.ts](../../../src/infrastructure/db/enterprise-observation-unit-of-work.ts)
- 제안: `src/application/enterprise/use-cases/ingest-decision-facts.ts`
- 제안: `test/integration/db/enterprise/decision-fact-ingestion.test.ts`

**작업·계약 영향**

원천별 cursor·watermark·실행 상태를 저장하고 완료된 batch까지만 진행합니다. 조직·mode·source·record key·source revision의 자연키와 payload hash를 정의합니다. 같은 key에 다른 payload는 명시적 정정 또는 충돌로 처리합니다.

**RED: 먼저 실패를 확인할 조건**

동일 batch 10회, transaction 중단 후 재시작, 순서 역전, 늦게 도착한 사건을 주입합니다. 확정 금액·원장·audit가 중복되거나 미완료 batch 뒤로 cursor가 이동하면 실패합니다.

**GREEN과 REFACTOR**

원천 수집은 DB transaction 밖에서 수행하고 검증된 batch 확정만 짧은 transaction으로 처리합니다. 영구 오류를 격리하고 일시 오류만 제한 횟수 재시도합니다.

**완료 기준과 증거**

같은 사건은 1회만 반영되고 재시작 후 누락이 없습니다. 처리량·중복·거부·마지막 유효 watermark가 조회됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-07/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 원천 사실·receipt·checkpoint·audit의 SQL 원자성, 재전송·재시작·늦은 도착·현재 권한·격리와 요청 시각 경계를 구현했습니다. 24개 수집 SQL을 포함한 74개 시험과 타입·변경 lint/format·계층·DB 정합성을 통과했습니다. [저장 계약과 한계](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-07-contract.md), [결과](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-07/result.json)를 따릅니다. 경제 원장 대사·HTTP/UI/CSV·실제 PostgreSQL 경합은 후속 작업입니다.

## DWI-08 정정과 불변 개정 및 영향 추적

- [ ] 완료 — 상태: `in_progress`. 단계: M1 최소 자동 연동. 책임: 도메인·백엔드 담당.
- 착수 선행: DWI-07
- 전체 완료 선행: DWI-09의 업무·원가 매핑과 DWI-16의 실제 고정 입력 참조입니다. 두 작업의 착수는 이번 원천 사슬 계약을 사용하며 DWI-08 전체 완료를 기다리지 않습니다.
- 연결: 기존 E02-2, E06-2, E06-4 / 요구 R13 / 주 수용 기준 DBE-08, DBE-32.
- 화면: D01, D02, D03, D04. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/use-cases/record-billing-correction-signals.ts](../../../src/application/enterprise/use-cases/record-billing-correction-signals.ts)
- 기존: [src/domain/enterprise/revision.ts](../../../src/domain/enterprise/revision.ts)
- 기존: [src/domain/enterprise/lineage.ts](../../../src/domain/enterprise/lineage.ts)
- 제안: `test/integration/infrastructure/decision-fact-corrections.test.ts`

**작업·계약 영향**

정정·대체·철회의 새 revision과 이전 revision 연결을 보존합니다. 영향을 받는 현재 안건만 재검토 대상으로 표시하고 고정 평가·승인 원금·결정은 수정하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

청구 정정과 공개 단가 개정 후 과거 evaluation resultHash·manifestHash·승인 금액을 비교합니다. 과거 값이 바뀌거나 조회만으로 영향 신호가 중복 생성되면 실패합니다.

**GREEN과 REFACTOR**

기존 correction signal의 자연키와 revision 모델을 확장합니다. 이전 평가와 현재 원천 차이는 별도 조회 필드로 제공하고 재평가는 명시적 job 또는 정책 사건으로 생성합니다.

**완료 기준과 증거**

정정 전후 자료와 영향 안건이 연결되고 과거 고정 hash는 동일합니다. 철회된 원천의 현재 반환 권한은 별도로 적용됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-08/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 원천 사슬 판정·고정 개정 비교·현재 권한의 읽기 전용 SQL을 구현했습니다. 새15개를 포함한56개 회귀와 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. 영향 안건·신호·새 원천 평가/승인 연결은 미완료여서 in_progress입니다. [구현 범위·다음 작업](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-08-lineage.md), [증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-08/result.json)를 따릅니다.

- 2026-10-11 진행: 고정 사실·근거·정정 이력에서 원장/TCA/안건 영향을 조회하고 원래 평가 hash와 현재 접근을 확인했습니다. 전체 입력 manifest·공개 가격·변화 신호·선택/승인 소비는 남아 있습니다. [현재 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-08-impacts.md), [실행 증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-08-impacts/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 후속: 전체 고정 입력과 당시 미도착 근거에서도 영향 원장·TCA·안건을 조회합니다. 사용한 입력과 도착을 기다리던 참조를 구분하고 과거 원장·평가를 유지합니다. 공개 자료 변화·신호·선택/승인 후속 연결은 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따르며 상태는 in_progress입니다.

## DWI-09 업무 매핑과 원천 비용 배부

- [x] 완료 — 상태: `verified_local`. 단계: M1 최소 자동 연동. 책임: 원가·도메인 담당.
- 착수 선행: DWI-07
- 연결: 기존 E03-1, E04-1, E04-2, E06-1 / 요구 R03, R14 / 주 수용 기준 DBE-09.
- 화면: D02, X01. 그래프: G09.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/workload-mapping.ts](../../../src/domain/enterprise/workload-mapping.ts)
- 기존: [src/domain/enterprise/resource-allocation.ts](../../../src/domain/enterprise/resource-allocation.ts)
- 기존: [src/domain/enterprise/resource-usage-source.ts](../../../src/domain/enterprise/resource-usage-source.ts)
- 구현: `src/domain/enterprise/decision-feed-mapping.ts`, `src/application/enterprise/use-cases/decision-feed-mappings.ts`
- 저장: `src/infrastructure/db/repositories/decision-feed-mapping-repository.ts`, `drizzle/0058_decision_feed_mappings.sql`
- 시험: `test/unit/domain/enterprise/decision-feed-allocation.test.ts`, `test/integration/db/enterprise/decision-feed-mapping.test.ts`

**작업·계약 영향**

source 업무 key와 지속 업무의 매핑 개정을 사용합니다. 유효 기간·매핑 누락·공유 자원의 미배부 몫을 보존하고 동일 비용 원천을 업무·자원·계약에서 여러 번 합산하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

100을 60·30·미배부10으로 나눈 값과 100% 초과 배부, 겹치는 유효 기간, 같은 비용 source를 두 업무가 공유하는 반례를 시험합니다.

**GREEN과 REFACTOR**

기존 배부 proof·원천 ID를 사용하고 rounding residual의 귀속 규칙을 고정합니다. 최초 매핑 확인은 가능하지만 이후 동일한 source key를 자동 매핑합니다.

**완료 기준과 증거**

배부 합+미배부=원천이 Decimal로 일치합니다. 총액·업무 원가·공유 상세의 차이를 설명할 수 있고 반복 수동 매핑이 필요하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-09/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 기간별 원천 키 매핑·배부·미배부, 현재/고정 재현·재전송·감사 rollback·SQL 보호를 구현했습니다. 새21개를 포함한75개 회귀, 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. 기존 Enterprise 비용 배부 함수를 보존했습니다. [계약·한계](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-09-contract.md), [증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-09/result.json)를 따릅니다. HTTP/화면/CSV·경제 원장·평가 연결·실제 PG 경합은 후속 작업입니다.

## DWI-10 합성 자동 갱신과 자료 상태 운영

- [ ] 완료 — 상태: `in_progress`. 단계: M1 최소 자동 연동. 책임: 운영·백엔드 담당.
- 착수 선행: DWI-07, DWI-08, DWI-09
- 연결: 기존 E02-6, E06-4, E08-5 / 요구 R02, R03, R10 / 주 수용 기준 DBE-05, DBE-39.
- 화면: D01, D02, D04. 그래프: G01.

**현재 코드와 제안 파일**

- 기존: [src/infrastructure/config/server-container.ts](../../../src/infrastructure/config/server-container.ts)
- 기존: [src/application/enterprise/use-cases/list-required-evidence.ts](../../../src/application/enterprise/use-cases/list-required-evidence.ts)
- 구현: [src/application/enterprise/use-cases/sync-decision-fact-feeds.ts](../../../src/application/enterprise/use-cases/sync-decision-fact-feeds.ts)
- 구현: [src/application/enterprise/dtos/decision-feed-status.ts](../../../src/application/enterprise/dtos/decision-feed-status.ts)
- 구현: [test/integration/db/enterprise/decision-feed-schedule.test.ts](../../../test/integration/db/enterprise/decision-feed-schedule.test.ts)

**작업·계약 영향**

기존 실행기·예약 수집 패턴에 합성 feed를 연결하고 기준 시각을 이동해 다음 기간 자료를 공급합니다. freshness·마지막 성공·미완료 범위·재시도 가능 여부를 별도 관리합니다. 운영 예약 설정 변경은 이번 로컬 구현 범위에 넣지 않습니다. 갱신 서비스·상태 DTO·SQL 확인 시점에 이어 실행기 클래스·명령 저장·HTTP를 연결했습니다. 주기 호출과 새 평가·실제 화면 검증은 남아 있습니다.

**RED: 먼저 실패를 확인할 조건**

다음 기간 도착, 수집 장애, 한 원천 지연, 부분 계산 실패를 주입합니다. 사용자가 CSV를 올려야 갱신되거나 지연 자료를 최신으로 표시하면 실패합니다.

**GREEN과 REFACTOR**

bounded retry·격리 오류·마지막 허용 결과를 제공하고 자료 없음과 오래됨을 구분합니다. 수집 횟수·지연·처리 오류·권한 실패를 비밀 값 없이 기록합니다.

**완료 기준과 증거**

자동 공급→DB 개정→새 평가 가능→화면 최신성 변경이 확인됩니다. 이전 화면 GET에는 수집·정정 쓰기가 없습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-10/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-10 DWI-10 진행: 자동 주기·순환 batch 제한·backoff·영구 오류 중단/명시적 재시도와 읽기 전용 상태를 구현했습니다. 신규 SQL 12개를 포함한 53개 회귀와 타입·변경 lint/format·계층·DB 정합성을 통과했습니다. `0059`는 요청 경계를 canonical hash에 고정하며 빈 성공이 실제 자료 기준일을 바꾸지 않게 합니다. 자료 종류별 지연을 따로 반환합니다. [계약과 남은 연결](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-10-synchronization.md), [증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-10/result.json)를 따릅니다. 실행기·HTTP·새 평가·D02/D01 검증은 아직 완료하지 않았습니다.

- 2026-10-10 DWI-10 HTTP 후속: `DecisionFeedSyncRuns`·서버 합성 실행기·Route Handler/Next wrapper 4개와 0060 명령 저장을 연결했습니다. 신규 HTTP/SQL12개·Date2개 포함69개 회귀와 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. 명령·감사는 먼저 저장하고 수집은 transaction 밖에서 실행합니다. 120초 lease·세대·최대3회·시도 소진 종료·조회 경합과 현재 권한을 확인했습니다. [HTTP 계약](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-10-http.md)과 [증거](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-10-http/result.json)를 따릅니다. 실제 주기 호출·평가·화면과 PG 다중 연결 검증은 남아 있습니다.

- 2026-10-11 DWI-10: [자동 tick·로컬 호출기](../../operations/enterprise-decision-workflow/implementation-20261010/DWI-10-tick.md)를 연결하고 37개 시험을 통과했습니다. 저장 실행·lease·checkpoint·재시도를 재사용하며 새 평가/화면과 실제 PG 경합은 남아 in_progress입니다.

- 2026-10-11 후속: 고정 평가가 사용한 원천의 현재 checkpoint를 읽어 공통 수집 시각과 잔여 수집을 D02에 표시합니다. 새 원천은 새 평가부터 포함하고 과거 금액·hash를 유지합니다. 수집 실패·지연의 종합 상태와 자동 갱신은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).
