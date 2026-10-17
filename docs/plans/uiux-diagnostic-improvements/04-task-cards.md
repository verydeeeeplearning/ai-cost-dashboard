# 26개 구현 작업 카드

구현을 재개했습니다. 현재 작업별 상태와 실제 증거는 task-ledger.json을 따릅니다. 아래 RED/GREEN/REFACTOR는 후속 구현의 절차이며 이번에 시험을 실행했다는 뜻이 아닙니다. 문구·CSS만 바꾸는 작은 작업은 원값·의미·동작 회귀와 실제 렌더링을 확인하며 구현 문장을 그대로 복제하는 시험을 만들지 않습니다.

각 작업의 실행 증거는 승인된 공통 저장량 감시 범위 안에서 고유 run ID로 보존합니다. 주증거는 소스 해시·명령·exit·실제 결과·화면/요청 범위입니다. 미실행은 이유를 남기고 통과로 바꾸지 않습니다.

파일은 현재 존재 여부를 검증한 기존 파일과 NEW(신규 제안)로 구분합니다. 미래 파일명은 구현 시 해당 경계에서 확정하고 문서/원장을 함께 갱신합니다.

## UXP-01 · 기준선·화면 책임·기존 실패 고정

- [x] 로컬 수용 확인 · 단계 P0 · 규모 작음 · 담당 통합 · 문제 ALL
- 선행: 없음

**목적:** 실제 worktree와 미커밋 변경을 포함한 코드, S 화면과 현대 화면의 구분, 기존 실패를 구현 기준선으로 남깁니다.

**소유·수정 경계**

- 읽기·계약 확인만 · `HANDOFF.md`
- 읽기·계약 확인만 · `docs/plans/token-supply-chain-optimization/11-known-limitations.md`
- 읽기·계약 확인만 · `src/app/enterprise/decision-workspace-client.tsx`

**RED:** 진단의 333개 소스 해시와 현재 소스를 비교합니다. 차이가 있으면 해당 발견이 현재에도 유효한지 미확정으로 처리합니다.

**GREEN:** 작업 경로·브랜치·HEAD·변경 파일 해시·화면별 route/contract를 기록합니다. 기존 336/41/3 기록을 별도 기준선으로 둡니다.

**REFACTOR:** 원본·통합·과거 캡처의 역할을 한 표로 정리합니다. 기존 계획 상태는 갱신하지 않습니다.

**시험·검토 위치**

- 코드 시험 대신 문서·해시·실행 기록을 대사합니다.

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-001 · 기준선 보존 | 조건: 구현을 재개하는 시점입니다.<br>행동: HEAD·dirty·검토 소스 해시를 기록합니다. | 미커밋 변경을 포함한 기준선과 보호 대상이 식별되고 기존 파일을 되돌리지 않습니다. | 문서와 해시를 대사합니다. |
| UXA-002 · 화면 구분 | 조건: S 화면과 현대 D02가 존재하는 경우입니다.<br>행동: 동일 진단 항목의 route/contract를 확인합니다. | U01/U02의 S 범위와 현대 D02/X01 범위가 구분됩니다. | route/source를 대사합니다. |
| UXA-003 · 기존 실패 보존 | 조건: 원래 380개 기록을 인용하는 경우입니다.<br>행동: 기존 품질 상태를 기록합니다. | 336 통과·41 실패·3 미실행을 이번 UI의 완료율로 바꾸지 않습니다. | 검증 원장을 대사합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 원문 390개의 보존본 해시가 모두 일치합니다. 기존 dirty·333개 진단 소스·336/41/3 품질 기록과 이번 결과를 구분합니다.

## UXP-02 · 실행 조건·검사 계획·증거 위치 확정

- [ ] 로컬 수용 확인 · 단계 P0 · 규모 중간 · 담당 통합 · 문제 ALL
- 선행: UXP-01

**목적:** 현재 저장·실행 보류를 지키고 가능한 검증만 시작할 수 있게 합니다.

**소유·수정 경계**

- 읽기·계약 확인만 · `test/support/enterprise-test-storage-budget.mjs`
- `test/support/token-supply-chain-ui-playwright.config.ts`
- `test/support/enterprise-ui-next-http-entry.ts`

**RED:** 기존 roots의 합집합·예약량·DB 수·최소 여유를 확인합니다. 실패하면 시험이 시작되지 않는 상태를 확인하고 미실행으로 기록합니다.

**GREEN:** 읽기 전용 전검사 후 허용된 새 UUID·소유 PID·포트·DB·output을 정합니다. 신규 Design Autopilot 구현 실행의 과업·화면·상태 검사 계획을 구현 전에 고정합니다.

**REFACTOR:** 명령·소스 해시·요청 viewport·실측 viewport·결과·종료를 같은 evidence index에 연결합니다. 예약을 줄이거나 root를 숨기지 않습니다.

**시험·검토 위치**

- 코드 시험 대신 문서·해시·실행 기록을 대사합니다.

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-004 · 상한 준수 | 조건: 40GiB·16GiB 여유·DB 최대 8개, 각 512MiB 조건이 주어진 경우입니다.<br>행동: 원래 전검사와 예정 예약량을 적용합니다. | 실패 시 서버·Vitest·build가 시작되지 않으며 삭제·상한 변경·우회가 없습니다. | guard receipt와 미실행 기록을 확인합니다. |
| UXA-005 · 소유 실행 | 조건: 전검사를 통과한 경우입니다.<br>행동: 새 UUID와 소유 포트/PID/DB를 할당합니다. | 3192/3193과 다른 작업자의 process/DB를 건드리지 않습니다. | 실행 manifest를 확인합니다. |
| UXA-006 · 고정 검사 범위 | 조건: 제품 코드를 수정하기 전입니다.<br>행동: S·현대 D02/D04/X01 및 공통 회귀 시나리오를 고정합니다. | 이전 진단용 BLOCKED를 조작하지 않고 새 구현 검사 범위가 보존됩니다. | 검사 계획 해시를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 48GiB 전검사와 구현 전 검사 계획 고정을 확인했습니다. 마지막 소유 서버는 DB close 1회와 설정 원문 복원을 확인했고, 이전 OOM의 정상 종료 미수신은 보존합니다.

## UXP-03 · 평가 선택 DTO·cursor·권한 계약 확정

- [x] 로컬 수용 확인 · 단계 P1 · 규모 중간 · 담당 조회 계약 · 문제 U01, U03
- 선행: UXP-01

**목적:** 이름으로 선택할 때 사용할 실제 데이터 원천과 신규 읽기 계약을 확정합니다.

**소유·수정 경계**

- `src/application/enterprise/ports/enterprise-evaluation-repository.ts`
- `src/application/enterprise/dtos/decisions.ts`
- `src/application/enterprise/dtos/decision-commands.ts`
- `src/application/enterprise/dtos/decision-portfolio.ts`
- NEW · `src/application/enterprise/dtos/decision-evaluation-options.ts`

**RED:** 안건 목록만으로 과거 고정 평가·지문·소속 대안을 제공할 수 없음을 예제별로 대사합니다. current 이름의 혼입과 다른 scope의 cursor에 관한 반례를 먼저 정합니다.

**GREEN:** 03 문서의 evaluation-options 제안을 typed DTO·세 형식 식별·안정적인 cursor·권리 정책으로 고정합니다. 이름은 표시이고 ID+지문은 참조라는 경계를 정합니다.

**REFACTOR:** legacy 단건 조회와 analysis-status를 일반 목록처럼 재사용하는 안을 제외합니다. DB migration 없이 읽을 수 있는 필드를 확인합니다.

**시험·검토 위치**

