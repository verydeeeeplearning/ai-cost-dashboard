# TCA 구현계획을 위한 데이터·저장·권한 연결 조사

조사일은 2026-10-06이다. 이 문서는 `docs/design/tca-clustermax/01-data-and-evidence.md`와 `06-contracts-and-verification.md`를 현재 소스와 대조한 읽기 전용 조사다. 구현·Git 변경·DB 연결·네트워크 요청·비밀 환경 조회를 수행하지 않았고, 시험 파일의 존재와 검증 대상을 확인했으며 시험 통과를 새로 주장하지 않는다. 아래 `파일:행`은 저장소 루트 기준이며, 신규 경로는 명시적으로 제안으로 구분한다.

## 1. 우선 반영할 결론

1. 현재 입력은 ScenarioInput 3·4·5·6이고, import 파서는 1·2도 읽어 3으로 변환한다. `SCENARIO_SCHEMA_VERSION`의 값은 4이므로 이 상수만 7로 변경해서는 안 된다. 기존 기능의 의미에 따라 버전을 선택하는 `scenarioSchemaVersionOf`와 새 의미별 엔진 선택을 함께 확장해야 한다.
2. 현재 결과 형식은 `ai-cost-dashboard/result` version 1·2이고, 엔진은 1.3.0·2.0.0이다. 여러 분기가 `=== 6` 또는 `version === 2`이므로 7·3의 파서만 추가하면 구형 엔진·매퍼·권한 검사로 잘못 연결될 수 있다.
3. 원문 바이트·해시·수집 실행·후보·불변 개정·발행·현재 포인터는 재사용할 수 있다. 반면 현행 source/candidate/reference의 종류 제약은 새 운영 평가·공급 상품·측정 자료를 지원하지 않으므로, 종류와 별도 저장소 중 어느 경계를 사용할지 먼저 확정해야 한다.
4. 조직 원문의 현행 다운로드는 청구이면 `billing.manage`, 나머지는 `contract.manage`다. 새 `measurement.read/manage`, `value.read/write/review`를 추가하는 것만으로 원문·민감 파생값 보호가 완성되지 않는다. 상세 조회·다운로드·멱등 재전송의 권한 정책을 함께 확장해야 한다.
5. 기존 `CostBoundary`는 비용 구성요소 5개의 포함 상태다. 신규 기간·인식·배분·조직 범위를 가진 `CostBoundaryRevision`으로 이 타입을 직접 교체하면 기존 비교와 과거 결과 의미가 달라진다. 명시적인 변환을 추가해야 한다.
6. 저장 평가용 일관된 읽기를 기존 실적의 `read only` transaction에 그대로 연결할 수 없다. 현행 `useReadSnapshot()`은 `repeatable read, read only`이므로, 고정 평가 입력을 읽고 결과를 저장할 새 transaction 경계가 필요하다.
7. 로컬 migration의 마지막 번호는 `0020_performance_model_mappings`다. 후속 신규 migration은 0021 이후를 후보로 삼되 실제 생성 시 현재 journal을 다시 확인해야 한다. 적용된 0000~0020을 수정하거나 되돌리지 않는다.

## 2. 현재 버전과 호환 연결 지점

