# Enterprise 구현 중단 인수인계 — 2026-10-11

**현재 상태는 사용자 요청에 따른 구현 중단입니다.** 사용자가 “일단 여기서 멈추자”라고 지시한 뒤 병렬 작업 3개와 실행 중 시험을 중지했습니다. 이번 요청으로 인수인계 문서만 작성했습니다. 다음 담당자는 사용자가 구현 재개를 지시한 뒤 아래 순서로 진행합니다.

마지막 검증 완료 커밋은 `e859ab539ae93797a88b839583cfd71d6313f23e`입니다. 이후 검토 요청(DWI-28)과 투자 조합 화면(DWI-36)을 작성하다 멈췄습니다. **이 후속 변경은 미커밋이며, 전체 타입 검사 실패와 페이지·API 연결 작업이 남아 있습니다.** 마지막 커밋의 통과 기록을 현재 작업 폴더 전체의 통과 기록으로 사용하면 안 됩니다.

## 1. 작업 위치와 먼저 읽을 자료

| 항목 | 현재 값과 의미 |
| --- | --- |
| 실제 구현 폴더 | `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration` |
| 실제 구현 브랜치 | `codex/windows-enterprise-integration` |
| 마지막 커밋 | `e859ab53` — 담당 작업·검토 홈과 투자 조합 원가 연결 |
| 사용자가 연 원본 폴더 | `C:/Users/aquap/Desktop/AI Cost Dashboard` |
| 원본 HEAD / 브랜치 | `0e69175` / `codex/phase2c-data-integration` — 최신 Enterprise 통합 코드 전체가 반영된 위치가 아닙니다. |
| 후속 변경 | 추적 파일 4개 수정, 새 소스·시험 파일 21개. 합계 25개입니다. 문서·로그와 과거 보존 자료는 별도입니다. |
| staging | 문서 작성 전 확인에서 staged 파일은 없습니다. |
| 병렬 작업 모델 | 사용자가 지정한 `gpt-6.1-sol`을 사용합니다. |

다음 순서로 읽습니다.

1. [작업 규칙](../../../AGENTS.md), [실행 방법](../../../README.md), 이 문서입니다.
2. [Enterprise 의사결정 설계](../../design/DESIGN_enterprise-decision-backend.md), [상세 구현계획](../../plans/PLAN_enterprise-decision-workflow-implementation.md), [계약과 Main 재사용](../../plans/enterprise-decision-workflow/05-contracts-and-reuse.md)입니다.
3. [48개 작업 원장](../../plans/enterprise-decision-workflow/execution-ledger.csv), [개발 순서와 인계](../../plans/enterprise-decision-workflow/07-development-sequence-and-handoff.md), [실행 단위와 검증](../../plans/enterprise-decision-workflow/08-execution-units-and-verification.md)입니다.
4. [기존 Enterprise 설계](../../design/DESIGN_enterprise-ai-economics.md), [기존 구현계획](../../plans/PLAN_enterprise-ai-economics-implementation.md), [고객 연결 보류·현재 범위](../../plans/enterprise-ai-economics/05-current-delivery-scope.md)입니다.
5. [마지막 통합 기록](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)과 [그 검증 결과](../../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/result.json)입니다.

기존 [상세 인수인계](../AI_COST_DASHBOARD_HANDOFF.md)는 2026-10-09의 분리 작업 폴더·원본 보존 내역을 설명합니다. 그 안의 이전 HEAD·4GiB 상한·중단 원인은 당시 기록입니다. 현재 상태는 이 문서와 연결한 최신 증거를 우선합니다. Graft MCP가 바탕화면 원본을 가리키면 최신 통합 구현의 근거로 사용하지 않습니다.

## 2. 제품 방향과 유지할 결정

목표는 기업 담당자가 AI 도입·교체·운영·투자 대안을 같은 근거로 비교하고 결정하는 데 걸리는 시간을 줄이는 것입니다. 화면은 필요한 정보를 그래프로 요약하고, 미확인 항목과 다음 행동을 연결해야 합니다. 운영 담당자가 원가·사용량·공수를 반복해서 입력하는 방식으로 연동 비용을 줄이지 않습니다.