- `test/integration/http/enterprise/decisions-api.test.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-007 · 세 형식 계약 | 조건: legacy/workflow/supply-chain 평가가 있는 경우입니다.<br>행동: 각 형식의 선택 항목을 정의합니다. | format/version과 원래 ID·지문·고정 개정·대안이 손실 없이 표현됩니다. | 계약 예제와 타입을 검토합니다. |
| UXA-008 · scope cursor | 조건: 다른 조직·mode·case·개정 필터의 cursor가 주어진 경우입니다.<br>행동: 목록 요청을 구성합니다. | 다른 문맥의 cursor와 중복 query를 거부하는 계약이 명시됩니다. | HTTP 계약의 반례를 확인합니다. |
| UXA-009 · 읽기만 확장 | 조건: 이름과 참조가 기존 고정 자료에 있는 경우입니다.<br>행동: 조회 구조를 설계합니다. | 새 불변 document 필드·엔진 변경·DB migration을 기본 요구로 만들지 않습니다. | source와 저장 계약을 대사합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 읽기 전용 DTO·cursor·세 평가 형식의 고정 이름·권리 계약을 구현했습니다. API·SQL·client 묶음 45시험의 근거를 연결했습니다.

## UXP-04 · 고정 평가의 안정적인 목록 조회 구현

- [x] 로컬 수용 확인 · 단계 P1 · 규모 큼 · 담당 조회 계약 · 문제 U01
- 선행: UXP-02, UXP-03

**목적:** 모든 허용 형식의 고정 평가를 누락·중복 없는 페이지로 읽습니다.

**소유·수정 경계**

- `src/application/enterprise/ports/enterprise-evaluation-repository.ts`
- `src/infrastructure/db/repositories/enterprise-evaluation-repository.ts`
- NEW · `src/application/enterprise/use-cases/read-decision-evaluation-options.ts`
- `src/application/enterprise/ports/enterprise-unit-of-work.ts`

**RED:** 21개 이상·동률 시각·서로 다른 개정·세 형식·누락 참조·조회 중 권리 회수에서 실패하는 의미 있는 시험을 작성합니다. 미지원 format/version에서 의존 권리를 해석할 수 없으면 항목 이름·ID·개수를 반환하지 않고 전체 요청이 실패하는지 확인합니다.

**GREEN:** 기존 저장소의 읽기 port를 확장하고 createdAt/id 정렬·cursor·고정 이름 투영·기존 접근 검사와 두 번째 snapshot 검사를 적용합니다. ReadPorts.evaluations의 Pick에도 새 읽기 메서드를 연결합니다.

**REFACTOR:** DB import는 infrastructure/db 안에 둡니다. 기존 형식별 검사를 재사용하고 불필요한 공개 raw document를 줄입니다.

**시험·검토 위치**

- NEW · `test/unit/application/enterprise/decision-evaluation-options.test.ts`
- NEW · `test/integration/db/enterprise/decision-evaluation-options.test.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-010 · 페이지 완전성 | 조건: 21개 이상·동률 createdAt·세 형식의 데이터가 있는 경우입니다.<br>행동: 끝까지 다음 목록을 읽습니다. | 안정적인 순서이며 누락·중복이 없고 nextCursor=null로 끝납니다. | 실제 격리 SQL에서 확인합니다. |
| UXA-011 · 과거 이름 | 조건: 고정 평가 뒤 현재 안건/대안의 이름이 변경된 경우입니다.<br>행동: 평가 선택 항목을 읽습니다. | 평가가 참조한 고정 이름을 반환하고 현재 이름으로 덮지 않습니다. | SQL/use-case 회귀를 확인합니다. |
| UXA-012 · 파생 권리 | 조건: 목록 처리 중 membership 또는 비선택 대안의 근거가 회수된 경우입니다.<br>행동: 동일 목록을 반환하려고 합니다. | 기존 접근 검사 수준으로 거부하고 제한된 이름·금액·개수를 새로 노출하지 않습니다. | 권리 회수 통합 시험으로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** SQL 동률 25행·20/5 페이지·마이크로초 경계·문맥 불일치와 브라우저 목록을 확인했습니다. 첫 페이지를 전체 목록으로 취급하지 않습니다. 2026-10-14 독립 감사: 동률 21개 이상과 세 평가 형식이 함께 있는 목록의 끝까지 조회를 직접 검증해야 합니다.

**2026-10-14 후속 확인:** 실제 회귀21개와 [독립 의미 대사](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/acceptance-semantic-followup-010-064.md)로 직접 근거 공백을 보완했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질은 완료하지 않았습니다.

## UXP-05 · 평가 목록 HTTP·client 연결

- [x] 로컬 수용 확인 · 단계 P1 · 규모 큼 · 담당 조회 계약 · 문제 U01
- 선행: UXP-04

**목적:** 새 조회를 실제 Next 경계까지 연결하고 읽기만 수행하게 합니다.

**소유·수정 경계**

- `src/infrastructure/http/routes/enterprise-decisions-api.ts`
- `src/infrastructure/api-client/enterprise-decision-api-client.ts`
- NEW · `src/infrastructure/http/routes/enterprise-decision-evaluation-options-api.ts`
- NEW · `src/app/api/organizations/[organizationId]/enterprise/decision-cases/[caseId]/evaluation-options/route.ts`
- `src/infrastructure/http/routes/enterprise-composition.ts`

**RED:** 잘못된 query·권한 없음·형식 불일치·abort·GET 무쓰기에 관한 반례를 작성하고 thin route의 의존성을 검증합니다.

**GREEN:** 설치된 Next 가이드와 기존 defineRoute 패턴으로 query schema/factory/얇은 wrapper를 만듭니다. private/no-store·signal·정확한 scope를 전달합니다. enterprise-composition의 factory 연결과 실제 Next GET 도달을 확인합니다.

**REFACTOR:** 기존 안건 list/read와 중복되는 경로 생성만 재사용하고 legacy readEvaluation의 의미는 유지합니다.

**시험·검토 위치**

- `test/integration/http/enterprise/decisions-api.test.ts`
- NEW · `test/unit/infrastructure/api-client/decision-evaluation-options-api-client.test.ts`
- NEW · `test/integration/http/enterprise/decision-evaluation-options-api.test.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-013 · HTTP 입력과 자료 모드 | 조건: 정상 demo/합성 customer 요청과 요청 mode-참조 mode 불일치·잘못된 query가 있는 경우입니다.<br>행동: 새 GET을 호출합니다. | 정상인 두 모드는 각 scope에서 읽히고 불일치·잘못된 query만 계약대로 거부합니다. | 실제 HTTP factory와 합성 fixture로 확인합니다. |
| UXA-014 · GET 무쓰기 | 조건: 정상 평가 목록을 읽기 전후입니다.<br>행동: GET을 반복 호출합니다. | 평가·선택·예산·감사 사건이 추가되지 않고 고정 지문이 같습니다. | SQL 전후 상태와 HTTP 증거를 확인합니다. |
| UXA-015 · client 취소와 Next 연결 | 조건: 조회 중 취소와 정상적인 소유 Next 경로가 주어진 경우입니다.<br>행동: client를 취소하고 실제 Next GET도 호출합니다. | 취소가 빈 목록으로 바뀌지 않고 실제 GET이 연결된 factory의 no-store 응답에 도달합니다. | client 시험과 실제 Next GET으로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 실제 SQL/HTTP의 세 형식·customer 합성 모드·두 snapshot 권리·GET 무쓰기를 확인했습니다. 실제 고객 연결 완료는 아닙니다.

## UXP-06 · 후보 선택 controller와 늦은 응답 차단

- [x] 로컬 수용 확인 · 단계 P1 · 규모 중간 · 담당 투자 UI · 문제 U01
- 선행: UXP-05

**목적:** 안건→평가→대안을 고르는 상태와 권리가 유효한 기간을 명확히 합니다.

**소유·수정 경계**

- `src/app/enterprise/server/server-investment-panel.tsx`
- `src/infrastructure/api-client/enterprise-decision-api-client.ts`
- NEW · `src/app/enterprise/server/portfolio-candidate-selector-client.tsx`
- NEW · `src/presentation/enterprise/portfolio-candidate-selector.tsx`

**RED:** 조직/mode/session·안건·평가 변경 뒤의 늦은 응답, 오류/빈 목록/다음 페이지, 미선택에 관한 반례를 작성합니다.

**GREEN:** app controller가 client·취소·sequence/scope 대조를 담당하고 presentation에는 options/status/callback을 전달합니다. 하위 선택과 preview를 원자적으로 초기화합니다.

**REFACTOR:** 선택 ID와 표시 이름을 분리하고 기존 key 기반 remount·AbortController 패턴을 재사용합니다.

**시험·검토 위치**

- NEW · `test/unit/presentation/enterprise/portfolio-candidate-selector.test.tsx`
- `test/unit/presentation/enterprise/decision-portfolio-client.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-016 · 종속 선택 | 조건: 안건과 평가/대안을 선택한 상태입니다.<br>행동: 안건 또는 평가를 변경합니다. | 안건 변경은 평가·대안·지문을 비우고 평가 변경은 대안을 다시 선택하게 합니다. | 상태 UI 시험으로 확인합니다. |
| UXA-017 · 늦은 응답 | 조건: 조직/mode/session 변경 직전의 요청이 지연된 상태입니다.<br>행동: 새 문맥으로 바꾼 뒤 이전 응답을 받습니다. | 이전 이름·선택·cursor·오류가 새 문맥에 나타나지 않습니다. | race UI 시험으로 확인합니다. |
| UXA-018 · 목록 상태 | 조건: 0건·권한 오류·다음 페이지가 각각 존재하는 경우입니다.<br>행동: 선택기를 조회합니다. | 빈 목록·실패·일부 범위가 구분되고 목록 밖 선택은 안정적인 ID로 유지됩니다. | UI/client 시험으로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 요청 세대·scope·늦은 응답·403 가림을 검증했습니다. 검토에서 찾은 조회 실패와 오래된 응답의 복구 경계를 추가로 수리했습니다.

## UXP-07 · S 투자 편집의 참조 입력을 선택기로 교체

- [x] 로컬 수용 확인 · 단계 P1 · 규모 큼 · 담당 투자 UI · 문제 U01
- 선행: UXP-06