| 구분 | 현재 구현 사실 | 계획에 포함할 수정 |
| --- | --- | --- |
| 입력 버전 | `src/application/dtos/scenario-input.ts:26`은 기본 상수 4, `:32`는 base 3, `:38`은 reference 5, `:41`은 decision 6, `:410`은 실제 사용 의미별 버전 선택이다. | **수정**: 7의 별도 상수·타입을 추가하고, 새 입력 의미를 채택한 경우에만 7을 반환한다. 기존 입력에 빈 배열·새 default를 삽입하지 않는다. |
| JSON·저장 입력 reader | `src/infrastructure/persistence/scenario-schema.ts:176`과 `:181`에 1·2, `:198` 이후에 3~6의 strict schema가 있다. `:318`은 지원 목록, `:334`는 discriminated union, `:344` 이후는 정규화 변환이다. `src/infrastructure/parsers/scenario-input-parser.ts:15`는 지원하지 않는 버전을 별도로 거부한다. | **수정**: schema·지원 목록·변환을 함께 확장한다. 구형 writer가 신규 필드를 삭제해 계산하도록 허용하지 않는다. |
| 정규화·개정 해시 | `src/application/scenario/normalize-scenario-input.ts:17`은 계산 기반, `:154`는 개정 입력, `:164`는 저장 입력 정규화다. `src/application/platform/revision-input-hash.ts:7`은 canonical JSON의 SHA-256을 계산한다. | **재사용+수정**: 기존 정규화 분기를 보존하고 7의 참조 개정·정책·배분·채택값만 결정적으로 직렬화한다. `revision-input-hash.ts:6`의 '버전 3' 주석은 현재 실제 6 지원과도 다르므로 구현 판단의 원본으로 사용하지 않는다. |
| 엔진 | `src/application/engine-version.ts:11`은 1.3.0, `:14`는 2.0.0, `:16`은 정규화 버전이 정확히 6인 경우에만 2.0.0을 선택한다. | **수정**: 7의 엔진·결과 버전 연결을 명시적으로 정의한다. 현재 동등 비교를 둔 채 7을 추가하면 1.3.0으로 선택될 위험이 있다. |
| 결과 | `src/application/dtos/result-document.ts:19`는 형식 ID, `:22`와 `:23`은 1·2다. `src/infrastructure/persistence/result-document-schema.ts:366`은 1·2 strict union이며, `:378`은 결과·시나리오·엔진 관계를 검사한다. | **수정**: 계획 결과 3을 추가한다. **신규**: EconomicEvaluationResult 1은 별도 형식·DTO·schema·해시·저장소로 정의한다. 결과 1·2의 직렬화와 해시를 보존한다. |
| 공유 | `src/application/ports/share-state-codec.ts:3`의 outer version은 1이다. `src/infrastructure/persistence/url-share-state-codec.ts:138`은 입력 지원 목록을 함께 검사하고, `:111` 이후는 내부 참조를 차단한다. | **수정**: 봉투 구조가 같으면 1을 유지한다. 신규 조직 참조·자료 ID·민감 파생값의 공개 projection 검사를 별도로 추가한다. |
| 개정 저장 | `src/application/platform/revision-writer.ts:101`의 `prepare`는 parse → normalize → 256KiB 검사 → reference resolve → validate → hash를 수행한다. `src/application/platform/use-cases/scenarios/save-revision.ts:59`는 기대 개정을 검사하고, `:81`은 같은 해시를 재사용한다. | **재사용+수정**: 새 참조 해석을 조직·프로젝트 scope로 고정한다. 시나리오 생성·개정·복제·브라우저 import가 공통 writer를 사용하므로 이 경계를 중심으로 연결한다. |
| 저장 결과 reader | `src/infrastructure/db/repositories/run-repository.ts:65`는 결과 schema·엔진·입력 해시·calculation key를 실행 행과 대조한다. `:132`는 목록의 모든 행을 이 reader로 읽는다. | **수정**: 3의 reader가 먼저 배포되어야 한다. 신규 결과 저장 후 구형 앱 전체로 rollback하면 과거 목록을 포함한 조회가 실패할 수 있다. |
| DB·복원 | `src/infrastructure/db/schema/projects.ts:144`는 입력 버전을 1 이상으로만 제한한다. `src/infrastructure/db/backup.ts:102`는 전체 public/drizzle 테이블을 백업하고, `:266`은 저장 결과의 parse·hash를 확인한다. | **재사용+수정**: SQL 백업 포맷을 불필요하게 변경하지 않는다. 새 평가·measurement·value 원문과 관계·해시의 복원 의미 검사를 추가한다. |

추가로 함께 확인할 동등 버전 분기는 다음과 같다. `scenario-model.ts:259,308`, `scenario-validation.ts:102`, `vendor-price-selection.ts:95`, `reference-selection-issues.ts:83,89`, `mappers/result-document.ts:73,116`, `use-cases/compare-hardware.ts:201`, `platform/calculation/result-table.ts:37`, `presentation/view-models/stored-report-view.ts:217`, `presentation/components/platform/stored-report.tsx:239,346`이다. 또한 `apply-api-candidate.ts:78,168`, `apply-hardware-option.ts:51`, `create-optimization-experiment.ts:75`에는 6을 생성하는 경로가 있다. 신규 입력을 기존 편집 화면에서 다시 저장해도 새 필드·버전을 보존하는 시험이 필요하다.

