# 04 상세 작업 명세

[전체 구현계획](../PLAN_enterprise-decision-workflow-implementation.md)의 실행 카드입니다. 모든 작업은 작성 시점에 planned입니다. 기존 기능의 재사용 여부와 실제 검증은 착수 후 증거로 갱신합니다.

기존 파일은 현재 통합 worktree에서 존재를 확인한 출발점입니다. 제안 파일은 미생성 경로이며, 기존 책임과 겹치면 새 파일을 만들지 않고 통합합니다. 본문의 RED/GREEN은 앞으로 수행할 절차입니다.

작업별 시험은 [검증·운영 계약](06-verification-and-rollout.md)의 Q0~Q5와 [연결표](acceptance-map.csv)를 함께 적용합니다. 파일 참조는 저장소 루트 기준입니다.

## DWI-32 실행 계획과 실제 적용 증거

- [ ] 완료 — 상태: `in_progress`. 단계: M6 실행·성과·확장. 책임: 실행·백엔드 담당.
- 착수 선행: DWI-04, DWI-29
- 연결: 기존 E06-1, E06-4, E07-6 / 요구 R12, R13 / 주 수용 기준 DBE-35.
- 화면: D04. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/observation-record.ts](../../../src/domain/enterprise/observation-record.ts)
- 기존: [src/application/enterprise/use-cases/observations.ts](../../../src/application/enterprise/use-cases/observations.ts)
- 제안: `src/domain/enterprise/decision-execution-plan.ts`
- 제안: `src/application/enterprise/use-cases/manage-decision-execution.ts`
- 제안: `test/unit/domain/enterprise/decision-execution-plan.test.ts`

**작업·계약 영향**

실행 계획은 결정·대안·적용 대상·예정일·담당자·성공/중단 기준을 참조합니다. planned/in_progress/applied/observing/completed/failed/cancelled/rolled_back을 정의하고 실제 변경 증거는 별도 불변 관측으로 저장합니다.

**RED: 먼저 실패를 확인할 조건**

승인만 존재, 예정일 경과, 일부 적용, 배포 실패, 적용 뒤 롤백을 시험합니다. 승인이나 예정일만으로 applied/completed가 되거나 completed를 편익 성공으로 표시하면 실패합니다.

**GREEN과 REFACTOR**

합성 실행 feed를 동일 관측 포트로 연결합니다. 실제 외부 배포 시스템을 호출하거나 구매·계약을 실행하지 않습니다. 정정은 새 관측으로 남기고 이전 실제 적용 시점을 보존합니다.

**완료 기준과 증거**

선택·계획·실제 적용·관측 완료를 각각 조회할 수 있습니다. 실제 적용 증거가 없는 안건은 실행 예정/확인 필요로 남습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-32/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 승인·현금 검토·실행 증거: 기존 workflow 저장과 불변 실행 관측을 연결했습니다. 계획·적용 증거·상태 전이를 분리하며 정정·실패·관측 종료·롤백·현재 권리·감사 rollback을 검증했습니다. 0073은 격리 DB에만 적용했습니다. 단일 업무 외 대상, 자동 feed와 D04 화면은 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 따르며 전체 완료 체크는 보류합니다.

## DWI-33 실행 시점과 모집단을 맞춘 실적 비교

- [ ] 완료 — 상태: `in_progress`. 단계: M6 실행·성과·확장. 책임: 관측·도메인 담당.
- 착수 선행: DWI-17, DWI-32
- 연결: 기존 E06-1, E06-2, E06-3 / 요구 R09, R10, R13 / 주 수용 기준 DBE-37.
- 화면: D04. 그래프: G07.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/actuals-comparison.ts](../../../src/domain/enterprise/actuals-comparison.ts)
- 기존: [src/domain/enterprise/measurement.ts](../../../src/domain/enterprise/measurement.ts)
- 기존: [src/application/enterprise/use-cases/observations.ts](../../../src/application/enterprise/use-cases/observations.ts)
- 제안: `test/unit/domain/enterprise/decision-followup-cohort.test.ts`

**작업·계약 영향**

계획 대비 실적을 실제 적용일·적용 비율·비교 cohort·완료 결과 단위·부분 기간으로 맞춥니다. 원래 계획과 비교용 조정 기준을 나란히 보존합니다. 청구·공수·품질이 다른 주기로 도착한 상태를 표시합니다.

**RED: 먼저 실패를 확인할 조건**

한 달 지연, 중간 적용, 수요 변화, 모집단 변경, 확정 청구 지연을 시험합니다. 기간 차이를 비용 절감으로 단정하거나 조정 기준으로 원래 계획을 덮어쓰면 실패합니다.

**GREEN과 REFACTOR**

