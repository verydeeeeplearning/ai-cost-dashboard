# 03 상세 작업 명세

[전체 구현계획](../PLAN_enterprise-decision-workflow-implementation.md)의 실행 카드입니다. 모든 작업은 작성 시점에 planned입니다. 기존 기능의 재사용 여부와 실제 검증은 착수 후 증거로 갱신합니다.

기존 파일은 현재 통합 worktree에서 존재를 확인한 출발점입니다. 제안 파일은 미생성 경로이며, 기존 책임과 겹치면 새 파일을 만들지 않고 통합합니다. 본문의 RED/GREEN은 앞으로 수행할 절차입니다.

작업별 시험은 [검증·운영 계약](06-verification-and-rollout.md)의 Q0~Q5와 [연결표](acceptance-map.csv)를 함께 적용합니다. 파일 참조는 저장소 루트 기준입니다.

## DWI-22 화면 조회 API와 그래프 근거 상세

- [ ] 완료 — 상태: `in_progress`. 단계: M4 안건 검토·홈. 책임: HTTP·애플리케이션 담당.
- 착수 선행: DWI-03, DWI-18, DWI-19, DWI-20, DWI-21
- 연결: 기존 E02-6, E03-7, E07-3 / 요구 R08, R09, R15 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D02. 그래프: G01, G02, G03, G04, G05.

**현재 코드와 제안 파일**

- 기존: [src/infrastructure/http/routes/enterprise-decisions-api.ts](../../../src/infrastructure/http/routes/enterprise-decisions-api.ts)
- 기존: [src/application/enterprise/use-cases/list-required-evidence.ts](../../../src/application/enterprise/use-cases/list-required-evidence.ts)
- 제안: `src/application/enterprise/use-cases/read-decision-workspace.ts`
- 제안: `src/infrastructure/http/routes/enterprise-decision-views-api.ts`
- 제안: `test/integration/http/enterprise/decision-views.test.ts`

**작업·계약 영향**

GET views/decision-cases/{caseId}와 graphs/{graphId}/details를 조립합니다. evaluationRunId·고정 revision·비교 문맥·차트·필요 확인·현재 action을 반환합니다. origin facts와 evaluation을 중복 저장하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

중복 query key, 잘못된 cursor/graph ID, 다른 평가의 point ID, 삭제된 접근 권한, 기간 불일치를 시험합니다. 막대 클릭에 최신 원천을 대신 반환하거나 외부 수집을 호출하면 실패합니다.

**GREEN과 REFACTOR**

기존 read UoW와 define route 경계를 재사용하고 인증→scope→입력→현재 접근→조회→redaction 순서를 고정합니다. field 별 known/unknown/restricted와 requestId를 제공합니다.

**완료 기준과 증거**

실제 HTTP+SQL에서 chart/detail/table의 evaluation ID·금액이 같고 모든 GET이 읽기 전용입니다. 신규 API 계약 시험과 기존 결정 API 회귀가 통과합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-22/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 후속: 고정 평가의 workspace·G03/G04·표·근거 상세와 현재 행동 권한을 실제 읽기 전용 HTTP에 연결했습니다. G01·G02·G05, 분석 job·원천 최신성과 정량 품질은 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따르며 상태는 in_progress입니다.

## DWI-23 D02 안건 검토의 첫 완결 흐름

- [ ] 완료 — 상태: `in_progress`. 단계: M4 안건 검토·홈. 책임: 프런트엔드 담당.
- 착수 선행: DWI-22
- 연결: 기존 E07-3, E07-4, E07-7 / 요구 R01, R08, R09, R10, R11 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D02. 그래프: G01, G02, G03, G04, G05.

**현재 코드와 제안 파일**

- 기존: [src/presentation/components/period-cost-chart.tsx](../../../src/presentation/components/period-cost-chart.tsx)
- 기존: [src/presentation/components/sensitivity-chart.tsx](../../../src/presentation/components/sensitivity-chart.tsx)
- 기존: [src/presentation/components/side-drawer.tsx](../../../src/presentation/components/side-drawer.tsx)
- 기존: [src/presentation/components/platform/platform-tabs.tsx](../../../src/presentation/components/platform/platform-tabs.tsx)
- 제안: `src/presentation/enterprise/decision-workspace-screen.tsx`
- 제안: `test/unit/presentation/enterprise/decision-workspace-screen.test.tsx`

