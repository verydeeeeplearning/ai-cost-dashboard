# Enterprise 의사결정 시스템 상세 구현계획

**2026-10-11 투자 승인·현금 검토·실행 증거:** GPT-6.1 Sol 병렬 작업으로 DWI-30의 양수 승인·예산 SQL/HTTP 경로, DWI-31의 고정 D03 화면과 G06 지급 일정, DWI-32의 실행 계획·불변 적용 증거 API를 연결했습니다. 관련 회귀 25개 파일·117건과 타입·lint·format·계층·정적·DB 스키마 검사를 통과했습니다. [최신 통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/approval-review-execution-20261011/README.md)을 먼저 읽습니다. 48 DWI는 verified_local 7개/implemented_local 2개/in_progress 25개/planned 14개이며 기존 55/180 범위를 유지합니다. 승인 명령 UI·초기/자본 지급 분류·자동 실행 feed·D04와 전체 검증은 남았습니다. 8GiB·고객 연결 보류를 유지했고 push·운영 반영은 하지 않았습니다.

**2026-10-11 담당 작업·검토 홈·투자 원가 연결:** 담당·기한·보류·상태 관리와 고정 안건의 비용 추이를 검토 홈에 연결했습니다. portfolio v1을 보관하고 v2에 workflow/TCA 원가와 현재 권리 검사를 연결했습니다. [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)의 최종 증거와 남은 항목을 따릅니다. 전체 현황·자동 변화 소비자·G08/G09·전체 승인 여정과 최종 검증은 남았습니다. 48 DWI는 verified_local 7개/implemented_local 1개/in_progress 22개/planned 18개이며 기존 55/180 범위는 유지합니다. 실제 고객·운영 DB·push·배포는 하지 않습니다. 앞으로도 병렬 작업은 GPT-6.1 Sol을 사용합니다.

작성일은 2026-10-10입니다. 이 계획은 [화면·백엔드 상세 설계](../design/DESIGN_enterprise-decision-backend.md)를 **8개 단계·48개 실행 작업**으로 구체화합니다. 기존 Enterprise의 계산·저장·권한·11개 화면 책임을 활용하고, Main의 공통 UI 위에 최소 자동 연동과 그래프 중심 의사결정 흐름을 구현하는 계획입니다.

2026-10-10 후속 사용자 지시에 따라 구현을 시작했습니다. 최신 상태는 [실행 기록](../operations/enterprise-decision-workflow/implementation-20261010/README.md)과 실행 원장을 따릅니다. 아래 계획 작성 당시 기준은 이력으로 유지합니다.

최초 요청의 산출물은 구현계획입니다. 아래 작업 체크박스는 새 계획의 실행 여부이며 기존 기능이 모두 미구현이라는 뜻이 아닙니다. 이미 완료한 기능은 재사용하고 필요한 차이만 구현합니다. 이 문서를 작성하면서 제품 코드·DB·배포를 변경하지 않았습니다.

2026-10-10 이번 상세화에서는 [개발 착수 순서](enterprise-decision-workflow/07-development-sequence-and-handoff.md)를 현재 HEAD `e218b6ee`와 DWI-09 stage 상태에 맞춰 갱신하고, [실행 단위와 검증 인계](enterprise-decision-workflow/08-execution-units-and-verification.md)를 추가했습니다. 자동 갱신·공개 추정·평가·6개 화면·정리·최종 검증을 실제 제출물과 실패 조건으로 나눕니다. 앞선 `5685b6c0` 시점의 상세화 기록은 보존하며, 이번 문서 작업은 기존 작업 상태와 제품 파일을 변경하지 않습니다.

## 1 계획의 기준과 범위