같은 cohort의 비용·성공 건수·사람 시간을 비교하고 불일치 구간은 비교 제한으로 둡니다. 회계 확정과 운영 관측을 분리하며 인과 효과는 별도 설계 없는 전후 차이로 확정하지 않습니다.

**완료 기준과 증거**

G07과 비교 표의 값·기간·cohort가 일치합니다. 지연/부분/누락 이유와 원래 계획에 대한 차이가 함께 남습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-33/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 전체 구현 재개: 신규 계산·귀속·화면·조회 모듈을 병렬로 구현하고 있습니다. 단위 시험과 실제 SQL·브라우저 검증의 범위를 구분한 [진행 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다. 저장 어댑터와 전체 흐름 검증이 남아 있어 완료 체크는 보류합니다.

## DWI-34 가치 확인과 후속 검토 조건

- [ ] 완료 — 상태: `in_progress`. 단계: M6 실행·성과·확장. 책임: 가치·도메인 담당.
- 착수 선행: DWI-24, DWI-33
- 연결: 기존 E06-3, E06-4 / 요구 R07, R11, R12 / 주 수용 기준 DBE-36.
- 화면: D01, D04. 그래프: G07.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/realized-value.ts](../../../src/domain/enterprise/realized-value.ts)
- 기존: [src/domain/enterprise/review-condition.ts](../../../src/domain/enterprise/review-condition.ts)
- 기존: [src/domain/enterprise/redeployment-plan.ts](../../../src/domain/enterprise/redeployment-plan.ts)
- 제안: `test/unit/domain/enterprise/decision-value-followup.test.ts`

**작업·계약 영향**

운영 시간 확보·재배치·현금 감소·잠재 가치·재무 확인을 구분합니다. 합성 관측은 시연상 실제 역할의 사건일 뿐 고객 실현 성과가 아닙니다. 조건 미달·품질 악화·가정 변화에서 후속 안건을 연결합니다.

**RED: 먼저 실패를 확인할 조건**

합성 잠재 인력 가치를 finance_confirmed로 요청, 같은 성과를 여러 안건에 중복 귀속, 조건 반복 도달을 시험합니다. 합성 성과를 확정하거나 후속 안건을 매 조회마다 만들면 실패합니다.

**GREEN과 REFACTOR**

현재 realized-value 방어 규칙을 재사용하고 가치 귀속 기준과 검토 권한을 유지합니다. 후속 신호는 원인·관측 revision·정책 key로 중복을 막습니다.

**완료 기준과 증거**