**작업·계약 영향**

질문·현재 상태→변화→대안 비용→품질/제약→선택 전환 조건 순서로 화면을 연결합니다. 원가·자원·계약은 같은 안건의 상세로 열고 Main의 차트 표현·drawer·탭·토큰을 조합합니다.

**RED: 먼저 실패를 확인할 조건**

loading/empty/partial/stale/restricted/conflict 상태와 긴 업무명·큰 금액·소형 화면을 시험합니다. UUID·hash를 사용자 입력으로 요구하거나 미확인을0원 차트로 표시하면 실패합니다.

**GREEN과 REFACTOR**

route/query는 안건·고정 평가·필터를 유지합니다. 표시 토글은 평가를 바꾸지 않고 경제적 가정 변경만 새 preview를 요구합니다. 근거 drawer를 닫으면 호출한 그래프 요소로 초점을 복원합니다.

**완료 기준과 증거**

합성 자동 feed→평가→G01~G05→근거 상세를 실제 Next 화면에서 확인합니다. 사용자가 원천 숫자를 매번 입력하지 않고 판단할 수 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-23/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 후속: Main 공통 UI로 G03 비용·G04 확인 범위·표·drawer와 새 기준안 평가를 연결했습니다. 합성 실제 HTTP/PGlite 브라우저에서 같은 금액·저장·재조회·모바일·초점을 확인했습니다. 실제 Next 로그인 환경과 전체 G01~G05 여정은 남았습니다. [통합 증거](../../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json)를 따르며 상태는 in_progress입니다.

- 2026-10-11 저장·화면 연결: 수동 금액 입력 없이 고정 평가와 비교 평가를 선택해 비용 추이·변화 분석을 저장·복원합니다. 현재 권한 검사 뒤 같은 근거를 열며 한국 시각·키보드 초점·모바일을 검증했습니다. G05 실제 모델 연결, 정량 품질, 공개 추정·다른 대안과 실제 Next·Clerk 전체 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json).

- 2026-10-11 공개 가격·고정 운영 모델 연결: D02에서 고정 수요 범위로 G05를 실행하고 G01/G02와 함께 복원합니다. 출처·기준일·이용 조건·환율을 표시하고 처리 불허와 기존 결과의 읽기를 구분합니다. 실제 HTTP/PGlite 데스크톱을 확인했으며 이번 390px 뷰포트 적용은 도구에서 확인하지 못했습니다. 실제 Next·Clerk·모바일·전체 UX 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/planning-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 품질 그래프·분석 소비자 연결: G04의 기준안 통과율·분모·누락을 그래프·표·상세에 연결했습니다. 근거가 바뀌면 stale 화면 전체를 지우고 재조회를 안내합니다. 실제 HTTP/PGlite 데스크톱은 확인했으며 실제 Next·Clerk·모바일·전체 UX는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/quality-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 모델 대안의 native 원장·후속 평가 연결: 금액 재입력 없이 검토→새 비교 저장→E1 그래프/표/상세→원래 E0 링크를 연결했습니다. 조건부 직접비·미분류금액·전체 비용 미확인과 수집 기준일 제한을 표시합니다. 실제 HTTP/PGlite 데스크톱을 확인했고 실제 Next/Clerk·모바일·전체 화면 검증은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/native-model-20261011/README.md)을 따르며 상태는 in_progress입니다.

- 2026-10-11 결정 화면·신호 저장(DWI-23): 공개 임금의 후보 조회·명시 선택과 고정 모델 재확인, 결정 기록의 저장·재열기를 현재 D02에 연결했습니다. 실제 Next·Clerk·전체 브라우저 여정은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/decision-actions-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

## DWI-24 변화 신호 묶음과 재발 정책

- [ ] 완료 — 상태: `in_progress`. 단계: M4 안건 검토·홈. 책임: 도메인·운영 담당.
- 착수 선행: DWI-08, DWI-10, DWI-18
- 연결: 기존 E05-6, E06-4 / 요구 R01, R02 / 주 수용 기준 DBE-26.
- 화면: D01, D04. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/review-condition.ts](../../../src/domain/enterprise/review-condition.ts)
- 기존: [src/application/enterprise/use-cases/record-billing-correction-signals.ts](../../../src/application/enterprise/use-cases/record-billing-correction-signals.ts)
- 제안: `src/domain/enterprise/decision-work-signal.ts`
- 제안: `test/unit/domain/enterprise/decision-work-signal.test.ts`