## 3. 근거·수집·발행 재사용 경로

### 3.1 기존 원문과 신규 근거 개정의 경계

**재사용**할 원문은 `src/infrastructure/db/schema/ingestion.ts:104`의 `source_evidence`다. 이 테이블은 원문 바이트·SHA-256·길이·MIME·출처·실행·페이지·관측 시각·parser version을 보존하며, 같은 조직 범위의 source/run FK를 사용한다(`:123` 이후). `src/infrastructure/db/repositories/db-evidence-store.ts:95`는 허용 scope를 SQL 조건에 넣고, `:104`는 읽은 원문의 길이와 해시도 다시 검사한다.

**추가**할 계약은 retrieved/published/observed/effective 시각의 분리, `reuseStatus`, 원문 schema version, measurement boundary, population·metric definition, completeness·freshness 정책, review state, 적용 판단 개정이다. 현재 `src/application/platform/ports/ingestion.ts:80`의 `EvidenceRecord`는 이 계약을 포함하지 않는다. 기존 `observedAt`을 새 의미의 모든 시각으로 복제하거나 출처의 공개 scope를 재배포 승인으로 취급하지 않는다.

**신규 제안**은 원문을 참조하는 `EvidenceRevision`·`ApplicabilityRevision` 도메인/포트/DB 경계다. 원문 ID는 계속 source_evidence를 가리키고, 의미 해석·검토·적용 판단이 변경될 때 개정을 추가한다. 문서/PDF 첨부는 별도 `evidence_attachments` 저장 경계를 사용하거나 허용 MIME를 확장하는 명시적 migration을 추가해야 한다. 현재 허용 MIME는 csv/json/plain/html/zip뿐이다(`src/infrastructure/db/schema/ingestion.ts:149`), 기본 한도는 5MiB이며 models.dev의 특정 JSON만 8MiB다(`src/domain/platform/catalog/source-evidence.ts:2,8`, `drizzle/0019_model_discovery_evidence.sql:6`).

공개 요약 판정도 확인해야 한다. `DbEvidenceStore.findSummary`는 현재 `reference_revision_evidence → catalog_release_items → 정상 publication manifest` 연결만 `published=true`로 계산한다(`src/infrastructure/db/repositories/db-evidence-store.ts:69`). 신규 운영 평가가 독립 publication을 사용하면 이 판정에 자동 포함되지 않는다. 따라서 새 publication의 공개 상태와 철회를 반영하는 공통 정책 또는 신규 reader를 설계해야 한다.

### 3.2 수집 실행과 확정 경계

**재사용 경로**는 `RegisteredSourceConnectors` → `SourceConnector.fetchPage` → `ExecuteSourceRun` → `DrizzleIngestionRepository`다. 등록부는 `src/infrastructure/ingestion/registered-source-connectors.ts:299`, 서버 resolver는 `:309`, HTTP/HTML 선택은 `:327`에 있다. `src/application/platform/ports/source-connector.ts:21`의 원문 bytes와 `:60`의 `SourcePage`는 페이지·누락·skipped·다음 cursor를 전달한다.

`src/application/platform/use-cases/ingestion/execute-source-run.ts:81`은 외부 조회·정규화를 transaction 밖에서 수행하고, `:212` 이후는 checkpoint·원문·후보를 같은 transaction으로 저장한다. parser 변경은 `:131`에서 거부하고, 원문 목록 누락은 `:251`에서 partial로 종료한다. 신규 JSON 수집은 등록된 HTTP client와 이 구조를 사용하고, 정적 HTML은 현재 Scrapling fetch를 사용한다. 수동 ClusterMAX 큐레이션도 upload 원문·위치·검토자를 기록하는 정상 입력으로 추가한다.

**수정 범위**에는 `CatalogSourceRecord.kind`와 `CandidateKind`(`src/application/platform/ports/ingestion.ts:13,21`), source/staged/reference 종류 CHECK(`src/infrastructure/db/schema/publication.ts:84,282`, `src/infrastructure/db/schema/ingestion.ts:204`), normalize dispatcher, source 관리 API schema, 등록부와 운영 상태 projection이 포함된다. 새 자료를 `model_performance`나 `price` payload에 넣어 우회하지 않는다. 실제 자료군별 종류 확장 또는 전용 typed 저장소를 먼저 확정한다.