합성 재무 확정 요청은 거부되고 잠재 가치·운영 지표는 구분됩니다. D04에서 D01의 새 검토로 연결되며 이전 결정은 보존됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-34/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 전체 구현 재개: 신규 계산·귀속·화면·조회 모듈을 병렬로 구현하고 있습니다. 단위 시험과 실제 SQL·브라우저 검증의 범위를 구분한 [진행 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다. 저장 어댑터와 전체 흐름 검증이 남아 있어 완료 체크는 보류합니다.

## DWI-35 D04 실행·성과 화면과 재검토

- [ ] 완료 — 상태: `in_progress`. 단계: M6 실행·성과·확장. 책임: 프런트엔드 담당.
- 착수 선행: DWI-31, DWI-33, DWI-34
- 연결: 기존 E07-6, E06-4 / 요구 R01, R08, R12 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D04. 그래프: G07.

**현재 코드와 제안 파일**

- 기존: [src/presentation/enterprise/actuals-screen.tsx](../../../src/presentation/enterprise/actuals-screen.tsx)
- 기존: [src/presentation/components/side-drawer.tsx](../../../src/presentation/components/side-drawer.tsx)
- 제안: `src/application/enterprise/use-cases/read-decision-follow-up.ts`
- 제안: `src/presentation/enterprise/decision-followup-screen.tsx`
- 제안: `test/unit/presentation/enterprise/decision-followup-screen.test.tsx`

**작업·계약 영향**

선택·승인·실행·관측의 시간 흐름과 G07을 제공합니다. 실제 적용 범위, 현재 비교 가능 구간, 비용/시간/품질 차이, 추가 관측, 유지·확대·축소의 재검토 행동을 배치합니다.

**RED: 먼저 실패를 확인할 조건**

승인 뒤 미실행, 부분 적용, 실패/롤백, 청구 지연, 합성 가치, 역할 제한을 시험합니다. 한 개의 녹색 완료 표식으로 모든 상태를 합치면 실패합니다.

**GREEN과 REFACTOR**

기존 actuals/운영 화면의 상세를 재사용하고 실행 상태와 경제 결과를 서로 다른 영역에 표시합니다. 근거 열기와 재검토 시작 시 고정 평가·관측을 전달합니다.

**완료 기준과 증거**

계획→실행 증거 도착→관측→후속 안건 흐름을 새로고침 후 재현합니다. 사용자가 수동 실적 재입력 없이 갱신 상태를 이해할 수 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-35/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 전체 구현 재개: 신규 계산·귀속·화면·조회 모듈을 병렬로 구현하고 있습니다. 단위 시험과 실제 SQL·브라우저 검증의 범위를 구분한 [진행 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다. 저장 어댑터와 전체 흐름 검증이 남아 있어 완료 체크는 보류합니다.

## DWI-36 X01 투자 조합과 공유 자원·예산 그래프

- [ ] 완료 — 상태: `in_progress`. 단계: M6 실행·성과·확장. 책임: 투자·프런트엔드 담당.
- 착수 선행: DWI-09, DWI-20, DWI-30
- 연결: 기존 E04-1, E04-2, E04-3, E04-6, E05-1, E05-2, E05-3, E05-5, E05-7, E07-4, E07-5 / 요구 R08, R09, R12, R14 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: X01. 그래프: G08, G09.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/portfolio-evaluation.ts](../../../src/domain/enterprise/portfolio-evaluation.ts)
- 기존: [src/presentation/enterprise/portfolio-screen.tsx](../../../src/presentation/enterprise/portfolio-screen.tsx)
- 기존: [src/domain/enterprise/resource-allocation.ts](../../../src/domain/enterprise/resource-allocation.ts)
- 제안: `src/application/enterprise/use-cases/read-decision-portfolio.ts`
- 제안: `test/unit/application/enterprise/decision-portfolio-view.test.ts`

**작업·계약 영향**

기존 선택 조합 평가를 사용해 기간별 예산·현금·역할 시간·용량·상호 배제·의존 관계를 제공합니다. G08 예산/현금, G09 자원/용량을 같은 조합 평가로 그립니다.

**RED: 먼저 실패를 확인할 조건**

두 안건이 공유 S를 사용, 같은 GPU 용량 중복 예약, 사용자가 기반 포함을 거부, 예산은 맞지만 품질 미확인을 시험합니다. S를 두 번 합산하거나 선택 조합을 전역 최적해로 표시하면 실패합니다.

**GREEN과 REFACTOR**

기존 shared foundation 미리보기/명시적 포함 확인을 유지하고 저장 조합끼리 비교합니다. optimal:false와 realizedRoi:false의 의미를 보존하며 단일 안건과 조합 승인 참조를 구분합니다.

**완료 기준과 증거**

원천 비용은 조합에서1회만 계산되고 제약 위반 이유가 보입니다. G08·G09·승인 한도와 원장 대사가 통과합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-36/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 담당 작업·검토 홈·투자 원가 연결(DWI-36): 투자 조합의 workflow/TCA 원가를 기존 component 비용 대신 적용하고 원천의 중복·포함 관계와 미확인 비용을 보존합니다. 변경 기간·배율은 새 계산이 필요합니다. G08/G09의 전체 화면·조합 비교·승인/배정 대사는 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 재개 구현(DWI-36): 고정 투자 조회·비교·G08/G09·현재 권한·페이지/URL 연결을 구현했습니다. 관련 회귀 25개 파일·106건과 타입·계층·정적 검사, 실제 합성 SQL/HTTP·React 브라우저 증거는 [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 따릅니다. 실제 Next·Clerk·전체 품질·운영 검증은 남아 있습니다.

## DWI-37 X02 상품 단위 경제성과 매출 연결

- [ ] 완료 — 상태: `in_progress`. 단계: M6 실행·성과·확장. 책임: 상품·프런트엔드 담당.
- 착수 선행: DWI-16, DWI-20, DWI-33
- 연결: 기존 E06-5, E06-6, E07-6 / 요구 R08, R09, R10, R14 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: X02. 그래프: G10.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/product-unit-economics.ts](../../../src/domain/enterprise/product-unit-economics.ts)
- 기존: [src/domain/enterprise/revenue-dataset.ts](../../../src/domain/enterprise/revenue-dataset.ts)
- 기존: [src/presentation/enterprise/product-screen.tsx](../../../src/presentation/enterprise/product-screen.tsx)
- 제안: `src/application/enterprise/use-cases/read-decision-commercial-plan.ts`
- 제안: `test/unit/application/enterprise/decision-commercial-view.test.ts`

**작업·계약 영향**

상품 단위·가격·한도·지원·환불 가정과 공급 참조를 고정합니다. 실제 역할의 합성 거래/환불은 별도 사건으로 연결합니다. 일반 내부 업무에는 상품 경제성·매출 통합을 필수로 요구하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

청구단위와 처리단위 불일치, 매출 없음, 환불·credit 중복, 지원 원가 누락, 수요0, 품질 미달을 시험합니다. 가정 매출을 고객 실매출 또는 미확인 원가를0으로 표시하면 실패합니다.

**GREEN과 REFACTOR**

G10 단위 원가·기여·수요 민감도를 기존 상품 엔진으로 제공합니다. 실제 고객 매출 API는 연결하지 않고 합성 feed를 사용합니다. 대시보드 자체 SaaS 과금 기능을 추가하지 않습니다.

**완료 기준과 증거**

가격 가정과 합성 관측 매출의 기준이 구분되고 G10·표·근거가 일치합니다. 매출 자료가 없는 기업의 나머지 결정 흐름은 동작합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-37/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-12: 기존 상품 계산·매출 importer를 재사용하는 고정 조회·G10·합성 feed를 구현 중입니다. 명시 단위와 기간의 매출 mapping을 별도로 준비하며, 제품 registry와 SQL·브라우저 검증은 남아 있습니다. [전체 진행 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/PROGRESS.md)을 따릅니다.

## DWI-38 Main 공통 UI와 기존 URL 연결 정리

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: 프런트엔드 책임자.
- 착수 선행: DWI-26, DWI-31, DWI-35, DWI-36, DWI-37
- 연결: 기존 E07-1, E07-2, E07-3, E07-4, E07-5, E07-6 / 요구 R01, R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/presentation/components/app-shell.tsx](../../../src/presentation/components/app-shell.tsx)
- 기존: [src/presentation/components/platform/platform-tabs.tsx](../../../src/presentation/components/platform/platform-tabs.tsx)
- 기존: [src/app/route-shell-client.tsx](../../../src/app/route-shell-client.tsx)
- 기존: [src/app/enterprise/server-workspace-client.tsx](../../../src/app/enterprise/server-workspace-client.tsx)
- 제안: `test/unit/presentation/enterprise/decision-workflow-routing.test.tsx`