**작업·계약 영향**

업무·원인 유형·원인 revision·정책을 자연키로 신호를 묶습니다. 기한·계약 갱신·비용 변화·품질·자료 정정은 실제 근거가 있을 때만 생성합니다. 보류·해제·재발 규칙을 고정합니다.

**RED: 먼저 실패를 확인할 조건**

같은 원인 10개 신호, 잠깐 정상 후 재발, 보류 중 경미 변화·중대 변화, 계약 날짜 없는 업무를 시험합니다. 중복 경보나 추정 갱신일을 만들면 실패합니다.

**GREEN과 REFACTOR**

수집 확정/상태 명령에서 신호를 기록합니다. 관련 신호의 현재 접근 가능한 부분만 목록화하고 발생 이유·영향·정책을 설명합니다.

**완료 기준과 증거**

동일 원인의 안건은 한 묶음으로 보이며 원천 신호는 감사 추적됩니다. GET 새로고침 횟수와 신호 수가 무관합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-24/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 임금·검토 연결(DWI-24): 신호 묶음·정상 유지·재발·보류 정책의 순수 계산과 시험을 추가했습니다. 기존 원천 신호를 다시 열지 않으며 실제 명령 hook·CAS·감사·현재 권리·D01/D04 연결은 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 결정 화면·신호 저장(DWI-24): 기존 원천 저장 명령에서 work_item과 불변 신호 개정을 저장하고 보류·재발을 처리합니다. 상세의 엄격 권리 검사와 D01/D04의 부분 목록·배정·우선순위 미구현을 구분합니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/decision-actions-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 담당 작업·검토 홈·투자 원가 연결(DWI-24): 관리 개정에도 신호 원천과 발생 번호를 이어가며, 같은 발생의 사람 종료 선택과 새 발생·보류 재개의 정책을 구분했습니다. 실제 자동 비용·품질 변화 소비자는 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

## DWI-25 담당 배정·보류와 우선순위

- [ ] 완료 — 상태: `in_progress`. 단계: M4 안건 검토·홈. 책임: 업무·백엔드 담당.
- 착수 선행: DWI-04, DWI-24
- 연결: 기존 E05-6, E06-4, E07-2 / 요구 R01, R12, R15 / 주 수용 기준 DBE-27.
- 화면: D01. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/domain/platform/access/permissions.ts](../../../src/domain/platform/access/permissions.ts)
- 기존: [src/application/enterprise/ports/enterprise-unit-of-work.ts](../../../src/application/enterprise/ports/enterprise-unit-of-work.ts)
- 제안: `src/domain/enterprise/decision-work-item.ts`
- 제안: `src/application/enterprise/use-cases/manage-decision-work-items.ts`
- 제안: `test/unit/domain/enterprise/decision-work-item.test.ts`

**작업·계약 영향**

작업의 open/in_progress/waiting/resolved/dismissed와 담당 개인/역할·기한·사유·generation을 정의합니다. 작업 상태는 안건 결정·투자 승인과 별개입니다. 기한 경과→정책 위험→가까운 기한→확인 가능한 영향 순 정렬을 설명 가능하게 만듭니다.

**RED: 먼저 실패를 확인할 조건**

금액 미확인 품질 위험, 미배정 역할, 탈퇴 담당자, 같은 순위·시각, concurrent assignment, 보류 기한 누락을 시험합니다. 브라우저 actor 입력으로 배정 권한이 생기면 실패합니다.

**GREEN과 REFACTOR**

기대 revision과 멱등 key를 받는 배정/보류 명령을 만들고 audit를 같은 transaction에 저장합니다. 목록은 안정적인 cursor와 ID tie-breaker를 사용합니다.

**완료 기준과 증거**