**목적:** 기존 후보의 네 참조는 자동으로 채우고 실제 업무 설정만 편집하게 합니다.

**소유·수정 경계**

- `src/presentation/enterprise/investment-fields-editor.tsx`
- `src/app/enterprise/server/server-investment-panel.tsx`
- 읽기·계약 확인만 · `src/domain/enterprise/portfolio.ts`

**RED:** 첫 후보 0건·첫 행 복제·다른 후보 의존·선택 변경 후 오래된 preview/평가를 현재 결과로 사용하는 반례를 작성합니다.

**GREEN:** 빈 UI draft→명시적 선택→검증된 PortfolioChoice 변환을 구현합니다. 네 참조를 읽기 전용 상세로 옮기고 기존 일정/규모/역할·의존을 보존합니다.

**REFACTOR:** 초안 변경과 과거 고정 조회를 분리합니다. 저장·고정·선택 payload와 CAS/멱등은 그대로 유지합니다.

**시험·검토 위치**

- `test/integration/http/enterprise/investment-portfolios-api.test.ts`
- `test/e2e/enterprise-ui-v6v7/journeys.spec.ts`
- NEW · `test/unit/presentation/enterprise/investment-candidate-editor.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-019 · 복사 없는 구성 | 조건: 후보가 0건인 조합과 허용된 4개 고정 후보가 있는 경우입니다.<br>행동: 후보 4개를 선택해 저장·미리보기·고정합니다. | UUID·지문을 타이핑하거나 복사하지 않고 정확한 네 참조가 서버에 저장됩니다. | 실제 Next+SQL 여정으로 확인합니다. |
| UXA-020 · 불완전 후보 | 조건: 평가/대안을 선택하지 않았거나 의존 후보를 제거하려는 상태입니다.<br>행동: 저장 또는 제거를 실행합니다. | 가짜 ID/hash를 전송하지 않고 필요한 선택·관계 수정의 이유를 표시합니다. | UI/HTTP 반례로 확인합니다. |
| UXA-021 · 현재와 과거 분리 | 조건: 고정 후 이름·후보·시작/준비 시각을 각각 변경하고 이전 요청이 지연된 상태입니다.<br>행동: preview·확인 dialog·현재 명령과 과거 출력을 확인합니다. | 세 변경 모두 preview/dialog를 무효화하고 현재 명령을 차단하며 늦은 응답이 복원하지 않습니다. 과거 출력은 이전 평가임을 명시하고 자원 참조 불일치/미확인은 저장을 막습니다. | 각 변경의 DOM/race/저장 반례로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 빈 후보에서 이름 선택·기존 payload 변환·저장·고정까지 실제 Next 여정을 확인했습니다. 후보 참조를 바꾸면 이전 자원 연결을 명시적으로 해제해야 합니다. 2026-10-14 독립 감사: 저장 전에 독립적으로 취득한 caseRevisionId를 포함한 네 참조와 저장 재조회가 필요합니다.

**2026-10-14 후속 확인:** [실제 브라우저 종료 근거](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/browser-verification-gaps-closure.json)와 독립 의미 대사에서 직접 근거를 확인했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질·고객·운영 완료로 확대하지 않습니다.

## UXP-08 · X01 고정 이름 투영과 평가 선택 개선

- [x] 로컬 수용 확인 · 단계 P1 · 규모 중간 · 담당 조회 계약·투자 UI · 문제 U03
- 선행: UXP-03, UXP-05

**목적:** 날짜·엔진만 보고 찾던 평가를 실제 고정 이름·기간으로 구분합니다.

**소유·수정 경계**

- `src/application/enterprise/dtos/decision-portfolio.ts`
- `src/application/enterprise/use-cases/read-decision-portfolio.ts`
- `src/presentation/enterprise/decision-portfolio-screen.tsx`
- `src/app/enterprise/decision-portfolio-client.tsx`

**RED:** 현재 head의 이름 변경·같은 이름/시간·페이지 밖 선택·같은 ID의 다른 지문·권리 회수에 관한 반례를 추가합니다.

**GREEN:** 불변 document 바깥의 display DTO를 고정 개정에서 투영합니다. 명시적 선택·비교·cursor와 ID+지문 URL을 보존합니다.

**REFACTOR:** engine/format/hash는 상세로 옮기고 확인되지 않은 변경 사유를 생성하지 않습니다.

**시험·검토 위치**

- `test/integration/application/enterprise/decision-portfolio-view.test.ts`
- `test/unit/presentation/enterprise/decision-portfolio-screen.test.tsx`
- `test/unit/presentation/enterprise/decision-portfolio-client.test.tsx`
- `test/unit/infrastructure/api-client/decision-portfolio-api-client.test.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-022 · 고정 이름 표시 | 조건: 이름/시간이 같고 고정 개정이 다른 평가가 있는 경우입니다.<br>행동: X01 목록을 읽습니다. | 고정 당시 이름·기간·저장 시각과 안정적인 구분으로 평가를 구별합니다. | view/DOM 시험으로 확인합니다. |
| UXA-023 · 선택 보존 | 조건: 선택·비교 평가가 현재 페이지 밖에 있는 상태입니다.<br>행동: 다음 페이지·새로고침·고정 URL을 엽니다. | ID+지문 쌍이 유지되고 최신 평가를 자동 선택하지 않습니다. | client/Next 여정으로 확인합니다. |
| UXA-024 · 문서 불변 | 조건: 표시 DTO를 추가하기 전후입니다.<br>행동: 기존 평가를 다시 읽습니다. | 저장 document·fingerprint·세 형식 결과와 현재 권리 검사가 그대로입니다. | SQL/hash 회귀를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 고정 이름 투영과 X01 실제 표시를 연결했습니다. 저장 목록 밖 선택·비교에서도 원문·지문을 유지하며 긴 이름을 구분합니다.

## UXP-09 · S 화면 이동 목록을 그룹 메뉴로 변경

- [x] 로컬 수용 확인 · 단계 P2 · 규모 중간 · 담당 탐색 UI · 문제 U02
- 선행: UXP-02

**목적:** 11개 목적지를 보존하면서 모바일의 첫 판단 내용 앞을 비웁니다.

**소유·수정 경계**

- `src/app/enterprise/server-workspace-client.tsx`
- `src/app/enterprise/server/server-workspace-types.ts`
- `src/presentation/enterprise/enterprise-shell.tsx`
- NEW · `src/presentation/enterprise/server-screen-navigation.tsx`

**RED:** 11개 링크의 도달성·현재 항목·키보드 확정·문맥 query의 기존 동작을 먼저 고정합니다.

**GREEN:** 라벨이 있는 펼침 메뉴와 3개 그룹의 실제 링크를 사용합니다. 현재 화면과 aria-current를 표시하고 메뉴 닫기·초점 복귀를 구현합니다.

**REFACTOR:** 현대 D01-D04/X01와 S route를 합치지 않고 기존 screenNames·enterpriseContextHref를 재사용합니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/route-shell.test.tsx`
- `test/e2e/enterprise-ui-v6v7/shell-context.spec.ts`
- NEW · `test/unit/presentation/enterprise/server-screen-navigation.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-025 · 두 번 이동 | 조건: 미저장 변경이 없는 390px S 화면입니다.<br>행동: 화면 이동을 열고 목적지를 누릅니다. | 2회 선택으로 11개 중 어느 화면에도 이동하며 기본 상태에 11개 링크가 펼쳐져 있지 않습니다. | 모바일 브라우저에서 확인합니다. |
| UXA-026 · 키보드 확정 | 조건: S 메뉴가 접힌 상태입니다.<br>행동: Enter/Space로 열고 Tab/Enter로 목적지를 선택합니다. | 탐색만으로 이동하지 않고 현재 항목·이름을 읽을 수 있으며 닫으면 초점이 복귀합니다. | 키보드로 브라우저에서 확인합니다. |
| UXA-027 · 문맥 유지 | 조건: 조직/mode·서비스 개정·기간·비용 기준이 있는 주소입니다.<br>행동: S 목적지 링크를 만듭니다. | 허용된 typed context를 보존하고 다른 scope/무관한 query를 무조건 복제하지 않습니다. | route 단위 검사와 Next에서 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 3개 그룹·11개 목적지·현재 위치·키보드·모바일 이동을 확인했습니다. 공통 바로가기의 실제 겹침 RED 뒤 위치를 수정하고 Main 영향도 확인했습니다.

## UXP-10 · 새 메뉴의 미저장 이동 취소 보호

- [x] 로컬 수용 확인 · 단계 P2 · 규모 중간 · 담당 탐색 UI·투자 UI · 문제 U02, U01
- 선행: UXP-07, UXP-09

**목적:** 새 메뉴를 통한 이동에서 편집값이 조용히 사라지지 않게 합니다.

**소유·수정 경계**