**작업·계약 영향**

완료된 AppShell·PlatformTabs·Main 토큰 재사용을 유지합니다. 새 D01~D04 탐색과 X01/X02를 연결하되 S01~S11 기능·직접 링크·고정 평가 URL을 그대로 찾을 수 있게 합니다. Main의 6개 workflow 메뉴를 Enterprise에 기계적으로 복사하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

기존 URL 직접 진입, browser back/forward, mode 전환, 두 화면 인스턴스의 탭 ID, 중첩 main landmark, 로그인 복귀를 시험합니다.

**GREEN과 REFACTOR**

기존 route shell 경계에서 조직/mode/안건/평가 query를 검증하고 목적지에 전달합니다. URL alias가 필요하면 고정 평가 의미를 유지하며 점진적으로 적용합니다.

**완료 기준과 증거**

11개 기존 화면 책임별 새 위치와 접근 경로 표가 완성됩니다. Main 계산·프로젝트·예산·실적 경로도 회귀 통과합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-38/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 재개 구현(DWI-38): 기존 투자 URL의 합성 저장 페이지 연결과 공통 셸·폼·테마 재사용을 구현했습니다. 관련 회귀 25개 파일·106건과 타입·계층·정적 검사, 실제 합성 SQL/HTTP·React 브라우저 증거는 [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 따릅니다. 실제 Next·Clerk·전체 품질·운영 검증은 남아 있습니다.

- 2026-10-12 DWI-38 후속: [11개 화면 책임과 실제 경로](../../operations/enterprise-decision-workflow/route-responsibilities.md)를 대조했습니다. 조직·안건·경제성의 명시 demo URL 연결과 query 보존을 RED→GREEN 68건으로 검증했습니다. 업무·자원·계약 URL에서 특정 안건을 추측하지 않으며 기존 소비자가 남은 경로는 보존합니다. 실제 Next D02/D03 검증과 전체 Webpack 빌드는 통과했지만 이후 URL 변경의 전체 브라우저·Main 회귀는 남아 있습니다.

## DWI-39 보고·CSV·캐시의 현재 접근 통일

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: 권한·출력 담당.
- 착수 선행: DWI-03, DWI-22, DWI-31, DWI-35, DWI-36, DWI-37
- 연결: 기존 E01-4, E02-3, E07-8, E08-3 / 요구 R07, R13, R15 / 주 수용 기준 DBE-34.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/evidence-reference-access.ts](../../../src/application/enterprise/evidence-reference-access.ts)
- 기존: [src/infrastructure/db/schema/enterprise-review-exports.ts](../../../src/infrastructure/db/schema/enterprise-review-exports.ts)
- 기존: [src/infrastructure/db/schema/enterprise-review-shares.ts](../../../src/infrastructure/db/schema/enterprise-review-shares.ts)
- 제안: `test/integration/http/enterprise/decision-derived-access.test.ts`

**작업·계약 영향**