| 항목 | 기준 |
| --- | --- |
| 상세 설계 | [설계 본문](../design/DESIGN_enterprise-decision-backend.md)과 부속 01~07, 요구 R01~R16, 신규 DBE-01~40 |
| 구현 기준 commit | 통합 worktree `51567fc93053ed1571b3ba2ce4c67e40731ae6ef` |
| Main 비교 기준 | `512834de4d500df6c71a22ac8a099270d14e1788` |
| 실제 실행 위치 | `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration` |
| 작업 브랜치 | `codex/windows-enterprise-integration`. 원본 바탕화면의 dirty 코드·과거 브랜치를 바꾸지 않습니다. |
| 기존 범위 | [기존 계획](PLAN_enterprise-ai-economics-implementation.md)의 55개 작업·S01~S11·180개 수용 기준 유지 |
| 완료된 재사용 | Main AppShell·PlatformTabs·디자인 토큰, 중복 셸·탭·표시 코드 정리. [실행 기록](../operations/enterprise-ai-economics/main-reuse-20261010/README.md) |
| 최신 실행 상태 | verified_local 7개, implemented_local 2개, in_progress 25개, planned 14개입니다. 이번 승인·현금·실행 증거 연결의 범위와 미완료 항목은 상단 최신 통합 기록을 따릅니다. |
| 실제 고객 연결 | [현재 범위](enterprise-ai-economics/05-current-delivery-scope.md)의 CUSTOMER-01~05 보류. 합성 자동 feed로 제품 기능 구현 |
| 운영 반영 | 계획·로컬 구현과 별도입니다. push·운영 migration·환경/연동 설정·태그는 사용자 지시를 별도로 확인합니다. |

이 계획은 기존 E01~E08의 후속 구현·검증 작업을 분해한 것입니다. DWI-01~48과 기존 E 작업의 수를 더해 새 제품 범위로 계산하지 않습니다. 신규 DBE40 역시 기존180의 대체 기준이 아닙니다.

## 2 이번 구현에서 사용자가 얻는 변화

사용자는 매일 데이터를 입력하는 대신, 자동으로 들어온 사실과 공개 기준정보로 정리된 안건을 봅니다. 첫 화면에서 무엇을 결정할지 확인하고, 한 안건 안에서 현재 상황·변화 요인·대안 비용·품질·용량·전환 조건을 비교합니다. 선택 이후에는 승인 여부, 실제 적용 여부, 기대 대비 관측 결과를 따로 확인합니다.

| 제품 변화 | 구현해야 할 결과 | 완료 판단 |
| --- | --- | --- |
| 수동 입력 중심 → 자동 자료 공급 | 동일 포트의 합성 feed가 다음 기간 자료·정정을 공급 | 반복 CSV 없이 저장·재조회·새 평가, DBE-04~10 |
| 기능별 화면 나열 → 안건 중심 검토 | D01에서 우선 안건, D02에서 비교·제약·근거 | DWJ01~06, DWI-23·26 |
| 숫자 표 중심 → 해석 가능한 그래프 | G01~G10과 같은 값을 쓰는 상세/표 | DBE-18~25, DWI-41 |
| 값이 있음 → 판단 가능한 범위 표시 | unknown·부분합·추정·접근 제한·비교 제한 | DBE-01~03·20~22·34 |
| 선택·승인 혼동 → 단계별 명시적 사건 | 고정 평가·검토·선택·투자 승인·예산 링크 | DBE-28~31, P06 |
| 승인됨 → 실행·성과 추적 | 실제 적용 증거·cohort 비교·재검토 | DBE-35~37, DWJ07 |
| Enterprise UI 중복 → Main 공통 기반 | 기존 셸·탭·drawer·차트 표현·토큰 재사용 | Main 회귀와 S01~S11 기능 보존 |

## 3 문서 구성과 작업 원장