내 담당·역할 미배정·기한 경과가 올바르게 구분됩니다. 페이지 사이에 중복/누락이 없고 정렬 이유를 확인할 수 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-25/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 담당 작업·검토 홈·투자 원가 연결(DWI-25): 현재 활성 담당자·기한·상태·보류 명령과 CAS·요청 재전송·원자적 감사를 연결했습니다. 서버 우선순위·현재 권리의 부분 표시·안정적인 cursor를 검증했습니다. 확인된 금액 영향 정렬과 실제 PostgreSQL 경쟁은 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 재개 구현(DWI-25): 검토 요청 작업의 일반 변경·재전송 차단과 고정 평가 연결을 구현했습니다. 관련 회귀 25개 파일·106건과 타입·계층·정적 검사, 실제 합성 SQL/HTTP·React 브라우저 증거는 [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 따릅니다. 실제 Next·Clerk·전체 품질·운영 검증은 남아 있습니다.

## DWI-26 D01 결정할 일 조회와 화면

- [ ] 완료 — 상태: `in_progress`. 단계: M4 안건 검토·홈. 책임: 프런트엔드·애플리케이션 담당.
- 착수 선행: DWI-23, DWI-25
- 연결: 기존 E05-6, E07-2 / 요구 R01, R08, R10 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01. 그래프: G01.

**현재 코드와 제안 파일**

- 기존: [src/presentation/components/app-shell.tsx](../../../src/presentation/components/app-shell.tsx)
- 기존: [src/presentation/components/page-header.tsx](../../../src/presentation/components/page-header.tsx)
- 기존: [src/presentation/enterprise/service-screen.tsx](../../../src/presentation/enterprise/service-screen.tsx)
- 제안: `src/application/enterprise/use-cases/read-decision-home.ts`
- 제안: `src/presentation/enterprise/decision-home-screen.tsx`
- 제안: `test/unit/presentation/enterprise/decision-home-screen.test.tsx`

**작업·계약 영향**

상단 현황 추이, 우선 안건, 내 작업, 자료 상태를 한 조회로 제공합니다. 전체 집계의 범위와 목록 필터 범위를 구분하고 일부 권한의 합계를 전사 총액으로 표시하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

자료 없음·전체안건 없음·미확인 영향·조회권한 일부·기한 경과·수집 지연을 시험합니다. 빈 목록에 가짜 예시 안건을 넣거나 서버가 제공하지 않은 priority를 클라이언트가 계산하면 실패합니다.

**GREEN과 REFACTOR**

Main 셸·header·차트 표현을 사용하고 안건 행에 질문/이유/영향/기한/담당/다음 행동을 배치합니다. 신호→D02 이동 시 업무·기간·평가 문맥을 보존합니다.

**완료 기준과 증거**

역할별 첫 화면과 담당 배정/보류 후 새로고침이 동작합니다. 대시보드의 그래프·목록·상세 링크가 같은 권한 범위와 기준을 사용합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-26/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 담당 작업·검토 홈·투자 원가 연결(DWI-26): 저장 신호→담당 작업→명시 연결 안건→고정 G01을 한 Home 조회와 기존 Main 셸에 연결했습니다. 현재 페이지의 연결 안건 한 개의 추이이며 전사 집계가 아닙니다. 조회 범위 변경 시 화면의 이전 금액과 초안을 지웁니다. 전체 현황·수집 지연과 실제 Next/Clerk/브라우저 검증은 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 재개 구현(DWI-26): 검토 요청 작업에서 같은 고정 안건의 검토 화면으로 이동을 구현했습니다. 관련 회귀 25개 파일·106건과 타입·계층·정적 검사, 실제 합성 SQL/HTTP·React 브라우저 증거는 [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 따릅니다. 실제 Next·Clerk·전체 품질·운영 검증은 남아 있습니다.

## DWI-27 미리보기와 고정 검토의 일치

- [ ] 완료 — 상태: `in_progress`. 단계: M5 검토·선택·승인. 책임: 평가·백엔드 담당.
- 착수 선행: DWI-21, DWI-22
- 연결: 기존 E03-7, E05-3 / 요구 R12, R13 / 주 수용 기준 DBE-28.
- 화면: D02, D03. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/infrastructure/http/routes/enterprise-decisions-api.ts](../../../src/infrastructure/http/routes/enterprise-decisions-api.ts)
- 기존: [src/application/enterprise/use-cases/evaluate-decision.ts](../../../src/application/enterprise/use-cases/evaluate-decision.ts)
- 제안: `test/integration/http/enterprise/decision-preview-freeze.test.ts`

**작업·계약 영향**

기존 evaluations/preview→evaluations 경로를 그대로 사용합니다. expectedCaseRevisionId·previewFingerprint·입력 manifest와 현재 권한을 고정 시 다시 검사하고 stale이면 사용자에게 변경 사유를 반환합니다.

**RED: 먼저 실패를 확인할 조건**

preview 후 대안·가격 참조·품질 조건 변경, 동일 command 재전송, old preview와 새 case 혼합을 시험합니다. 다른 결과로 자동 고정하거나 고정 금액을 최신 자료로 덮어쓰면 실패합니다.

**GREEN과 REFACTOR**

기존 fingerprint와 평가 저장 방식을 확장하고 동일 결과 재사용은 manifest/engine/access 계약을 만족하는 경우로 한정합니다. 새 미리보기와 재고정을 명시적 행동으로 남깁니다.

**완료 기준과 증거**

화면에서 본 평가와 저장된 평가의 fingerprint·금액이 일치합니다. 충돌 시 초안과 사용자 이유가 보존되고 새 검토가 필요함을 표시합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-27/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 임금·검토 연결(DWI-27): 기존 D03 미리보기 금액·제약 표시, 충돌 시 초안·이유 보존과 명시 재미리보기를 연결했습니다. CUA 브라우저 연결이 없어 실화면 검증은 미완료입니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

## DWI-28 검토 요청과 수정·대체 상태

- [ ] 완료 — 상태: `implemented_local`. 단계: M5 검토·선택·승인. 책임: 업무·백엔드 담당.
- 착수 선행: DWI-04, DWI-25, DWI-27
- 연결: 기존 E05-4, E05-6, E07-5 / 요구 R12, R13, R15 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D01, D03. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/use-cases/investments.ts](../../../src/application/enterprise/use-cases/investments.ts)
- 기존: [src/domain/enterprise/decision-case.ts](../../../src/domain/enterprise/decision-case.ts)
- 제안: `src/domain/enterprise/decision-review-request.ts`
- 제안: `src/application/enterprise/use-cases/manage-decision-review.ts`
- 제안: `test/unit/domain/enterprise/decision-review-request.test.ts`