graph/detail/table/검토 요약/CSV/허용된 공유 출력이 같은 평가와 현재 권한을 사용하게 합니다. cache key에는 조직·mode·평가·필터·권한 세대를 포함하거나 응답 시 재인가합니다. 캐시된 raw DTO가 권한 검사를 우회하지 않게 합니다.

**RED: 먼저 실패를 확인할 조건**

조회와 export 생성 뒤 계약 접근 권한을 회수합니다. chart·tooltip·차액·순위·행 수·이전 다운로드 URL에서 제한 자료가 나오면 실패합니다. 과거 저장 hash가 redaction으로 변경돼도 실패합니다.

**GREEN과 REFACTOR**

불변 결과 저장과 현재 반환 허용을 분리합니다. 기존 출력 정책을 재사용하고 정밀 금액·단위·합성 표시를 CSV에도 유지합니다. 공개 출력에는 권한 미확인 자료를 확장 노출하지 않습니다.

**완료 기준과 증거**

동일 세션/다른 세션/캐시 hit/내보내기 재조회 모두 회수된 권한을 반영합니다. 결과 해시는 원래대로 보존됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-39/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

## DWI-40 대체 완료한 Enterprise 중복 코드 제거

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: 리팩터링 담당.
- 착수 선행: DWI-38, DWI-39
- 연결: 기존 E01-3, E07-1, E07-7, E08-2 / 요구 R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/demo-screen-data.ts](../../../src/application/enterprise/demo-screen-data.ts)
- 기존: [src/application/enterprise/mappers/customer-screens.ts](../../../src/application/enterprise/mappers/customer-screens.ts)
- 기존: [src/presentation/enterprise/actuals-screen.tsx](../../../src/presentation/enterprise/actuals-screen.tsx)
- 제안: `docs/operations/enterprise-decision-workflow/retirement-manifest.csv`

**작업·계약 영향**

화면 전용 숫자 조립기·중복 mapper·더 이상 사용하지 않는 CRUD 진입·CSS를 후보별로 판정합니다. 이름에 legacy/demo가 있다는 이유로 지우지 않습니다. 수동 관리 경로가 합성 자동 feed의 대체 경로·복원 기능이면 보존합니다.

**RED: 먼저 실패를 확인할 조건**

후보의 정적 import·동적 import·route registry·시험 fixture·저장 discriminator 호출을 전수 검색합니다. 호출이 남거나 기존 URL/고정 결과 재현이 끊기면 제거 gate를 실패시킵니다.

**GREEN과 REFACTOR**

대체 위치·호환 시험·복원 commit이 있는 후보만 작은 commit으로 제거합니다. old reader·Main legacy bridge·engine replay·DB migration·증거 파일은 보존합니다. _DELETE_REVIEW는 실행·검색 입력에서 제외합니다.

**완료 기준과 증거**

manifest에 제거/보존/보류와 근거가 기록됩니다. 제거한 코드의 실제 소비자가0이고 같은 기능의 회귀가 통과합니다. 저장 자료·기존 스냅숏 삭제는 없습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-40/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-12: 정적 import 전수 대사와 보존 판정 원장을 작성했습니다. 기존 URL의 소비자가 있는 다섯 후보를 보존하며 실제 Next 및 기존 경로 회귀를 계속합니다. 삭제한 파일과 자료는 없습니다.

## DWI-41 그래프 접근성과 모바일 상태 검증

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: UI·QA 담당.
- 착수 선행: DWI-38, DWI-39
- 연결: 기존 E07-7, E07-8, E08-4 / 요구 R01, R08, R10 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: G01, G02, G03, G04, G05, G06, G07, G08, G09, G10.

**현재 코드와 제안 파일**

- 기존: [src/presentation/components/side-drawer.tsx](../../../src/presentation/components/side-drawer.tsx)
- 기존: [src/presentation/components/platform/platform-tabs.tsx](../../../src/presentation/components/platform/platform-tabs.tsx)
- 기존: [test/unit/presentation/enterprise/main-ui-reuse.test.tsx](../../../test/unit/presentation/enterprise/main-ui-reuse.test.tsx)
- 제안: `test/e2e/platform/enterprise-decision-accessibility.spec.ts`

**작업·계약 영향**

G01~G10 모두 축·단위·범례·접근 가능한 요약/표·키보드 근거 이동·초점 복귀를 확인합니다. 색만으로 관측/추정/미확인을 구분하지 않습니다. 새 화면4개와 확장2개, 기존11개 책임의 상태를 점검합니다.

**RED: 먼저 실패를 확인할 조건**

390px 모바일, 1280px desktop, 200% 확대, 긴 한글·영문 문자열,0건·큰 수·null·negative credit·권한제한·reduced motion을 시험합니다.

**GREEN과 REFACTOR**

Main 컴포넌트에 공통 결함이 있으면 공통 위치에서 수정하고 양쪽 회귀를 수행합니다. 불필요한 새 차트 패키지·별도 토큰을 도입하지 않습니다.

