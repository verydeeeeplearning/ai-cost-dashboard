# 기존 코드와 전사 기능의 연결 계약

작성일은 2026-10-07이며, 조사 기준은 HEAD **1a2d908**입니다. 이 문서는 [전체 구현계획](../PLAN_enterprise-ai-economics-implementation.md)의 E01~E08, 총 55개 하위 작업을 실제 코드에 연결하는 상세 제안입니다. **전사 제품 코드·신규 API·DB·권한·시험은 구현 전입니다.** 아래의 신규 이름·필드·URL·저장 방식은 구현할 계약이며 현재 동작을 설명하는 부분과 구분합니다.

[통합 설계](../../design/DESIGN_enterprise-ai-economics.md), [아키텍처 설계 06](../../design/enterprise-ai-economics/06-architecture-and-compatibility.md), [TC 52개 연결표](tc-work-package-map.csv), [개별 수용 기준 180개 연결표](acceptance-task-map.csv)를 함께 따릅니다. TC의 기존 비용·Goodput·학습·에너지·가치 책임을 축소하지 않습니다. E 번호는 책임 묶음이며 순차 출시 단계가 아닙니다.

## 1. 현재 코드에서 확인한 사실

다음 표의 C ID는 2절 작업 연결표에서 재사용합니다. 줄 번호는 조사 기준 커밋에서 확인한 위치입니다. 파일이 바뀌면 실제 심볼을 다시 확인하며, 이 표만으로 현재 운영 DB의 적용 상태를 단정하지 않습니다.

| 근거 | 실제 파일·심볼                                                                                                                                                                                                                                                                                                                                              | 현재 책임과 한계                                                                                                                                                                   |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01  | [scenario-input.ts:26](../../../src/application/dtos/scenario-input.ts:26), [scenario-schema.ts:318](../../../src/infrastructure/persistence/scenario-schema.ts:318), [ScenarioInputParserAdapter:10](../../../src/infrastructure/parsers/scenario-input-parser.ts:10)                                                                                      | 정규 입력은 3·4·5·6입니다. reader는 1·2도 변환해 읽습니다. 빈 하드웨어를 가진 4는 3으로 읽는 등 의미별 변환이 있습니다. 형식 7은 아직 없습니다.                                    |
| C02  | [normalizeRevisionInput:154](../../../src/application/scenario/normalize-scenario-input.ts:154), [normalizeStoredScenarioInput:164](../../../src/application/scenario/normalize-scenario-input.ts:164), [revisionInputHash:7](../../../src/application/platform/revision-input-hash.ts:7)                                                                   | 입력 정규화·저장 형태·canonical JSON 해시의 연결입니다. revisionInputHash의 오래된 주석과 달리 모든 입력을 3으로 강제하는 구현이 아닙니다.                                         |
| C03  | [engineVersionOf:15](../../../src/application/engine-version.ts:15), [result-document.ts:22](../../../src/application/dtos/result-document.ts:22), [parseResultDocument:372](../../../src/infrastructure/persistence/result-document-schema.ts:372)                                                                                                         | 일반 엔진 1.3.0과 의사결정 엔진 2.0.0, 결과 1·2를 지원합니다. 입력 의미·엔진·결과·근거 대응을 검사합니다. 범용 reader registry는 없습니다.                                         |
| C04  | [DrizzleRunRepository:79](../../../src/infrastructure/db/repositories/run-repository.ts:79), [validatedDocument:66](../../../src/infrastructure/db/repositories/run-repository.ts:66)                                                                                                                                                                       | 결과 문서와 행의 버전·엔진·입력 해시·계산 키를 대사합니다. insert는 calculation_kind에 report를 기록합니다.                                                                        |
| C05  | [Decimal:8](../../../src/domain/value-objects/decimal.ts:8), [Money:13](../../../src/domain/value-objects/money.ts:13), [CostValue:13](../../../src/domain/value-objects/cost-value.ts:13), [sumCosts:90](../../../src/domain/value-objects/cost-value.ts:90)                                                                                               | Decimal은 소수 12자리 BigInt이며 곱셈·나눗셈은 half-even입니다. 표시 반올림은 별도입니다. CostValue는 계산·미산정·적용 불가와 knownPartial을 구분합니다. Decimal에 pow는 없습니다. |
| C06  | [Workload:47](../../../src/domain/entities/workload.ts:47), [default-scenario.ts:18](../../../src/application/scenario/default-scenario.ts:18), [allocateSharedCost:103](../../../src/domain/services/shared-infrastructure.ts:103)                                                                                                                         | 업무 ID는 템플릿 문자열입니다. 기존 배부의 0가중치 정책은 신규 TC 배부 정책과 의미가 다릅니다. 과거 계산을 그대로 보존해야 합니다.                                                 |
| C07  | [ProjectTransactionalPorts:55](../../../src/application/platform/ports/unit-of-work.ts:55), [DrizzleUnitOfWork:39](../../../src/infrastructure/db/unit-of-work.ts:39)                                                                                                                                                                                       | 프로젝트·시나리오·개정·실행·예산·비교·공유 링크와 감사·멱등 완료를 transaction에 묶습니다. 일반 run은 repeatable-read read/write 격리를 자동 설정하지 않습니다.                    |
| C08  | [ServerContainer:45](../../../src/infrastructure/config/server-container.ts:45), [createServerContainer:99](../../../src/infrastructure/config/server-container.ts:99), [projectDependencies:221](../../../src/infrastructure/http/routes/platform-composition.ts:221)                                                                                      | 기본 서버 구성과 실제 HTTP 유스케이스 조립이 나뉩니다. 새 포트는 서버 구성뿐 아니라 route composition의 UoW·parser·hasher·exporter에도 연결해야 합니다.                            |
| C09  | [projects schema:18](../../../src/infrastructure/db/schema/projects.ts:18), [scenarioRevisions:108](../../../src/infrastructure/db/schema/projects.ts:108), [calculationRuns:156](../../../src/infrastructure/db/schema/projects.ts:156), [budget schema:44](../../../src/infrastructure/db/schema/budgets.ts:44)                                           | 조직/부모 참조, report 전용 실행, 프로젝트당 현재 승인 예산 하나를 보호합니다. 전사 투자 승인과 결과를 이 테이블의 기존 의미에 섞지 않습니다.                                      |
| C10  | [PERMISSIONS:3](../../../src/domain/platform/access/permissions.ts:3), [PlatformAction:81](../../../src/domain/platform/access/required-permission.ts:81), [checkOrganizationAccess:22](../../../src/application/platform/access-guard.ts:22), [requireOrganization:9](../../../src/application/platform/use-cases/organizations/require-organization.ts:9) | 역할·행동·조직 범위를 검사하고 현재 membership을 다시 확인합니다. requireOrganizationAccess라는 심볼은 없습니다.                                                                   |
| C11  | [defineMutationRoute:205](../../../src/infrastructure/http/route.ts:205), [prepareMutationRequest:306](../../../src/infrastructure/http/route.ts:306), [executeIdempotently:55](../../../src/application/platform/idempotency.ts:55)                                                                                                                        | Same-Origin·Bearer·엄격한 body·멱등 키·재전송 권한·성공 transaction을 처리합니다. prepare는 멱등 조회보다 먼저 실행됩니다. 키 보존 24시간, 처리 중 재점유 기준 6분입니다.          |
| C12  | [PlatformErrorCode:9](../../../src/application/platform/platform-errors.ts:9), [ERROR_RESPONSES:5](../../../src/infrastructure/http/responses.ts:5), [AUDIT_ACTION_SPECS:16](../../../src/domain/platform/audit/audit-action.ts:16), [recordAuditEvent:19](../../../src/application/platform/audit-recorder.ts:19)                                          | 오류 코드·HTTP 상태와 감사의 허용 동작·details 키가 명시적 목록입니다. 임의 오류 문자열·임의 감사 JSON을 자동 지원하지 않습니다.                                                   |
| C13  | [useReadSnapshot:107](../../../src/infrastructure/db/repositories/actuals-repository.ts:107), [actuals 포트:60](../../../src/application/platform/ports/actuals.ts:60), [ActualRecord:24](../../../src/domain/platform/billing/actual-record.ts:24)                                                                                                         | 실적 snapshot은 repeatable read, read only입니다. 청구·사용량·비용 종류·세금/credit/refund와 UTC 기간을 유지합니다.                                                                |
| C14  | [EvidenceStore:24](../../../src/application/platform/ports/evidence-store.ts:24), [read-evidence.ts](../../../src/application/platform/use-cases/catalog/read-evidence.ts), [published-catalog.ts:47](../../../src/infrastructure/http/routes/published-catalog.ts:47)                                                                                      | 원문·해시·범위 조회와 공개/조직 가격 발행을 재사용합니다. 기존 contracts는 구매 계약 원장이 아닙니다.                                                                              |
| C15  | [page-cursor.ts:4](../../../src/infrastructure/db/repositories/page-cursor.ts:4), [프로젝트 목록:98](../../../src/infrastructure/db/repositories/project-repository.ts:98), [requirePage:51](../../../src/application/platform/use-cases/projects/project-context.ts:51)                                                                                    | 기존 cursor는 정렬 키 배열의 base64url JSON입니다. 조직 WHERE와 limit 1~100은 별도로 검사합니다. 필터·범위에 결합된 전사 cursor는 신규입니다.                                      |
| C16  | [0020 SQL](../../../drizzle/0020_performance_model_mappings.sql:1), [expectedMigrations:41](../../../src/infrastructure/db/migrate.ts:41), [backup.ts:246](../../../src/infrastructure/db/backup.ts:246), [RevisionWriter.prepare:101](../../../src/application/platform/revision-writer.ts:101)                                                            | 로컬 SQL·journal의 최대 번호는 0020입니다. 백업 복원에서 결과 해시를 검사합니다. 기존 시나리오 입력은 256KiB 한도가 있습니다.                                                      |
| C17  | [NavRail:25](../../../src/presentation/components/nav-rail.tsx:25), [ActualsPageClient:70](../../../src/app/projects/[projectId]/actuals/actuals-page-client.tsx:70), [EvidenceDrawer](../../../src/presentation/components/evidence-drawer.tsx), [StoredReport](../../../src/presentation/components/platform/stored-report.tsx)                           | 기존 탐색·실적·근거·고정 보고의 연결점입니다. 신규 11개 화면과 전사 상태는 아직 없습니다.                                                                                          |