- `src/app/enterprise/server/server-investment-panel.tsx`
- `src/app/enterprise/server-workspace-client.tsx`
- `src/presentation/enterprise/screen-dialog.tsx`
- `src/app/enterprise/server/server-workspace-session.ts`

**RED:** dirty 상태의 후보/이름 입력 뒤 메뉴 이동과 취소·저장 뒤 이동의 차이를 실패 시험으로 고정합니다.

**GREEN:** 이 작업이 담당하는 이동에서 '계속 편집'과 '변경 버리고 이동'을 제시합니다. 취소하면 입력/초점을 유지하고 저장 참조 복원에는 기존 serverRef를 사용합니다.

**REFACTOR:** 모든 브라우저 이동에서 draft를 자동 복원한다고 약속하지 않습니다. 새 localStorage/영구 초안 저장을 추가하지 않습니다.

**시험·검토 위치**

- NEW · `test/unit/presentation/enterprise/server-draft-navigation.test.tsx`
- `test/e2e/enterprise-ui-v6v7/journeys.spec.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-028 · 이동 취소 | 조건: 미저장 투자 초안에서 새 메뉴를 선택한 상태입니다.<br>행동: '계속 편집'을 선택합니다. | URL·이름·후보·업무 설정이 유지되고 원래 조작점으로 초점이 돌아갑니다. | UI/브라우저에서 확인합니다. |
| UXA-029 · 명시적 폐기 | 조건: 미저장 초안에서 이동을 확인하는 상태입니다.<br>행동: '변경 버리고 이동'을 선택합니다. | 추가 저장 없이 목적지로 이동하며 과거 고정 기록은 바뀌지 않습니다. | 네트워크와 Next에서 확인합니다. |
| UXA-030 · 보존 범위 명시 | 조건: 직접 URL/새로고침/뒤로가기를 시험하는 경우입니다.<br>행동: 저장된 고정 참조를 다시 엽니다. | 저장 참조는 복원하되 모든 이동에서 미저장 초안을 복원하는 기능이 완료됐다고 주장하지 않습니다. | 브라우저와 인수인계에서 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 실제 입력 화면에서 메뉴 취소 뒤 URL·이름·후보 포함·참조·규모·초점을 보존했습니다. 새 메뉴 밖 전역 이동 보호로 확대하지 않습니다.

## UXP-11 · 공동 결과·상태·그래프 용어 통일

- [x] 로컬 수용 확인 · 단계 P3 · 규모 작음 · 담당 문구·판단 UI · 문제 U03
- 선행: UXP-01

**목적:** 재무·업무 사용자가 원가 분모와 상태를 설명할 수 있도록 합니다.

**소유·수정 경계**

- `src/presentation/enterprise/decision-review-screen.tsx`
- `src/presentation/enterprise/supply-chain-followup-comparison.tsx`
- `src/presentation/enterprise/supply-chain-display-labels.ts`
- `src/presentation/enterprise/decision-portfolio-screen.tsx`

**RED:** 동일 모집단의 직접 joint·누락·분모 0·미확인·요청/건·현금 분리를 다루는 fixture에서 기존 수치/상태를 고정합니다.

**GREEN:** 사용자에게 노출되는 joint/G08/G09/unknown을 문맥별 설명으로 바꿉니다. 원문 key·enum·format·지문은 유지합니다.

**REFACTOR:** 의미가 같은 곳에서만 공통 라벨을 재사용하고 비용/품질/권리의 unknown을 하나로 합치지 않습니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/supply-chain-decision-review-consumer.test.tsx`
- `test/unit/presentation/enterprise/supply-chain-followup-comparison.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-031 · 분모 설명 | 조건: 공동 충족 원가/건수를 표시하는 경우입니다.<br>행동: D03/D04를 읽습니다. | 같은 모집단의 직접 관측·품질과 서비스 기준·누락·단위가 드러납니다. | 의미를 확인하는 fixture와 문구 검토로 확인합니다. |
| UXA-032 · 원값 보존 | 조건: 0·음수·미확인·분모 0 사례가 있는 경우입니다.<br>행동: 라벨 수정 전후를 비교합니다. | 금액/단위/원값·null/0·현금/기간 원가가 그대로입니다. | DOM 값의 회귀를 확인합니다. |
| UXA-033 · 내부 용어 위치 | 조건: X01 제목·일반 안내를 확인하는 경우입니다.<br>행동: 해당 화면과 근거 상세를 읽습니다. | 설명 없는 G번호/joint는 일반 표현에서 빠지고 추적 원문은 상세에 남습니다. | 화면을 검토합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** D03/D04의 공동 충족·분모와 S 내부 상태 설명을 정리했습니다. 가정 계약·미확인을 체결·0으로 바꾸지 않고 원 enum을 상세에 보존합니다.

## UXP-12 · 근거 상세와 이름 표시 규칙 정리

- [x] 로컬 수용 확인 · 단계 P3 · 규모 중간 · 담당 문구·판단 UI · 문제 U03
- 선행: UXP-08, UXP-11

**목적:** 기술 근거를 잃지 않으면서 기본 화면의 해석 부담을 줄입니다.

**소유·수정 경계**

- `src/presentation/enterprise/decision-portfolio-screen.tsx`
- `src/presentation/enterprise/supply-chain-followup-comparison.tsx`
- `src/app/enterprise/decision-supply-chain-comparison.tsx`

**RED:** 선택·비교·follow-up의 동일 원문과 drawer의 권리 회수·projection 교체에 관한 반례를 작성합니다.

**GREEN:** format/version/engine/지문·G번호는 라벨이 있는 상세에 정리하고 업무 이름·기간·현재 상태를 앞에 둡니다.

**REFACTOR:** 클라이언트에서 재계산하거나 명칭을 추정하지 않고 기존 상세·접근 검사를 재사용합니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/decision-portfolio-screen.test.tsx`
- `test/unit/presentation/enterprise/supply-chain-followup-comparison.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-034 · 기술 원문 보존 | 조건: 상세에 있는 기술 참조가 필요한 경우입니다.<br>행동: 근거 상세를 엽니다. | 원래 ID/지문/형식/엔진을 정확히 읽을 수 있으며 수정 필드가 아닙니다. | DOM과 원문을 대사합니다. |
| UXA-035 · 정확한 대상 | 조건: 선택 평가와 비교 평가가 다른 경우입니다.<br>행동: 각 근거를 엽니다. | 각각의 고정 이름·기간·참조를 표시하고 혼합하지 않습니다. | UI 상태 시험으로 확인합니다. |
| UXA-036 · 권리 변경 | 조건: 상세가 열린 동안 권리가 회수되거나 평가가 교체된 경우입니다.<br>행동: 새 조회 결과를 적용합니다. | 이전 민감 이름/금액/상세가 남지 않습니다. | client 회귀를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 고정 지문·형식·원값을 유지한 상세의 Enter/Escape·초점 복귀와 인쇄 범위를 확인했습니다. 기술 원문이 모두 사라졌다고 표현하지 않습니다. 2026-10-14 독립 감사: 서로 다른 고정 이름과 서버 생성 지문을 가진 두 평가의 상세를 구별하는 검증이 필요합니다.

**2026-10-14 후속 확인:** [실제 브라우저 종료 근거](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/browser-verification-gaps-closure.json)와 독립 의미 대사에서 직접 근거를 확인했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질·고객·운영 완료로 확대하지 않습니다.

## UXP-13 · D02 표시 전용 판단 요약 모델

- [x] 로컬 수용 확인 · 단계 P3 · 규모 중간 · 담당 문구·판단 UI · 문제 U04
- 선행: UXP-02, UXP-11

**목적:** 서버 판정에서 확인 범위·미충족·미확인·다음 확인을 읽기 쉬운 표시로 만듭니다.

**소유·수정 경계**

- `src/application/enterprise/dtos/supply-chain-comparison.ts`
- `src/app/enterprise/decision-supply-chain-comparison.tsx`
- NEW · `src/presentation/enterprise/supply-chain-decision-summary.ts`

**RED:** eligible/excluded/pending·checks pass/fail/unknown·requiredConstraints·missingEvidence-only·rank null의 fixture를 먼저 작성합니다.

**GREEN:** 같은 projection의 상태를 그룹으로 설명하는 순수 표시 함수를 작성합니다. cost/eligibility/rank를 재계산하지 않습니다.

**REFACTOR:** 중복 조건은 같은 대안·같은 의미일 때만 묶고 원인별 상세 연결은 보존합니다.

**시험·검토 위치**

- NEW · `test/unit/presentation/enterprise/supply-chain-decision-summary.test.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-037 · 판정 무변경 | 조건: 서버의 세 eligibility·rank null·부분 원가가 주어진 경우입니다.<br>행동: 요약을 만듭니다. | 서버 판정/순위/금액/selectionRecommended:false가 바뀌지 않습니다. | 표시 함수 시험으로 확인합니다. |
| UXA-038 · 필수 차이 | 조건: 위반 조건과 미확인 조건이 함께 있는 경우입니다.<br>행동: 요약을 만듭니다. | 미충족과 미확인을 구분하고 missingEvidence-only도 누락하지 않습니다. | 혼합 상태 fixture로 확인합니다. |
| UXA-039 · 빈 상태와 0 구분 | 조건: rows 없음·실제 0·unknown·분모 0 사례가 있는 경우입니다.<br>행동: 요약을 읽습니다. | 각각 별도 상태이며 가상 후보·가상 금액·분모 계산을 만들지 않습니다. | 경계 fixture로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 같은 projection의 판단·신호를 분류합니다. 새 원가·순위·추천을 계산하지 않으며 단위 반례와 화면 회귀로 확인했습니다.