**완료 기준과 증거**

실제 Next 브라우저의 overflow0·유일 landmark·키보드 탭/대화상자/드로어 동작과 그래프 대체 표를 기록합니다. 정적 harness 결과로 대체하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-41/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

## DWI-42 설계 여정·DBE40·기존180 기준 대사

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: QA 책임자.
- 착수 선행: DWI-38, DWI-39
- 연결: 기존 E08-1, E08-2, E08-4 / 요구 R01, R06, R07, R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [docs/plans/enterprise-ai-economics/acceptance-task-map.csv](../../../docs/plans/enterprise-ai-economics/acceptance-task-map.csv)
- 기존: [test/support/enterprise-acceptance/numeric-oracles.ts](../../../test/support/enterprise-acceptance/numeric-oracles.ts)
- 제안: `test/e2e/platform/enterprise-decision-workflow.spec.ts`
- 제안: `docs/operations/enterprise-decision-workflow/acceptance-results.csv`

**작업·계약 영향**

새 DWJ01~08을 상세 설계 J01~08에 연결합니다. 과거 브라우저 J01~J10과 이름을 구분합니다. DBE40과 기존180의 primary 시험·실제 oracle·증거·현재 SHA·상태를 하나씩 대사합니다.

**RED: 먼저 실패를 확인할 조건**

문서만 존재/파일만 존재/skip/계약만 확인/harness만 실행을 PASS로 집계하면 실패합니다. 과거 성공 로그를 현재 코드의 새 기준에 무조건 이월하지 않습니다.

**GREEN과 REFACTOR**

다른 구현 함수로 기대값을 만든 시험은 독립 산술로 보완합니다. HTTP·SQL·새로고침·다른 세션·실제 UI 단계를 연결하고 역할 거부 경로도 실행합니다.

**완료 기준과 증거**

각 기준은 pass/fail/blocked/held/not_run 중 하나이며 실행 근거가 있습니다. CUSTOMER-01~05 보류를 mock 성공으로 완료 처리하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-42/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-12: 기존 180개와 새 40개를 중복·누락 없이 [현재 대사 원장](../../operations/enterprise-decision-workflow/acceptance-results.csv)에 옮겼습니다. 120개 기준의 ID가 실제 시험 파일에 등장하지만 assertion 검토와 현재 candidate 실행을 마치기 전에는 통과로 집계하지 않습니다. 초기 220개 `not_run`은 기준별 통합 대사 전 상태이며 기존 국소 시험 성공을 취소한다는 뜻이 아닙니다. 원본 계획·과거 결과는 보존했습니다. CUSTOMER-01~05는 별도 보류 상태를 유지합니다.

## DWI-43 커버리지 미달과 회귀 결함 해소

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: 테스트·영역 담당.
- 착수 선행: DWI-40, DWI-41, DWI-42
- 연결: 기존 E08-1, E08-2, E08-7 / 요구 R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [package.json](../../../package.json)
- 기존: [test/unit/presentation/enterprise/main-ui-reuse.test.tsx](../../../test/unit/presentation/enterprise/main-ui-reuse.test.tsx)
- 제안: `docs/operations/enterprise-decision-workflow/coverage-analysis.md`

**작업·계약 영향**

기존 application 분기87.32%<90%, infrastructure79.37%<80% 미달은 당시 상태입니다. 현재 전체 coverage를 측정해 누락된 실제 실패·권한·정정·재전송 경로를 찾고 의미 있는 시험으로 보완합니다.

**RED: 먼저 실패를 확인할 조건**

새 시험은 실제 위험 조건을 주입해 결함 또는 미검증 분기를 드러내야 합니다. 구현과 동일한 식으로 기대값을 만들거나 exclude·threshold를 내려 통과시키지 않습니다.

**GREEN과 REFACTOR**

실패 원인별로 제품 수정 또는 시험 보완을 작게 분리합니다. 새 변경과 관련된 회귀가 통과한 뒤 전체 coverage를 재실행하고 측정값·skip 사유를 남깁니다.

**완료 기준과 증거**

현재 저장소의 전체 coverage 기준을 모두 충족합니다. 테스트 개수 성공과 coverage 명령 성공을 별개로 기록합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-43/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

## DWI-44 PostgreSQL 동시성·권한·원자성

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: DB·보안 QA 담당.
- 착수 선행: DWI-21, DWI-30, DWI-39
- 연결: 기존 E08-3, E01-4, E01-5 / 요구 R12, R13, R15 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/infrastructure/db/enterprise-unit-of-work.ts](../../../src/infrastructure/db/enterprise-unit-of-work.ts)
- 기존: [src/infrastructure/db/enterprise-observation-unit-of-work.ts](../../../src/infrastructure/db/enterprise-observation-unit-of-work.ts)
- 제안: `test/integration/infrastructure/decision-workflow-postgres.test.ts`