- 기업 시스템 연동은 의사결정에 꼭 필요한 정보에 한정합니다. 공개 GPU·모델 가격, 성능, 국내 전기요금, 임금·근로시간, 환율·거시 자료를 수집하고 적용 범위 안에서 추정합니다. 공개 자료만으로 실제 고객의 품질·청구·공수·계약·매출을 확인했다고 표시하지 않습니다.
- 실제 고객 연결은 보류합니다. 필요한 내부 자료는 현실적인 합성 자료로 구현하고 시연 의존을 표시합니다. 저장·고정·선택·권한·감사는 실제 로컬 기능으로 동작해야 합니다. 브라우저 시연 저장과 서버 저장은 구분합니다.
- Main의 셸·페이지 구조·표·차트·상세 패널·오류 처리를 재사용합니다. 기존 Enterprise 코드의 재사용 여부는 계획의 책임·계약에 따라 판단하며, 현재 미커밋 파일을 일괄 삭제하지 않습니다.
- 미확인은 `null`과 이유로 남깁니다. 0원, 실제 절감, 실현 ROI, 최적 투자안으로 바꾸지 않습니다. 부분 원가는 전체 비용과 구분합니다.
- 조직·자료 모드·기간·시간대·통화·품질 조건이 맞아야 직접 비교합니다. 고정 평가 ID·개정·지문을 보존하고, 최신 평가를 임의 선택하지 않습니다.
- 검토 완료, 안건 선택, 투자 한도 승인, 예산 연결, 계약·지급, 실현 성과는 별도 사건입니다. `reviewed`는 검토 완료만 뜻합니다.
- 현재 원천 사용권과 조직 권한을 파생 그래프·보고·재전송에서도 검사합니다. 변경·감사·멱등 기록은 같은 transaction에서 처리합니다.

공개 자료 연결의 현재 한계도 유지합니다. 공식 임금·근로시간은 선택과 일부 모델 계산에 연결했습니다. AWS GPU·한전 요금은 고정 출처 등록과 일부 입력 기반이 있지만, 효력·권리·적용 조건이 확인되지 않은 범위는 계산을 차단합니다. GPU·국내 전력의 완전한 계산 연결, 다중 역할 임금과 거시 자료까지 모두 끝난 상태가 아닙니다.

## 3. 마지막 커밋에서 확인한 범위

`e859ab53`의 핵심 변경은 다음과 같습니다. 아래 내용은 커밋의 범위이며 후속 미커밋 파일의 완성을 뜻하지 않습니다.

| 작업 | 구현·검증한 내용 | 남은 경계 |
| --- | --- | --- |
| DWI-25 담당 작업 | 활성 구성원 배정, 기한·보류·상태 관리, 기대 개정 검사, 같은 요청 재전송, 감사 rollback, 현재 권한·부분 원천 표시입니다. | 확인된 금액 영향과 더 넓은 필터는 남았습니다. 작업 500행·구성원 200명 초과는 제한을 알립니다. |
| DWI-26 검토 홈 | 서버 우선순위·건수, 작업 상세와 관리, 연결 안건의 저장된 비용 추이, 현재 권한 재확인입니다. | 그래프는 접근 가능한 연결 안건 한 개의 추이입니다. 전사 합계·수집 지연 현황이 아닙니다. |
| DWI-30·36 투자 원가 | 고정 workflow/TCA 비용을 같은 선택의 기존 비용에 대체 연결하고 중복을 차단합니다. 현재 원천 권리를 다시 확인합니다. | G08/G09 제품 페이지와 전체 승인·예산 연결 여정은 완료하지 않았습니다. |
| 엔진 보존 | portfolio v1 실행 묶음을 보관하고 v2 계산을 별도 식별합니다. 0071·0072 migration을 추가했습니다. | 운영 DB 적용·실제 PostgreSQL 동시성 검증은 하지 않았습니다. |

관련 회귀시험은 34개 파일·178건 통과입니다. 별도의 migration 시험 5건도 통과했습니다. 전체 타입·계층·DB 구조·정적 검사와 엔진 보존 검사, 변경 범위 lint·format을 통과했습니다. 이 수치는 전체 제품의 수용 기준 완료율이 아닙니다.

