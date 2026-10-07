# Investments leaf 인계 및 검증

- 범위: E04-1~8, E05-1~7. Windows 전용 `enterprise-investments`, `codex/windows-enterprise-investments`.
- 확인한 시작 기준선: `8fdb09c38ae216f3b85b9940222d51fd349cbd36`.
- 먼저 전달한 저장 계약: `0918b18`(소비·자본 domain/port/strict parser/repository/leaf schema/독립 DDL fixture). 이 문서와 함께 전달하는 후속 커밋은 leaf 구현·시험·이 증거만 포함합니다.
- 반영한 통합 담당 커밋: `a7034b6`, `efca0e1`, `6eda5dc`, `14f5413`, `d410734`. 공통 UoW·감사 사전·0029 migration·schema index·안건 typed 참조 정책을 직접 수정하지 않았습니다. `d410734` 진행 문서 conflict는 소유자의 정확한 incoming blob으로 해결했습니다.
- 모든 금액·성능·결과 fixture는 명시적 합성 자료입니다. 정상 저장/HTTP/SQL은 실제 코드와 격리 메모리 PGlite로 실행했고 actor·인증 runtime은 시험 adapter입니다. 실제 고객 연결·Clerk 세션·PostgreSQL 다중 연결 경합·배포·브라우저 수용을 입증하지 않습니다.
- 포트 3182의 서버 또는 파일 DB를 시작하지 않았습니다. 외부 실행·새 credentials·실제 모델 호출·원본/다른 worktree 쓰기·전역 설정 변경은 없습니다. 공개 reference bundle은 기존 고정 자료를 그대로 사용했고 공개 가격을 합성 가격으로 바꾸지 않았습니다.

## 구현된 연결

`EnterpriseInvestments`는 resources/allocations/commercialContracts/portfolios/budgetLinks/baselineMappings와 현재 권한·등록 감사·멱등 저장을 같은 쓰기 transaction으로 소비합니다. 서버가 identity·revision·generation·hash·origin을 지정하며 사용자 body의 서버 필드를 strict parser로 거부합니다. GET과 미리보기는 업무 상태를 저장하지 않습니다. 고정 조회는 현재 head가 이동해도 원래 revision을 유지하고 결과를 반환하기 전에 현재 역할을 다시 확인합니다.

자원은 원천 비용·명시적 배부·사용 원문과 사용 개정을 분리합니다. 배부+미배분 합계는 원천 금액을 보존하고 신규 0가중치를 균등 배부하지 않습니다. 자원 변경 preview는 제거 가능한 직접비와 유지 공유비로 조직 총액/회피액을 계산합니다. 선택적으로 두 고정 배부 개정을 비교하여 같은 공유 원천의 서비스별 감소·증가와 미배분 변화를 반환합니다. 배부 이동으로 회피 비용을 생성하지 않습니다.

계약은 별도 commercial 권한과 명시적 지급 일정·해지 상태를 사용합니다. 전환 preview는 기존 잔여 지급 의무 누락 또는 미확인 해지 조건을 unknown으로 반환합니다. 기간 원가 정책이 없으면 현금만으로 기간 원가를 확정하지 않습니다. 소비 원장은 기초+추가−소비−만료의 기말을 서버에서 계산하며 같은 기간 정정과 이후 기간 이월을 구분합니다. 같은 event를 다른 ledger 또는 다음 기간에서 다시 차감할 수 없습니다. 자본은 고정 관리 인식 기간·원가와 현금 일정을 분리하고 실제 구매 실행과 법적 회계 확정을 생성하지 않습니다.

조합은 고정 안건 평가·대안·자원·사용의 원천 ID와 hash를 대사합니다. 같은 안건의 비선택 후보를 포함해도 원천 조회를 중복하지 않습니다. 필수 공유 의존성 미리보기는 상태를 바꾸지 않고, 포함 확인은 generation/fingerprint를 다시 확인한 명시적 개정으로만 저장합니다. 선택/보류/검증 요청은 별도 불변 기록이며 현재 선택·feasible·full_tca·계산 가능한 승인 기준·충분한 한도만 승인합니다. 합성 full_tca fixture는 저장된 정의·complete requirement·정확한 service revision/통화/period_cost boundary를 먼저 준비했으며 feasible 문서/hash를 위조하지 않았습니다.