**작업·계약 영향**

승인·예산 배정·job lease·정정·idempotency replay를 실제 격리된 PostgreSQL에서 검증합니다. 메모리 DB와 PGlite의 성공을 실제 SQL 잠금 동작의 증거로 대체하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

서로 다른 connection의 동시 요청을 barrier로 맞추고 한도 초과·stale lease 완료·audit 오류를 주입합니다. arbitrary sleep에만 의존하는 경합 시험은 사용하지 않습니다.

**GREEN과 REFACTOR**

현재 권한·head·유일키·쓰기·audit·receipt를 원자적으로 확인합니다. 고객 운영 DB를 쓰지 않으며 사용할 수 있는 격리 시험 DB가 없으면 해당 실행을 blocked로 기록하고 다른 작업을 계속합니다.

**완료 기준과 증거**

경합 결과가 합법적인 직렬 실행 중 하나와 같고 중복 성공·부분 쓰기·조직 누출이 없습니다. DB 버전·connection 수·예상/실제·rollback 증거가 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-44/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

## DWI-45 성능·계산 한도·저하 상태

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: 성능 담당.
- 착수 선행: DWI-38, DWI-39, DWI-44
- 연결: 기존 E08-5 / 요구 R01, R10, R15 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/infrastructure/db/enterprise-unit-of-work.ts](../../../src/infrastructure/db/enterprise-unit-of-work.ts)
- 기존: [src/infrastructure/config/server-container.ts](../../../src/infrastructure/config/server-container.ts)
- 제안: `test/integration/performance/enterprise-decision-views.test.ts`
- 제안: `docs/operations/enterprise-decision-workflow/performance-report.md`

**작업·계약 영향**

제안 부하50업무×12개월 일별 집계×동시20조회에서 D01~D04 warm p95≤1초를 목표로 측정합니다. preview5초 초과가 예상되는 요청은 비동기로 넘깁니다. 측정 환경·표본 수·cold/warm·payload·DB query를 구분합니다.

**RED: 먼저 실패를 확인할 조건**

최대 대안/시나리오 초과, cache miss, 자료 지연, 한 그래프 실패, pagination 마지막 페이지를 시험합니다. 무제한 계산·N+1·외부 호출이 GET 지연을 만들면 실패합니다.

**GREEN과 REFACTOR**

우선 query batch·인덱스·페이지 크기·읽기 모델을 개선합니다. projection cache를 사용해도 현재 권한을 재검사합니다. 한도 기본값과 초과 응답은 계측 근거로 확정합니다.

**완료 기준과 증거**

측정 결과와 병목·한도가 문서화됩니다. 목표 미달이면 완료로 표시하지 않고 수정 작업을 연결합니다. 이 목표를 현재 고객 SLA로 주장하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-45/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-12: 정상 typed feed의 50업무·12개월 daily 부하 fixture와 실제 PG/제품 GET 계측을 구현 중입니다. smoke03은 billing 분류에 필요한 동일 기간 usage provenance가 없어 automatic freeze에서 거부된 fixture 준비 실패입니다. 제품 검증을 완화하지 않고 쌍을 보완했습니다. smoke·light50와 기존 모델/승인/비교를 포함한 rich read를 구분하며 full 목표와 넓은 payload 검증 전에는 완료로 올리지 않습니다.

## DWI-46 추가형 이행과 백업·복원 리허설

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: DB·운영 담당.
- 착수 선행: DWI-04, DWI-40, DWI-44
- 연결: 기존 E08-6, E01-3, E01-6 / 요구 R13, R16 / 주 수용 기준 DBE-40.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [scripts/db-backup.ts](../../../scripts/db-backup.ts)
- 기존: [scripts/db-restore-check.ts](../../../scripts/db-restore-check.ts)
- 기존: [src/infrastructure/db/schema/enterprise-decisions.ts](../../../src/infrastructure/db/schema/enterprise-decisions.ts)
- 제안: `docs/operations/enterprise-decision-workflow/migration-rehearsal.md`
- 제안: `test/integration/db/enterprise/decision-workflow-restore.test.ts`

**작업·계약 영향**

현재 journal에서 새 migration 번호를 부여하고 이전 snapshot→추가형 schema→기존 reader→새 reader를 시험합니다. 조직/mode·고정 참조·head·event·receipt·lease 상태까지 백업 범위를 확인합니다.

**RED: 먼저 실패를 확인할 조건**

중간 이행 실패·재실행·고정 참조 누락·receipt 손실·복원 후 같은 명령 재전송·expired lease를 시험합니다. 과거 hash 변경이나 완료 사건 중복이 있으면 실패합니다.

**GREEN과 REFACTOR**