이번 문서 작성에서는 제품 시험을 다시 실행하지 않았습니다. 대신 Git에 저장된 소스 72개와 명령 결과 9개의 해시가 기존 최종 증거와 일치하는지 읽기 전용으로 확인했습니다. [snapshot.json](snapshot.json)에 결과를 기록했습니다. 작업 폴더 원본 바이트의 해시와 Git의 LF 기준 해시는 구분합니다.

48 DWI 원장의 상태는 **verified_local 7개 / implemented_local 1개 / in_progress 22개 / planned 18개**입니다. DWI-28은 원장상 `planned`이며, 미커밋 구현 착수 사실을 이 문서에 따로 남겼습니다. 문서 작성만으로 원장 상태를 올리지 않았습니다. 기존 **55개 작업·11개 화면·180개 기준**과 DWI 계획의 신규 기준도 유지합니다.

## 4. 중단 당시 변경과 소유 범위

[source-files.csv](source-files.csv)는 소스·시험 25개의 경로, 추적 상태, 당시 담당, 원본·LF 해시를 담습니다. [working-tree-status.txt](working-tree-status.txt)는 문서 본문을 작성하기 전 Git 상태입니다. 과거 로그·출력물도 포함하므로 그 목록 전체를 이번 작업 파일로 취급하면 안 됩니다.

| 담당 세션 | 중단 당시 책임 | 핵심 파일 |
| --- | --- | --- |
| `/root/snapshot_rights` | DWI-28 검토 요청 백엔드·HTTP factory·시험 | [상태 규칙](../../../src/domain/enterprise/decision-review-request.ts), [DTO](../../../src/application/enterprise/dtos/decision-review-request.ts), [유스케이스](../../../src/application/enterprise/use-cases/manage-decision-review.ts), [HTTP factory](../../../src/infrastructure/http/routes/enterprise-decision-review-api.ts) |
| `/root/snapshot_impacts_finish` | DWI-36 고정 투자 조합 조회·비교·현재 권한·시험 | [DTO](../../../src/application/enterprise/dtos/decision-portfolio.ts), [조회 유스케이스](../../../src/application/enterprise/use-cases/read-decision-portfolio.ts), [비교 조건](../../../src/application/enterprise/mappers/decision-portfolio-comparison.ts), [HTTP factory](../../../src/infrastructure/http/routes/enterprise-decision-portfolio-api.ts) |
| `/root/dwi36_portfolio_ui` | DWI-36 조회 client·G08/G09 화면·DOM 시험 | [client](../../../src/app/enterprise/decision-portfolio-client.tsx), [화면](../../../src/presentation/enterprise/decision-portfolio-screen.tsx), [API client](../../../src/infrastructure/api-client/decision-portfolio-api-client.ts), 화면 CSS와 시험 fixture |
| `/root` | 공통 조회 함수, 이후 composition·Next API·페이지 연결, DWI-28 UI와 작업 관리 경계 | [decisions.ts](../../../src/application/enterprise/use-cases/decisions.ts), [investments.ts](../../../src/application/enterprise/use-cases/investments.ts) |

기존 추적 파일의 수정은 4개입니다. root는 `decisions.ts`에 `readDecisionEvaluationInSnapshot`, `investments.ts`에 `readPortfolioInSnapshot`·`readEvaluationInSnapshot`을 추가했습니다. 검토 요청 담당은 `audit-action.ts`와 `copy.ts`에 감사 유형·표시를 추가했습니다. 나머지 21개는 새 파일입니다. 후속 코드의 composition·Next route·page 연결은 아직 없습니다.

세 세션은 중지 상태입니다. 문서 작성을 위해 다시 실행하지 않았습니다. 재개 시 새 세션이 필요하면 GPT-6.1 Sol을 지정하고 파일 소유 범위를 나눕니다. 공통 composition·page·migration journal은 한 담당자만 수정하도록 조율합니다. 다른 담당자의 미커밋 변경을 되돌리지 않습니다.

### 4.1 DWI-28 검토 요청

기존 workflow의 `review_request` v1과 `work_item`을 재사용한 구현 초안입니다. 새 DB migration은 만들지 않았습니다. `0073`은 필요할 때 사용할 번호로 논의했을 뿐, 확정된 산출물이 아닙니다.

HTTP factory의 기본 경로는 `/api/organizations/:organizationId/enterprise/decision-cases/:caseId/review-requests`입니다.