**작업·계약 영향**

draft/submitted/changes_requested/reviewed/rejected/withdrawn/superseded의 허용 전이를 정의합니다. 요청은 고정 evaluation·담당 역할/개인·이유와 연결합니다. reviewed를 budget authorization으로 해석하지 않습니다.

**RED: 먼저 실패를 확인할 조건**

고정 평가 없는 제출, 종료 요청의 재검토, 수정 후 다른 evaluation로 덮어쓰기, 자격 없는 검토자, 동시 수정 전이를 시험합니다.

**GREEN과 REFACTOR**

상태 변경 이벤트와 workitem 배정을 하나의 UoW로 저장합니다. 수정 평가가 제출되면 새 요청을 만들고 supersedes 연결로 이전 기록을 보존합니다. 외부 메신저 발송은 이 범위에 포함하지 않습니다.

**완료 기준과 증거**

허용/금지 전이 표가 도메인과 HTTP 시험으로 확인됩니다. 요청 조회·담당 작업·감사·선택 상태가 서로 모순되지 않습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-28/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 재개 구현(DWI-28): 고정 요청·담당·전이·대체·충돌·재전송과 실제 API·화면 연결을 구현했습니다. 관련 회귀 25개 파일·106건과 타입·계층·정적 검사, 실제 합성 SQL/HTTP·React 브라우저 증거는 [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 따릅니다. 실제 Next·Clerk·전체 품질·운영 검증은 남아 있습니다.

## DWI-29 선택·보류·기각 기록

- [ ] 완료 — 상태: `in_progress`. 단계: M5 검토·선택·승인. 책임: 도메인·백엔드 담당.
- 착수 선행: DWI-27, DWI-28
- 연결: 기존 E03-7, E05-4 / 요구 R12, R13 / 주 수용 기준 DBE-29, DBE-30.
- 화면: D03. 그래프: 해당 없음 또는 공통 계약.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/decision-case.ts](../../../src/domain/enterprise/decision-case.ts)
- 기존: [src/infrastructure/http/routes/enterprise-decisions-api.ts](../../../src/infrastructure/http/routes/enterprise-decisions-api.ts)
- 제안: `test/integration/http/enterprise/decision-selection-boundary.test.ts`