| 문서 | 역할 |
| --- | --- |
| [01 기준선·최소 자동 연동](enterprise-decision-workflow/01-foundation-and-data.md) | DWI-01~10: 문맥·권한·저장·feed·정정·배부·자동 갱신 |
| [02 공개 자료·계산·그래프](enterprise-decision-workflow/02-public-data-and-calculation.md) | DWI-11~21: 국내 전력·임금·FX·추정·비용·품질·민감도·분석 job |
| [03 화면·검토·승인](enterprise-decision-workflow/03-screens-and-workflow.md) | DWI-22~31: D02·D01·신호·작업·고정·선택·P06·D03 |
| [04 실행·성과·통합 검증](enterprise-decision-workflow/04-followup-and-delivery.md) | DWI-32~48: D04·X01/X02·호환·제거·품질·복원·인수인계 |
| [05 계약·파일·화면 연결](enterprise-decision-workflow/05-contracts-and-reuse.md) | API 도입 순서, DB 책임, Main 재사용, 기존 화면·그래프 연결 |
| [06 검증·이행·운영](enterprise-decision-workflow/06-verification-and-rollout.md) | 시험 계층·산술 oracle·전체 여정·저장 제약·위험·복원·완료 판정 |
| [07 개발 착수 순서·인계](enterprise-decision-workflow/07-development-sequence-and-handoff.md) | 다음 작업의 세부 순서, 필요한 선행 산출물, 화면·그래프별 인계, 최소 연동·재사용·제거 기준 |
| [08 실행 단위·검증 인계](enterprise-decision-workflow/08-execution-units-and-verification.md) | 현재 위치에서의 변경 순서, 작업별 제출물·실패 조건, 첫 D02 구현 절차, 후속 소비자에서 마칠 검증 |
| [48개 실행 원장](enterprise-decision-workflow/execution-ledger.csv) | 책임·선행/완료 의존·기존 파일/제안 파일·R/DBE·상태·증거 |
| [검증 인계 원장](enterprise-decision-workflow/delivery-handoffs.csv) | 생산 계약·소비 작업·검증 책임·필요 산출물·남은 연결 시험. 기존 작업 상태와 별도로 추적 |
| [DBE40 연결표](enterprise-decision-workflow/acceptance-map.csv) | 설계의 입력·기대 결과 원문, 유일한 주 책임 작업, 검증 상태 |
| [기존55 작업 연결표](enterprise-decision-workflow/existing-task-map.csv) | 기존 E 작업별 후속 작업과 기존 주 수용 기준 |
| [기존180 기준 대사표](enterprise-decision-workflow/existing-acceptance-map.csv) | 기존 주 책임 작업을 통한 후속 후보와 DWI-42 대사 책임 |

실행 원장은 순서·범위·상태의 원본입니다. 작업 카드는 구체적인 구현과 실패 조건의 원본입니다. 요구사항과 계산 의미는 상세 설계가 원본입니다. 기존 원장의 과거 상태를 이 원장으로 덮어쓰지 않습니다. 두 문서가 다르면 현재 사용자 결정과 실제 코드 증거를 확인해 차이를 기록하고 함께 수정합니다.

## 4 기준선: 재사용·확장·신규·남은 검증

| 구분 | 현재 근거 | 이 계획의 처리 |
| --- | --- | --- |
| 재사용: 공통 UI | [Main 재사용 보고](../operations/enterprise-ai-economics/main-reuse-20261010/README.md), [회귀 시험](../../test/unit/presentation/enterprise/main-ui-reuse.test.tsx) | AppShell/PlatformTabs를 다시 만들지 않습니다. 새 화면을 연결하고 실제 Next 회귀를 수행합니다. |
| 재사용: 평가·고정·선택 | [평가 use-case](../../src/application/enterprise/use-cases/evaluate-decision.ts), [결정 API](../../src/infrastructure/http/routes/enterprise-decisions-api.ts) | preview/freeze/record 계약 유지, 화면 view와 신규 상태를 연결합니다. |
| 재사용: 조직·권한·UoW | [권한](../../src/domain/platform/access/permissions.ts), [UoW](../../src/application/enterprise/ports/enterprise-unit-of-work.ts) | 기존 action을 먼저 사용하고 모든 파생값·신규 명령까지 검사 범위를 확장합니다. |
| 재사용: 공유·계약·투자 | [조합 평가](../../src/domain/enterprise/portfolio-evaluation.ts), [투자 use-case](../../src/application/enterprise/use-cases/investments.ts) | 조합의 원천 중복 방지·명시적 승인/예산 연결 유지, P06을 완료합니다. |
| 재사용: 관측·가치 | [관측 use-case](../../src/application/enterprise/use-cases/observations.ts), [가치 규칙](../../src/domain/enterprise/realized-value.ts) | 실행 증거와 cohort 비교를 연결하고 합성 재무 확정 금지를 유지합니다. |
| 확장: 공개 자료 | [bundled reader](../../src/infrastructure/enterprise/bundled-public-evidence-reader.ts) | 현재 고정 GPU/벤치마크/FX 경로를 활용하고 국내 전력·임금 등의 적용 조건을 추가합니다. |
| 확장: 현재 고객 화면 mapper | [customer-screens](../../src/application/enterprise/mappers/customer-screens.ts), [고객 연결 보류](../../src/app/enterprise-customer-page.tsx) | 실제 연결은 열지 않습니다. 합성 자동 feed와 공통 view로 빈 계산 연결을 채웁니다. |
| 신규 제안 | [상세 저장 설계](../design/enterprise-decision-backend/05-state-storage-and-security.md) | WorkItem/ReviewRequest/ExecutionPlan/AnalysisJob은 기존 저장 책임으로 충족되는지 먼저 판정합니다. |
| 검증 미완료 | [재개 기록](../operations/enterprise-ai-economics/resume-20261010/README.md) | 전체 coverage, P06,11화면/180기준, 실제 PG 동시성·복원·성능을 별도 작업으로 추적합니다. |