| 메서드·뒤 경로 | 초안 계약 |
| --- | --- |
| `GET` / `POST` 기본 경로 | 목록 조회 / 고정 평가에 대한 초안·제출 요청 생성입니다. |
| `GET /:requestId` | 고정 문맥, 현재 상태, 가능한 행동과 배정 후보를 조회합니다. |
| `POST /:requestId/transitions` | 기대 개정·generation과 사유를 받아 상태를 변경합니다. |
| `POST /:requestId/assignments` | 작성자 또는 현재 관리자가 활성 editor/admin에게 배정합니다. 검토 요청과 연결 작업을 함께 갱신합니다. |

DTO에는 `availableTransitions`, `canAssign`, `nextActionOwner`, `supersededRequestExpectedHead`, `reviewedMeans: 'review_only'`가 있습니다. UI에서 권한·다음 행동·담당자를 추측하지 말고 서버 응답을 사용합니다. 기존 editor/admin 이름을 선택하는 것은 새 권한 부여가 아닙니다.

합의한 상태 정책과 재검증할 사항은 다음과 같습니다.

- 새 요청은 특정 평가 ID·지문·안건 개정을 고정합니다. 검토 결과는 `changes_requested`, `reviewed`, `rejected` 등으로 기록하며 투자 승인을 만들지 않습니다.
- 수정 요청은 새 고정 평가로 만듭니다. 대체 요청의 초안 생성만으로 이전 요청을 `superseded`로 바꾸지 않습니다. 새 요청을 제출할 때 이전 요청의 기대 개정을 확인하고 같은 transaction에서 대체합니다.
- 이전 요청의 대체 허용 상태와 작성자·관리자·배정 검토자의 상태 전이 행렬을 실제 코드·시험과 다시 대조해야 합니다. 현재 구현을 최종 합의·완료로 표시하지 않습니다.
- 연결 작업의 natural key는 `review-request:<requestId>`입니다. `changes_requested`에서는 작성자의 수정 작업을 `waiting`으로 두고 `deferUntil=null`을 허용합니다. 검토자 배정과 다음 행동 담당자는 구분합니다.
- **일반 DWI-25 작업 관리 API에서 이 작업을 별도로 배정·종료하지 못하게 하는 보호는 미구현입니다.** 검토 요청과 작업 상태가 따로 바뀌는 것을 막는 일이 먼저입니다.

DWI-28 UI, API client, Next wrapper, composition 연결은 아직 작성하지 않았습니다. 고정 안건 화면에 서버의 후보·허용 행동을 표시하고, 요청·상태 변경·담당 변경을 연결해야 합니다. 원시 UUID나 금액을 수동 입력하는 UI를 추가하지 않습니다.

### 4.2 DWI-36 투자 조합 조회와 화면

조회 초안은 기존 투자 유스케이스와 원천 권한 검사를 재사용합니다. 순수 계산 엔진·아티팩트·0072 migration은 이 후속 작업에서 변경하지 않았습니다.

- API는 `GET /api/organizations/:organizationId/enterprise/views/portfolios/:portfolioId`입니다. `dataMode`와 선택한 `evaluationId`·`fingerprint` 쌍을 받습니다. 비교에는 `comparisonEvaluationId`·`comparisonFingerprint` 쌍을 별도로 사용합니다.
- 평가를 지정하지 않으면 `evaluation=null`과 저장 평가 목록을 반환합니다. 임의의 최신 평가로 그래프를 채우지 않습니다. `limit`·`cursor`를 받는 목록의 이어 읽기 연결도 확인해야 합니다.
- G08은 고정 평가의 비용 기준별 원가, 제약과 역할별 공수를 사용합니다. G09는 고정 공유 자원·사용량과 기존 용량 요약을 사용합니다. 실제 사용량·예약·가정·미확인은 구분합니다.
- 현재 선택 기록·승인 기록·예산 연결과 잔액은 고정 원가와 별도입니다. `matchesSelectedEvaluation`과 `matchesAuthorizedEvaluation`도 각각 표시합니다. 최적성·실현 ROI·기술 SLO 검증을 주장하지 않습니다.
- 전체 조회 결과를 새 읽기 snapshot에서 다시 구성해 권리·문맥을 비교합니다. GET은 저장·평가 작업을 생성하지 않습니다.
- client는 권한 실패·문맥/지문 불일치 때 이전 금액과 상세 패널을 지우고, 세션 전환 후 늦은 응답을 버리는 방향으로 작성했습니다. DOM 시험 통과와 실제 브라우저 검증은 구분합니다.