**작업·계약 영향**

기존 DecisionRecord와 decisions POST를 사용합니다. 평가 안의 대안, 선택 권한, expectedCurrentDecisionRecordId, 이유·조건을 검사합니다. 보류·기각에 선택 대안이 필요한지 기존 타입 계약을 그대로 대조합니다.

**RED: 먼저 실패를 확인할 조건**

평가에 없는 대안, 다른 case의 evaluation, 이미 바뀐 current decision, 재전송을 시험합니다. 선택 기록만 생성했는데 승인·예산·계약·지급 사건이 생기면 실패합니다.

**GREEN과 REFACTOR**

고정 선택과 현재 표시 상태를 분리하고 결정 변경은 새 record로 기록합니다. 후속 확인 조건은 기존 review condition을 재사용합니다.

**완료 기준과 증거**

선택 1회당 결정/audit/receipt만 원자적으로 저장됩니다. 재전송 결과와 현재 권한 재검사가 확인되고 선택의 근거를 다시 열 수 있습니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-29/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 임금·검토 연결(DWI-29): 기존 legacy 평가와 workflow 평가의 선택·보류·기각 기록을 같은 FK·현재 권리·대체/재전송 계약으로 지원합니다. 추천·승인 사건으로 승격하지 않으며 화면 진입과 별도 보고 경로는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 결정 화면·신호 저장(DWI-29): 고정 workflow 평가의 선택·보류·기각 화면과 보고 조회를 연결합니다. 전체 화면 검증과 투자 조합의 workflow 원가 소비는 남았습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/decision-actions-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

## DWI-30 P06 공급 입력부터 투자 승인·예산 연결

- [ ] 완료 — 상태: `in_progress`. 단계: M5 검토·선택·승인. 책임: 투자·DB 담당.
- 착수 선행: DWI-29
- 연결: 기존 E05-3, E05-4, E05-5, E05-7, E08-3 / 요구 R12, R13, R15 / 주 수용 기준 DBE-31.
- 화면: D03, X01. 그래프: G06, G08.

**현재 코드와 제안 파일**

- 기존: [src/application/enterprise/use-cases/investments.ts](../../../src/application/enterprise/use-cases/investments.ts)
- 기존: [src/domain/enterprise/portfolio-authorization.ts](../../../src/domain/enterprise/portfolio-authorization.ts)
- 기존: [src/domain/enterprise/budget-commitment-link.ts](../../../src/domain/enterprise/budget-commitment-link.ts)
- 제안: `test/integration/http/enterprise/provider-to-authorization.test.ts`
- 제안: `test/integration/infrastructure/decision-budget-concurrency.test.ts`

**작업·계약 영향**

남아 있는 P06의 공급 입력→고정 비용→개별 선택/조합→양수 투자 승인→프로젝트 예산 연결을 typed reference로 완성합니다. 선택안 총비용, 승인 한도, 프로젝트 예산 배정을 별도 금액으로 유지합니다.

**RED: 먼저 실패를 확인할 조건**

동일 잔액에 두 승인/배정, 음수·0·다른 통화·과거 current 승인으로 연결, 취소와 재배정 경합을 시험합니다. 한도 초과·부분 audit·이중 예약이 생기면 실패합니다.

**GREEN과 REFACTOR**

기존 preview/freeze/authorize/budget use-case를 연결하고 추가 UUID 수동 입력을 제거합니다. 현재 권한과 예상 head를 transaction 안에서 확인합니다. 지급/계약 자동 실행은 만들지 않습니다.

**완료 기준과 증거**