## UXP-14 · D02 요약 배치와 정확한 다음 행동

- [x] 로컬 수용 확인 · 단계 P3 · 규모 중간 · 담당 문구·판단 UI · 문제 U04
- 선행: UXP-13

**목적:** 표를 정독하기 전에 현재 판단 범위와 막힌 이유·다음 근거를 찾게 합니다.

**소유·수정 경계**

- `src/app/enterprise/decision-supply-chain-comparison.tsx`
- `src/app/enterprise/decision-supply-chain-workspace.tsx`
- `src/presentation/enterprise/decision-workspace.module.css`

**RED:** 요약의 대안 링크·이전 결과·고정 가능 상태·projection 교체 뒤 상세 초기화를 시험합니다.

**GREEN:** 상단 요약과 기존 8열 표·하단 조건 목록을 역할별로 재배치합니다. 동일 projection의 대안 상세로 이동하며 새 명령을 추가하지 않습니다.

**REFACTOR:** 이전 결과는 원래 조건과 함께 표시하고 current/frozen/previousResult의 수명을 그대로 유지합니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/decision-supply-chain-comparison.test.tsx`
- `test/unit/presentation/enterprise/decision-supply-chain-workspace.test.tsx`
- `test/e2e/token-supply-chain-ui/flows.spec.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-040 · 요약 우선 | 조건: 비교가 준비된 D02입니다.<br>행동: 데스크톱/모바일 상단을 읽습니다. | 판단 범위·막힌 조건·다음 확인이 표 전체를 정독하기 전에 식별됩니다. | 실제 화면을 관찰합니다. |
| UXA-041 · 근거 연결 | 조건: 서로 다른 대안 2개가 있는 경우입니다.<br>행동: 각 요약의 근거 보기를 선택합니다. | 선택한 대안과 같은 projectionHash의 상세만 열립니다. | UI와 Next 여정으로 확인합니다. |
| UXA-042 · 이전 결과 | 조건: 새 분석 중이거나 실패 후에 이전 결과를 표시하는 경우입니다.<br>행동: 고정 행동을 확인합니다. | 이전 조건 표지가 있고 새 조건의 현재 결과로 고정할 수 없으며 access 실패 시 제거됩니다. | workspace 회귀를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 판단 요약을 표 앞에 연결하고 기존 근거·다음 행동으로 이동합니다. 실제 Next 핵심 과업의 4단계가 통과했습니다. 2026-10-14 독립 감사: 두 대안의 이름별 상세와 실제 수신 서버 projectionHash를 직접 대조해야 합니다.

**2026-10-14 후속 확인:** [실제 브라우저 종료 근거](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/browser-verification-gaps-closure.json)와 독립 의미 대사에서 직접 근거를 확인했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질·고객·운영 완료로 확대하지 않습니다.

## UXP-15 · 공통 안내와 현재 경고의 우선순위

- [x] 로컬 수용 확인 · 단계 P3 · 규모 중간 · 담당 문구·판단 UI · 문제 U05, U04
- 선행: UXP-11, UXP-14

**목적:** 같은 안내의 반복을 줄이고 새 경고·현재 행동을 구별합니다.

**소유·수정 경계**

- `src/presentation/enterprise/decision-home-screen.tsx`
- `src/presentation/enterprise/decision-review-screen.tsx`
- `src/presentation/enterprise/decision-portfolio-screen.tsx`
- `src/app/enterprise/decision-supply-chain-comparison.tsx`

**RED:** 합성/부분/고정/선택/승인 구분에 필요한 설명을 목록으로 정리하고, 설명을 줄인 뒤 사라지는 의미가 없는지 대사합니다.

**GREEN:** 공통 문맥은 상단, 현재 판단의 제한은 본문, 기술 설명은 상세로 나눕니다. 위험·미확인 안내는 기본으로 읽게 합니다.

**REFACTOR:** 같은 사실의 중복만 제거하고 서로 다른 자료 범위·공개 이용권·실측 제한은 합치지 않습니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/decision-home-review.test.tsx`
- `test/unit/presentation/enterprise/decision-review-screen.test.tsx`
- `test/unit/presentation/enterprise/decision-supply-chain-comparison.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-043 · 사실 보존 | 조건: 합성·부분 원가·고정 평가 화면입니다.<br>행동: 안내를 정리합니다. | 모드/자료 범위/선택·승인·지급의 구분을 여전히 찾을 수 있습니다. | 의미 보존을 검토합니다. |
| UXA-044 · 경고 발견 | 조건: 상시 안내와 새 오류가 동시에 존재하는 경우입니다.<br>행동: 화면을 읽습니다. | 새 경고의 원인과 복구가 공통 설명보다 명확하게 나타납니다. | 상태 화면을 검토합니다. |
| UXA-045 · 정보 대안 | 조건: 중요한 조건을 상세로 옮기려는 경우입니다.<br>행동: 접힌 기본 상태를 확인합니다. | 결정을 막는 조건은 숨기지 않고 상세 원문으로 이어집니다. | 기본 상태 캡처로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 고정·선택·승인과 자료 범위의 경계를 유지했습니다. 독립 읽기 검토의 28/40과 모바일 안내 길이 등 잔여 P2를 함께 기록합니다.

## UXP-16 · 비활성 행동 사유 계약과 날짜 안내

- [x] 로컬 수용 확인 · 단계 P4 · 규모 중간 · 담당 상태·공통 UI · 문제 U05
- 선행: UXP-02

**목적:** 사용자가 버튼을 누를 수 없는 실제 이유를 키보드·터치에서도 읽게 합니다.

**소유·수정 경계**

- `src/presentation/enterprise/screen-primitives.tsx`
- `src/presentation/enterprise/contract-screen.tsx`
- `src/presentation/enterprise/decision-portfolio-screen.tsx`

**RED:** 날짜 없음·busy·권한·선택 없음·연결 없음에 해당하는 caller를 분류하고 잘못된 기본 사유의 반례를 고정합니다.

**GREEN:** visible reason과 aria-describedby를 연결하는 호환 가능한 props를 추가하고 영향을 받는 caller에 실제 사유를 전달합니다.

**REFACTOR:** 기본 텍스트의 전역 치환과 title만으로 해결하는 방식을 피합니다. 공통 API의 기존 행동을 보존합니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/screen-primitives.test.tsx`
- `test/unit/presentation/enterprise/ui-workspace.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-046 · 날짜 사유 | 조건: 전환 날짜가 없는 경우입니다.<br>행동: 계약 비교 버튼을 읽습니다. | 전환 시점 선택 안내가 보이고 서버 미연결로 표시되지 않습니다. | DOM과 브라우저에서 확인합니다. |
| UXA-047 · 사유 분류 | 조건: busy·권한·선택·연결 조건이 주어진 경우입니다.<br>행동: 각 비활성 행동을 읽습니다. | 사유가 실제 원인과 일치하며 처리 중에는 중복 명령이 나가지 않습니다. | caller 행렬 시험으로 확인합니다. |
| UXA-048 · 접근 가능한 이유 | 조건: 키보드/터치 사용자가 사용하는 경우입니다.<br>행동: 비활성 버튼 주변 설명을 읽습니다. | title/hover 없이도 사유와 필요한 행동을 확인할 수 있습니다. | 키보드·터치 사용을 관찰합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 실제 caller의 원인별 visible reason과 날짜 설명을 대사했습니다. 160 caller·40파일 및 투자 3사유의 확인 범위를 보존하며 모든 조합을 시험했다고 주장하지 않습니다. 2026-10-14 독립 감사: 비활성 행동의 눈에 보이는 이유를 키보드와 터치로 읽는 대표 관찰이 필요합니다.

**2026-10-14 후속 확인:** [실제 브라우저 종료 근거](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/browser-verification-gaps-closure.json)와 독립 의미 대사에서 직접 근거를 확인했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질·고객·운영 완료로 확대하지 않습니다.

## UXP-17 · S 오류의 업무 설명·기술 상세 분리

- [x] 로컬 수용 확인 · 단계 P4 · 규모 중간 · 담당 상태·공통 UI · 문제 U05
- 선행: UXP-16

**목적:** 오류 코드를 해석하지 않고 다음 복구를 선택하게 합니다.

**소유·수정 경계**