UI가 현재 생성하는 링크는 **`/enterprise/:organizationId/portfolios/:portfolioId/decision`**입니다. 앞서 root가 구상한 `/workspace`와 이름이 달랐습니다. 아직 page가 없으므로 재개 시 `/decision`에 맞추거나 양쪽을 함께 수정해야 합니다. 한쪽만 연결하면 화면 링크가 끊깁니다.

`DecisionPortfolioClient`의 현재 인자는 `api`, `scope`, `identityKey`, `portfolioId`, 선택적인 `initialEvaluation: {id, fingerprint}`, `initialComparison: {id, fingerprint}`입니다. page-client는 기존 플랫폼 인증·조직 문맥을 전달해야 합니다. 고객 모드의 연결 보류와 인증 미설정 안내를 유지합니다.

## 5. 시험 결과와 미해결 항목

이번 문서에서 아래 명령은 재실행하지 않았습니다. 로그와 결과 JSON을 확인했습니다. 전체 목록·종료 코드·로그 해시는 [test-evidence.json](test-evidence.json)에 있습니다. 실행 이름에 `green`이 들어 있어도 종료 코드와 실제 요약으로 판정합니다.

| 기록 | 확인한 결과 | 해석 |
| --- | --- | --- |
| `dwi28-review-green02` | 2개 파일·3건 PASS, exit 0 | 검토 요청의 도메인·격리 SQL/HTTP 국소 시험입니다. 모든 상태·재배정·대체 경계를 완료했다는 뜻은 아닙니다. |
| `dwi36-portfolio-view-green-05` | 2개 파일·10건 PASS, exit 0 | 조회 SQL/HTTP 5건과 비교 조건 단위 시험 5건입니다. |
| `portfolio-ui-all-dom` | 3개 파일·10건 PASS, exit 0 | 화면·client·API client 시험입니다. 실제 Next·Clerk·브라우저 실행이 아닙니다. |
| `portfolio-ui-types2` | exit 2, 타입 오류 2건 | 아래 두 오류가 남았습니다. 후속 성공 기록은 없습니다. |
| `dwi36-portfolio-workflow-green-01` | 사용자 중지, exit 4294967295 | 공개 원천 권리 철회 관련 workflow 시험을 실행하다 중지했습니다. PASS나 제품 결함 확정으로 분류하지 않습니다. |
| `dwi36-portfolio-view-lint-01`, `portfolio-ui-lint` | exit 0 | 각 실행 당시 지정 파일의 lint 결과입니다. 후속 변경 전체의 최종 검사로 확대하지 않습니다. |

마지막 타입 오류의 로그는 [portfolio-ui-types2.log](../../operations/enterprise-decision-workflow/implementation-20261010/native/portfolio-ui-types2.log)입니다.

1. [decision-portfolio-view.test.ts](../../../test/integration/application/enterprise/decision-portfolio-view.test.ts)의 HTTP factory fixture에서 `idempotency.unitOfWork.run`이 billing transaction 타입을 사용합니다. `EnterpriseInvestmentApiDependencies`가 요구하는 enterprise transaction과 맞지 않습니다. 실제 enterprise 시험 구성을 사용해 수정해야 하며 타입 단언으로 숨기지 않습니다.
2. [decision-portfolio-ui.ts](../../../test/support/decision-portfolio-ui.ts)의 v2 fixture가 v1/v2 union 입력을 펼치면서 `workflowCostOverlays`를 보장하지 못합니다. v2 계약에 맞는 명시적 fixture로 정리하고 실제 엔진 계산을 바꾸지 않습니다.

실제 PostgreSQL 동시 경쟁, 운영 migration upgrade, 실제 Next·Clerk·모바일·브라우저 여정, 최신 전체 build·coverage·전체 품질 명령은 완료하지 않았습니다. 이전 전체 시험·브라우저 성공 기록을 현재 미커밋 상태에 적용하지 않습니다.

## 6. 재개 순서와 완료 조건

이 절은 **사용자가 구현 재개를 지시한 뒤** 실행할 순서입니다.