### 3.3 발행·철회 경로

가격 카탈로그의 재사용 원칙은 `src/infrastructure/db/repositories/catalog-publication-writer.ts:172`의 head lock, `:245`의 immutable release, `:314`의 generation 변경, `:363`의 withdrawal이다. 그러나 이 카탈로그의 조직 변경 세트는 공개 기반·계약 정책을 요구한다(`src/infrastructure/db/schema/ingestion.ts:257`). 평가·공급상품을 가격 릴리스의 현재 포인터로 발행하는 구조로 확장하지 않는다.

**더 가까운 재사용 모델**은 성능 전용 publication이다. `src/application/platform/use-cases/model-performance/review-model-performance.ts:237`은 실행·원문·후보·대응 검사를 수행하고, `:379`은 검증, `:405`는 검토한 해시와 expected head를 확인한 발행, `:516`은 철회·대체를 처리한다. `src/infrastructure/db/repositories/model-performance-publication-store.ts:195`는 scope+source+expected generation+expected publication ID의 CAS를 수행한다. `src/infrastructure/db/schema/model-performance.ts:26,91,126`의 immutable publication/head/withdrawal 구조를 **신규 운영 평가 publication의 패턴**으로 재사용하되, 성능 전용 테이블을 다른 의미의 레코드로 재사용하지 않는다.

## 4. TCA·공급·결과·가치 연결 지점

| 자료군 | 기존 재사용 | 수정·신규 제안과 제한 |
| --- | --- | --- |
| TCA 비용 원장 | `src/domain/value-objects/decimal.ts:9`의 12자리 Decimal, `cost-value.ts:30,90`의 unknown·knownPartial 집계, `money.ts`의 통화 금액을 재사용한다. | **신규**: rich `CostBoundaryRevision`, `TcaLedgerRevision`, CostLine, recognition, allocation, 경제적 사건 중복 정책과 저장소. **수정**: 기존 비용 결과를 원장의 명시적 행으로 projection한다. |
| 기존 boundary | `src/domain/value-objects/cost-boundary.ts:3,17,19`의 5개 component·3개 상태, `src/domain/policies/comparability.ts:100`의 포함 경계 비교가 존재한다. | rich boundary로 기존 타입을 교체하지 않는다. 기존 calculated/bundled/excluded 의미를 유지하는 adapter가 필요하다. |
| 단가 | `src/domain/platform/catalog/price-revision.ts:13`의 PRICE_DIMENSIONS와 `:46`의 PriceRevision, `:191`의 검증을 재사용한다. | 저장량·전송량·지원율·인력 단가는 **신규 과금 단위 계약**으로 추가한다. 기존 GPU-hour/token 단위로 변환하지 않는다. |
| 공급 상품 | 가격의 vendor/region/market 조건과 GPU 후보 자료는 참조할 수 있다. `reference_revisions`는 해시 기반 불변 개정 저장 패턴을 제공한다(`schema/publication.ts:71`). | **신규**: ProviderOfferingRevision의 canonical provider/SKU/지역/약정/세금/지원/기간, OperationalAssessmentRevision, ApplicabilityRevision. 기존 모델 별칭을 공급 상품 식별의 대체로 사용하지 않는다. |
| 벤치마크·Goodput | `src/infrastructure/ingestion/inferencex/inferencex-source-connector.ts:38`은 raw bytes를 보존하며, `benchmark-rows.ts:21`은 모델·single_turn·GPU·길이·처리량 조건을 검사한다. | **수정**: 현재 `benchmark-rows.ts:38`은 mean interactivity와 tput 중심 projection이므로 TTFT/ITL/power/energy/raw ID·동일 행 식별 계약을 추가한다. 곡선별 대표점과 요청별 결과를 동일 자료로 취급하지 않는다. |
| 결과 정의 | 현재 SourcePage의 benchmark/model-performance 입력을 수집 기반으로 참조할 수 있다. | **신규**: OutcomeDefinitionRevision과 결과·공수·장애 MeasurementDatasetRevision. `OutcomeDefinition`, `MeasurementDataset`, `ValueClaim`, `EconomicEvaluation`의 구현은 이번 `src`/`test` 검색에서 확인되지 않았다. |
| 청구 실적 | `src/domain/platform/billing/actual-record.ts:12`는 reported_cost/invoiced_cost/usage_estimate를 구분한다. `schema/billing.ts:87,191,249`는 import/record/head다. `ConfirmBillingImport`는 원문 hash·검증·부분 상태·대체·이력 보존을 수행한다(`confirm-billing-import.ts:14,45,92`). | billing 원문·정정 배치를 중복 구현하지 않는다. measurement는 자료 종류·자연키·generation의 **별도 head**를 추가한다. 현재 billing 확정의 기대값은 `expectedCurrentImportIds`이므로 이를 그대로 measurement의 expectedGeneration 계약이라고 표시하지 않는다. |
| 예산 승인 | `src/application/platform/use-cases/budgets/approve-budget-baseline.ts:50,62`가 같은 run의 snapshot을 사용한다. `budget-mappers.ts:48,61,68`은 selected 기간·누적 금액을 저장한다. | **수정**: 결과 3의 approvedRecognitionBasis/approvedBoundaryRevisionId/approvedAmountPath와 completeness를 고정한다. 과거 snapshot에는 필드를 소급 추가하지 않는다. |
| 평가·fingerprint | `budget-actuals.ts:338` 이후는 일관된 읽기에서 baseline·mapping·coverage·line을 모으고, `:391`은 값과 자료를 canonical hash로 만든다. | **신규**: fixed inputs·정책·measurement/value revision·결과 hash를 보존하는 EconomicEvaluationRun. 현재 fingerprint는 reusable 패턴이며 economic 평가 계약 전체를 이미 구현한 것은 아니다. |
| 가치 | baseline과 audit·불변 revision 패턴을 재사용할 수 있다. | **신규**: ValueClaimRevision, value review append-only 사건, 중복효과 그룹·netted costs·검토자 정책. 작성/개정과 재무 확인 상태 전이를 분리한다. |