CostBoundaryRevision, EconomicEvaluationResult, project_workloads, BusinessService, DecisionEvaluationRun, EnterpriseTransactionalPorts, commercial_contract.read는 이번 코드 검색에서 확인되지 않았습니다. TC 계획이나 아래 제안에 있다는 사실을 구현 완료로 취급하지 않습니다.

## 2. 55개 하위 작업의 핵심 연결점

기존 C ID는 1절의 실제 코드를 뜻합니다. 아래 신규 책임은 외부 패키지가 없는 domain, 포트에 의존하는 application, DB·HTTP adapter, presentation으로 나눕니다. 책임별 디렉터리는 src/domain/enterprise, src/application/enterprise, src/presentation/enterprise를 제안하며 최종 파일명은 구현 시 중복 책임을 확인한 뒤 확정합니다. DB 관련 패키지는 src/infrastructure/db에서만 가져옵니다.

| 작업  | 기존 연결          | 추가할 계약·저장·화면 책임                                           |
| ----- | ------------------ | -------------------------------------------------------------------- |
| E01-1 | C01~C04, C09, C16  | 구형 입력·결과·승인·DB 기준선 manifest와 적용 전후 대사              |
| E01-2 | C05, C10, C12      | 조직 ID·자료 모드·개정 참조·단위·기간·오류 DTO                       |
| E01-3 | C01~C04, C16       | 입력7/결과3/economic1과 별도 decision/portfolio reader·형식 조합 표  |
| E01-4 | C10~C12, C14       | enterprise·자료별 권한·commercial_contract 동작·출력 projection·감사 |
| E01-5 | C07, C10, C11, C13 | EnterpriseTransactionalPorts, 일관 읽기와 read/write 평가 저장·잠금  |
| E01-6 | C09, C16           | typed FK·불변 개정·head/generation·보조 인덱스의 추가 migration      |
| E02-1 | C14                | 출처·권리·parser·시점·적용 상태의 고정 개정                          |
| E02-2 | C07, C14, C16      | 자료별 head·발행·철회·정정 사건과 과거 참조                          |
| E02-3 | C10, C14           | 공개/조직 참조 union, lineage, 자료 모드 교차 참조 차단              |
| E02-4 | C01, C06, C17      | demo 생성과 빈 customer 구조 생성의 분리·새 ID·합성 의존             |
| E02-5 | C08, C14           | 기존 수집·발행 어댑터에 안건별 필요 공개 자료 연결                   |
| E02-6 | C10, C14, C17      | 필요 자료·담당 역할·근거 상태 DTO와 비민감 projection                |
| E03-1 | C06, C09           | BusinessService·개정·project_workload 매핑·결과 정의 참조            |
| E03-2 | C02, C07, C09      | DecisionCase·대안 개정·typed 대상·기준안·비교 범위                   |
| E03-3 | C03, C05, C06      | TC 원장·현금/기간 원가·호출/수요의 순수 계산과 엔진 투영             |
| E03-4 | C05, C14           | knownPartial·누락 항목·비교 가능성·결과 분모·허용 결론               |
| E03-5 | C05, C06           | OperatingModelRevision·역할별 공수·분기·검수·제한된 재시도           |
| E03-6 | C05, C06           | DemandPolicy·RedeploymentPlan·결합 민감도·인력 용량 보존             |
| E03-7 | C02~C04, C07       | DecisionEvaluationRun·고정 manifest·대안 비교·선택/재검토 참조       |
| E04-1 | C05, C09           | ResourcePool·용량/수요/예약/실사용의 독립 개정                       |
| E04-2 | C05, C06           | ResourceUsage·배부·원천 사건·실행 의존과 일반 참조의 구분            |
| E04-3 | C05                | 조직 총액·증분·회피 비용·미배부 및 원천 비용 중복 방지               |
| E04-4 | C10, C14           | CommercialContract·효력·지급·갱신·해지·민감 권한                     |
| E04-5 | C05                | 전환·중복 운영·현금 일정·기간 원가·기간 밖 의무                      |
| E04-6 | C02, C07, C14      | 자원·계약·자본·사용 개정 manifest와 허용 근거 출력                   |
| E04-7 | C05, C13           | ContractConsumptionRevision·기초/추가/사용/만료/기말 보존·선납 대응  |
| E04-8 | C05                | CapitalPlanRevision·구매/임대·유지·매각·잔존 시점·인식 정책          |
| E05-1 | C07, C09           | PortfolioRevision·후보/대안/시점/규모·기간별 제약                    |
| E05-2 | C05, C06           | 공유 선행 항목 추가 미리보기·원천 비용1회·명시적 채택                |
| E05-3 | C02~C04, C07       | PortfolioEvaluationRun·고정 조합·제약·비교 DTO                       |
| E05-4 | C07, C12           | PortfolioDecisionRecord와 개별 DecisionRecord의 독립 사건            |
| E05-5 | C09~C12            | PortfolioAuthorization·기간 한도·budget link·대체/철회 사건          |
| E05-6 | C10, C15, C17      | 전사 목록·허용 파생 상태·고정 보고·scope-bound cursor                |
| E05-7 | C05                | 증분 현금·할인/기간 정책·결정적 할인계수·NPV·회수 시점               |
| E06-1 | C13, C14           | 측정 종류별 strict 수입·원문·검증·서비스 매핑                        |
| E06-2 | C07, C11, C13      | 확정/정정/대체 사건·종류별 dataset head·완결 코호트                  |
| E06-3 | C05, C10, C13      | 공통 범위 실적·가치 귀속·중복 대응·재무 확인                         |
| E06-4 | C07, C12           | ReviewCondition·ReviewSignal·후속 기록·새 평가 참조                  |
| E06-5 | C05                | CustomerSegment·CommercialPlan·요금/한도/지원/환불 가정              |
| E06-6 | C05, C13           | RevenueDatasetRevision·실매출 수입과 가정 수익·민감도 분리           |
| E07-1 | C10, C17           | 전사 셸·문맥·자료 모드·편집/고정/승인 상태                           |
| E07-2 | C15, C17           | S01·S02 목록·업무 상세·필터·직접 링크                                |
| E07-3 | C05, C17           | S03·S04·S05 비교·원장·업무 운영과 같은 실행 연결                     |
| E07-4 | C10, C17           | S06·S07 공유 자원·계약/현금·권한별 상세                              |
| E07-5 | C09, C10, C17      | S08·S09 미리보기·고정·선택·승인·예산 연결                            |
| E07-6 | C13, C17           | S10·S11 수입·정정·후속·상품 경제성                                   |
| E07-7 | C12, C17           | K01~K09·입력 오류·근거 서랍·충돌·합성 전환                           |
| E07-8 | C17                | P01·모바일·접근성·본문/내보내기 기준 일치                            |
| E08-1 | C01~C17            | 독립 fixture·55작업/TC52/180기준의 실행 증거 연결                    |
| E08-2 | C01~C04, C09, C13  | 구형 입력·해시·승인·실적과 전사 종단 회귀                            |
| E08-3 | C10~C12, C14       | 조직/자료 격리·재전송·권한 회수·동시성·파생 비노출                   |
| E08-4 | C17                | 실제 11화면·공통 상태·모바일·키보드·고정 출력 시험                   |
| E08-5 | C05, C15           | 계산·쿼리 부하, scope-bound pagination, 한도·분할 수입               |
| E08-6 | C04, C07, C09, C16 | 신규/기존 DB 이행·reader 유지·writer 차단·백업 복원                  |
| E08-7 | C01~C17            | 품질 명령·미실행 구분·화면 확인·운영 반영 검토                       |