예약·분할·기존 승인 기준선 매핑·연결·해제는 한도를 중복 계산하지 않습니다. 매핑의 원래 snapshot hash와 현재 고정 mapping revision을 대사하고 기존 기준선 승인 값/ID/상태를 바꾸지 않습니다. 활성 reserved/linked가 남으면 승인 교체를 거부하고 명시적 해제 이후에만 새 승인을 기록합니다. 해제의 현재 baseline은 null이고 이전 불변 link 참조에 원래 연결을 보존합니다. 지급은 별도 기존 contract cash-event binding 포트와 읽기 합계로 유지하며 외부 지급 명령은 없습니다.

현금흐름 preview는 고정 기준안 portfolio와 고정 계약/자본 revision의 현금만 읽습니다. 할인율·정책·시점은 명시 입력이고 임의 기본 기업 할인율이나 연말 유입의 20개월 보간을 생성하지 않습니다. 결과는 fingerprint/manifest/result hash를 반환하며 `persisted=false`, `authorizationCreated=false`, `realizedRoi=false`입니다. 목록 GET은 cursor를 scope에 묶고 업무 평가/감사를 추가하지 않습니다. 고정 CSV 내보내기는 fingerprint·mode·합성 여부·기간·통화·기준·상태를 포함하고 현재 원천 권한을 확인하며 허용한 내보내기 감사만 기록합니다.

## 통합 담당의 HTTP 등록 계약

세 factory는 `EnterpriseInvestmentApiDependencies`(공통 MutationRouteDependencies + 확장 EnterpriseUnitOfWork + hasher/ids/capabilities)를 받습니다. 쓰기 UoW에는 full repository, 읽기 UoW에는 승인된 Pick만 필요합니다. `getCurrentDecision`는 쓰기 full repository에서만 사용하며 공통 read Pick 확대가 필요하지 않습니다. 등록은 통합 담당의 thin Next routes/composition/server-container/API registry 책임입니다.

공통 prefix는 `/api/organizations/:organizationId/enterprise`입니다. entity params는 UUID이며 mode는 명시적인 `demo|customer`입니다. 명령에는 기존 Same-Origin/인증/Idempotency-Key 경계가 적용됩니다. 아래 key는 factory 반환 객체의 정확한 이름입니다.