양수 승인과 실제 예산 링크를 HTTP+SQL+브라우저에서 확인합니다. 동시성은 DWI-44의 실제 PostgreSQL 결과까지 필요하며 P06 경로와 기존 승인 회귀를 모두 통과합니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-30/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 담당 작업·검토 홈·투자 원가 연결(DWI-30): portfolio v1을 보관하고 v2에서 고정 workflow/TCA 원가를 소비합니다. 신규 조합 평가·고정·재조회·보고에서 현재 원천을 확인합니다. 전체 P06의 양수 승인·예산 연결과 실제 PostgreSQL 경쟁·브라우저 검증은 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)을 따르며 전체 카드 완료는 보류합니다.

- 2026-10-11 승인·현금 검토·실행 증거: 공급 입력→TCA→업무 평가→조합→양수 승인→실제 프로젝트 예산 연결을 SQL/HTTP로 검증하고 0원 신규 예약을 거절했습니다. 승인·예산 명령 UI와 실제 PostgreSQL 경쟁·전체 브라우저 여정은 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 따르며 전체 완료 체크는 보류합니다.

## DWI-31 G06 현금 일정과 D03 검토 화면

- [ ] 완료 — 상태: `in_progress`. 단계: M5 검토·선택·승인. 책임: 프런트엔드·계산 담당.
- 착수 선행: DWI-28, DWI-29, DWI-30
- 연결: 기존 E04-4, E04-5, E04-7, E04-8, E07-5 / 요구 R08, R12, R14 / 주 수용 기준 아래 고유 완료 기준 및 기존 기준 재검증.
- 화면: D03. 그래프: G06.

**현재 코드와 제안 파일**

- 기존: [src/domain/enterprise/contract-cash-schedule.ts](../../../src/domain/enterprise/contract-cash-schedule.ts)
- 기존: [src/domain/enterprise/contract-transition-timeline.ts](../../../src/domain/enterprise/contract-transition-timeline.ts)
- 기존: [src/presentation/components/platform/confirm-dialog.tsx](../../../src/presentation/components/platform/confirm-dialog.tsx)
- 제안: `src/application/enterprise/use-cases/read-decision-review.ts`
- 제안: `src/presentation/enterprise/decision-review-screen.tsx`
- 제안: `test/unit/presentation/enterprise/decision-review-screen.test.tsx`

**작업·계약 영향**

고정 대안·조건·비용 범위·초기/기간 지출·필수 제약·검토 상태·선택·투자 승인·예산 연결을 제공합니다. G06은 중복 운영·선납·해지·약정·자본 지출의 시점을 구분합니다.

**RED: 먼저 실패를 확인할 조건**

선납 원가 인식과 지급의 이중 합산, 승인 한도와 전체 비용 혼동, 선택권한만 있는 사용자의 승인 버튼, 오래된 평가에서 승인 요청을 시험합니다.

**GREEN과 REFACTOR**

서버 actions에 따라 버튼과 제한 사유를 제공하고 Main ConfirmDialog는 실제 확인 행동에만 사용합니다. 검토 이유 폼을 단순 경고 dialog로 대체하지 않습니다. 선택과 승인을 서로 다른 요청으로 보냅니다.

**완료 기준과 증거**

같은 evaluation을 D02→D03→근거에서 유지하며 승인 결과 새로고침이 동작합니다. G06 합계가 동일 비용 기준의 원장과 맞고 현재 접근 제한이 반영됩니다.

실행 증거는 `docs/operations/enterprise-decision-workflow/<RUN_ID>/DWI-31/`에 기록합니다. `result.json`에는 실제 시험 파일·명령·SHA·fixture/engine 버전·expected/actual·RED/GREEN·관련 회귀·남은 항목을 넣습니다. 이 카드와 원장 상태를 같은 변경에서 갱신합니다.

**Notes & Learnings**

- 2026-10-10: 설계에서 실행 작업으로 분해했습니다. 구현·제품 검증은 아직 이 계획의 완료 증거로 기록하지 않았습니다.

- 2026-10-11 승인·현금 검토·실행 증거: 고정 D03 조회·페이지와 G06 지급 사건 그래프/표를 연결했습니다. D02와 근거 링크는 평가 ID·지문을 유지하며 현재 권리 실패 때 자료를 지웁니다. 대안별 계약 포함 범위를 수정했고 지급·기간 원가·미지급 의무를 구분했습니다. 초기·자본 지급 분류와 승인 명령 UI는 남아 있습니다. [통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 따르며 전체 완료 체크는 보류합니다.