E03의 안건과 E06의 자료를 구현하는 데 실제 투자 승인이나 고객 성과 확보를 선행 조건으로 두지 않습니다. 포트폴리오 기능과 합치는 종단 검증은 별도 통합 작업이며, 개별 안건은 포트폴리오가 없어도 고정·선택·후속 검토할 수 있어야 합니다.

## 3. 제안 저장 구조와 무결성

모든 신규 조직 소유 행에는 organization_id와 안정된 id를 둡니다. 개정은 entity_id, revision_no, parent_revision_id, schema_version, payload_hash, created_at, created_by를 가지며 확정 뒤 UPDATE·DELETE를 거부합니다. 현재 head 행만 기대 generation 검사 뒤 변경할 수 있습니다. generation은 단조 증가하고, 개정이나 결정의 ID 대신 쓰지 않습니다.

| 논리 테이블군 제안                                                                                  | 핵심 키·참조·검사                                                                                                              | 필요한 인덱스                                                                             |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| business_services / business_service_revisions                                                      | UNIQUE(org,id), UNIQUE(org,service_id,revision_no), 부모·head가 같은 service와 org에 속하는 복합 FK. data_mode는 생성 후 불변  | (org,lifecycle,updated_at,id), (org,service_id,revision_no DESC)                          |
| project_workloads / service_workload_bindings                                                       | TC의 project_workload UUID 보존. org+project+업무, scenario_revision, service_revision 참조. 기간·명시적 분할·수량/비중·미배분 | (org,service_id,기간), (org,project_workload_id,scenario_revision_id)                     |
| operating_model_revisions / operating_steps                                                         | 서비스 개정·단계별 단위·역할·공수·분기·재시도 상한. 실행 DAG 검사와 자원 참조 그래프 검사를 분리                               | (org,operating_model_revision_id,step_id) UNIQUE                                          |
| decision_cases / decision_case_revisions / decision_targets                                         | 영속 안건·개정·head. 대상 유형에 따라 service/resource/contract/portfolio 중 정확히 한 참조만 허용                             | (org,status,updated_at,id), (org,target종류,target_id)                                    |
| alternative_revisions / alternative_components                                                      | 안건 개정·대안 개정·구성별 업무/자원/계약/하위 run 참조. 상대 부모·조직·기간 검사                                              | (org,case_revision_id,alternative_id), (org,source_event_id)                              |
| decision_evaluation_runs / evaluation_input_refs                                                    | 고정 입력·결과·형식·엔진·정책·해시·입력별 접근 요구. 참조 유형별 FK를 갖는 링크 행                                             | (org,case_id,created_at,id), (org,case_revision_id,input_hash,engine_version,policy_hash) |
| decision_records / follow_up_records                                                                | 고정 평가·선택 대안·이유·조건·대체 대상의 추가 전용 사건. 현재 결정 포인터는 별도 head                                         | (org,case_id,occurred_at,id), (org,evaluation_run_id)                                     |
| review_condition_revisions / review_signals / review_signal_events                                  | 조건·대상·원인 개정 또는 기한 구간 UNIQUE. signal의 상태는 사건에서 투영하고 GET은 상태를 쓰지 않음                            | (org,state,due_at,id), 원인 유일성 인덱스                                                 |
| resource_pools / resource_pool_revisions / resource_usage_revisions                                 | 단위·기간·수요/예약/실사용 구분. 원천 비용·공급·서비스 참조. 수량 보존·단위 대응 검사                                          | (org,resource_id,기간,usage_kind), (org,service_revision_id)                              |
| commercial_contracts / commercial_contract_revisions / contract_consumptions                        | org+계약+개정 FK. 가격 release ID는 별도 참조. 사용 dataset/기간별 잔액·만료·중복 사건 검사                                    | (org,renewal_date,id), (org,contract_id,기간), 자연키/원문 행 유일성                      |
| capital_plan_revisions                                                                              | 구매/유지/매각·잔존·사용 기간·정책·근거 개정. 현금과 기간 원가 행의 원천 사건 연결                                             | (org,asset_plan_id,revision_no) UNIQUE                                                    |
| portfolios / portfolio_revisions / portfolio_choices                                                | 기간별 한도·안건/대안 개정·시점/규모. 같은 안건의 배타 대안 중복 선택 차단                                                     | (org,status,updated_at,id), (org,portfolio_revision_id,case_id)                           |
| portfolio_evaluation_runs / portfolio_decision_records                                              | 입력 manifest·공유 원천·선택 조합·결과·해시, 결정 사건 추가 전용                                                               | (org,portfolio_id,created_at,id), 입력 fingerprint 조회                                   |
| portfolio_authorizations / authorization_events / budget_commitment_links                           | 별도 승인 ID·고정 평가·명시한 기간 한도. project/baseline 참조는 원래 복합 소유 관계 검사. 대체/철회는 사건                    | (org,portfolio_id,current상태), (org,authorization_id,기간), (org,baseline_id,기간)       |
| demand_policy_revisions / redeployment_plan_revisions                                               | 수요 제한·거부/대기/대체, 출발/목적 업무·역할·기간·수량과 계획/실행/관측 분리                                                  | (org,service_id,기간), (org,source_role,기간)                                             |
| customer_segment_revisions / service_commercial_plans / revenue_imports / revenue_dataset_revisions | 고객군·상품 정책·원문 배치·검증/확정/대체. value·measurement 권한, 비용 청구와 별도 인식                                       | (org,service_id,기간), (org,source_hash,mapping_revision_id), dataset head 유일성         |

표는 논리 저장 단위이며 테이블 개수를 확정하지 않습니다. 개정 payload의 수치·정책은 엄격한 DTO로 검사하되, org·부모·참조 유형·상태·해시는 제약 없는 JSON에만 숨기지 않습니다.

### 복합 참조와 원천 사건

- 조직 내부 개정은 최소 (organization_id, entity_id, revision_id)로 같은 부모에 속함을 검사합니다. UUID 하나가 유효하다는 사실만으로 소유·자료 모드가 맞는 것은 아닙니다.
- polymorphic 참조는 type+임의 문자열만 저장하지 않습니다. 유형별 nullable FK와 정확히 하나를 요구하는 CHECK 또는 유형별 링크 테이블을 사용합니다. 공개 가격 release/snapshot의 text ID와 내부 UUID를 별도 union으로 처리합니다.
- data_mode의 demo/customer는 부모에서 상속하며 바꿀 수 없습니다. 신규 내부 개정 사이에는 (org,entity_id,revision_id,data_mode)의 복합 unique/FK 또는 동등한 제약으로 교차 mode 연결을 차단합니다. 같은 공개 기준정보의 공동 참조는 별도 typed 링크로 허용합니다. 고객 공간에 새로 작성한 가정이 합성 값에 의존하면 syntheticDependency를 유지합니다. 과거 입력 JSON에 mode를 삽입하지 않으며, 구형 실행을 연결하는 새 매핑에서 자료 모드·합성 의존을 명시적으로 검토합니다. 분류가 불명확하면 해당 연결을 고정 평가에 채택하지 않습니다.
- 경제적 사건 ID, 비용 표현 ID, 배부 ID를 구분합니다. 서로 다른 표현·여러 하위 평가가 같은 사건을 참조해도 선택한 관점의 조직 합계에는 한 번만 포함합니다. 같은 금액이라는 이유로 사건을 자동 합치지 않습니다.
- 개정·원문·확정 행·평가·결정·감사 사건은 추가 전용입니다. 철회·정정은 사건과 새 head로 표현합니다. 이전 행의 금액·해시를 변경하지 않습니다.
- UNIQUE/FK/CHECK는 행·부모 무결성을 보호합니다. 포함/실행 그래프 순환, 배부·약정 잔액, 역할별 재투입·예산 연결 합계는 잠근 범위의 transaction에서 검사합니다. 일반 자원 참조의 순환을 실행 DAG 오류로 취급하지 않습니다.
- 복수 budget link를 허용하려면 baseline의 같은 기간 금액을 명시적으로 분할합니다. 활성 연결 합계가 baseline의 허용 금액이나 투자 승인 한도를 넘지 않게 baseline·authorization 범위를 잠급니다. 서로 다른 전체 금액을 두 곳에 중복 배정하지 않습니다.

### 추가 migration과 도입

기준 파일의 최대 번호 0020은 관찰값이며 다음 번호를 예약하지 않습니다. 생성 직전에 SQL·journal·동시 작업을 다시 확인합니다. 이미 적용한 파일과 배포한 공개 스냅샷은 수정하지 않습니다.