2026-10-10 Main 재사용 검증은 58개 파일·297개 시험과 타입·변경 파일 lint/format·계층 검사 및 컴포넌트 harness 범위입니다. 이전 전체 시험 8,245 PASS/48 skip과 격리 빌드 성공은 각각 그 실행 시점의 코드 근거입니다. 이를 현재 새 계획 전체의 완료 증거로 사용하지 않습니다.

## 5 단계와 종료점

단계 번호는 책임 묶음입니다. M2는 M1 전체 종료를 기다릴 필요가 없으며 실제 착수 순서는 각 작업의 의존 목록을 따릅니다. 한 명이 작업해도 같은 순서로 진행할 수 있습니다. 책임 역할은 필요한 역량을 나타내며 별도 인원 배정을 확정한 것은 아닙니다.

| 단계 | 작업 | 사용자가 확인할 결과 | 단계 종료 기준 |
| --- | --- | --- | --- |
| M0 기준선·계약 | 01~04 | 어떤 코드·자료를 지키고 어떤 계약을 추가하는지 명확 | 기준선, DTO, 권한, SQL 책임·호환 표 |
| M1 최소 자동 연동 | 05~10 | 자료가 다음 기간으로 자동 갱신되고 지연·정정이 구분 | 동일 source10회 멱등, 정정 불변, 배부 보존, 장애 상태 |
| M2 공개 추정 | 11~15 | 고객 연동 없이 GPU·전력·임금·FX 범위를 설명 | 출처·국내 요금 조건·FX 누락·부담 중복·추정 정책 시험 |
| M3 공통 계산 | 16~21 | 같은 입력의 비용·품질·민감도와 고정 결과 | 산술 oracle, 부분합 제한, 계단/복수 교차, job 멱등 |
| M4 안건·홈 | 22~26 | 그래프를 보고 근거를 확인하고 해야 할 안건을 찾음 | 실제 HTTP/SQL+Next D02/D01, 신호·배정·필터 |
| M5 결정·승인 | 27~31 | 같은 평가를 고정·선택하고 필요한 승인·예산 연결 | stale 거부, 선택 경계, P06, G06, 동시성 국소 시험 |
| M6 실행·확장 | 32~37 | 실제 적용과 결과 확인, 조합·상품 판단 | 실행 증거, cohort, 합성 가치 제한, G07~G10 |
| M7 호환·출고 검증 | 38~48 | 기존 기능을 잃지 않은 검증 가능한 통합 제품 | 40+180 대사, 실제 PG,11품질 명령, 복원, 검토 문서 |

```mermaid
flowchart LR
  A[M0 문맥·권한·저장] --> B[M1 합성 자동 연동]
  A --> C[M2 공개 자료·추정]
  B --> D[M3 공통 평가·그래프]
  C --> D
  D --> E[M4 D02 검토·D01 홈]
  E --> F[M5 고정·선택·승인]
  F --> G[M6 실행·성과·확장]
  G --> H[M7 호환·전체 검증]
  H --> I[운영 반영 검토 문서]
```

이 도식은 단계 흐름을 요약합니다. 정밀한 의존 관계는 48개 원장을 따릅니다. 예를 들어 DWI-32 실행 도메인은 DWI-29 선택 계약이 갖춰지면 M5 화면 전체를 기다리지 않고 진행할 수 있습니다. 기존 앱의 사용 가능한 화면은 각 전환 gate가 통과할 때까지 유지합니다.

DWI-08의 원천 사슬 조회는 DWI-07 다음에 구현하며, 영향 안건·과거 평가 불변의 전체 검증은 DWI-09·16의 매핑·고정 입력 참조가 준비된 뒤 마칩니다. M1 전체 완료를 M3 착수의 일괄 선행 조건으로 두지 않습니다. 이 순서는 기존 평가에 없는 원천 관계를 임의로 만들지 않기 위한 구현 의존 관계입니다.

## 6 첫 번째 완결 구현과 다음 실행 순서

첫 사용자 시연 종료점은 **DWI-23**입니다. 가상 기업 자료를 자동 공급하고, 공통 계산으로 비용·품질·민감도를 만들고, D02의 그래프와 근거를 실제 저장 결과로 확인합니다. 화면에 숫자만 그려 놓는 시연이나 모든 입력을 다시 입력하는 시연으로 완료하지 않습니다.