현재 `calculation_runs`는 `calculation_kind='report'`를 CHECK하고, `DrizzleRunRepository`가 모든 결과를 ResultDocument로 파싱한다(`src/infrastructure/db/schema/projects.ts:205`, `run-repository.ts:68,89`). 따라서 EconomicEvaluationResult를 같은 JSON 열에 넣으려면 run kind와 typed reader를 확장해야 하지만, 현 설계처럼 `economic_evaluation_runs`를 별도로 추가하는 방식이 기존 결과 경계를 보존하기 쉽다. 같은 계산 실행 저장소를 무조건 재사용한다는 이유로 새 형식을 강제로 삽입하지 않는다.

## 5. 권한·API·조직 격리의 실제 의미

현재 `src/domain/platform/access/permissions.ts:3`에는 9개 권한만 있다. viewer는 project.read, editor는 project.read+scenario.write, budget_approver는 project.read+budget.approve+billing.read이며, admin은 조직의 편집·승인·회원·계약·청구 권한을 갖는다(`:23`). price_publisher는 catalog.edit+catalog.publish이고, platform_admin은 빈 permission 집합이다(`:35`). 따라서 platform_admin을 모든 조직 자료를 읽는 역할로 확장하지 않는다.

**수정**은 `PERMISSIONS`, `ROLE_PERMISSIONS`, `src/domain/platform/access/required-permission.ts:21`의 REQUIREMENTS·PlatformAction이다. `src/application/platform/use-cases/projects/project-context.ts:32`의 requireProject는 조직 내 자원을 찾은 다음 현재 조직 접근도 다시 확인한다. 신규 endpoints도 이 패턴을 사용하며, 조직 배치는 requireOrganization으로 범위를 검사한다. 새 role 이름·사용자 직접 권한 DB는 필요하지 않으며, 기존 role array CHECK(`src/infrastructure/db/schema/identity.ts:87`)를 변경할 근거도 없다.

현행 `ReadEvidence`의 원문 다운로드는 management 권한과 감사 기록을 요구한다(`src/application/platform/use-cases/catalog/read-evidence.ts:42,80`). 신규 measurement/value detail reader는 참조 자료군별 read permission과 content projection을 별도로 검사해야 한다. 예를 들어 editor의 value.write는 비민감 가정 초안 필드만 허용하고, finance_confirmed 상태·내부 증빙 ID·확정 금액 입력을 차단한다. 요약 허용을 상세·CSV 허용으로 확대하지 않는다.