논리 순서는 ① 새 형식을 읽는 코드와 비활성 writer, ② 추가 테이블·복합 unique/FK·불변 trigger, ③ 명시적 업무 연결과 자료 매핑 검증, ④ 동작별 writer 허용, ⑤ 조회 인덱스·부하 검증입니다. 실제 코드/DB 배포 순서는 구형 코드가 새 DB를 읽을 수 있는지와 신형 코드가 구형 DB에서 capability를 정확히 차단하는지 시험해 고정합니다. 새 형식 저장 전 reader·백업·복원 경로가 준비돼야 합니다.

새 DB와 구형 fixture가 있는 DB 양쪽에서 migration·직접 SQL 거부·기존 결과/승인 해시를 검증합니다. 기능을 꺼도 저장한 새 결과를 읽는 reader는 유지합니다. 파괴적 down migration이나 새 자료 삭제를 복원 수단으로 삼지 않습니다.

## 4. 형식·수치·해시 계약

| 입력·평가 종류        | 현재 또는 제안 엔진/reader                                                        | 허용 결과·금지 조합                                                          |
| --------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 구형 입력 1·2         | 현재 scenarioInputSchema의 변환 후 기존 정규 의미                                 | 원래 읽기·공유·해시 회귀를 보존. 서비스 ID 사후 주입 금지                    |
| 의미상 입력 3·4·5     | 현재 engineVersionOf가 일반 1.3.0을 선택하는 경로                                 | 기존 ResultDocument1. 단순 버전 숫자보다 정규화된 의미를 검사                |
| 의미상 입력 6         | 현재 의사결정 엔진 2.0.0                                                          | ResultDocument2와 decisionEvidence 일치                                      |
| 제안 ScenarioInput7   | TC의 신규 TCA 엔진 식별·아티팩트 해시. 정확한 버전은 구현 시 registry 계약에 고정 | ResultDocument3. 구형 1.3.0/2.0.0 fallback 금지                              |
| 제안 경제성 고정 평가 | EconomicEvaluationResult1의 별도 엔진/정책·입력 manifest                          | 계획 Result3와 실적/가치 결과를 서로 대체하지 않음                           |
| 제안 decision 평가    | ai-cost-dashboard/decision-evaluation v1의 별도 reader·순수 조합 계산             | 기존 run·TC 평가를 고정 참조. 기존 calculation_runs의 report로 저장하지 않음 |
| 제안 portfolio 평가   | ai-cost-dashboard/portfolio-evaluation v1의 별도 reader·제약/합계 정책            | decision/자원/계약 입력 개정 고정. 포트폴리오 선택·승인은 별도 사건          |

registry는 위 유한한 형식·엔진·검증 함수의 typed 대응을 뜻합니다. 플러그인 로딩이나 범용 계산 프레임워크를 도입하지 않습니다. 기존 read 경로는 유지하고 신규 결과용 schema·parser·repository를 추가합니다. 형식 버전·엔진 버전·정책 버전·보고서 표시 버전을 각각 기록합니다.

해시에 들어갈 값은 정규 Decimal 문자열, 계산에 영향을 주는 기간·단위·모집단·기준안·정책·정확한 개정/원문 해시입니다. 순서가 의미 없는 집합은 정렬 규칙을 고정합니다. 순서가 의미 있는 업무 단계·현금 일정·대안 표시 계약은 임의 정렬하지 않습니다. 현재 접근 경고·자료 철회 상태·화면 이름은 과거 경제성 결과 해시를 바꾸지 않는 projection입니다.

CostValue의 unknown은 reasonCode·missingFields·knownPartial을 보존합니다. 전체 합계가 미산정이면 외부 DTO는 value:null과 상태·부분합을 함께 반환합니다. 부분합을 전체 TCA 또는 최저 비용 순위로 승격하지 않습니다. Money의 다른 통화는 변환 정책 없이 더하지 않습니다.

### E05-7의 NPV 연산 제안

현재 Decimal은 pow와 분수 지수를 제공하지 않습니다. 이를 Math.pow와 JS Number로 계산한 뒤 문자열로 바꾸어 브라우저·서버 재현성을 주장하지 않습니다. 도메인에 외부 패키지를 가져오는 방법도 사용하지 않습니다.

할인 정책은 다음 두 경우를 별도 discriminated union으로 둡니다.

1. periodic_discrete: 명시한 기간별 할인율과 정수 기간 인덱스를 사용합니다. 양의 할인 밑수 1+r을 검사하고 입력 Decimal을 유리수로 해석한 BigInt 정수 거듭제곱·유리수 합계 뒤 최종 소수 12자리에서 한 번 half-even 반올림하는 신규 순수 함수를 제안합니다. 기존 Decimal.dividedBy를 항목마다 적용한 반복 반올림과 혼용하지 않습니다. 입력 규모·기간의 연산 상한을 검사하고, 유효 연율을 단순히 12로 나누어 월율로 만들지 않습니다.
2. dated_effective_annual: 조직이 선택한 유효 연율·기준일·일수 규칙을 고정합니다. 최초 제안 일수 규칙은 Actual/365 Fixed이며 이를 법정/기업 기본값으로 자동 채택하지 않습니다. 일수/365는 정수의 유리수로 표현합니다. 유리수 지수의 정수 거듭제곱과 양의 정수근은 BigInt 기반의 결정적 구간 탐색으로 계산하는 별도 순수 함수를 제안합니다. 탐색 순서·안쪽 정밀도·반올림·반복 상한을 정책 버전에 고정하고, 최종 소수 12자리 반올림값이 상·하한에서 일치할 때만 값을 반환합니다. 수렴·연산 상한을 충족하지 못하면 해당 할인 결과를 미산정으로 남깁니다.

두 번째 정책의 정확한 내부 정밀도와 입력 규모 한도는 E05-7의 RED oracle·정확도/부하 측정으로 고정하기 전까지 writer를 활성화하지 않습니다. 분수 지수는 일반적으로 유리수가 아니므로 수학적으로 정확한 유한 소수라고 설명하지 않습니다. 연산 오차와 사업 가정의 불확실성도 구분합니다. 추가 큐나 계산 프레임워크는 이 결정의 선행 조건이 아닙니다.

두 정책 모두 기준안 대비 증분 현금의 부호·일정·원통화·FX·운영비 포함 범위를 고정합니다. 할인율이 미확인이면 현금 일정과 명목 회수는 가능하고 NPV만 제한합니다. r이 -1 이하이면 할인 밑수가 유효하지 않으며, -1보다 큰 음수율은 조직의 명시 정책과 입력 범위를 검사합니다. 미래 잔존가치를 조기 현금 유입으로 넣지 않습니다.

EE-CALC-16의 연말 현금 사례는 NPV 50,000,000/121원의 정책 정밀도 결과와 회수 2년 말로 검증합니다. 실제 현금일 사이를 임의로 보간하지 않습니다. 반례는 분수 기간·윤년·기준일/시간대·0 또는 음수율·큰 기간·수렴 실패·통화/명목·실질 불일치·항목 합산 순서·클라이언트/서버 일치입니다.

## 5. Typed 포트·트랜잭션·현재 접근

### 포트 제안

아래는 책임 예시이며 아직 존재하는 코드가 아닙니다. 신규 파일은 src/application/enterprise/ports/enterprise-unit-of-work.ts와 src/infrastructure/db/enterprise-unit-of-work.ts로 제안합니다.

```typescript
interface EnterpriseTransactionalPorts extends IdentityTransactionalPorts {
  readonly services: BusinessServiceRepository
  readonly cases: DecisionCaseRepository
  readonly resources: ResourcePoolRepository
  readonly commercialContracts: CommercialContractRepository
  readonly portfolios: PortfolioRepository
  readonly evaluations: EnterpriseEvaluationRepository
  readonly datasetHeads: EnterpriseDatasetHeadRepository
  readonly referenceReader: FixedEnterpriseReferenceReader
  readonly budgetLinks: PortfolioBudgetLinkRepository
  readonly authorization: EnterpriseCurrentAccessReader
}

interface EnterpriseUnitOfWork extends UnitOfWork<EnterpriseTransactionalPorts> {
  readSnapshot<T>(work: (tx: EnterpriseReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T>
}
```

EnterpriseReadPorts는 find/list/read와 현재 접근 검사만 노출하며 insert/update/confirm을 포함하지 않습니다. 기존 mutation·멱등 helper가 요구하는 run은 writeSnapshot에 위임합니다. 상위 명령이 transaction을 전달한 하위 유스케이스는 새 transaction을 열지 않고 전달받은 포트를 사용합니다. FixedEnterpriseReferenceReader는 고정 ID·해시와 읽기 범위를 받습니다. 원문/외부 API 최신 값을 transaction 안에서 수집하는 포트가 아닙니다. 기존 프로젝트 run·baseline은 조직/부모 범위를 검사하는 읽기 포트로 연결합니다.

### 변경·고정 평가 저장 순서