첫 흐름에 필요한 선행은 DWI-01~22의 의존 폐쇄입니다. 권한·정정·국내 요금·추정·job의 기본 계약을 포함하므로 화면만 먼저 만든 뒤 연결 계약을 뒤늦게 바꾸지 않습니다. 작업마다 기존 코드의 충족 부분은 재사용하며 전체 파일 재작성은 필요하지 않습니다.

이후 DWI-24~26으로 우선 안건과 담당 작업을 연결하고, DWI-27~31로 같은 평가의 고정·선택·승인·예산 링크를 완성합니다. 실행 도메인과 조합/상품 확장은 각 카드의 선행 조건을 만족하면 진행합니다. 제거 작업 DWI-40은 새 경로·현재 권한·기존 URL 대사가 끝난 뒤 수행합니다.

## 7 공통 작업 규칙과 완료 상태

`in_progress`는 계약 일부와 코드·국소 시험이 준비됐지만 작업 카드 전체의 구현이 남은 상태입니다. `implemented_local`과 `verified_local`로 올리기 전에 남은 생산자·소비자 연결을 확인합니다. 일부 조회의 성공으로 안건·평가·승인까지 연결됐다고 판단하지 않습니다.

1. 착수 전에 현재 코드·기존 기준 원문·해당 상세 설계를 읽고 `planned → contract_ready`로 바꿀 근거를 기록합니다. 제안 파일명·필드·정책 한도를 이때 확정합니다.
2. 실패 조건을 독립 oracle로 시험하고 RED를 확인합니다. 기존 코드가 이미 만족하면 관련 회귀 증거를 재사용하며 고의로 코드를 깨서 RED를 만들지 않습니다.
3. 기존 use-case·포트·컴포넌트로 최소 변경을 구현합니다. 영역 간 상태·계산 중복은 줄이고 독립 기능의 대규모 재작성은 피합니다.
4. 관련 GREEN과 REFACTOR 후 타입·lint·계층·변경 시험을 확인합니다. 명령·SHA·expected/actual·fixture·근거 경로를 기록합니다.
5. `implemented_local → verified_local`은 해당 카드의 SQL/HTTP/브라우저 요건까지 충족했을 때만 사용합니다. 전체 품질·사용자 확인·운영 반영 상태는 별도입니다.
6. 하위 작업마다 통합 브랜치에 변경 파일만 국소 commit하고 `feat: … (DWI-23)` 같은 작업 ID를 붙입니다. 기존 E/2C/2D 이력은 바꾸지 않습니다. push는 자동 실행하지 않습니다.

`blocked`는 특정 시험·작업을 실행할 수 없는 구체적 조건이 있을 때 사유와 다음 행동을 기록합니다. 실제 고객 연결 보류는 CUSTOMER-01~05의 `held`이며 합성 제품 작업 전체를 막는 상태가 아닙니다. 원장의 의존 관계는 필요한 산출물의 생산 작업을 가리킵니다. 착수와 완료에 필요한 증거의 범위는 [선행 산출물 표](enterprise-decision-workflow/07-development-sequence-and-handoff.md)의 2절을 따르며, 선행 작업의 최종 CSV·브라우저 검증을 일괄 대기하는 조건으로 해석하지 않습니다. 최종 제품 검증에서는 모든 작업의 남은 연결 증거를 대사합니다.

## 8 계획 단계에서 확정할 수 있는 것과 계측 후 정할 것

| 항목 | 현재 결정 | 후속 확정 책임·시점 |
| --- | --- | --- |
| 화면·그래프·경제적 의미 | 상세 설계 그대로 적용 | 제품 요구 변경 시 연결 문서와 기준을 함께 변경 |
| API view version | 상세 설계의 `format`+`version:1`을 시작 계약으로 사용 | DWI-02 contract_ready |
| DB 테이블·migration 번호 | 논리 책임만 제안, 기존 schema 우선 | DWI-04 현재 journal 대조 후 확정 |
| 전력 요금·임금 수치 | 실제 공개 고정 자료 확인 전 확정하지 않음 | DWI-11~14 source/효력/권리 확인 |
| 품질 기준 95% | 설계 산술 시험의 예시 기준 | 고객 공통 정책으로 자동 승격하지 않음 |
| 자동 수집 주기·지연 경계 | 원천 특성별 정책으로 둘 것 | DWI-05·10; 합성 clock 시험으로 검증 |
| 우선순위 | 설명 가능한 기한·위험·영향 순 | DWI-25에서 fixture/권한과 함께 고정 |
| 분석 대안 수·지점 수·재시도 상한 | 유한한 서버 한도 필수 | DWI-21 계측→DWI-45 검증; 무제한 기본값 금지 |
| 성능 |50업무·12개월·동시20, warm p95≤1초 제안 | DWI-45 실제 환경 기록; 현재 SLA 아님 |
| 개발 기간·인원 | 미확정 | 실측 작업량과 투입 역량 확인 후 산정; 임의 납기 약속 없음 |