- `src/app/enterprise/server/server-workspace-session.ts`
- `src/presentation/enterprise/server-command-recovery.tsx`
- `src/presentation/platform/platform-error.ts`
- NEW · `src/presentation/enterprise/server-command-error-view.tsx`

**RED:** 401/403·409·입력 오류·결과 미확정·서버 오류별 보존/삭제/재조회/재시도 상태를 먼저 대사합니다.

**GREEN:** 기존 구조화된 오류를 업무 문장과 선택 가능한 복구로 표시하고 code/HTTP/requestId는 기술 상세로 보존합니다.

**REFACTOR:** 재시도 정책·멱등 키·자동 요청은 바꾸지 않습니다. 존재하지 않는 공통 컴포넌트를 재사용한다고 문서화하지 않습니다.

**시험·검토 위치**

- NEW · `test/unit/presentation/enterprise/server-command-error-view.test.tsx`
- `test/unit/presentation/enterprise/ui-workspace.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-049 · 원인과 복구 | 조건: 대표 오류 5종이 주어진 경우입니다.<br>행동: S 화면에 오류를 표시합니다. | 첫 문장에서 원인·보존 상태·다음 행동을 읽고 기술 값은 상세에 남습니다. | 오류 fixture와 화면에서 확인합니다. |
| UXA-050 · 충돌 | 조건: 저장 중 409가 발생한 경우입니다.<br>행동: 최신 조회와 같은 요청의 재시도를 구분합니다. | 입력을 허용 범위에서 보존하고 자동 덮어쓰기/새 키로 재시도하는 동작이 없습니다. | 명령 회귀를 확인합니다. |
| UXA-051 · 권리 회수 | 조건: 403 또는 근거 회수가 발생한 경우입니다.<br>행동: 오류 복구 화면을 엽니다. | 제한된 값을 제거하고 모든 입력을 보존한다는 거짓 문구를 표시하지 않습니다. | 권리 회수 UI에서 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 업무 오류와 기술 상세를 분리하고 기존 코드·발생 문맥을 유지했습니다. 상태별 실제 복구 행동은 UXP-18 증거와 연결합니다.

## UXP-18 · 미리보기·고정·선택·복구 상태 통합 회귀

- [x] 로컬 수용 확인 · 단계 P4 · 규모 중간 · 담당 통합·상태 UI · 문제 U01, U04, U05
- 선행: UXP-07, UXP-14, UXP-17

**목적:** 여러 UI 개선이 기존 명령·권한의 수명을 약화하지 않았음을 확인합니다.

**소유·수정 경계**

- `src/app/enterprise/server/server-investment-panel.tsx`
- `src/app/enterprise/decision-supply-chain-workspace.tsx`
- `src/presentation/enterprise/server-command-recovery.tsx`

**RED:** 초안 변경 중 확인창·느린 응답·409·응답 유실·권리 회수·같은 ID의 다른 지문을 조합한 반례를 추가합니다.

**GREEN:** 필요한 최소 상태 무효화와 stale 응답 차단을 적용하고 기존 명령 본문/키/대상 개정을 유지합니다.

**REFACTOR:** 상태마다 처리부를 중복해서 만들지 않고 명시적인 현재/이전/고정 대상 구분을 공유합니다.

**시험·검토 위치**

- `test/integration/http/enterprise/portfolio-current-decision.test.ts`
- `test/integration/http/enterprise/portfolio-state-read.test.ts`
- `test/unit/presentation/enterprise/decision-supply-chain-workspace.test.tsx`
- `test/unit/presentation/enterprise/decision-workspace-review-requests.test.tsx`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-052 · 사건 분리 | 조건: preview→저장→고정→선택 흐름입니다.<br>행동: 각 단계의 UI와 서버 기록을 비교합니다. | 고정이 선택/승인/지급으로 표시되지 않고 기존 전이만 수행합니다. | SQL/HTTP/DOM에서 확인합니다. |
| UXA-053 · 미확정 재전송 | 조건: 서버 결과의 응답이 유실된 경우입니다.<br>행동: 동일 요청을 명시적으로 재시도합니다. | 기존 키/본문으로 처리하며 중복 선택/고정이 생기지 않습니다. | 통합 반례로 확인합니다. |
| UXA-054 · 오래된 표시 차단 | 조건: scope·평가·권리가 바뀐 후 이전 응답이 도착한 경우입니다.<br>행동: 상세/버튼/요약을 확인합니다. | 이전 민감 자료가 복원되지 않고 현재 참조와 일치하지 않는 명령은 비활성입니다. | race/권리 시험으로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 응답 유실·422·409·403, 저장 성공 뒤 GET 실패와 비교 GET 실패를 구분했습니다. 실제 중복 없음과 현재 시각 합성 조합의 복구 4PASS를 확인했습니다.

## UXP-19 · 그래프 근거 선택 영역과 겹침 확인

- [x] 로컬 수용 확인 · 단계 P5 · 규모 중간 · 담당 접근성 UI · 문제 A11Y-01
- 선행: UXP-02

**목적:** 작은 점을 누르기 어려운 경우에도 정확한 대안의 근거를 열 수 있도록 합니다.

**소유·수정 경계**

- `src/presentation/enterprise/decision-analysis-graphs.tsx`
- `src/presentation/enterprise/decision-analysis-graphs.module.css`

**RED:** 근접 점·동일 좌표·200%·터치·Enter/Space에서 현재 누름 영역과 대상 선택을 실측합니다.

**GREEN:** 점 모양을 유지하며 적절한 hit 영역 또는 명시적 목록/표 선택을 제공하고 겹침 우선순위를 검증합니다.

**REFACTOR:** 전역 확대·금액 재계산 없이 기존 표 대체 보기와 desc/키보드 행동을 보존합니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/decision-analysis-graphs.test.tsx`
- `test/e2e/enterprise-ui-v6v7/native-zoom.spec.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-055 · 누름 영역 | 조건: 고립 점과 근접 점이 있는 그래프입니다.<br>행동: 실제 CSS 영역과 터치 선택을 측정합니다. | 44px 목표 또는 명확한 동등 선택 경로를 제공하고 작은 SVG 수치만으로 PASS를 판정하지 않습니다. | 기하 실측과 터치로 확인합니다. |
| UXA-056 · 겹침 정확성 | 조건: 같거나 가까운 좌표에 여러 대안이 있는 경우입니다.<br>행동: 원하는 대안을 선택합니다. | 확대한 투명 영역 때문에 다른 대안이 열리지 않고 목록/표에서 정확히 선택합니다. | 브라우저 반례로 확인합니다. |
| UXA-057 · 키보드·표 유지 | 조건: 마우스를 쓰지 않는 경우입니다.<br>행동: Enter/Space와 표의 근거 버튼을 사용합니다. | 동일 고정 근거가 열리고 focus/name/desc가 유지됩니다. | 키보드와 DOM에서 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 동일·근접 점은 정확한 표 선택으로 접근합니다. 320/390px 터치 대체·Enter/Space·Escape·초점 복귀와 같은 manifest/hash를 확인했습니다.

## UXP-20 · 긴 자료명·금액·모바일 읽기

- [x] 로컬 수용 확인 · 단계 P5 · 규모 중간 · 담당 접근성 UI · 문제 A11Y-02
- 선행: UXP-02

**목적:** 동일 접두사의 자료와 긴 이름을 구별하면서 비교 수치를 보존합니다.

**소유·수정 경계**

- `src/presentation/enterprise/portfolio-screen.tsx`
- `src/presentation/enterprise/portfolio-screen.module.css`

**RED:** 현실적인 긴 조직/자료명·공백 없는 값·같은 접두사·큰 금액/음수/0/미확인 fixture로 재현합니다.

**GREEN:** 자료명을 줄바꿈하거나 전체 이름을 읽을 수 있는 상세를 제공하고 numeric 열의 원값을 읽을 수 있게 합니다.

**REFACTOR:** 표 영역의 스크롤과 페이지 넘침을 구분하고 모든 셀에 ellipsis를 일괄 적용하지 않습니다.

**시험·검토 위치**

- `test/unit/presentation/enterprise/portfolio-screen.test.tsx`
- `test/e2e/enterprise-ui-final/screens.spec.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-058 · 이름 구분 | 조건: 같은 접두사와 다른 접미사를 가진 긴 자료 2개가 있는 경우입니다.<br>행동: 320/390px에서 읽습니다. | title/hover 없이 전체 이름을 구별합니다. | 모바일과 긴 값의 캡처로 확인합니다. |
| UXA-059 · 수치 보존 | 조건: 큰 값·음수·0·미확인 값이 있는 경우입니다.<br>행동: 표와 상세를 비교합니다. | 숫자/단위/부호를 자르거나 0과 미확인을 합치지 않습니다. | DOM과 시각 대사로 확인합니다. |
| UXA-060 · 확대 읽기 | 조건: 브라우저를 200% 확대한 경우입니다.<br>행동: 자료 표와 근거 행동을 사용합니다. | 필요한 표만 자체 스크롤하며 내용·행동이 잘리거나 페이지 밖에 숨지 않습니다. | 실제 확대 상태에서 검증합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** S/X01 긴 이름 4시험과 그래프 극단 자료, 큰 소수·음수·0·미확인·통화·실제 200%를 확인했습니다. 반응형 카드가 맞는 폭에 불필요한 스크롤을 강제하지 않습니다.