1. transaction 밖에서 인증 문맥·본문·원문 업로드/추출 상태를 확인합니다. 계산할 원문이 필요한 경우 먼저 불변 원문/검토 후보로 저장하고 이 단계는 사용자 확정과 분리합니다.
2. 멱등 예약 뒤 read/write transaction을 열고 첫 업무 조회 전에 repeatable-read 격리를 설정합니다. read-only 실적 포트를 호출하지 않습니다.
3. 잠금 순서는 **행위자 user → 조직 → 현재 membership → 자원 종류·ID로 정렬한 head → baseline/authorization의 고정 순서**로 제안합니다. 같은 종류는 ID 오름차순입니다. 기존 조직/구성원 변경 경로와 잠금 순서를 대조하고 공통 회귀 시험으로 교착을 확인합니다.
4. 삭제/비활성 user와 현재 membership/역할을 DB에서 다시 검사합니다. membership은 역할 변경·제거와 충돌하는 행 잠금으로 보호합니다. repeatable-read에서 오래된 actor snapshot만 다시 읽는 것으로 권한 재검사를 대신하지 않습니다. 잠금 대기 중 행이 변경되어 serialization failure가 발생하면 transaction 전체를 되돌립니다.
5. 요청이 기대한 head/generation만 검사하고 실제 고정 개정·해시·자료 mode·필수 권한·철회/권리 정책을 해석해 manifest를 만듭니다. 최신 값을 요청하지 않은 과거 고정 개정을 현재 head로 바꾸지 않습니다.
6. 외부 I/O 없이 순수 계산을 수행합니다. 상태·제약 위반은 구조화된 결과로 표현합니다. 조직·중복·저장 충돌 같은 무결성 실패는 저장을 거부합니다.
7. 개정/행/평가·head CAS·결정 사건·감사·멱등 성공을 같은 transaction으로 저장합니다. 실패 시 부분 저장하지 않습니다. 동일 inputHash만으로 서로 다른 조직·자료 mode의 결과를 재사용하지 않습니다.

40001/40P01 재시도는 고정 입력과 멱등 점유를 유지하는 유스케이스 경계에서 제한적으로 수행하는 신규 정책입니다. 무제한 재시도나 외부 호출의 재실행을 숨기지 않습니다. 최종 충돌은 허용된 현재 상태와 사용자 초안을 보존하는 응답으로 반환합니다. 재시도 횟수·대기 상한은 경쟁 시험으로 확정합니다.

조회는 같은 고정 입력 집합을 일관되게 읽되 현재 접근은 매 요청 확인합니다. read-only snapshot은 잠금을 요구하는 변경 포트와 섞지 않습니다. 민감 출력 전에 별도 짧은 현재 접근 검사 또는 권한 조건을 포함한 일관 조회로 membership·이용권의 현재 상태를 확인합니다. 응답에는 private, no-store를 기본으로 사용하고 현재 접근을 확인하지 않은 과거 응답을 재사용하지 않습니다. 권한 회수 후 새 조회·다운로드·멱등 재전송도 같은 제한을 적용합니다.

### 멱등 prepare의 경계

기존 defineMutationRoute는 prepare를 executeIdempotently보다 먼저 호출합니다. 따라서 prepare는 순수한 준비·검증이거나 자체 작업 ID·원문 해시로 안전하게 재시도할 수 있어야 합니다. 계약 집행·유료 외부 호출·문서 추출을 넣고 HTTP 멱등 키만으로 1회 실행을 보장하지 않습니다.

성공 재전송의 authorizeReplay는 조직 membership뿐 아니라 해당 결과의 모든 내부 입력 권한과 현재 이용권을 다시 검사합니다. 응답 projection이 달라져야 하면 저장한 원래 민감 body를 그대로 반환하지 않습니다. 원래 구조에서 persistBody와 재조회할 결과 ID를 사용하거나 허용 상태만 저장하는 전용 응답 계약을 둡니다. 구현 선택은 E01-4/E08-3에서 현재 mutation helper의 응답 재생 방식과 함께 시험합니다.

24시간 멱등 보존 기간이 지나도 중복 결정·청구 확정이 생기지 않도록 자연키·명시적 이전 상태·평가/승인 식별자와 DB 유일성을 추가합니다. 장시간 작업은 DB의 작업 ID와 고정 입력을 사용하며 6분 재점유만으로 동일 작업을 두 번 확정하지 않습니다. 새로운 큐 서비스·캐시 서비스를 요구하지 않습니다.

## 6. Strict DTO와 권한 교집합

신규 API 본문은 허용 필드를 명시한 strict schema로 검사합니다. 추가 필드를 무시하지 않고 400 MALFORMED_REQUEST로 거부하며, 형식이 맞지만 값·참조·단위가 잘못되면 422를 사용합니다. Decimal 문자열 길이·자릿수·범위, UUID와 공개 text ID, 시간대·기간의 포함/제외, 배열 중복·개수·전체 바이트 한도를 각각 검사합니다. 기존 시나리오 256KiB 한도를 전사 평가 원문 전체의 저장 방식으로 확대 해석하지 않습니다.

organizationId는 route 값도 신뢰하지 않고 인증한 membership 및 모든 대상 행의 org와 대사합니다. createdBy, confirmedBy, permission, financeConfirmed, computedTotal 같은 서버 소유 필드를 body로 받지 않습니다. dataMode를 받는 기존 설계 예시는 **부모/지정 자료 공간과의 일치 확인값**이며 값을 바꾸는 권한이 아닙니다. 불일치 시 DATA_MODE_MISMATCH로 거부합니다.

일반 루트 생성은 customer 자료로 생성하고, demo는 허용된 demo-template instantiate 명령이 만드는 별도 내부 자원으로 제한하는 기본안을 제안합니다. 자식 생성·개정·평가는 저장한 부모의 mode를 상속합니다. demo에서 고객 검토를 만드는 동작은 새 고객 ID·빈 내부 자료·허용 공개 참조를 만들며, 합성 관측의 확정 상태를 가져오지 않습니다. 이후 고객 공간에 합성 가정을 직접 등록해도 합성 의존 표시가 남습니다.

| 동작·자료                          | 필요한 기본 권한과 추가 검사                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 비민감 업무·안건·목록              | enterprise.read 및 조직·자료 범위                                                                                           |
| 업무/안건/대안/가정 개정·평가 생성 | enterprise.write 또는 portfolio.write 중 해당 행동 권한 + enterprise.read + 모든 내부 입력 read 권한                        |
| 안건·조합 선택 기록                | decision.record + 고정 평가의 모든 read 권한. 비용 승인·가치 확인 권한과 별도                                               |
| 실제 공유 자원 관리                | resource.manage. 청구 원천이면 billing.read도 필요                                                                          |
| 상업 계약 상세/변경                | commercial_contract.read / commercial_contract.manage. 변경에도 읽기 범위를 검사                                            |
| 투자 한도 승인                     | portfolio.approve + 고정 평가의 모든 read 권한                                                                              |
| budget link                        | portfolio.approve + 기존 프로젝트 budget.read에 필요한 project.read. 승인할 baseline을 새로 만드는 경우 별도 budget.approve |
| 청구·측정·가치 입력                | 기존 billing 규칙과 TC measurement.read/manage, value.read/write/review의 해당 행동 교집합                                  |
| 매출 수입·확정·대체                | measurement.manage + value.read, 재무 확인은 별도 value.review                                                              |
| 보고·CSV·첨부·멱등 재전송          | 원래 동작·고정 실행과 현재 모든 자료 접근·이용권 재검사                                                                     |

기존 contract.read 행동은 조직 가격 카탈로그의 active_membership 의미를 유지하고 기존 contract.manage도 보존합니다. commercial_contract.*는 별도의 신규 권한입니다. 플랫폼 관리자나 가격 발행자에게 조직 내부 자료 권한을 자동 부여하지 않습니다.

권한 없는 값은 브라우저에서 숨기는 방식으로 처리하지 않습니다. 서버 projection에서 금액·차액·비율·순위·근거 원문을 제거하고 상태·필요 역할만 제공합니다. 부분 공개 projection의 hash를 원래 결과 hash로 표시하지 않고, 원래 fingerprint와 출력 정책 버전을 별도로 기록합니다.

## 7. API 요청·응답·오류·감사 예시

