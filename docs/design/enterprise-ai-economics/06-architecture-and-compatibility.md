# 시스템 구조와 호환 계약

이 문서는 신규 Enterprise 설계를 기존 시스템에 연결하는 기술 계약입니다. 경로·엔터티·권한·작업 처리 방식은 설계 제안이며 아직 구현되지 않았습니다. 현재 코드에서 확인한 재사용 지점을 명시하고, 과거 자료·계산·승인·공개 공유를 보존합니다.

## 1 계층과 구현 단위

기존 Clean Architecture를 유지합니다. 도메인은 외부 패키지·DB·HTTP에 의존하지 않으며, 애플리케이션은 포트로 읽기·저장·권한·시간을 전달받습니다. DB 관련 패키지는 `src/infrastructure/db/`에서만 사용하고 서버 구성은 기존 구성 루트를 확장합니다.

| 신규 책임 제안           | 배치·의존 방향                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| 업무·안건·대안·선택      | `src/domain/platform/enterprise/`의 엔터티·불변식, `src/application/platform/use-cases/enterprise/`의 유스케이스 |
| 공수·공유·계약·투자 계산 | domain의 순수 정책·서비스. 기존 Decimal/Money·TC 원장/결과 규칙 재사용                                           |
| 저장·평가·자료 교체      | application의 typed DTO·저장 포트·snapshot·권한·멱등·감사 조합                                                   |
| DB·원문·수집             | infrastructure의 신규 스키마·repository·adapter. 기존 billing·evidence·catalog 재사용                            |
| HTTP·화면                | 기존 route composition과 presentation의 ViewModel·컴포넌트. 계산을 화면에 복제하지 않음                          |
| 구성                     | [server-container.ts](../../../src/infrastructure/config/server-container.ts)의 포트 주입과 capability 등록      |

신규 디렉터리는 책임 경계의 제안입니다. 구현 시 이미 같은 책임의 파일이 있으면 이를 확장합니다. 전면 재작성이나 별도 마이크로서비스·새 데이터베이스·새 프레임워크를 선행 조건으로 두지 않습니다.

## 2 실제 코드의 재사용과 한계