## 9 위험과 중단 경계

가장 큰 위험은 새로운 계산식을 늘리는 것보다 동일한 사실·평가·권한을 화면과 승인·성과 끝까지 유지하는 데 있습니다. 각 위험의 반례와 작업 책임은 [검증 계획](enterprise-decision-workflow/06-verification-and-rollout.md)에 있습니다.

시험 자료는 총8GiB 상한과 여유16GiB 규칙을 유지합니다. 직전 기록의 약7.62GB는 고정된 현재 값이 아니므로 실행 전에 다시 측정합니다. 기존1GiB 빌드 예약과320MiB 사용자 증가분을 더하면 직전 기록 기준으로 상한을 넘습니다. 기존 자료 삭제·보존 폴더 이동·상한 임의 변경으로 우회하지 않습니다. 따라서 제품 구현과 국소 검증은 진행 가능하더라도 전체 빌드/대용량 시험은 실제 예약 조건이 충족되기 전 완료로 기록할 수 없습니다.

사용자 시연 서버3192/3193은 보존합니다. 새 검증 서버는 별도 포트와 실행 ID로 시작하고 자신의 PID만 종료합니다. 실제 고객 연결·운영 push·DB 적용·환경 변경은 현재 계획 작성 범위에 없습니다.

## 10 계획 자체의 검증과 Notes & Learnings

- 2026-10-10: 현재 구현 위치에서 남은 개발을 진행할 수 있도록 부속 07의 과거 DWI-07 초안 설명을 갱신했습니다. 부속 08과 검증 인계 14건을 추가해 DWI-06의 UI/CSV, DWI-08의 고정 평가·영향 추적, DWI-10의 화면 상태, DWI-30의 실제 PG 경합 검증을 후속 책임과 연결합니다. 기존 48개 상태·40/55/180 연결표와 제품 파일·stage 변경을 보존합니다. [이번 문서 검증 기록](../operations/enterprise-decision-workflow/plan-execution-detail-20261010/README.md)을 따릅니다.
- 2026-10-10: 개발 순서·화면별 인계·그래프별 확인 행동·최소 연동 비용·legacy 제거 절차를 부속 07에 상세화했습니다. DWI-06의 후속 SQL/CSV 검증과 DWI-07 착수 조건을 분리해 순환 대기를 방지합니다. 미커밋 DWI-07 초안은 보존하며 완료 상태를 올리지 않았습니다. [상세화 검증 기록](../operations/enterprise-decision-workflow/plan-detail-20261010/README.md)에 현재 상태를 반영한 문서 검사와 보존 확인을 기록합니다.
- 2026-10-10: 48개 작업의 의존 관계, 기존55/180 연결, DBE40 주 책임, R01~R16·D01~D04·X01/X02·G01~G10 포함 여부를 기계적으로 검사하도록 구성했습니다.
- 2026-10-10: Main 재사용은 완료 기준선으로 두고, 현재 계획의 새 화면·전체 Next 회귀와 분리했습니다.
- 2026-10-10: 과거 J01~J10과 신규 설계 J01~J08의 충돌을 피하려고 실행 증거에 DWJ01~DWJ08을 사용합니다.
- 2026-10-10: 검증 스크립트와 결과는 [계획 검증 기록](../operations/enterprise-decision-workflow/plan-20261010/README.md)에 연결합니다. 문서 검사 통과는 제품 구현이나 제품 시험 통과가 아닙니다.