`src/infrastructure/http/routes/billing-api.ts:256` 등의 `authorizeReplay`가 멱등 응답 재전송의 현재 권한을 검사하는 연결 지점이다. 신규 쓰기도 idempotency key만 확인하지 않고 replay 전에 현재 권한을 검사해야 한다. 동일 파일 다운로드는 `billing-api.ts:505` 이후의 기대 fingerprint 비교와 `:518`의 ACTUALS_DATA_CHANGED 패턴을 사용한다. 저장 평가를 불변으로 조회하더라도 export 시 현재 권한을 다시 확인한다.

공개 링크도 별도 수정 대상이다. `src/application/platform/use-cases/sharing/public-links.ts:46`은 내부 계약·환율 참조를 거부하고, `:236`은 결과 version 2의 조직 성능 evidence만 별도로 검사한다. 결과 3의 전체 evidence·ledger·outcome·value 참조를 포함하는 공개 허용 projection을 명시해야 한다. '신규 결과 필드가 생겼지만 기존 version 2 검사만 수행하는 상태'는 rollout 전에 반드시 실패 시험으로 고정한다.

## 6. 7개 구현 단계에 맞춘 의존순서

| 단계 | 구현 순서와 산출물 | 선행 조건·검증 |
| --- | --- | --- |
| TC1 호환·권한 | ① 기존 3~6·결과1~2 golden 고정 → ② 7/3/economic1 DTO·schema·정규화·엔진 관계 정의 → ③ 권한/action/projection → ④ 새 reader·복원 reader·공유 거부 경로 → ⑤ 신규 writer 상태 제어를 기본 off로 추가한다. | 아직 신규 기능 입력을 생성하지 않는다. 구형 결과 bytes/hash, 저장 목록, editor·approver·admin·publisher·platform_admin·타 조직, replay 회수 시험을 통과해야 한다. |
| TC2 근거 수집 | ① source/raw·meaning revision·applicability·attachment 저장 경계 확정 → ② 신규 source/candidate CHECK·포트 → ③ JSON·Scrapling·수동 입력 → ④ 구조·의미·완결성 검증 → ⑤ 독립 검토·발행·head·철회한다. | TC1 read/write 범위 정책이 선행한다. raw bytes/hash, 페이지 누락, 압축·크기, parser version, partial 유지, scope FK, expected generation, withdrawal 역사를 검사한다. |
| TC3 TCA | ① rich boundary·cost line·recognition·allocation 순수 정책 → ② 기존 계산 projection → ③ ledger revision 저장 → ④ 평가 → ⑤ 결과3·승인 예산 금액 경로를 연결한다. | TC1·TC2 계약이 선행한다. 누락값 0 금지, 사건 중복/포함 순환, 배분+잔여=풀, 현금·기간원가 혼합 금지, 새 입력 없는 구형 parity를 검사한다. |
| TC4 공급업체 | ① provider offering identity → ② assessment revision → ③ applicability revision → ④ 동일 문맥 후보 비교·선택 참조를 고정한다. | TC2 원문/발행과 TC3 boundary를 사용한다. provider 수준 평가를 region/SKU 보장으로 승격하지 않고, exact/compatible/approximate/unknown 상태를 저장한다. |
| TC5 Goodput | ① raw benchmark observation adapter → ② OutcomeDefinitionRevision → ③ 운영 가정·손실·조건 정책 → ④ 기술 처리량/업무 결과 구분 계산 → ⑤ measurement fixture importer를 연결한다. | TC2 동일 원시 행·metric boundary, TC3 비용 경계, TC4 선택 offering·applicability가 선행한다. 기존 평균속도 곡선을 p99 SLO·품질 확률로 재해석하지 않는다. |
| TC6 실적·가치 | ① billing 참조·measurement immutable batch/head → ② value draft/revision/review → ③ 일관된 고정 입력 평가 → ④ economic result 저장·조회 → ⑤ fingerprint export한다. | TC1 민감 projection, TC2 증빙, TC3 approved amount path, TC5 outcome definition이 필요하다. 부분 대체·자연키·서로 다른 모집단·비용/편익 중복·자기 검토·비용 경계 불일치를 검사한다. |
| TC7 통합 검증·승인·배포 | ① 통합 composition 및 화면/CSV/보고 동일 run 검증 → ② 격리 migration·backup restore → ③ reader 배포 → ④ 신규 writer off 확인 → ⑤ 신규 writer 제한 활성화·실행 검증 → ⑥ 되돌리기 검증한다. | 운영 적용은 별도 승인·실제 환경 확인을 따른다. 저장된 신규 결과를 읽는 최소 호환 reader를 유지하며, 기능 쓰기·수집·발행만 중지할 수 있어야 한다. |