| factory | key | prefix 이후 route |
| --- | --- | --- |
| `createEnterpriseInvestmentRoutes` | `resourceCreate`, `resourceRevise`, `resourceRead` | POST `/resource-pools`, POST `/resource-pools/:resourceId/revisions`, GET `/resource-pools/:resourceId` |
| 동일 | `contractCreate`, `contractRevise`, `contractRead` | POST `/commercial-contracts`, POST `/commercial-contracts/:contractId/revisions`, GET `/commercial-contracts/:contractId` |
| 동일 | `portfolioCreate`, `portfolioRevise`, `portfolioRead` | POST `/portfolios`, POST `/portfolios/:portfolioId/revisions`, GET `/portfolios/:portfolioId` |
| 동일 | `resourceAllocationCreate`, `resourceAllocationRevise`, `resourceAllocationRead` | POST `/resource-allocations`, POST `/resource-allocations/:allocationId/revisions`, GET `/resource-allocation-revisions/:revisionId` |
| 동일 | `resourceUsageSourceCreate`, `resourceUsageCreate`, `resourceUsageRevise`, `resourceUsageRead` | POST `/resource-usage-sources`(원문+첫 개정), POST `/resource-usages`, POST `/resource-usages/:usageId/revisions`, GET `/resource-usage-revisions/:revisionId` |
| 동일 | `baselineMappingCreate`, `baselineMappingRevise`, `baselineMappingRead` | POST `/baseline-mappings`, POST `/baseline-mappings/:mappingId/revisions`, GET `/baseline-mapping-revisions/:revisionId` |
| 동일 | `portfolioPreview`, `portfolioFreeze` | POST `/portfolios/:portfolioId/previews`, POST `/portfolios/:portfolioId/evaluations` |
| 동일 | `portfolioDependenciesPreview`, `portfolioDependenciesInclude` | POST `/portfolios/:portfolioId/dependency-previews`, POST `/portfolios/:portfolioId/dependency-inclusions` |
| 동일 | `portfolioDecide`, `portfolioAuthorize` | POST `/portfolios/:portfolioId/decisions`, POST `/portfolios/:portfolioId/authorizations` |
| 동일 | `portfolioBudget`, `portfolioBudgetSplit` | POST `/portfolios/:portfolioId/budget-links`, POST `/portfolios/:portfolioId/budget-splits` |
| 동일 | `portfolioEvaluations`, `portfolioEvaluationRead`, `portfolioExport` | GET `/portfolio-evaluations`, GET `/portfolios/:portfolioId/evaluations/:evaluationRunId`, POST `/portfolios/:portfolioId/evaluations/:evaluationRunId/export` |
| `createEnterpriseInvestmentPlanRoutes` | `capitalCreate`, `capitalRevise`, `capitalRead` | POST `/capital-plans`, POST `/capital-plans/:capitalPlanId/revisions`, GET `/capital-plans/:capitalPlanId` |
| 동일 | `consumptionCreate`, `consumptionRevise`, `consumptionRead` | POST `/commercial-contracts/:contractId/consumptions`, POST `/commercial-contracts/:contractId/consumptions/:consumptionId/revisions`, GET `/contract-consumptions/:consumptionId` |
| `createEnterpriseInvestmentComparisonRoutes` | `resourceChangePreview`, `contractTransitionPreview`, `investmentCashFlowPreview` | POST `/resource-change-previews`, POST `/contract-transition-previews`, POST `/investment-cash-flow-previews` |

create는 `{dataMode,fields}`이며 revise는 `expectedRevisionId/expectedGeneration`을 추가합니다. 고정 GET은 `dataMode`와 선택적인 `revisionId` query를 받습니다. 동결은 `revisionId/expectedGeneration/previewFingerprint`를 받습니다. 결정은 `evaluationRunId/fingerprint/reason/expectedCurrentDecisionId`와 optional `disposition/followUpConditions`를 받습니다. 승인에는 `decisionRecordId/expectedCurrentAuthorizationId/limit/reason/conditions/budgetBasis`가 추가됩니다. 예산 link command는 `expectedAuthorizationId/allocationId/expectedCurrentLinkId/baselineId/projectId/periodMappingRevisionId`를 받으며 현재 저장 규칙상 period mapping이 필요합니다. reserve는 amount, release는 고정 current link만 필요합니다. 분할은 새 allocation ID와 amount의 parts이며 합계가 보존돼야 합니다. export는 현재 `format='csv'`만 지원합니다. 스키마의 정확한 값은 factory 자체의 strict schema가 기준입니다.

공통 0029가 적용된 `createTestDatabase`에서는 독립 fixture DDL을 다시 실행하지 않습니다. 최초 소비 감사의 before optional/after required 및 baseline mapping 감사는 반영한 공통 커밋에 의존합니다.

## 검증 증거

`investments-worker-acceptance.csv`는 주담당 20개 기준 각각의 leaf 결과와 전체 기준 결과를 분리합니다. `pass`는 명시한 계층의 실행 결과이고 실제 화면·고객 인수 전체를 의미하지 않습니다. 계획/공식 진행 원장은 수정하지 않았습니다.