전체 후보 목록은 [아키텍처 06의 API 표](../../design/enterprise-ai-economics/06-architecture-and-compatibility.md#5-api와-유스케이스)를 따릅니다. 다음 10개 계약은 **미구현 상세 제안**입니다. 모든 짧은 URL 앞에는 /api/organizations/{organizationId}/enterprise가 붙습니다. JSON의 ...UUID, ...HASH는 읽기용 자리표시자이며 실제 입력은 형식·소유·존재를 검사합니다. 응답의 조직·mode·작성자·상태·금액은 서버가 결정합니다.

POST/PATCH/DELETE는 Idempotency-Key, 인증, Same-Origin을 검사합니다. 201은 새 불변 자원/사건 생성, 200은 재조회·파일 출력에 사용합니다. 멱등 재생은 최초 저장 상태 코드와 본문 계약을 따릅니다. 아래 감사 이름도 AUDIT_ACTION_SPECS에 추가할 제안입니다.

### 7.1 지속 업무 생성 — create

POST /services, enterprise.write가 필요합니다. 일반 고객 업무를 생성하는 예입니다. mode·조직·작성자를 body로 지정하지 않습니다.

```json
{
  "schemaVersion": 1,
  "expectedRevisionId": null,
  "name": "문의 초안",
  "purpose": "상담원의 초안 검토를 지원",
  "ownerRole": "상담 운영 책임자"
}
```

```json
{
  "serviceId": "SERVICE_UUID",
  "revisionId": "SERVICE_REV_UUID",
  "generation": 1,
  "dataMode": "customer",
  "lifecycleState": "proposed",
  "payloadHash": "HASH"
}
```

서버는 새 UUID·개정1·head를 생성하고 enterprise.service.created를 같은 transaction에 기록합니다. org 불일치·접근 불가는 404/403, 허용하지 않은 dataMode/createdBy 필드는 400, 잘못된 이름·초기 기대값은 422입니다. 같은 키·같은 body는 같은 ID를 반환하고 다른 body는 IDEMPOTENCY_KEY_REUSED입니다.

### 7.2 업무·운영 개정 — revise

POST /services/{serviceId}/revisions, enterprise.write와 새로 연결할 결과·운영·근거의 read 권한이 필요합니다.

```json
{
  "schemaVersion": 1,
  "expectedRevisionId": "SERVICE_REV_1_UUID",
  "name": "문의 초안",
  "ownerRole": "상담 운영 책임자",
  "operatingModelRevisionId": "OPERATING_REV_UUID",
  "outcomeDefinitionRevisionIds": ["OUTCOME_REV_UUID"]
}
```

```json
{
  "serviceId": "SERVICE_UUID",
  "revisionId": "SERVICE_REV_2_UUID",
  "parentRevisionId": "SERVICE_REV_1_UUID",
  "generation": 2,
  "payloadHash": "HASH",
  "dataMode": "customer"
}
```

서버는 부모·mode·조직·typed 참조를 검사하고 새 개정과 head CAS를 저장합니다. enterprise.service.revised에는 허용된 before/after ID와 변경 필드 이름을 기록합니다. 기대 head가 다르면 409 STALE_REVISION, 다른 org/부모의 참조는 404, 누락 정의·중복 참조는 422입니다. 옛 시나리오 JSON과 고정 실행은 수정하지 않습니다.

### 7.3 고정 안건 평가 — evaluate

POST /decision-cases/{caseId}/evaluations, enterprise.write·enterprise.read와 모든 내부 입력 read 권한이 필요합니다. 이 예시는 대안에 이미 고정된 참조만 사용합니다. 최신 가격을 암묵적으로 조회하지 않습니다.

```json
{
  "schemaVersion": 1,
  "expectedCaseRevisionId": "CASE_REV_UUID",
  "baselineAlternativeRevisionId": "BASELINE_ALT_REV_UUID",
  "alternativeRevisionIds": ["BASELINE_ALT_REV_UUID", "AI_ALT_REV_UUID"],
  "dataMode": "customer"
}
```

```json
{
  "evaluationRunId": "DECISION_RUN_UUID",
  "format": "ai-cost-dashboard/decision-evaluation",
  "version": 1,
  "fingerprint": "HASH",
  "dataMode": "customer",
  "syntheticDependency": false,
  "inputManifestHash": "MANIFEST_HASH",
  "completeness": "partial",
  "totalCost": {
    "status": "unknown",
    "value": null,
    "reasonCode": "OPERATING_COST_MISSING",
    "knownPartial": { "amount": "220000", "currency": "KRW" }
  },
  "claimEligibility": { "directCostComparison": true, "fullTca": false, "realizedRoi": false }
}
```

대안 목록은 같은 안건 개정·범위에 속해야 하고 기준안을 포함해야 합니다. 서버는 mode를 검증용으로만 비교합니다. 입력 manifest·결과·해시·enterprise.decision_evaluated를 원자 저장합니다. 필수 비용 누락은 정상 부분 결과이며 저장 오류가 아닙니다. 다른 mode는 422 DATA_MODE_MISMATCH, 비교 자체의 기간/단위 불일치는 해당 대안의 구조화된 제한 또는 입력의 모순 정도에 따라 422 COMPARISON_SCOPE_MISMATCH입니다. 제한 상태의 결과를 완전한 최저 비용 순위로 반환하지 않습니다.

기대하는 case head가 다른 경우만 409를 사용합니다. 고정 개정 자체를 다시 읽는 GET이나 명시적 과거 평가의 재현은 최신 head 변경 때문에 실패시키지 않습니다. enterprise.decision_evaluated의 감사 details는 run ID·입력/결과 해시·형식·제한 사유 코드이며 민감 금액·원문을 넣지 않습니다.

### 7.4 대안 선택 기록 — record

POST /decision-cases/{caseId}/decisions, decision.record와 고정 평가의 모든 read 권한이 필요합니다.

```json
{
  "schemaVersion": 1,
  "expectedRevisionId": "CASE_REV_UUID",
  "expectedCurrentDecisionId": null,
  "evaluationRunId": "DECISION_RUN_UUID",
  "expectedFingerprint": "HASH",
  "selectedAlternativeRevisionId": "AI_ALT_REV_UUID",
  "reason": "비용 범위와 품질 표본을 추가 확인하는 조건으로 실증",
  "conditions": [{ "kind": "manual_review", "label": "품질 표본 확인", "dueDate": "2026-11-01" }]
}
```

```json
{
  "decisionRecordId": "DECISION_UUID",
  "evaluationRunId": "DECISION_RUN_UUID",
  "selectedAlternativeRevisionId": "AI_ALT_REV_UUID",
  "recordState": "recorded",
  "budgetChanged": false,
  "contractExecuted": false
}
```

선택 사유·조건은 고정 기록이며 나중에 수정하려면 대체 사건을 생성합니다. 임의 자연어 조건을 자동 실행 코드로 해석하지 않습니다. enterprise.decision_recorded를 기록하고 프로젝트 baseline·투자 승인·실제 계약 상태를 건드리지 않습니다. 다른 평가의 대안은 422, fingerprint/현재 결정 불일치는 409, 민감 입력 접근 회수는 403/404입니다.

### 7.5 투자 한도 승인 — authorize

POST /portfolios/{portfolioId}/authorizations, portfolio.approve와 고정 평가의 모든 read 권한이 필요합니다. 아래 limits는 사람이 승인하려는 명시적 한도이며 서버 계산 결과인 것처럼 신뢰하지 않습니다. 서버가 저장한 포트폴리오 기간·통화·검토 범위·권한·기대 현재 승인과 대사합니다.

```json
{
  "schemaVersion": 1,
  "expectedRevisionId": "PORTFOLIO_REV_UUID",
  "evaluationRunId": "PORTFOLIO_RUN_UUID",
  "expectedFingerprint": "HASH",
  "expectedCurrentAuthorizationId": null,
  "basis": "incremental_cash",
  "limits": [{ "periodId": "2026-Q4", "currency": "KRW", "amount": "10000000" }],
  "reason": "선언한 초기 실증 범위의 한도"
}
```

```json
{
  "authorizationId": "AUTH_UUID",
  "evaluationRunId": "PORTFOLIO_RUN_UUID",
  "authorizationState": "approved",
  "basis": "incremental_cash",
  "limits": [{ "periodId": "2026-Q4", "currency": "KRW", "amount": "10000000" }],
  "projectBaselinesChanged": false
}
```

서버는 승인 범위·고정 평가·한도·이전 승인·승인자를 snapshot으로 저장하고 enterprise.portfolio_authorized를 남깁니다. 평가 금액과 승인 한도는 서로 다른 필드입니다. 미확인 전체 TCA를 선언된 초기 실증 한도로 바꾸어 승인한 것처럼 표시하지 않습니다. 범위를 좁힌 승인은 해당 명칭·개정을 명시합니다.

동시 현재 승인 변경은 409, 잘못된 통화/기간·음수 한도·선택한 범위와 모순인 요청은 422, 권한 부족은 403입니다. 기준이 충족되지 않은 투자안은 승인 가능 여부와 이유를 별도 정책으로 검사합니다. 조합의 예산 초과·조건 위반을 UI가 숨겨도 서버가 다시 확인합니다.

### 7.6 기존 프로젝트 예산 연결 — budget-link

POST /portfolios/{portfolioId}/budget-links, portfolio.approve와 대상 프로젝트·고정 baseline을 읽는 권한이 필요합니다. 이미 승인된 baseline을 연결하며 새 프로젝트 예산을 승인하는 명령은 아닙니다.

```json
{
  "schemaVersion": 1,
  "expectedAuthorizationId": "AUTH_UUID",
  "expectedGeneration": 2,
  "projectId": "PROJECT_UUID",
  "budgetBaselineId": "BASELINE_UUID",
  "allocations": [
    {
      "authorizationPeriodId": "2026-Q4",
      "baselinePeriodId": "Y1",
      "currency": "KRW",
      "amount": "4000000",
      "periodMappingRevisionId": "PERIOD_MAP_UUID"
    }
  ],
  "reason": "상담 초안 실증의 승인 범위를 연결"
}
```

```json
{
  "budgetLinkId": "LINK_UUID",
  "authorizationId": "AUTH_UUID",
  "budgetBaselineId": "BASELINE_UUID",
  "generation": 3,
  "linkedAmount": { "currency": "KRW", "amount": "4000000" },
  "baselineReapproved": false
}
```

다른 기간 단위의 연결에는 명시적 기간 대응 개정이 필요합니다. 서버는 authorization·baseline·활성 연결 범위를 잠그고 같은 금액의 이중 배정과 합계 초과를 검사합니다. enterprise.portfolio_budget_linked에 연결 ID·부모 ID·기간 대응을 기록합니다. 현재 승인/연결 generation이 다르면 409, 잘못된 부모·다른 org는 404, 기간/통화/할당 초과는 422입니다. 철회·대체는 별도 사건이며 이전 연결과 승인 금액을 덮어쓰지 않습니다.

### 7.7 매출 수입 미리보기 — preview

POST /services/{serviceId}/revenue-imports, measurement.manage와 value.read가 필요합니다. attachmentId는 이미 업로드한 동일 조직의 비공개 원문입니다. 클라이언트가 주장한 파일 해시나 confirmed 상태를 받지 않습니다.

```json
{
  "schemaVersion": 1,
  "expectedGeneration": 0,
  "attachmentId": "ATTACHMENT_UUID",
  "mappingRevisionId": "REVENUE_MAPPING_REV_UUID",
  "period": { "start": "2026-10-01", "end": "2026-11-01", "timezone": "Asia/Seoul" }
}
```

```json
{
  "importId": "REVENUE_IMPORT_UUID",
  "state": "previewed",
  "sourceHash": "SOURCE_HASH",
  "validationHash": "VALIDATION_HASH",
  "validRows": 2,
  "rejectedRows": 0,
  "expectedDatasetGeneration": 0,
  "dataMode": "customer",
  "syntheticDependency": false
}
```

원문·parser·mapping·기간·자료 모드는 저장 자료에서 해석합니다. provenance를 확인하지 못하면 관측이나 재무 확인으로 승격하지 않습니다. enterprise.revenue_import_previewed를 기록하지만 실제 dataset head를 바꾸지 않습니다. 첨부의 다른 org는 404, MIME/크기 위반은 415/413, 행 오류는 검증 진단과 함께 부분 미리보기 또는 배치 거부로 반환합니다. 원문 파일을 오류 로그에 포함하지 않습니다.

이 경로는 비용 청구 parser를 그대로 매출 parser로 재명명하지 않습니다. 취소·환불·수익 인식·통화·기간 열을 매출 정의와 연결하고, 가치 귀속 판단은 별도 단계로 남깁니다.

### 7.8 자료 확정·대체 — confirm / replace

POST /revenue-imports/{importId}/confirm은 measurement.manage와 value.read를 다시 검사합니다.

```json
{
  "schemaVersion": 1,
  "expectedGeneration": 0,
  "expectedValidationHash": "VALIDATION_HASH",
  "includedRowIds": ["ROW_1_ID", "ROW_2_ID"],
  "completeness": "complete"
}
```

```json
{
  "importId": "REVENUE_IMPORT_UUID",
  "state": "confirmed",
  "datasetRevisionId": "REVENUE_DATASET_REV_1_UUID",
  "generation": 1,
  "financeConfirmed": false
}
```

completeness는 사용자 주장만으로 확정하지 않고 정의한 기간·필수 범위·거부 행과 대조합니다. 유효하지 않은 행·변경된 validationHash·같은 자연키 중복은 거부합니다. 확정 행·dataset head·enterprise.revenue_import_confirmed·멱등 성공을 원자 저장합니다.

POST /revenue-imports/{importId}/replace는 기존 확정 import를 대상으로 새로 검증한 배치를 연결합니다.

```json
{
  "schemaVersion": 1,
  "expectedGeneration": 1,
  "replacementImportId": "REPLACEMENT_IMPORT_UUID",
  "expectedValidationHash": "NEW_VALIDATION_HASH",
  "reason": "취소 건을 반영한 같은 기간 정정"
}
```

```json
{
  "previousImportId": "REVENUE_IMPORT_UUID",
  "replacementImportId": "REPLACEMENT_IMPORT_UUID",
  "datasetRevisionId": "REVENUE_DATASET_REV_2_UUID",
  "generation": 2,
  "previousState": "superseded",
  "pastEvaluationsChanged": false
}
```

previousState는 상태 사건의 조회 projection입니다. 이전 원문·확정 행·평가를 수정하지 않습니다. 다른 기간·범위의 배치는 자동 대체하지 않고 명시적 대응을 요구합니다. generation 충돌은 409, 유효하지 않은 전이는 422, 권한 회수는 403/404입니다. enterprise.revenue_import_replaced를 추가하고 기존 보고서는 이전 dataset 개정을 유지합니다.

### 7.9 고정 실행 내보내기 — export

POST /decision-evaluations/{evaluationRunId}/export, enterprise.read와 모든 입력 자료의 현재 read·재사용 권한을 검사합니다. portfolio-evaluations/{id}/export도 같은 규칙을 사용합니다.

```json
{
  "schemaVersion": 1,
  "format": "csv",
  "expectedFingerprint": "HASH",
  "projection": "authorized_detail"
}
```

성공은 200, Content-Type과 안전한 파일명, Cache-Control: private, no-store를 가진 파일 응답입니다. 메타데이터에는 runId·원래 fingerprint·출력 정책 버전·기간/통화/비용 기준·자료 모드·합성 의존을 포함합니다. 원문·금액을 다시 계산하지 않습니다. CSV의 수식 해석 가능 셀은 안전하게 직렬화합니다.

expectedFingerprint 누락은 422, 불일치는 409 FINGERPRINT_CHANGED, 현재 권한/재사용 제한은 403/404 또는 허용된 제한 projection의 명시적 선택으로 처리합니다. 요청한 상세 출력이 불가능한데 조용히 다른 범위의 파일을 만들지 않습니다. enterprise.evaluation_exported에는 사용자·runId·형식·출력 정책·fingerprint만 기록하고 파일 본문을 저장하지 않습니다. 파일 응답의 멱등 재전송과 헤더는 기존 JSON mutation 응답의 보존 범위와 다르므로 고정 출력 참조·재권한 검사 어댑터를 별도로 구현합니다.

### 7.10 계약 사용·잔액 개정 — consumption

POST /commercial-contracts/{contractId}/consumptions, commercial_contract.manage/read와 사용한 청구·측정 원천의 read 권한이 필요합니다.

```json
{
  "schemaVersion": 1,
  "expectedRevisionId": "CONTRACT_REV_UUID",
  "expectedGeneration": 3,
  "period": { "start": "2026-10-01", "end": "2026-11-01", "timezone": "UTC" },
  "unit": "contract_credit_krw",
  "opening": "24000000",
  "added": "0",
  "consumed": "2000000",
  "expired": "0",
  "evidenceRevisionIds": ["USAGE_EVIDENCE_REV_UUID"]
}
```

```json
{
  "consumptionRevisionId": "CONSUMPTION_REV_UUID",
  "generation": 4,
  "closing": "22000000",
  "unit": "contract_credit_krw",
  "futureCashDue": { "status": "calculated", "amount": "0", "currency": "KRW" }
}
```

서버는 계약의 사용 가능 단위·SKU·지역·기간·추가 구매·환급/만료 조건과 대사합니다. closing은 opening+added−consumed−expired에서 계산하며 body로 확정값을 받지 않습니다. 현금·기간 원가·남은 서비스 권리는 별도이며 소비만으로 새 지급을 만들지 않습니다. enterprise.contract_consumption_revised를 기록합니다. 단위/범위·잔액 모순은 422, 기대 head/generation 충돌은 409, 다른 org·비허용 원문은 404/403입니다. 증빙이 가정이면 결과도 가정으로 남고 실제 사용으로 승격하지 않습니다.

## 8. 목록·고정 조회·현재 접근 변화

### Scope-bound cursor 신규 계약

기존 cursor를 암호화나 접근 통제로 취급하지 않습니다. 전사 목록은 다음 자료를 검증 가능한 cursor payload에 고정하는 신규 계약을 제안합니다.

```json
{
  "version": 1,
  "resourceKind": "decision_cases",
  "organizationId": "ORG_UUID",
  "dataMode": "customer",
  "sort": [
    ["updatedAt", "desc"],
    ["id", "desc"]
  ],
  "filterHash": "CANONICAL_FILTER_HASH",
  "last": ["2026-10-07T10:00:00.123456Z", "CASE_UUID"]
}
```

토큰 인코딩과 별도로 각 요청의 org·membership·자료 권한·filterHash·sort·mode를 다시 검사합니다. 서명 도입 여부와 무관하게 SQL의 범위 조건을 생략하지 않습니다. 다른 필터·정렬·mode의 cursor는 422로 거부하고 첫 페이지부터 다시 조회하도록 안내합니다. 원문 필터에 민감 값이 있으면 cursor에 직접 넣지 않고 정규화 hash만 사용합니다.

동일 시각은 id로 tie를 해결하고 DB timestamp 정밀도를 보존합니다. 한 페이지는 limit+1로 다음 페이지 존재를 판단합니다. 초기 limit 상한은 기존 100을 재사용하되 이 상한과 전체 export 범위를 혼동하지 않습니다. 권한 없는 행을 클라이언트에서 제거한 뒤 page 길이만 맞추지 않습니다. 필터는 서버의 허용 조건으로 제한하고 임의 SQL 정렬을 받지 않습니다.

현재 목록의 head 변경으로 정렬 위치가 움직일 수 있는 경우 재조회·중복 표시 방지 정책을 명시합니다. 고정 보고·투자 후보 집합은 목록 페이지를 임의로 이어 붙이지 않고 저장한 revision/selection manifest에서 읽습니다. 페이지 일부 응답을 전체 자료 완전성으로 표시하지 않습니다.

### 불변 결과와 변하는 접근

| 변화                     | 과거 결과·참조                        | 현재 요청의 처리                                             |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------ |
| 가격/업무 head 갱신      | 원래 개정·금액·해시 유지              | 최신 보기·새 평가 필요 안내                                  |
| 자료 정정·철회           | 과거 원문/개정·계산을 재작성하지 않음 | 신규 채택 정책과 현재 경고를 별도 projection                 |
| 권한 회수·조직 탈퇴      | 저장 기록·감사 불변                   | 상세·첨부·cache·download·replay를 현재 접근에 맞게 거부/제한 |
| 원문 보존 만료·접근 소실 | 허용된 해시·계보와 저장 결과 유지     | 재현 범위 제한을 표시. 원문이 남아 있는 것처럼 표시 금지     |
| 안건/투자 결정 대체      | 이전 선택·승인 사건 유지              | 새 사건과 현재 head를 연결. 이전 보고 자동 교체 금지         |
| 새 writer 비활성         | 저장한 신규 결과 reader 유지          | 신규 변경 차단·과거 허용 조회 제공                           |

고정 결과 payload와 currentAccess/currentEvidenceStatus는 서로 다른 DTO 영역입니다. 현재 경고를 바꾸기 위해 저장 결과를 다시 해시하지 않습니다. 반대로 결과가 고정됐다는 이유로 현재 접근 제한을 무시하지 않습니다.

## 9. 원설계에 대한 상세화·보완 지점

아키텍처 06의 엔터티 의미·API 접두사·동작 분리·오류 원칙은 유지합니다. 이 문서의 상세 필드와 아래 항목은 구현 전에 schema·OpenAPI 상당의 내부 계약·시험과 함께 확정할 제안이며 이미 존재하는 API가 아닙니다.

- **CapitalPlan 저장·조회 경로:** 이번 상세화에서 06에도 /capital-plans, /capital-plans/{id}/revisions, /capital-plans/{id}/revisions/{revisionId}를 미구현 제안으로 추가했습니다. E04-8은 이 경로를 사용하며 commercial_contract 권한이 필요한 실제 계약 입력과 비민감 가정 계획을 구분해야 합니다. 새 자본 계획을 계약 체결로 표시하지 않습니다.
- **자료 모드의 루트 생성:** 일반 생성 customer, demo-template instantiate demo의 기본안을 제안했습니다. 06의 dataMode 확인값과 모순되지 않도록 구현 시 다른 생성/fork/import 경로에도 같은 서버 정책을 적용합니다. body 필드로 과거 mode를 바꾸는 API는 없습니다.
- **예산 연결 권한:** 06의 portfolio.approve와 기존 project/budget 권한에 더해 해당 평가의 내부 입력 read 교집합을 검사합니다. baseline 승인과 단순 연결은 별도 동작으로 유지합니다.
- **동일 멱등 응답과 접근 변화:** 저장 응답 재사용은 현재 접근 검사를 통과한 경우에만 가능합니다. 완전히 동일한 원래 민감 body를 무조건 재생하는 기존 helper 사용은 금지하고 신규 명령별 응답 참조/projection 계약을 검사합니다.
- **Fractional 할인 정책:** dated_effective_annual의 연산·정확도 한도가 확정되지 않았으면 해당 정책의 writer만 제한합니다. 현금·기간 원가·정수 기간·명목 회수 계산까지 중단하지 않습니다.

신규 파일은 별도 큐·캐시·범용 엔진 플러그인을 전제하지 않습니다. 한 DB의 typed repository와 기존 route composition으로 시작하고, 부하 측정이 요구하는 부분만 작업 처리 방식으로 분리합니다.

## 10. 구현 전후 검증과 기록

| 검증           | 재사용할 실제 시험·패턴                                                                                                                                                                                      | 반드시 추가할 반례                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 입력·형식·해시 | [decision-scenario-contract](../../../test/integration/infrastructure/decision-scenario-contract.test.ts), [result-document-schema](../../../test/integration/infrastructure/result-document-schema.test.ts) | 신형 엔진 fallback, 다른 형식의 reader, 서비스 매핑 후 구형 해시 변화                  |
| DB·transaction | [projects-schema](../../../test/integration/db/projects-schema.test.ts), [project-unit-of-work](../../../test/integration/db/project-unit-of-work.test.ts), [db fixture](../../../test/support/db.ts)        | 다른 org/부모 FK, read-only 쓰기, 동일 head 동시 변경, 감사 실패 rollback              |
| 승인           | [baseline-snapshot](../../../test/unit/domain/platform/budgets/baseline-snapshot.test.ts)                                                                                                                    | 투자 승인/결정의 baseline 변경, 승인 범위·기간·금액 경로 불일치, budget link 이중 사용 |
| 권한·멱등      | [mutation-replay-permissions](../../../test/integration/http/mutation-replay-permissions.test.ts), [idempotency](../../../test/unit/application/platform/idempotency.test.ts)                                | 역할 회수 뒤 replay, prepare 재실행, stale 점유·장시간 작업, 민감 응답 재생            |
| 수치·비용      | [decimal](../../../test/unit/domain/value-objects/decimal.test.ts), [cost-value](../../../test/unit/domain/value-objects/cost-value.test.ts)                                                                 | 반올림 재입력, 미산정 부분합의 전체 비용 승격, 분수 기간 NPV 재현·수렴 실패            |
| 자료           | [billing-actuals](../../../test/integration/application/platform/billing-actuals.test.ts)                                                                                                                    | 동일 사건 추정+실적, 다른 기간/UTC 변환, 매출/비용 혼합, demo 확정값의 고객 승격       |
| 감사·목록      | [audit-recorder](../../../test/unit/application/platform/audit-recorder.test.ts), [page-cursor](../../../test/unit/infrastructure/db/page-cursor.test.ts)                                                    | 미등록 action/details, 원문·개인정보 로그, 다른 scope/filter cursor 재사용             |
| 화면·출력      | [actuals-page-client](../../../test/unit/presentation/platform/actuals-page-client.test.tsx), [budget-actuals E2E](../../../test/e2e/platform/budget-actuals.spec.ts)                                        | 같은 고정 실행의 값·단위·범위·합성 표시·현재 권한 불일치                               |

예시 숫자는 독립 산술 oracle로 확인하며 실제 엔진 함수를 호출해 기대값을 생성하지 않습니다. 시험 제안 경로와 실제 생성된 시험 파일을 구분합니다. 기존 127개 제안 경로는 최종 시험 파일 수가 아니며, 동일 책임은 공통 fixture와 시험으로 묶을 수 있습니다.

구현 기록에는 E 하위 작업, 관련 TC 작업·수용 기준 ID, 실제 변경 경로, RED/GREEN/REFACTOR, DB/HTTP/화면 증거, 미실행 조건을 연결합니다. 문서 작성·정적 이미지·제품 시험·운영 연결·고객 효과의 완료를 분리합니다.

### 이 문서의 검토 기록

- 2026-10-07: HEAD 1a2d908의 Graft·원문 조회를 근거로 작성했습니다. requireOrganizationAccess와 범용 reader registry가 현재 없다는 점, Decimal.pow 부재, mutation prepare의 재실행, 기존 cursor의 범위 결합 부재를 명시했습니다.
- 이 문서 작성으로 API·migration·권한·계산 코드를 만들거나 제품 시험을 실행하지 않았습니다.