격리된 복제본으로 리허설하고 보존 백업의 hash를 기록합니다. rollback은 새 UI 경로 비활성화와 이전 reader 복귀를 우선하며 새 사건의 영구 삭제나 운영 DB 역마이그레이션을 실행하지 않습니다.

**완료 기준과 증거**

복원 후 과거 결과·현재 접근·멱등·job 재개가 재현됩니다. 운영 적용/복구 명령과 책임·사전 조건을 검토할 수 있는 수준으로 정리합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-46/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

## DWI-47 최종 공통 Quality Gate와 실행 증거

- [ ] 완료 — 상태: `in_progress`. 단계: M7 호환·정리·통합 검증. 책임: 통합 QA 책임자.
- 착수 선행: DWI-43, DWI-44, DWI-45, DWI-46
- 연결: 기존 E08-7 / 요구 R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [package.json](../../../package.json)
- 기존: [docs/operations/enterprise-ai-economics/resume-20261010/README.md](../../../docs/operations/enterprise-ai-economics/resume-20261010/README.md)
- 제안: `docs/operations/enterprise-decision-workflow/quality-gate.md`

**작업·계약 영향**

typecheck/lint/format:check/lint:arch/db:check/test:coverage/test:e2e/test:e2e:platform/check:static/build/audit --prod를 현재 candidate SHA에서 실행합니다. 시험 저장 예약과 사용자 서버 보호를 먼저 확인합니다.

**RED: 먼저 실패를 확인할 조건**

명령 하나의 실패·누락·환경 미준비·예전 SHA 로그를 전체 PASS로 집계하지 않습니다. artifact가 없는데 exit0만으로 실제 실행 성공을 주장하지 않습니다.

**GREEN과 REFACTOR**

품질 명령별 시간·SHA·exit·로그·출력 위치를 저장합니다. 실패 수정 후 관련 검증과 최종 gate를 갱신합니다. 배포한 스냅숏·과거 시험 자료를 삭제해 공간을 확보하지 않습니다.

**완료 기준과 증거**

11명령과 단계별 gate 결과가 명확합니다. 플랫폼 자격증명/저장 공간 문제로 미실행이면 완전 검증 완료는 보류하며 실행 가능한 국소 작업은 계속합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-47/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.
- 2026-10-12: 후보01에서 타입·lint(오류0/경고42)·서식·계층·0078 스키마·정적·prod audit·전체 Webpack 빌드190.64초의8명령을 통과했습니다. 이후 대안 관계 조회 묶음·지연 snapshot 종료 검사·모바일 보고서·시험 설정을 보강하므로 현재 후보02에서 관련 검사와 최종 gate를 다시 확인합니다. 전체 coverage는 작업자2로 실행 중입니다. 일반3100에 전용fixture 시험을 함께 실행한 E2E의285성공/78실패/17제외는 환경별 대사를 진행하며 전체 성공으로 기록하지 않습니다. 현재 품질 원장과 실행별 source hash를 따릅니다.

## DWI-48 사용자 검토와 운영 반영 인수인계

- [ ] 완료 — 상태: `planned`. 단계: M7 호환·정리·통합 검증. 책임: 제품·기술 책임자.
- 착수 선행: DWI-47
- 연결: 기존 E08-7 / 요구 R01, R06, R16 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D02, D03, D04, X01, X02. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [docs/HANDOVER.md](../../../docs/HANDOVER.md)
- 기존: [docs/plans/enterprise-ai-economics/05-current-delivery-scope.md](../../../docs/plans/enterprise-ai-economics/05-current-delivery-scope.md)
- 제안: `docs/operations/enterprise-decision-workflow/release-review.md`

**작업·계약 영향**

사용자가 볼 실제 합성 여정·화면·변경점·알려진 한계·검증표·복원 방법을 준비합니다. Main 재사용 결과, 제거한 중복, 남긴 호환 코드, 실제 고객 연결 보류를 설명합니다.

**RED: 먼저 실패를 확인할 조건**

설계 완성·mock 성공·로컬 테스트를 실제 고객 연결/운영 배포로 기록하면 문서 검사를 실패시킵니다. 운영 승인 없이 push·환경 설정·운영 migration·tag를 실행하지 않습니다.

**GREEN과 REFACTOR**

현재 요청의 계획 산출물과 후속 구현 상태를 구분해 인수인계를 갱신합니다. 운영 반영은 구체적인 commit·migration·검증 결과를 갖춘 검토 문서가 준비된 뒤 사용자의 명시적 지시에 따라 별도 기록합니다.

**완료 기준과 증거**

로컬 구현 완료·사용자 화면 확인·운영 반영 상태가 별도 칸에 있습니다. 이 작업의 기본 산출물은 검토 가능한 인수인계이며 실제 배포를 자동 실행하지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-48/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.