## UXP-21 · 움직임 감소와 반복 행동 피드백

- [x] 로컬 수용 확인 · 단계 P5 · 규모 작음 · 담당 접근성 UI · 문제 MOTION-01
- 선행: UXP-02

**목적:** 움직임을 줄인 설정에서 버튼의 크기 변화를 없애고 반응은 유지합니다.

**소유·수정 경계**

- `src/presentation/styles/tokens.css`

**RED:** reduced-motion과 일반 모드의 active 변환·focus·색 피드백을 실제 브라우저에서 확인합니다.

**GREEN:** 해당 reduce 규칙에서 transform도 제거하고 색·테두리·상태 문구를 유지합니다. 과도한 새 애니메이션을 추가하지 않습니다.

**REFACTOR:** 공통 토큰을 쓰는 Main/Enterprise의 시각 회귀를 한 번 대조하고 성능 벤치마크로 확대하지 않습니다.

**시험·검토 위치**

- `test/unit/presentation/components/app-shell.test.tsx`
- `test/e2e/token-supply-chain-ui/flows.spec.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-061 · 움직임 감소 | 조건: prefers-reduced-motion:reduce 설정입니다.<br>행동: 버튼을 누릅니다. | scale이 적용되지 않고 색/테두리/문구 반응은 유지됩니다. | computed style과 관찰로 확인합니다. |
| UXA-062 · 키보드 초점 | 조건: 키보드로 반복 행동을 하는 경우입니다.<br>행동: Tab/Enter를 사용합니다. | 초점이 보이고 동작/비활성 구분이 사라지지 않습니다. | 키보드로 브라우저에서 확인합니다. |
| UXA-063 · 공통 회귀 | 조건: Main과 Enterprise가 같은 토큰을 쓰는 경우입니다.<br>행동: Light/Dark에서 기본 행동을 확인합니다. | 불필요한 모션/새 패키지/레이아웃 변화 없이 일관된 반응을 제공합니다. | 대표 화면 캡처로 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** reduced-motion에서 active transform=none·transition=0을 실측했습니다. 두 테마·실제 200%의 초점과 공통 셸을 확인했고 모션 패키지는 추가하지 않았습니다. 2026-10-14 독립 감사: Main의 Dark 상태에서도 공통 행동과 레이아웃을 직접 확인해야 합니다.

**2026-10-14 후속 확인:** [실제 브라우저 종료 근거](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/browser-verification-gaps-closure.json)와 독립 의미 대사에서 직접 근거를 확인했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질·고객·운영 완료로 확대하지 않습니다.

## UXP-22 · 집중 회귀와 읽기 권한·호환 대사

- [x] 로컬 수용 확인 · 단계 P6 · 규모 중간 · 담당 통합 · 문제 ALL
- 선행: UXP-08, UXP-10, UXP-12, UXP-15, UXP-18, UXP-19, UXP-20, UXP-21

**목적:** 개별 수정 결과를 세 형식·과거 자료·권한·이벤트 관점에서 묶어 확인합니다.

**소유·수정 경계**

- `test/integration/application/enterprise/decision-portfolio-workflow-view.test.ts`
- `test/integration/db/enterprise/supply-chain-portfolio-artifact-storage.test.ts`

**RED:** 변경 전 허용/거부·old-document/hash·GET 무쓰기 oracle을 고정하고 기존 실패 ID와 분리합니다.

**GREEN:** 변경 범위의 단위·SQL/HTTP 검사를 승인된 runner로 직렬 실행하고 실제 exit/결과를 수집합니다.

**REFACTOR:** 중복 실행 횟수를 성과로 세지 않고 원인이 있는 반례와 중복되지 않는 시험으로 정리합니다.

**시험·검토 위치**

- `test/integration/application/enterprise/decision-portfolio-view.test.ts`
- `test/integration/http/enterprise/investment-portfolios-api.test.ts`
- `test/unit/application/enterprise/supply-chain-portfolio-reference.test.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-064 · 세 형식 회귀 | 조건: 과거 legacy/workflow와 현재 supply-chain이 있는 경우입니다.<br>행동: 조합 조회/저장/고정을 실행합니다. | 원래 결과·지문·권한·구형 읽기가 유지됩니다. | 통합 회귀를 확인합니다. |
| UXA-065 · 조직 격리 | 조건: 조직/mode와 권리 회수의 반례가 있는 경우입니다.<br>행동: 조회·재시도·다음 목록을 실행합니다. | 이름/금액/참조가 다른 scope로 노출되지 않습니다. | SQL/HTTP 회귀를 확인합니다. |
| UXA-066 · 시험 증거 | 조건: 집중 회귀가 끝났거나 guard로 중단된 경우입니다.<br>행동: 결과 원장을 작성합니다. | 실제 명령/exit/source/runID와 PASS/FAIL/미실행을 구분합니다. | evidence index를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 읽기 권한·형식·원문·지문·저장 명령의 집중 회귀와 독립 코드 APPROVE·구조 CLEAR를 연결했습니다. 전체 품질 결과는 별도 원장을 따릅니다. 2026-10-14 독립 감사: workflow 조합 저장·고정·권리 반례의 실제 완료 로그를 연결해야 합니다.

**2026-10-14 후속 확인:** 실제 회귀21개와 [독립 의미 대사](../../operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/acceptance-semantic-followup-010-064.md)로 직접 근거 공백을 보완했습니다. 원 조건과 이전 감사 기록을 보존하며 전체 품질은 완료하지 않았습니다.

## UXP-23 · 실제 브라우저 여정·기기·키보드 검증

- 상태: in_progress

- [ ] 로컬 수용 확인 · 단계 P6 · 규모 중간 · 담당 통합·접근성 · 문제 ALL
- 선행: UXP-22

**목적:** 신규 결정 화면과 기존 S 화면을 같은 소스의 실제 Next 합성 환경에서 검증합니다.

**소유·수정 경계**

- `test/support/token-supply-chain-ui-playwright.config.ts`
- `test/support/enterprise-ui-next-http-entry.ts`

**RED:** 05 문서의 여정 J01-J10·기기/상태 행렬을 구현 전에 고정하고 현재 결함의 재현 기록을 저장합니다.

**GREEN:** 허용된 격리 Next+SQL 환경에서 핵심 여정·Light/Dark·키보드·확대·긴 값을 확인합니다. 모형 harness를 제품 Next 검증으로 표시하지 않습니다.

**REFACTOR:** 요청 크기/실측 크기와 세션 소유권·정상 종료·설정 복원을 기록하며 실패 시에만 원인에 따라 재검사합니다.

**시험·검토 위치**

- `test/e2e/token-supply-chain-ui/flows.spec.ts`
- `test/e2e/enterprise-ui-v6v7/journeys.spec.ts`
- `test/e2e/enterprise-ui-v6v7/shell-context.spec.ts`

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-067 · 핵심 여정 | 조건: 같은 동결 소스·실제 Next 합성 DB가 주어진 경우입니다.<br>행동: J01-J10을 수행합니다. | 선택/저장/이동/근거/복구가 실제 HTTP와 일치하고 전체 결과를 기록합니다. | Next 여정으로 확인합니다. |
| UXA-068 · 화면 행렬 | 조건: 320/390/768/1440/1920과 확대·테마가 주어진 경우입니다.<br>행동: 행렬별 캡처/실측을 수행합니다. | 요청 viewport와 실측 폭을 둘 다 기록하고 잘림/넘침/초점/대비를 확인합니다. | 브라우저에서 측정합니다. |
| UXA-069 · 안전 종료 | 조건: 이번 검증의 server/DB가 실행된 경우입니다.<br>행동: 소유 실행을 정상 종료합니다. | 자기 PID/DB만 정리하고 보존 자료·다른 서버·원래 설정을 유지합니다. | 종료/복원 증거를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 실제 Next 기능·복구·5폭×2테마 30행·Chrome 200%·극단 자료를 확인했습니다. axe 자동 판정 불가 3규칙과 OOM/수동 중지 기록을 보존합니다. 2026-10-14 fd4c5b66/PID280876 소유 서버는 exit0으로 정상 종료했고 합성 DB close 1회와 tsconfig.json·next-env.d.ts 원문 해시 복원을 확인했습니다. 83391279 서버의 OOM exit134와 정상 DB close 미검증 기록은 예외로 보존합니다. 새 e3da5435 소유 서버는 현재 실행 중이므로 해당 실행의 정상 종료·복원 증거를 기다리며 in_progress를 유지합니다. 디자인 점수는 이 안전 종료 기준의 판정 근거가 아닙니다. 2026-10-14 독립 감사: 현재 동결 소스의 J01-J10 전체 완료 결과와 보강한 직접 assertion이 필요합니다. 후속 표시·그리드·fixture 수정 뒤 현재 소스의 화면 행렬과 확대를 재검증해야 합니다.