- 2026-10-11 병렬 통합: 정정 영향 조회·부분 청구 대사·고정 평가 그래프 API와 서비스 기준안의 자동 원장→TCA→안건 평가를 연결했습니다. 통합 110개 시험과 정적·아티팩트 검사가 통과했습니다. 청구 수량 범위 저장·전체 입력 manifest·공개 추정 연결·다른 대안 자동 계산·정량 품질/추정 범위·화면·전체 검증은 남아 있습니다. [검증 증거](../operations/enterprise-decision-workflow/implementation-20261010/parallel-20261011/result.json). 새 병렬 세션 모델은 사용자 지시에 따라 `gpt-6.1-sol`로 고정합니다.

- 2026-10-11 D02 연결: 전체 입력 고정·제외 자료의 파생값 권한·실제 청구 수량 대사·D02 조회와 첫 그래프 화면을 연결했습니다. 통합 30개 파일·255개 시험과 타입·변경 lint/format·계층·아티팩트 검사를 통과했습니다. G01·G02·G05, 정량 품질·공개 추정·다른 대안 자동 계산과 전체 통합 검증은 남아 있습니다. [통합 증거](../operations/enterprise-decision-workflow/implementation-20261010/workspace-20261011/result.json). 실제 Next·Clerk·전체 빌드는 미검증이며, 기존55/180과 계획48개의 범위를 유지합니다.

- 2026-10-11 대사·분석 연결: 부분 청구 대사를 native 비용·TCA·자동 안건 평가에 연결하고, D02에 고정 평가 원천의 현재 수집 시각을 표시했습니다. G01/G02 비용 변화와 G05 증설·복수 교차의 계산 기반 및 실제 소스 아티팩트를 추가했습니다. 통합38개 파일·304개 시험과 추가 SQL 경계2개, 타입·변경 lint/format·계층·DB·아티팩트 검사가 통과했습니다. 합성 실제 HTTP/PGlite 브라우저에서 대사 후1,232만 원과 저장·재조회를 확인했습니다. G01/G02/G05 서버·저장·화면 연결, 정량 품질·공개 추정·다른 대안 자동 계산, 실제 Next·Clerk와 전체 품질·운영 검증은 남았습니다. [통합 증거](../operations/enterprise-decision-workflow/implementation-20261010/analysis-20261011/result.json).

- 2026-10-11 고정 분석 저장·화면: G01/G02 고정 원천 조회→작업 저장→계산→결과 복원과 화면을 연결했습니다. 27개 파일·172개 시험, 전체 타입·변경 lint/format·계층·DB·엔진 아티팩트·정적 경로 검사가 통과했습니다. G05 실제 모델, 정량 품질·공개 추정·다른 대안 자동 계산, 자율 작업 소비자·실제 PostgreSQL 경쟁, 실제 Next·Clerk·전체 품질·운영 검증은 남았습니다. [통합 증거](../operations/enterprise-decision-workflow/implementation-20261010/jobs-20261011/result.json).

- 2026-10-11 품질 그래프·분석 소비자 연결: 품질 정책·G04·제한된 작업 소비자와 고정 모델 비용의 정합성/현재 권리 경계를 연결했습니다. v4 native 원장 저장·후속 평가와 나머지 전체 계획은 진행 중입니다. [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/quality-20261011/README.md)을 따르며 48개 상태와 기존 55/180 범위를 유지합니다.

- 2026-10-11 모델 대안의 native 원장·후속 평가 연결: 미분류 고정비를 보존한 부분 원장·TCA·새 E1 저장과 D02의 검토/저장/재조회가 연결됐습니다. E0를 덮어쓰지 않으며 전체 비용·대안 품질·실현 절감으로 승격하지 않습니다. [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/native-model-20261011/README.md)을 따르며 48개 상태와 기존 55/180 범위를 유지합니다.

- 2026-10-11 공식 공개 자료 연결: 임금·근로시간의 실제 고정 입력과 공개 출처 등록·권리 조회를 연결했습니다. AWS·한전 자료의 미확인 사용 조건은 계산 차단으로 남겼습니다. [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/public-sources-20261011/README.md)을 따르며 48개 작업과 기존 55/180 범위를 유지합니다.

- 2026-10-11 공개 임금·고정 검토·결정 기록: 공개 임금의 모델/부분 원장/후속 평가와 기존 검토 화면·workflow 결정 기록을 연결했습니다. [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/labor-review-20261011/README.md)을 따르며 전체 범위를 유지합니다.

- 2026-10-11 공개 임금 선택·결정 화면·신호 저장: [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/decision-actions-20261011/README.md)에 화면·저장·보고 연결과 남은 전체 범위를 구분합니다.