1. 실제 통합 폴더·브랜치·HEAD와 `source-files.csv`를 대조합니다. 변경이 더 있으면 후속 사용자의 작업인지 먼저 확인합니다. 25개 파일과 과거 출력물을 그대로 보존합니다.
2. 두 타입 오류를 수정하고 중지한 workflow 권리 철회 시험을 새 실행 이름으로 완료합니다. DWI-28의 수정·대체·배정 권한, 기대 개정 충돌, 같은 요청 재전송, 감사 rollback, 현재 원천 권리도 필요한 반례로 보완합니다.
3. 검토 요청과 일반 작업 관리의 경계를 연결합니다. `manage-decision-work-items.ts`의 일반 변경과 replay가 `review-request:` 작업을 독립 변경하지 못하게 합니다. 검토 작업을 홈에 연결할 때는 정확한 case revision과 평가가 같은 대상을 가리키는지 확인합니다. 모호하거나 권리가 부족하면 링크·파생 정보를 추정하지 않습니다.
4. DWI-28의 Next API·composition·고정 안건 UI를 연결합니다. POST 409는 입력 초안을 보존하고 명시적 새로고침을 제공합니다. 결과 미확정 오류의 재시도는 같은 요청 키·본문을 사용합니다. GET의 권한·문맥 실패는 이전 민감 정보를 지웁니다.
5. DWI-36의 Next GET·`/decision` page·page-client와 진입 링크를 연결합니다. 고정 평가·비교 선택을 URL에서 복원하고, 실제 저장 목록·권한·평가 지문을 사용합니다. 고객 연결 보류 안내를 유지합니다.
6. 변경 범위 검증과 필요한 공통 품질 명령을 실행합니다. 순수 계산·과거 엔진·migration이 바뀌지 않았는지 확인하고, 변경했다면 보관·버전·재현 규칙을 적용합니다. source hash와 검증 기록이 같은 최종 상태를 가리키도록 기록합니다.
7. 작업 카드·원장·Notes & Learnings·인수인계를 실제 증거 범위에 맞게 갱신한 뒤 로컬 커밋합니다. 미완 항목을 완료로 바꾸지 않습니다. push·배포·운영 적용은 별도 명시적 승인이 필요합니다.

재개 후 독립적으로 나눌 수 있는 작업은 DWI-28 백엔드 보완, DWI-36 조회·시험 보완, DWI-36 UI 보완입니다. 공통 구성·Next 경로·DWI-28 UI·일반 작업 관리 경계는 root가 통합합니다. 공통 DTO를 바꿀 때는 먼저 계약을 맞춥니다.

DWI-24의 자동 비용·품질 변화 소비자, 시간 경과에 따른 보류 만료·재발 처리, D01 전사 집계, 나머지 공개 자료·화면, P06 전체 승인·예산 연결, 원래 180개 기준의 최종 검증도 남아 있습니다. 이번 세 작업만 끝내고 전체 구현 완료로 판정하지 않습니다.

## 7. 실행·저장·서버 보존

정식 검증은 기존 저장량 보호 실행기를 사용합니다. 다음은 재개 시 사용할 예시이며 이번 문서 작성에서는 실행하지 않았습니다. 실행 이름은 기존 로그와 겹치지 않게 정합니다.

```powershell
Set-Location 'C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration'
python -X utf8 output/enterprise-decision-implementation-20261010/run.py resume-review-portfolio-type-01 typecheck
python -X utf8 output/enterprise-decision-implementation-20261010/run.py resume-portfolio-workflow-01 exec vitest run test/integration/application/enterprise/decision-portfolio-workflow-view.test.ts --maxWorkers 1 --hookTimeout 60000 --testTimeout 60000
```

프로젝트의 공통 명령은 `typecheck`, `lint`, `format:check`, `lint:arch`, `db:check`, `test:coverage`, `test:e2e`, `test:e2e:platform`, `check:static`, `build`, `audit --prod`입니다. 단계별 요구와 실행 조건은 계획을 따릅니다. `db:check`는 보호 실행기가 전용 임시 경로를 검사하므로 기존 결과 폴더를 삭제해 우회하지 않습니다.