| 현재 파일·계약                                                                                                                                                                                     | 재사용                                   | 추가 설계에서 구분할 점                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| [project.ts](../../../src/domain/platform/projects/project.ts), [scenario.ts](../../../src/domain/platform/projects/scenario.ts), [revision.ts](../../../src/domain/platform/projects/revision.ts) | 조직·프로젝트·시나리오·불변 입력 개정    | 지속 업무·의사결정 사건은 별도 엔터티                                 |
| [save-revision.ts](../../../src/application/platform/use-cases/scenarios/save-revision.ts)                                                                                                         | 기대 개정 검사·동일 입력 재사용          | 업무 연결을 기존 입력에 사후 삽입하지 않음                            |
| [calculation-run.ts](../../../src/domain/platform/calculations/calculation-run.ts), [run-calculation.ts](../../../src/application/platform/use-cases/calculations/run-calculation.ts)              | 입력·manifest·결과·해시 고정             | 현재 calculationKind는 report. 종합 평가 형식을 무작정 끼워 넣지 않음 |
| [comparisons.ts](../../../src/application/platform/ports/comparisons.ts)                                                                                                                           | 고정 실행 비교·fingerprint               | 선택 이유·책임·조건을 가진 DecisionCase와 역할이 다름                 |
| [budget-baseline.ts](../../../src/domain/platform/budgets/budget-baseline.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts)                                                      | 프로젝트 승인 예산·고정 금액             | 현재 프로젝트당 승인 기준 하나. 투자 한도 승인은 별도 자원            |
| [workload.ts](../../../src/domain/entities/workload.ts)                                                                                                                                            | 수요·사용자·토큰 계산                    | 템플릿 문자열 ID를 지속 업무 ID로 사용하지 않음                       |
| [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [shared-infrastructure.ts](../../../src/domain/services/shared-infrastructure.ts)                                                | 미산정·부분합·계산 내 공유 비용          | 조직 간 공유 자원·계약 의무·회피 가능 비용은 신규                     |
| [actual-record.ts](../../../src/domain/platform/billing/actual-record.ts), [actuals.ts](../../../src/application/platform/ports/actuals.ts)                                                        | 청구/사용량·세금/credit/refund·일관 조회 | 공수·품질·가치를 청구 행에 합치지 않음                                |
| [evidence-store.ts](../../../src/application/platform/ports/evidence-store.ts), [read-evidence.ts](../../../src/application/platform/use-cases/catalog/read-evidence.ts)                           | 원문 바이트·해시·조회 범위               | 새 자료군의 공개·조직·권리·파생값 정책 필요                           |
| [published-catalog.ts](../../../src/infrastructure/http/routes/published-catalog.ts)                                                                                                               | 공개·조직 가격 기준정보 발행             | 기존 contracts 경로는 구매 계약·지급·해지 원장이 아님                 |
| [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [project-context.ts](../../../src/application/platform/use-cases/projects/project-context.ts)                          | transaction·감사·멱등·조직/프로젝트 권한 | 전사 자원에도 같은 원칙 적용                                          |
| [permissions.ts](../../../src/domain/platform/access/permissions.ts), [required-permission.ts](../../../src/domain/platform/access/required-permission.ts)                                         | 역할→권한→동작 검증                      | 신규 동작과 필드 projection 확장                                      |

2026-10-07 읽기 전용 탐색에서는 신규 TCA의 `CostBoundaryRevision`, `EconomicEvaluationResult`, `project_workloads`와 투자 포트폴리오 구현을 확인하지 못했습니다. 계획에 존재하는 것과 실제 코드에 존재하는 것을 구분합니다. 착수 시 HEAD·관련 심볼·migration 파일을 다시 확인합니다.

## 3 저장 구조와 무결성

| 신규 테이블군 제안                                                              | 주요 키·제약                                                            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| business_services, business_service_revisions                                   | 조직+ID, 불변 개정, 상태·책임·목적, head generation                     |
| service_workload_bindings                                                       | 서비스 개정·project_workload·scenario 개정·기간·분할 개정, 조직 복합 FK |
| operating_model_revisions, operating_steps                                      | 그래프·입출력·분기·공수·반복 정책, 순환/합계 검증                       |
| decision_cases, decision_case_revisions, decision_targets                       | 영속 안건과 개정, 유형별 대상 FK·정확히 하나의 대상 참조                |
| alternative_revisions, alternative_components                                   | 대안·기간·구성·실행·비용 대응, 유형별 허용 참조                         |
| decision_evaluation_runs, evaluation_input_refs                                 | 입력 manifest·형식·엔진·결과·해시, 자료별 접근 유형                     |
| decision_records, follow_up_records                                             | 고정 실행·선택·이유·조건·대체 사건, 추가 전용 이력                      |
| review_condition_revisions, review_signals                                      | 조건·대상·원인 자료/기한 구간 유일성, 판단 불가 상태·확인·해소 사건     |
| resource_pools, resource_pool_revisions, resource_usage_revisions               | 단위·기간·용량·원천 비용·수요/예약/실사용 구분                          |
| commercial_contracts, commercial_contract_revisions                             | 구매 조건·효력·갱신·지급·권리·근거, 기존 가격 contract와 다른 명칭      |
| contract_consumptions, capital_plan_revisions                                   | 단위·기간·잔액 보존, 구매/유지/매각·인식 정책                           |
| portfolios, portfolio_revisions, portfolio_choices                              | 기간별 제약·후보·대안·시점·규모·의존 관계                               |
| portfolio_evaluation_runs, portfolio_decision_records                           | 고정 조합·결과·해시·결정                                                |
| portfolio_authorizations, budget_commitment_links                               | 별도 투자 승인·기대 현재 승인, 기존 baseline 연결·중복 사용 차단        |
| demand_policy_revisions, redeployment_plan_revisions                            | 수요 제한·거부/대기 정책, 시간·용량 이동의 계획·실행·관측 구분          |
| customer_segment_revisions, service_commercial_plans, revenue_dataset_revisions | 선택 경로 P의 고객군·제공 조건·매출 자료. 비용 청구와 별도 인식·권한    |

위 표는 논리 저장 단위입니다. 실제 테이블 분할은 기존 저장소를 확인해 정하되 조직·FK·개정·상태·해시를 검증 불가능한 JSON 안에만 숨기지 않습니다. 유형별 대상은 `type + 임의 ID`만 저장하지 않고 서비스/자원/계약/포트폴리오 참조의 CHECK·FK 또는 별도 링크 테이블로 제한합니다.

행의 값·상태·조직 소유는 DB 제약으로 보호합니다. 그래프 순환, 배부 보존, 의존성·편익 중복, 여러 표의 자료 모드와 개정 일치는 유스케이스 transaction에서 검사합니다. 기존 적용 migration은 수정하지 않으며 신규 번호는 생성 시 확인합니다.

## 4 형식·버전·해시

현재 ScenarioInput 3~6 및 1·2의 이관 reader, ResultDocument 1·2와 구형 엔진 의미를 보존합니다. 기존 TC 계획의 ScenarioInput7·ResultDocument3·EconomicEvaluationResult1을 재사용합니다. 전사 관계를 저장하기 위해 모든 과거 입력을 신형으로 올리지 않습니다.

새 종합 평가 형식은 `ai-cost-dashboard/decision-evaluation` version 1, `ai-cost-dashboard/portfolio-evaluation` version 1을 제안합니다. 두 형식은 기존 계산 결과를 고정 참조하며, 신형 ScenarioInput8을 이번 설계만으로 추가하지 않습니다. payload의 의미가 실제로 달라질 때 별도 형식 개정과 호환 시험을 수행합니다.

canonical 입력에는 계산에 영향을 주는 개정·정책·단위·Decimal 값·분모·기간을 포함합니다. 배열 순서가 의미 없는 경우 정렬 규칙을 고정하고, 대안 표시 순서 등 의미 있는 순서는 보존합니다. 표시 이름·현재 권한 경고 같은 비계산 메타데이터로 과거 결과 해시를 바꾸지 않습니다. 결과 format·schema·engine·policy 버전을 각각 기록합니다.

## 5 API와 유스케이스

공통 접두사는 `/api/organizations/{organizationId}/enterprise`입니다. 아래의 짧은 경로는 이 접두사에 이어집니다. 기존 프로젝트·계산·TCA API는 유지합니다. 전체 목록은 cursor 방식으로 조회하며 정렬·필터·범위가 cursor에 포함됩니다.

| 경로                                                                  | 동작           | 저장·출력 계약                                                       |
| --------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------- |
| `/services`                                                           | GET, POST      | 허용 범위 목록, 지속 업무 초안                                       |
| `/services/{id}/revisions`                                            | POST           | 기대 개정 검사 후 업무·운영 정의 개정                                |
| `/services/{id}/workload-bindings`                                    | POST           | 명시적 프로젝트 업무 연결·분할 검사                                  |
| `/decision-cases`                                                     | GET, POST      | 안건 목록·초안                                                       |
| `/decision-cases/{id}/revisions`                                      | POST           | 범위·기준안·제약 개정                                                |
| `/decision-cases/{id}/alternatives`                                   | POST           | 새 대안 개정. 기존 실행 참조·접근 검사                               |
| `/decision-cases/{id}/evaluations`                                    | POST           | 입력 고정·평가 저장. 가변 최신 값의 직접 계산 금지                   |
| `/decision-evaluations/{id}`                                          | GET            | 저장된 결과와 현재 접근·자료 상태 projection                         |
| `/decision-evaluations/{id}/export`                                   | POST           | 같은 fingerprint의 허용 보고·CSV 생성                                |
| `/decision-cases/{id}/decisions`                                      | POST           | 고정 평가·대안의 선택 사건                                           |
| `/decision-cases/{id}/follow-ups`                                     | GET, POST      | 후속 계획·실행·관측 연결                                             |
| `/resources`, `/resources/{id}/revisions`                             | GET/POST, POST | 공유 자원·용량·원천 비용·사용 개정                                   |
| `/commercial-contracts`, `/commercial-contracts/{id}/revisions`       | GET/POST, POST | 권한 있는 계약 조회·개정                                             |
| `/commercial-contracts/{id}/consumptions`                             | POST           | 사용량·약정 잔액·근거 개정                                           |
| `/capital-plans`, `/capital-plans/{id}/revisions`                     | GET/POST, POST | 구매·임대·사용 기간·잔존 가치·현금/기간 원가 정책의 별도 계획 개정   |
| `/portfolios`, `/portfolios/{id}/revisions`                           | GET/POST, POST | 제약·후보·사용자 조합 개정                                           |
| `/portfolios/{id}/evaluations`                                        | POST           | 고정 조합의 합계·제약·중복 검사                                      |
| `/portfolio-evaluations/{id}`                                         | GET            | 고정 평가·제한 상태                                                  |
| `/portfolio-evaluations/{id}/export`                                  | POST           | 동일 실행의 권한 제한 출력                                           |
| `/portfolios/{id}/decisions`                                          | POST           | 선택 조합·조건·이유 기록                                             |
| `/portfolios/{id}/authorizations`                                     | POST           | 별도 투자 한도 승인, 기존 프로젝트 승인 변경 없음                    |
| `/portfolios/{id}/budget-links`                                       | POST           | 기존 승인 baseline과 배정의 명시적 연결                              |
| `/demo-templates`                                                     | GET            | 합성임을 표시한 고정 예시 목록                                       |
| `/demo-templates/{id}/instantiate`                                    | POST           | demo 공간에 복제, 고객 실적 생성 불가                                |
| `/services/{id}/demand-policies`, `/services/{id}/redeployment-plans` | GET, POST      | 수요 정책·재투입 계획의 고정 개정. 실제 운영 변경 없음               |
| `/services/{id}/commercial-plans`                                     | GET, POST      | 선택 경로 P의 고객군·가격·제공 조건 개정                             |
| `/services/{id}/revenue-imports`                                      | POST           | 합성/고객 매출 배치 미리보기. 확정은 측정 자료의 검토·정정 패턴 적용 |
| `/decision-cases/{id}/review-conditions`                              | GET, POST      | 재검토 조건 개정·필드형/지표/기간 검사                               |
| `/review-signals`                                                     | GET            | 허용 범위의 재검토 신호와 판단 자료 부족 목록                        |
| `/review-signals/{id}/actions`                                        | POST           | 확인·보류·해소 사건. enterprise.write와 원인 자료 읽기 권한 검사     |

### 상세와 과거 개정 읽기

`/services/{id}`, `/decision-cases/{id}`, `/resources/{id}`, `/commercial-contracts/{id}`, `/portfolios/{id}`는 GET으로 영속 자원·현재 head 식별자·허용 요약·개정 목록 cursor를 반환합니다. 같은 경로의 `/revisions/{revisionId}`는 지정한 불변 개정과 참조 manifest·해시를 반환합니다. 대안은 `/alternatives/{id}/revisions/{revisionId}`로 읽고, 업무 운영·수요·재투입·상품 정책의 상세는 이를 고정 참조한 업무 개정의 허용 projection 또는 명시적 개정 조회로 읽습니다.

과거 실행에서 이동한 화면은 해당 실행이 참조한 revisionId를 사용합니다. 최신 head가 달라졌으면 최신 보기 링크를 별도로 제공하고 조용히 교체하지 않습니다. 목록·상세·개정 조회 모두 현재 조직·자료 권한을 검사하며 원문 공개 범위와 해시 불변성을 동시에 유지합니다. 부모에 속하지 않는 revisionId는 거부합니다.

매출 배치의 `/revenue-imports/{id}` GET은 미리보기·진단·처리 상태를, `/confirm` POST는 기대 generation을 검사한 확정을, `/replace` POST는 새 배치와의 명시적 대체를 제공합니다. 이 하위 경로도 조직 Enterprise 접두사를 사용하며 측정 배치와 같은 불변·멱등·권한 규칙을 적용합니다.

자본 계획의 `/capital-plans/{id}` GET과 `/capital-plans/{id}/revisions/{revisionId}` GET은 현재 계획 또는 지정한 고정 개정을 반환합니다. 가정 계획은 enterprise 권한, 실제 계약·내부 원가 참조는 해당 자료의 읽기 권한을 추가로 검사합니다. 자본 계획 작성은 계약 체결이나 법정 회계 처리의 확정이 아닙니다.

S10의 공통 수입 화면도 자료군별 기존 경로를 유지합니다. 청구는 `/api/organizations/{id}/billing/imports`와 `/api/billing/imports/{id}/confirm`, 결과·공수·장애 측정은 TC의 `/api/organizations/{id}/measurement-imports`와 `/api/measurement-imports/{id}/confirm`, 매출은 위 Enterprise revenue-imports 경로입니다. 앞의 `/api/` 전체 경로에 Enterprise 접두사를 중복 적용하지 않습니다. 같은 폼을 사용한다는 이유로 모든 자료를 범용 `/imports` API나 청구 행에 넣지 않습니다.

쓰기 요청은 `Idempotency-Key`와 `expectedRevisionId` 또는 `expectedGeneration`을 받습니다. 초기 생성은 기대 head가 없음을 명시합니다. 잘못된 추가 필드를 무시하지 않고 거부합니다. 평가 요청 예시는 아래와 같습니다. ID 문자열은 읽기용 자리표시자이며 실제 요청은 UUID를 검사합니다.

```json
{
  "schemaVersion": 1,
  "expectedCaseRevisionId": "case-revision-UUID",
  "baselineAlternativeRevisionId": "baseline-UUID",
  "alternativeRevisionIds": ["baseline-UUID", "alternative-UUID"],
  "expectedReferenceGeneration": 12,
  "dataMode": "demo"
}
```

조직·접근 범위·작성자·확정 상태는 body를 신뢰하지 않고 인증·저장 자료에서 결정합니다. `dataMode`는 지정한 공간·모든 입력과 맞는지만 확인하며 고객 자료를 demo로 재표시하는 스위치로 사용하지 않습니다. 동일한 공개 가격을 demo와 customer가 참조하는 것은 허용하되 조직 내부 개정을 서로 교차 참조하지 않습니다.

## 6 권한과 출력 범위

기존 viewer·editor·budget_approver·admin과 플랫폼 역할을 유지합니다. 기존 TC의 measurement 2개·value 3개 권한도 유지합니다. 다음 신규 Permission을 `ROLE_PERMISSIONS`와 `PlatformAction`에 명시적으로 추가하는 기본안을 제안하며 개인별 grant 테이블은 신설하지 않습니다.

| Permission 제안            | 기본 역할                              | 허용 범위                                                              |
| -------------------------- | -------------------------------------- | ---------------------------------------------------------------------- |
| enterprise.read            | viewer, editor, budget_approver, admin | 조직 내 비민감 업무·안건·자원·투자 요약                                |
| enterprise.write           | editor, admin                          | 업무·안건·대안·가정·계획 개정. 실제 내부 자료의 확정 권한과 별도       |
| decision.record            | editor, budget_approver, admin         | 안건 선택·후속 기록. 비용·투자 승인 권한 아님                          |
| resource.manage            | admin                                  | 실제 공유 자원·사용·원천 비용 대응 관리. 청구 자료는 billing 권한 추가 |
| commercial_contract.read   | budget_approver, admin                 | 상업 계약 조건·지급·해지·관련 파생값 상세                              |
| commercial_contract.manage | admin                                  | 상업 계약·실사용 조건의 검토·개정                                      |
| portfolio.write            | editor, admin                          | 후보·가정·제약·선택 조합 편집. 민감 입력 조회는 각 자료 권한 추가      |
| portfolio.approve          | budget_approver, admin                 | 고정 포트폴리오의 투자 한도 승인                                       |

플랫폼 운영자·가격 발행자는 조직 내부 접근을 자동으로 얻지 않습니다. 기존 역할 구성이 실제 구매·운영 담당자의 최소 권한을 표현하지 못한다면 조직 도입 전 역할 정책을 별도 확장해야 합니다. 이를 숨기기 위해 editor에게 계약 원문 조회를 허용하지 않습니다.

기존 `contract.read` 행동과 `contract.manage` 권한은 조직 가격 카탈로그 경로에서 사용하므로 의미를 보존합니다. 실제 구매 계약에는 위의 `commercial_contract.*`를 사용합니다. 가격 조회 권한이 실제 지급·해지 자료의 접근으로 확대되지 않도록 별도 반례를 검증합니다.

평가 생성·읽기·내보내기는 enterprise.read와 **사용한 모든 내부 자료 권한의 교집합**을 검사합니다. 청구에는 billing.read, 측정에는 measurement.read, 가치에는 value.read, 상업 계약에는 commercial_contract.read가 추가됩니다. editor의 가상 계약 계획은 기업 실계약과 별도 가정이며 실제 계약 문서나 내부 조건을 입력 우회로 읽을 수 없습니다.

안건 요약에는 민감한 금액·비율·순위·파생 결론을 제외한 상태·필요 역할만 제공할 수 있습니다. 허용되지 않은 입력으로부터 만든 '저렴함' 표시도 민감 파생값일 수 있습니다. 서버가 허용 필드 목록으로 응답하고 클라이언트에서 숨기는 방식에 의존하지 않습니다.

수요·재투입·상품 가정 개정은 enterprise.write를 사용합니다. 매출 원문·상세는 value.read, 수입 미리보기·확정·대체는 measurement.manage와 value.read를 모두 요구하고, 재무 확인 사건은 value.review를 요구합니다. 매출 원문 확보와 가치 귀속 검토는 별도 동작이며 내부 매출이 포함된 평가도 그 권한을 상속합니다.

## 7 평가·저장 트랜잭션

작은 고정 평가의 기본 경로는 권한과 개정 확인 → 입력 manifest 구성 → 순수 계산 → 결과·해시·감사·멱등 기록 저장입니다. 읽기와 저장에는 전용 read/write snapshot 포트를 사용합니다. 기존 `ActualsRepository.useReadSnapshot()`은 read-only이므로 쓰기 평가에 재사용하지 않습니다.

현재 head를 해석하는 경우 일정 순서로 대상 head를 잠그고 기대 generation을 확인합니다. 외부 API·파일 업로드·문서 추출은 transaction 밖에서 먼저 처리합니다. 현재 발행값을 읽은 뒤 외부 호출을 기다리는 동안 불분명한 최신 상태로 계산하지 않습니다.

큰 파일 처리·보고 생성·대규모 평가에는 `pending/running/succeeded/failed/cancelled` 작업 기록을 사용할 수 있습니다. worker는 고정 입력만 처리하고 재시도 시 동일 요청의 중복 결과를 만들지 않습니다. 완료 저장 시 권한·철회 정책과 기대 상태를 다시 검사하며, 입력 고정 후 새 자료가 나왔다는 사실은 새 평가 필요 상태로 기록합니다. 동기/비동기 전환 기준은 07의 부하 시험으로 정하고 새 큐 서비스 도입을 선행 조건으로 두지 않습니다.

## 8 오류 계약

| 코드                          | 조건과 복구                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SERVICE_BINDING_AMBIGUOUS     | 업무 매핑이 여러 범위에 중복됩니다. 명시적 분할·기간을 입력합니다.                                                                                      |
| DATA_MODE_MISMATCH            | demo/customer 내부 참조가 섞였습니다. 구조만 복제하고 자료를 새로 등록합니다.                                                                           |
| COMPARISON_SCOPE_MISMATCH     | 기간·품질·업무·단위가 맞지 않습니다. 범위 재정의 또는 참고 비교를 선택합니다.                                                                           |
| SOURCE_EVENT_DOUBLE_COUNT     | 같은 원천 비용·편익을 중복 반영했습니다. 구성·배부·대체 관계를 확인합니다.                                                                              |
| RESOURCE_UNIT_MISMATCH        | 공유 수요와 용량의 단위·기간이 다릅니다. 검증된 변환·기간 대응이 필요합니다.                                                                            |
| CONTRACT_TERMS_INCOMPLETE     | 의무 계산에 필요한 계약 조건이 없습니다. 부분 결과와 누락 조건을 제공합니다.                                                                            |
| DEPENDENCY_CYCLE              | 실행 또는 투자 완료의 선행 그래프가 순환합니다. 순환 경로를 반환하고 수정합니다. 일반 자원 참조와 상한이 있는 명시적 재시도는 별도 계약으로 검사합니다. |
| PORTFOLIO_CONSTRAINT_VIOLATED | 선택 조합이 기간별 제약을 초과합니다. 위반 기간·단위·초과량을 반환합니다.                                                                               |
| STALE_REVISION                | 기대 개정과 현재 head가 다릅니다. 새 상태 확인 후 새 개정을 작성합니다.                                                                                 |
| FINGERPRINT_CHANGED           | 내보내기/승인 대상이 화면에서 본 대상과 다릅니다. 원래 실행을 선택합니다.                                                                               |
| EVIDENCE_ACCESS_REVOKED       | 입력 또는 결과의 현재 접근 권한이 없습니다. 허용 상태만 제공합니다.                                                                                     |
| UNSUPPORTED_SCHEMA_VERSION    | reader가 자료를 해석하지 못합니다. 지원 reader로 열며 필드를 삭제하지 않습니다.                                                                         |

평가가 정상 수행됐지만 대안이 제약을 위반한 경우에는 구조화된 평가 결과로 반환합니다. 잘못된 입력은 422, 개정 충돌은 409, 인증·타 조직 비노출은 기존 401/403/404 정책을 따릅니다. 원문·비밀 값·SQL 내용은 오류·로그에 포함하지 않습니다.

## 9 호환 도입·복원·운영

읽기 지원 → 신규 쓰기 비활성 상태의 호환 시험 → 데이터 이관/연결 검증 → 기능별 쓰기 활성화 순으로 기술 의존 관계를 유지합니다. 이는 R1 판매 완료 후 R2를 개발한다는 단계 제한이 아닙니다. 서로 독립적인 UI·계산·자료군은 공통 계약을 기준으로 병행할 수 있습니다.

신규 기능을 비활성화해도 저장한 새 결과를 읽을 수 있는 reader를 유지합니다. 구형 배포로 되돌릴 수 있다는 이유로 새 형식 reader를 제거하지 않습니다. 보관본에는 형식 버전·원문/manifest 해시·개정 관계를 포함하고 복원 검증에서 같은 결과와 조직 격리를 확인합니다. 운영 DB·키·예약·Vercel 설정·push는 기존 명시 승인 절차를 따릅니다.

로그는 조직의 비밀 자료 대신 동작·불투명 ID·성공/오류 코드·처리 시간·자료군·건수를 기록합니다. 조직별 cache key, 정책 버전, 현재 접근을 검사하고 권한 회수 후 캐시가 민감 응답을 제공하지 않도록 합니다. 공개 자료 캐시와 조직 평가 캐시를 분리합니다. 다운로드도 고정 실행·사용자 권한을 다시 확인합니다.

## 10 수용 기준

| ID        | 확인할 결과                                                                                                |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| EE-SYS-01 | 기존 입력 1·2 이관과 3~6, Result1·2의 canonical 결과·해시·승인 금액을 보존합니다.                          |
| EE-SYS-02 | 기존 TC7/3/economic1과 신규 decision/portfolio 형식을 구분하고 잘못된 엔진 선택을 거부합니다.              |
| EE-SYS-03 | 조직 복합 FK와 대상 유형 제약으로 타 조직·잘못된 유형 참조를 차단합니다.                                   |
| EE-SYS-04 | 공개 공유·URL·캐시·첨부·보고·CSV·재전송에서 내부 원문과 파생값이 노출되지 않습니다.                        |
| EE-SYS-05 | 동일 멱등 키 재시도는 중복 저장을 만들지 않으며 다른 본문·권한 회수를 검사합니다.                          |
| EE-SYS-06 | 평가 저장은 하나의 고정 입력 집합을 사용하며 transaction 안에서 외부 API·추출을 실행하지 않습니다.         |
| EE-SYS-07 | 계약 가격 발행 API와 상업 계약 API가 다른 저장·권한·자료 의미를 유지합니다.                                |
| EE-SYS-08 | 포트폴리오 승인은 별도 자원이고 기존 예산 baseline 링크에서 배정·승인액을 중복 계산하지 않습니다.          |
| EE-SYS-09 | 신규 writer를 끈 상태에서도 이미 저장한 새 결과·보고를 읽고 복원 검증할 수 있습니다.                       |
| EE-SYS-10 | 실패·재시도·취소한 작업에서 부분 성공 결과가 확정 평가로 노출되지 않습니다.                                |
| EE-SYS-11 | 자료 권한을 회수하면 기존 평가·캐시·다운로드에도 즉시 현재 접근 정책을 적용합니다.                         |
| EE-SYS-12 | 한 출처 장애가 기존 고정 결과 조회와 관련 없는 업무 입력을 중단시키지 않습니다.                            |
| EE-SYS-13 | 상세·고정 개정 GET은 부모 관계·조직·현재 권한을 검사하고 최신 head로 과거 실행의 입력을 대체하지 않습니다. |