구성 루트 수정은 `src/application/platform/ports/unit-of-work.ts:55,80,91`의 책임별 포트, `src/infrastructure/db/unit-of-work.ts:39`의 실제 transaction 묶음, `src/infrastructure/config/server-container.ts:99`의 server container를 중심으로 진행한다. 새 자료군의 DB 구현은 `src/infrastructure/db` 아래에 둔다. 모든 새 유스케이스가 거대한 기존 BillingTransactionalPorts 전체를 요구하도록 확장하기보다 필요한 포트 묶음을 구분하되, 하나의 고정 평가에서 필요한 읽기 일관성과 감사·저장 transaction을 보장해야 한다.

## 7. writer 도입과 되돌리기의 구체 위험

- **reader 배포 전 신규 writer 활성화**: schema7/result3 저장 후 구형 서버의 listByRevision이 파싱 중 실패할 수 있다. 따라서 새 형식을 읽는 버전을 먼저 배포하고, 구형 클라이언트가 새 입력을 편집·저장할 수 없다는 명시적 응답을 확인한다.
- **버전 숫자만 추가**: `engineVersionOf`, 결과 매퍼, concrete API 옵션·참조 검증의 `===6` 분기를 누락하면 다른 계산 의미·hash를 생성할 수 있다. 7을 포함하는 의미별 capability 분기 또는 명시적 버전 switch를 설계한다.
- **구형 형식 해시 변경**: optional default를 넣거나 old mapper를 새 projection으로 통합하면 재계산·서버 parity·backup 복원이 달라진다. 기존 결과 전용 분기를 유지하고 golden bytes/hash로 보호한다.
- **승인 금액 재해석**: 현행 snapshot은 selected 금액을 읽는다. TCA 총액·현금·기간원가가 여러 경로가 되면, 명시적 승인 경로 없이 과거 selected를 새 총액으로 바꾸지 않는다.
- **공개 누출**: version2 전용 내부 성능 검사만 남으면 결과3의 신규 조직 참조가 검사 대상에서 제외된다. URL·public link·stored report·CSV·attachment의 동일 공개 정책을 확인한다.
- **독립 발행을 가격 head로 연결**: 운영 평가 변경이 가격 current release를 이동시키지 않도록 별도 head key/withdrawal을 둔다. 되돌리기도 generation을 증가시키는 새 사건으로 저장한다.
- **저장 평가에 read-only snapshot 재사용**: `src/infrastructure/db/repositories/actuals-repository.ts:107`은 read only를 설정한다. EconomicEvaluationRun을 같은 transaction에 insert하려면 목적에 맞는 repeatable-read read/write 평가 포트 또는 고정 입력 수집 후 원자 저장 절차가 필요하다.
- **backup의 행 보존만 검증**: 기본 백업은 새 테이블을 포함해도 신규 immutable 참조·원문·평가 hash의 의미 검증이 자동 완성되지는 않는다. restore 검증을 추가한다.
- **writer 상태 제어의 부재**: 현재 source.enabled/autoPublish는 수집·발행 제어용이지 ScenarioInput7 writer 제어가 아니다. 조사 범위에서 신규 schema writer 전용 feature 상태는 확인되지 않았으므로 새 명시적 상태를 정의해야 한다. 코드 롤백만을 쓰기 중지 수단으로 삼지 않는다.

## 8. 기존 시험과 필요한 확장