- RED: 최초 consumption은 공통 UoW 미연결 500, 연결 후 최초 감사 before required 422 → 공통 계약 반영 후 GREEN.
- RED: typed 정의의 reworkDeadline을 관측 종료보다 앞에 둔 잘못된 fixture는 거부 → 정의 기간에 맞춰 정상 fixture 준비.
- RED: 보류 HTTP 필드 연결 누락 400 → strict optional schema를 leaf 도메인에 연결 후 GREEN.
- RED: 연결 해제에서 baseline을 그대로 유지해 SQL `ck_budget_link_status` 위반 500 → baseline null/이전 링크 불변 참조 보존 후 GREEN.
- RED: 팀별 배부 비교의 새 필드가 없는 HTTP schema 400 → 고정 배부 원천 비교 연결 후 GREEN.
- 실제 invalid organization evidence HTTP 422 뒤 contract identity=0, audit unchanged. 현재 멱등 공통 구현은 >=400 작업을 rollback 후 4xx 응답만 별도 저장합니다. route catch가 orphan을 만들 것이라는 초기 추정은 실제 재현 결과로 철회했습니다.
- 정상 승인 HTTP: typed 정의·요건·경계 → 안건 평가/동결 → 조합 평가/동결 → 선택 → 승인. 한도 1,000,000,000 USD, 예약 400,000,000 USD, 미배정 600,000,000 USD. 합성 기존 baseline 72,836.064 USD에 정확한 분할 연결, 전체 사용 400,000,000 USD 유지. 해제 후 한도 100,000,000 USD로 교체·재예약. 활성 예약 교체/한도 초과/이전 선택/보류/검증 요청/권한 변경 replay 거부. USD 정상 흐름은 KRW 독립 도메인 oracle와 별개 fixture입니다.
- 고정 수치: 200만의 60/30/미배분10=120만/60만/20만; 300만=180만/90만/30만; 동률100=34/33/33. 조직900만→700만·회피200만. 선납2400만의 3개월 후잔액1800만. 전환300만→610만·증분310만. 자본12개월 원가800만·현금1680만. NPV50,000,000/121·명목회수2년말. 합성10%를 기본 할인율로 저장하지 않습니다.

최종 명령 결과는 아래에 기록합니다.

| 명령 | 결과 | 범위/실제 출력 |
| --- | --- | --- |
| owning `node node_modules/vitest/vitest.mjs run`(아래 25파일) | PASS | 25 files, 120 tests; 95.51s |
| `pnpm typecheck` | PASS | 전체 TypeScript, exit 0 |
| `pnpm lint:arch` | PASS | 1242 modules, 6316 dependencies, violation 0 |
| scoped `node node_modules/eslint/bin/eslint.js` | PASS | 이 leaf 변경 TypeScript 24파일, error/warning 0 |
| `pnpm db:check` | PASS | journal check + 123 tables schema drift 일치, DB 접속 없음 |
| scoped Prettier check | PASS | 이 leaf TS와 전용 인계 md |
| `pnpm graft:map` / `pnpm graft:check` | PASS | 1834 files/10239 wiring nodes, in sync; deep meaning 0% 미실행 |
| `git diff --check` | PASS | whitespace error 0 |

재현용 owning 파일 목록은 다음과 같습니다. PGlite 파일 13개와 계산/parser/application 파일 12개입니다. HTTP 정상 승인 연쇄의 명시적 시험 제한은 60초이며 production 응답시간 성능 증거가 아닙니다.