마지막 저장량 측정은 **2026-10-11 10:14:24 KST, 8,054,910,684 bytes(약 7.50GiB)**입니다. 승인 상한은 8GiB, 최소 여유 디스크는 16GiB입니다. 이 값은 종료 기록의 측정값이며 문서 작성 시 전체 디스크를 다시 잰 값은 아닙니다. 당시 값에서 일반 352MiB 예약은 산술상 가능하지만 전체 빌드의 1GiB 예약은 상한을 넘습니다. 재개 시 다시 측정해야 하며 병렬 예약은 전역 용량 잠금으로 보장되지 않습니다.

문서 작성 중 다음 두 포트의 LISTEN 상태를 확인했습니다. 시연 서버가 현재 작업 폴더의 미커밋 코드를 제공한다고 보장하지 않습니다.

| 서버 | 확인한 PID | 보존 조건 |
| --- | --- | --- |
| `http://localhost:3192` | 14192 | 사용자 시연 서버를 중지·재시작·교체하지 않습니다. |
| `http://localhost:3193` | 70116 | 기존 고정 실행과 자료를 보존합니다. |

사용자가 열어 둔 주소는 `http://localhost:3192/enterprise/demo/decision-cases/assist/economics`입니다. 주소는 참고이며 이번에 브라우저 내용이나 최신 코드 반영 여부를 재검증한 것은 아닙니다. 직전 구현 때 CUA 브라우저 연결을 사용할 수 없어 실화면 검증이 남았습니다. 재개 시 브라우저 도구의 연결 상태를 확인합니다.

다음 제한을 유지합니다.

- 실제 고객 시스템·계정·파일 수입·운영 데이터 연결을 활성화하지 않습니다.
- main·작업 브랜치·태그 push, 배포, 운영 DB·환경·연동 설정 변경은 이번 인계 범위가 아닙니다.
- 기존 migration·고정 엔진·공개 스냅숏·과거 증거를 수정하거나 삭제하지 않습니다. `git reset`, `git clean`, 보존 폴더 삭제로 작업을 초기화하지 않습니다.
- `.env*.local`, DB 주소와 키를 출력하거나 문서·커밋에 넣지 않습니다. `_DELETE_REVIEW/`는 현행 구현·Agent 지침의 근거로 사용하지 않습니다.
- 기존 전체 상태나 `f188095e`를 기준으로 작성한 `finalize-work-home.py`·stage 검증 스크립트를 현재 HEAD에 그대로 재실행하지 않습니다. 새 검증 범위와 실제 기준 커밋을 먼저 정합니다.

## 8. 이번 인계 산출물

| 파일 | 역할 |
| --- | --- |
| [README.md](README.md) | 제품 문맥, 마지막 커밋, 미완 작업, 재개 순서와 보존 조건입니다. |
| [snapshot.json](snapshot.json) | 경로·브랜치·HEAD·원장 상태·이전 검증 해시 대사·서버·마지막 저장량 기록입니다. |
| [source-files.csv](source-files.csv) | 중단 당시 소스·시험 25개의 소유 범위와 원본·LF SHA-256입니다. 파일 내용의 백업 자체는 아닙니다. |
| [test-evidence.json](test-evidence.json) | 후속 작업의 명령 결과 26개와 로그 해시·시험 요약입니다. 실패·중지 기록도 보존합니다. |
| [working-tree-status.txt](working-tree-status.txt) | 이 인계 문서 본문 작성 전의 전체 Git 상태입니다. 과거 보존 자료를 포함합니다. |
| [document-check.json](document-check.json) | 소스·시험 25개와 결과 기록 26개의 해시, 본문·시작 문서의 로컬 링크 43개를 확인한 기록입니다. 이 검사 기록 링크는 생성 후 추가했습니다. |

문서 작성 후 로컬 링크·수치·해시를 확인했고, 소스·시험 25개와 기존 결과 기록 26개가 바뀌지 않은 것을 대조했습니다. 독해 검토에서는 제품 목적·담당·미완 작업·재개 조건을 확인했습니다. 의미 보존 검토에서는 과거 커밋과 현재 미커밋 검증을 구분하고 중지·고객 보류·권한·수치·승인 범위를 유지했는지 확인했습니다. 이 검사는 인계 정확성 확인이며 제품 타입 검사·테스트·빌드의 재실행이 아닙니다. 구현·운영 반영은 중단 상태로 유지합니다.