| 기존 시험 근거 | 재사용·확장할 검증 |
| --- | --- |
| `test/integration/infrastructure/decision-scenario-contract.test.ts:131,155,202,243` | 새 필드 없는 구형 값·해시, 순서 정규화, 편집 후 신규 필드 보존, 찾지 못한 근거를 삭제해 계산하지 않음이다. 이를 7 입력의 create/edit/fork/import/URL에 확장한다. |
| `test/unit/application/scenario/prepare-scenario-golden.test.ts:12`, `test/unit/application/platform/calculation/decision-result-version.test.ts:37,93,110,137` | old golden, server/browser parity, 결정적 key/hash, 신규 실패 시 구형 엔진 fallback 금지를 보호한다. |
| `test/integration/db/evidence-store.test.ts:80,99,135`, `test/integration/db/publication-schema.test.ts:98,146,353` | 원문 바이트·해시, scope 분리, 공개 발행 판정, 조직 evidence의 공개 승격 차단을 새 자료군에 확장한다. |
| `test/integration/db/ingestion-checkpoints.test.ts:194,241`, `test/integration/application/platform/model-performance-review.test.ts:570,590,622` | 원문 저장 실패 시 checkpoint rollback, partial resume, 남은 cursor·parser/scope/hash·mapping 변조 거부를 재사용한다. |
| `test/integration/application/platform/model-performance-review.test.ts:665,697,879,988,1020` | 동시 CAS, 감사 실패의 전체 rollback, replay의 현재 권한, 철회 후 과거 대체, 조직 자료 비노출이다. 신규 assessment publication의 acceptance fixture로 사용한다. |
| `test/integration/db/model-performance-publication.test.ts:179,200,359` | source·generation 검사, 실제 DB CAS, 기존 DB에 새 migration 적용 후 기존 값·hash 보존이다. 0021 이후 migration 업그레이드 시험의 모델이다. |
| `test/integration/application/platform/billing-confirmation.test.ts:126,155,213,280` | partial·명시적 대체·완전 자료 보호·파일 hash·이미 확정된 배치 409를 measurement에 확장한다. |
| `test/integration/http/billing-actuals.test.ts:156,241`, `test/integration/http/mutation-replay-permissions.test.ts:9` | 같은 DTO 다운로드·수식 보호, 잘못된 입력/권한, 현재 권한으로 replay를 확인한다. |
| `test/integration/db/backup-restore.test.ts:34`, `test/integration/db/data-integration-restore.test.ts:38,56,135` | 결과·승인·구성원·감사·raw evidence 관계 복원과 파일 hash 검사를 새 엔터티·economic result에 확장한다. |

신규 순수 정책 시험은 TCA 산술·배분·사건 중복, Offering/Applicability 불일치, OutcomeDefinition·코호트·joint pass 조건, ValueClaim state transition·중복 조정에 집중한다. 신규 통합 시험은 권한 교집합·동시 개정·불변 데이터·fingerprint mismatch·writer off 상태에 집중한다. 원문 부족 상태의 결과는 observed로 보완하지 않으며, 자료가 없는 J1·J8 여정도 정상 결과로 검증한다.

## 9. 계획에 명시할 미확정 사항

1. 신규 evidence kind를 기존 source/staged/reference 저장소에 추가할 범위와 독립 measurement/attachment 저장소의 경계를 TC1~TC2 계약 결정으로 지정해야 한다.
2. OutcomeDefinition의 workload ID가 시나리오 내부 키인지 프로젝트의 안정된 업무 ID인지 먼저 확정해야 한다. 문서의 `workload_id`만으로 조직 FK·개정 참조가 성립하지 않으므로, workflow identity를 시나리오 교체 시에도 보존할지 정해야 한다.
3. value.read와 value.write의 비민감/민감 필드 projection을 API body·응답 DTO·다운로드 각각에서 정의해야 한다. Permission 타입 확장만으로 충분하지 않다.
4. economic evaluation의 transaction 일관성, 결과 고정 시점, baseline 철회와 권한 회수 시 응답 정책을 신규 저장 유스케이스에 명시해야 한다.
5. 신규 writer 활성화는 UI·서버 저장·브라우저 import·fork·export·수집 발행별 상태를 포함해야 한다. 새 reader만 유지하고 신규 생성을 중지하는 rollback 시험을 배포 검토 문서에 연결해야 한다.
6. 공개 근거의 '발행됨' 판정은 기존 catalog publication SQL에 의존하므로, assessment/evidence publication의 판정·철회 전파를 빠뜨리지 않아야 한다.

로컬 Graft는 부모 작업의 전체 map을 재실행하지 않고, `pnpm graft ask ScenarioInput --source --limit 2`만 사용했다. 도구가 출력한 절감 추정은 약 2,186토큰이며, 실제 비용·시간 절감 측정값은 아니다.