```text
test/integration/db/enterprise/investment-allocation.test.ts
test/integration/db/enterprise/investment-budget-links.test.ts
test/integration/db/enterprise/investment-contracts.test.ts
test/integration/db/enterprise/investment-plans.test.ts
test/integration/db/enterprise/investment-portfolios.test.ts
test/integration/db/enterprise/investment-resources.test.ts
test/integration/http/enterprise/investment-authorization-api.test.ts
test/integration/http/enterprise/investment-baseline-mapping-api.test.ts
test/integration/http/enterprise/investment-comparisons-api.test.ts
test/integration/http/enterprise/investment-plans-api.test.ts
test/integration/http/enterprise/investment-portfolios-api.test.ts
test/integration/http/enterprise/investment-resource-records-api.test.ts
test/integration/http/enterprise/investments-api.test.ts
test/unit/domain/enterprise/capital-plan.test.ts
test/unit/domain/enterprise/commercial-contract.test.ts
test/unit/domain/enterprise/contract-cash-schedule.test.ts
test/unit/domain/enterprise/contract-consumption.test.ts
test/unit/domain/enterprise/discount-factor.test.ts
test/unit/domain/enterprise/investment-allocation-oracles.test.ts
test/unit/domain/enterprise/investment-cash-flow.test.ts
test/unit/domain/enterprise/portfolio-boundaries.test.ts
test/unit/domain/enterprise/shared-resource-portfolio.test.ts
test/unit/infrastructure/enterprise/investment-schema.test.ts
test/unit/application/enterprise/demo-portfolio.test.ts
test/unit/application/enterprise/portfolio-evaluation.test.ts
```

## 후속 leaf 커밋 변경 파일

총 26파일입니다. 이 목록에 공통 UoW/registry/composition/numbered migration/공식 진행 원장/UI 파일은 없습니다.

```text
docs/operations/enterprise-ai-economics/investments-worker-acceptance.csv
docs/operations/enterprise-ai-economics/investments-worker-handoff.md
src/application/enterprise/dtos/investment-json.ts
src/application/enterprise/ports/portfolio-budget-link-repository.ts
src/application/enterprise/ports/portfolio-repository.ts
src/application/enterprise/use-cases/investment-comparisons.ts
src/application/enterprise/use-cases/investment-plans.ts
src/application/enterprise/use-cases/investments.ts
src/domain/enterprise/investment-plan-revisions.ts
src/domain/enterprise/portfolio-authorization.ts
src/infrastructure/db/repositories/enterprise-budget-link-repository.ts
src/infrastructure/db/repositories/enterprise-investment-plan-repository.ts
src/infrastructure/db/repositories/enterprise-portfolio-repository.ts
src/infrastructure/http/routes/enterprise-investment-comparisons-api.ts
src/infrastructure/http/routes/enterprise-investment-plans-api.ts
src/infrastructure/http/routes/enterprise-investments-api.ts
src/infrastructure/persistence/enterprise-investment-schema.ts
test/integration/db/enterprise/investment-plans.test.ts
test/integration/http/enterprise/investment-authorization-api.test.ts
test/integration/http/enterprise/investment-baseline-mapping-api.test.ts
test/integration/http/enterprise/investment-comparisons-api.test.ts
test/integration/http/enterprise/investment-plans-api.test.ts
test/integration/http/enterprise/investment-portfolios-api.test.ts
test/integration/http/enterprise/investment-resource-records-api.test.ts
test/integration/http/enterprise/investments-api.test.ts
test/unit/domain/enterprise/investment-allocation-oracles.test.ts
```

## 남은 통합·인수 검증

- 통합 담당이 세 factory의 thin Next routes/composition/API registry를 등록하고 동일 DB·현재 권한·공통 감사·멱등 연결을 종단 검증해야 합니다. 이 worker는 factory를 직접 실제 HTTP Request/Response로 호출한 격리 DB 시험까지 검증했습니다.
- UI 담당의 실제 브라우저 저장·재방문·정정·반복 클릭·취소·뒤로가기·모바일·원천 drilldown·팀별 변화 표시·CSV 다운로드는 미실행입니다. CSV 외 PDF/화면 보고 renderer는 이 leaf에 없습니다.
- PostgreSQL 독립 연결의 승인/권한 변경/멱등 경합은 미실행입니다. PGlite의 rollback/CAS/불변성/SQL 제약을 다중 연결 경합의 증거로 확대하지 않습니다.
- CUSTOMER-01~05는 현재 범위 보류입니다. 실제 구매·체결·지급·법적 회계·고객 효과·실현 ROI를 기록한 결과가 아닙니다. `assumed/full_tca` 입력 라벨을 실제 고객 관측으로 승격하지 않습니다.