## UXP-24 · 독립 디자인 재평가와 사용자 과업 확인

- 상태: in_progress

- [ ] 로컬 수용 확인 · 단계 P6 · 규모 중간 · 담당 디자인 검토 · 문제 ALL
- 선행: UXP-23

**목적:** 자동 검사와 별도로 업무 이해·정보 순서·접근성을 독립 평가합니다.

**소유·수정 경계**

- `docs/plans/uiux-diagnostic-improvements/02-screen-and-interaction-spec.md`

**RED:** 25/40의 범위와 P1/P2를 새 화면에 대응시키고 동일 범위가 아닌 점수는 추세로 비교하지 않습니다.

**GREEN:** 새 Design Autopilot 검사 후 격리된 A/B critique·사실/한국어 검토를 진행하고 실제 사용자 평가 유무를 구분합니다.

**REFACTOR:** 점수와 개별 결함의 중요도를 분리하고 새 화면/S 화면별 잔여 문제를 남깁니다.

**시험·검토 위치**

- 코드 시험 대신 문서·해시·실행 기록을 대사합니다.

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-070 · 디자인 기준 | 조건: 동일하게 명시한 범위를 재평가하는 경우입니다.<br>행동: 독립 A/B와 사실/문구 검토를 수행합니다. | 28/40 이상이며 P0/P1 미해결 0건을 충족하거나 미달 이유를 남깁니다. | critique와 문제 대사로 확인합니다. |
| UXA-071 · 과업 관찰 | 조건: 평가 담당자 또는 참여 가능한 실제 사용자가 있는 경우입니다.<br>행동: 어떤 평가·어떤 미확인·다음 행동인지 설명합니다. | 틀린 승인/총원가/실측 주장 없이 과업을 완료하고 실제 사용자가 없는 경우 그 한계를 명시합니다. | 관찰 기록을 확인합니다. |
| UXA-072 · 기계와 판단 분리 | 조건: 탐지 0건 또는 일부 PASS가 나온 경우입니다.<br>행동: 최종 상태를 작성합니다. | a11y/사용자 만족/전체 기능 인증으로 확대하지 않고 DA가 실제 최종 판정합니다. | gate와 보고서를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 독립 A/B는 28/40, P0/P1 미해결 0건입니다. 실제 사용자 관찰 0명이며 DA는 마지막 craft 수록 오류가 있는 DELIVERED_WITH_LIMITATIONS입니다. 최신 별도 확인을 최종 게이트 성공으로 바꾸지 않습니다. 앞의 28/40·P0/P1 0건은 이전 평가 이력입니다. 2026-10-14 새 독립A/B의26/40·P1두건으로 현재 디자인 기준은 FAIL입니다. 자동30캡처·5과업PASS와 합산하지 않습니다. 공식repair는 실제수리0회에서 검사이력0→0→2로stalled를 반환했고 해당run을BLOCKED로1회마감했습니다. 기록을고치지않고 승인된계획의별도로컬수리를준비합니다. 이 26/40·P1 두 건은 별도 로컬 수리 전 결과입니다. 수리 후 같은 범위의 새 독립 디자인 평가는 아직 수행하지 않았습니다. 원 then의 미달 이유 기록과 디자인 통과를 구분하며 현재 상태는 in_progress입니다.

## UXP-25 · 전체 품질 명령과 기존 실패의 별도 판정

- [ ] 로컬 수용 확인 · 단계 P6 · 규모 중간 · 담당 통합 · 문제 ALL
- 선행: UXP-22, UXP-23

**목적:** 제품 완료 주장에 필요한 품질을 지키며 기존 실패를 숨기지 않습니다.

**소유·수정 경계**

- `package.json`
- 읽기·계약 확인만 · `docs/plans/token-supply-chain-optimization/11-known-limitations.md`

**RED:** 기존 336/41/3·coverage 미실행·성능 중단을 기준선으로 고정하고 새 품질 명령의 자원 조건을 확인합니다.

**GREEN:** 05 문서의 11개 공통 명령을 허용된 runner로 실행 가능한 범위에서만 수행합니다. 실행 불가/기존 실패/신규 회귀를 분리합니다.

**REFACTOR:** 이 계획은 성능 반복이나 41개 전체 수리로 확대하지 않습니다. 전체 게이트가 미완료인 경우 로컬 수정 확인과 전체 품질 완료를 구분합니다.

**시험·검토 위치**

- 코드 시험 대신 문서·해시·실행 기록을 대사합니다.

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-073 · 품질 명령 | 조건: 저장 guard를 통과하고 실행 허용 조건이 주어진 경우입니다.<br>행동: 11개 공통 품질 명령을 검토/실행합니다. | 명령별 실제 결과 또는 미실행 이유가 있으며 일부 PASS를 전체 PASS로 바꾸지 않습니다. | quality matrix를 확인합니다. |
| UXA-074 · 기존 실패 | 조건: 동일 ID의 기존 실패와 신규 실패가 존재하는 경우입니다.<br>행동: source/fixture를 대조합니다. | 새 회귀는 해결 대상으로 분리하고 기존 41개 전체 수리를 자동 재개하지 않습니다. | failure delta를 확인합니다. |
| UXA-075 · 보류 준수 | 조건: coverage/플랫폼/빌드 전검사가 실패한 경우입니다.<br>행동: 게이트를 판정합니다. | 예약 축소/삭제/상한 확대 없이 멈추고 완료 표시를 보류합니다. | 미실행/guard 증거를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 11개 공통 명령의 실제 결과와 미실행 사유는 quality-matrix.json을 기준으로 갱신합니다. 이전 전체 실패와 UI의 국소 통과는 구분합니다.

## UXP-26 · 증거·원장·인수인계와 반영 검토

- [ ] 로컬 수용 확인 · 단계 P6 · 규모 중간 · 담당 통합 · 문제 ALL
- 선행: UXP-24, UXP-25

**목적:** 다음 담당자가 무엇이 바뀌었고 무엇을 확인하지 못했는지 재현할 수 있게 합니다.

**소유·수정 경계**

- `docs/plans/PLAN_uiux-diagnostic-improvements.md`
- `HANDOFF.md`
- `docs/plans/uiux-diagnostic-improvements/task-ledger.json`

**RED:** 78개 기준의 주증거 누락·중복 ID·보류의 PASS 승격·보호 파일 변경을 대사합니다.

**GREEN:** 변경 파일/검사 명령/source 해시/스크린샷/잔여 제한/복원 기준을 보고서로 정리하고 작업별 상태와 Notes를 갱신합니다.

**REFACTOR:** 기존 계획/진단/스냅샷은 보존하고 정확한 새 문서만 연결합니다. 운영 반영은 별도로 명시적 승인을 받은 뒤의 행동으로 남깁니다.

**시험·검토 위치**

- 코드 시험 대신 문서·해시·실행 기록을 대사합니다.

| 기준 | 조건·행동 | 기대 결과 | 확인 방법 |
| --- | --- | --- | --- |
| UXA-076 · 추적 완결 | 조건: 26개 작업·78개 기준의 결과가 준비된 경우입니다.<br>행동: 원장/추적표/근거를 대사합니다. | 모든 기준에 주증거 또는 미완료 사유가 있고 기존 계획 상태를 오염시키지 않습니다. | 문서와 ID를 검증합니다. |
| UXA-077 · 보존과 복원 | 조건: 작업별 diff와 기존 dirty가 있는 경우입니다.<br>행동: 변경 범위와 되돌리기 절차를 정리합니다. | 자기 변경만 대상으로 하며 reset/clean/일괄 restore가 없습니다. | diff와 복원 기록을 확인합니다. |
| UXA-078 · 반영 경계 | 조건: 로컬 결과를 전달하는 경우입니다.<br>행동: 사용자에게 완료와 제한을 보고합니다. | main/branch/tag push·운영 DB·환경·배포는 별도로 명시적 승인을 받지 않고 실행하지 않습니다. | 최종 인수인계를 확인합니다. |

**완료 증거:** 위 기준별 결과와 주증거 경로를 acceptance.json에 연결합니다. 코드가 있거나 계획 체크박스를 채웠다는 이유만으로 검증 완료로 표시하지 않습니다.

**Notes & Learnings:** 원장·추적표·최종 보고서·인수인계에서 수용 증거와 잔여 제한을 연결합니다. 실제 고객·push·운영 반영과 관련 없는 성능/RAG 중단은 유지합니다. 2026-10-14 독립 감사: 진행 중 coverage의 고정 출력 세 곳 복원과 보호 파일156개 최종 대사를 기다립니다.
