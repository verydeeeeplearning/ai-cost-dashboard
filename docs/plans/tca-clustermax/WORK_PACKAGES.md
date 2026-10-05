# TCA·ClusterMAX 상세 작업 패키지

이 문서는 [구현계획](../PLAN_tca-clustermax-implementation.md)의 실행 단위다. 7개 단계, 52개 작업을 모두 포함하며 제품 구현 상태는 전부 `not_started`다. 각 체크박스는 RED·GREEN·REFACTOR·관련 회귀·증거 기록이 끝났을 때만 완료한다. 표의 기존 경로는 재사용·수정 지점이고, 신규 제안 경로는 아직 생성할 제품 파일이다.

큰 작업은 착수 시 1~4시간의 검증 가능한 하위 작업으로 분할하되 상위 ID와 수용 기준의 소유자를 유지한다. 데이터 실제 입수와 코드 검증의 완료를 구분한다. 각 단계의 공통 품질·복구 조건은 원본 계획 6·10·12절을 따른다.

## TC1 호환·권한·공통 계약

### TC1-1 기준선과 실행 환경 고정

- [ ] **TC1-1 완료**
- **선행 작업**: 없음.
- **기존 연결 파일**: `AGENTS.md`, `docs/HANDOFF_decision-workflow.md`, `package.json`, `drizzle/0020_performance_model_mappings.sql`.
- **신규 제안 파일**: `docs/operations/tca-clustermax/baseline.md`.
- **RED**: 구형 대표 입력을 선택하고 현재 canonical 입력·결과·승인 금액·파일 해시를 채집한다. 새 실패 시험은 다음 작업에서 작성한다.
- **GREEN**: HEAD·dirty path·현재 migration·Node/pnpm·시험 환경을 기록한다. 기존 변경을 보존하고 테스트 DB 와 운영 DB 를 분리한다.
- **REFACTOR·완료 증거**: 재사용 시험 명령과 데이터 fixture 의 출처를 정리한다. 현재 파일만으로 재현 가능한 기준선 manifest 를 제공한다.

### TC1-2 형식·해시·엔진 호환 반례

- [ ] **TC1-2 완료**
- **선행 작업**: TC1-1.
- **기존 연결 파일**: `src/application/engine-version.ts`, `src/application/dtos/scenario-input.ts`, `src/application/dtos/result-document.ts`, `src/infrastructure/persistence/scenario-schema.ts`, `src/infrastructure/persistence/result-document-schema.ts`, `test/integration/infrastructure/decision-scenario-contract.test.ts`, `test/unit/application/platform/calculation/decision-result-version.test.ts`.
- **신규 제안 파일**: `test/support/tca-clustermax/legacy-golden.json`, `test/unit/application/tca/schema-engine-compatibility.test.ts`.
- **RED**: 신형 7 이 1.3.0 으로 선택되는 반례, version3 결과의 누락된 reader, 1·2 이관과 3~6 해시 변경을 실패 시험으로 만든다.
- **GREEN**: 7/3/economic1 계약·정규화·해시 입력·엔진 manifest 를 정의한다. 새 의미를 쓰지 않는 입력에는 새 기본값을 삽입하지 않는다.
- **REFACTOR·완료 증거**: 형식×엔진×결과 조합 표를 하나의 의미로 유지한다. 구형 golden 동일성과 미지원 신형 계산의 명시적 거부가 증거다.

### TC1-3 권한·공개 파생정보 차단

- [ ] **TC1-3 완료**
- **선행 작업**: TC1-2.
- **기존 연결 파일**: `src/domain/platform/access/permissions.ts`, `src/domain/platform/access/required-permission.ts`, `src/application/platform/use-cases/projects/project-context.ts`, `src/application/platform/use-cases/catalog/read-evidence.ts`, `src/application/platform/use-cases/sharing/public-links.ts`, `test/integration/http/mutation-replay-permissions.test.ts`.
- **신규 제안 파일**: `src/domain/platform/access/economic-data-access.ts`, `test/integration/http/tca-data-isolation.test.ts`.
- **RED**: editor 의 내부 원문·finance_confirmed 입력, platform_admin 의 조직 자료, Result3 공개 링크·CSV·replay 누출을 먼저 실패시킨다.
- **GREEN**: measurement/value 권한 5 개, 행동 매핑, summary/detail/write projection, 자료군별 read 권한 교집합을 구현한다. 신규 쓰기는 계속 차단한다.
- **REFACTOR·완료 증거**: 같은 정책을 직접 조회·첨부·재전송·다운로드에 재사용한다. 타 조직·회수된 권한·내부 파생 canary 노출 0 건을 확인한다.

### TC1-4 업무 식별과 저장 경계

- [ ] **TC1-4 완료**
- **선행 작업**: TC1-1.
- **기존 연결 파일**: `src/domain/entities/workload.ts`, `src/application/scenario/default-scenario.ts`, `src/infrastructure/db/schema/projects.ts`, `src/infrastructure/db/schema/ingestion.ts`, `src/infrastructure/db/schema/publication.ts`.
- **신규 제안 파일**: `src/domain/platform/projects/project-workload.ts`, `src/infrastructure/db/schema/project-workloads.ts`, `test/integration/db/project-workloads.test.ts`.
- **RED**: 같은 템플릿키를 가진 다른 프로젝트 연결, 다른 업무 묶음의 자동 매핑, 신규 자료의 조직·프로젝트 FK 위반을 실패시킨다.
- **GREEN**: project_workloads UUID 와 개정별 템플릿 매핑을 추가한다. 근거·첨부·평가의 별도 자료군과 migration 묶음의 스키마 책임을 확정한다.
- **REFACTOR·완료 증거**: 과거 JSON·해시 불변과 명시적 매핑만 허용한다. 최신 migration 번호로 추가 SQL 을 생성하고 새 DB·기존 DB 양쪽에서 검증한다.

### TC1-5 신형 reader와 writer 통제

- [ ] **TC1-5 완료**
- **선행 작업**: TC1-2, TC1-3, TC1-4.
- **기존 연결 파일**: `src/application/platform/revision-writer.ts`, `src/infrastructure/db/repositories/run-repository.ts`, `src/infrastructure/db/backup.ts`, `src/infrastructure/config/server-container.ts`, `src/infrastructure/persistence/url-share-state-codec.ts`.
- **신규 제안 파일**: `src/application/platform/ports/tca-capabilities.ts`, `test/integration/application/platform/tca-capabilities.test.ts`.
- **RED**: 구형 reader 가 신형 저장 결과를 만나 목록 전체가 실패하는 경우, 버튼 우회 POST·fork·import·재시도 쓰기를 실패시킨다.
- **GREEN**: 새 형식 읽기·복원·공유 거부를 먼저 연결한다. plan/evaluation/measurement/value/publication 의 허용 상태를 서버 유스케이스에서 검사한다.
- **REFACTOR·완료 증거**: 새 reader 를 유지한 채 writer 가 모두 거부되는 리허설을 제공한다. 아직 구현되지 않은 신형 의미는 구형 엔진으로 fallback 하지 않는다.

### TC1-6 실제 라우트와 공통 화면 상태

- [ ] **TC1-6 완료**
- **선행 작업**: TC1-2, TC1-3.
- **기존 연결 파일**: `src/presentation/state/scenario-store.tsx`, `src/app/app-services.ts`, `src/app/saved-scenario-services.ts`, `src/presentation/components/nav-rail.tsx`, `src/app/shell-client.tsx`, `test/unit/presentation/state/saved-scenario-services.test.tsx`.
- **신규 제안 파일**: `src/presentation/view-models/tca-screen-state.ts`, `test/unit/presentation/view-models/tca-screen-state.test.ts`.
- **RED**: 탭 이동으로 계산 해시가 달라지거나 새 필드가 사라짐, 뒤로 이동·계정 변경 때 다른 초안 노출, plan-only editor 가 billing.read 로 차단되는 반례다.
- **GREEN**: 기존 기본 라우트·화면을 유지하며 명시적 tca/goodput/provider 보기 codec 을 추가한다. 편집/적용/고정 실행 상태와 탭별 권한을 분리한다.
- **REFACTOR·완료 증거**: 변경된 경로 목록·화면 상태 허용 목록을 하나로 맞춘다. 비민감 계획 조회는 청구 API 를 호출하지 않아야 한다.

### TC1-7 공통 fixture와 검증 기준

- [ ] **TC1-7 완료**
- **선행 작업**: TC1-1, TC1-2, TC1-4.
- **기존 연결 파일**: `test/support/application.ts`, `test/support/db.ts`, `vitest.config.mts`, `playwright.config.ts`, `playwright.platform.config.ts`, `docs/design/tca-clustermax/evidence/benchmark-sample-selection.json`.
- **신규 제안 파일**: `test/support/tca-clustermax/fixtures.ts`, `test/support/tca-clustermax/oracles.json`, `docs/operations/tca-clustermax/acceptance.md`.
- **RED**: 누락/0/부분/철회/권한/지연 응답의 독립 fixture 와 산술 oracle 을 만든다. 새로운 기대값이 현재 코드와 다른 이유를 명시한다.
- **GREEN**: 82/54.5·54·1.2/0.6/0.2·0.85~0.9·1,250·307.2/51.2·15·5 를 독립 계산해 저장한다. 76 개와 추가 UI 기준을 시험에 연결한다.
- **REFACTOR·완료 증거**: 성능 측정 기기·브라우저·30 회 표본·cold/warm 기준을 기록한다. 과거 공개 표본과 운영 최신 데이터는 다른 fixture 다.

## TC2 근거·수집·발행

### TC2-1 공통 근거 의미와 자료 상태

- [ ] **TC2-1 완료**
- **선행 작업**: TC1-3, TC1-4, TC1-7.
- **기존 연결 파일**: `src/application/platform/ports/ingestion.ts`, `src/domain/platform/catalog/source-evidence.ts`, `src/infrastructure/db/repositories/db-evidence-store.ts`, `src/application/platform/use-cases/catalog/model-source-health.ts`, `test/integration/db/evidence-store.test.ts`.
- **신규 제안 파일**: `src/domain/platform/evidence/evidence-revision.ts`, `test/unit/domain/evidence/evidence-revision.test.ts`.
- **RED**: 조회·측정·효력·발행일의 혼합, 연결기만 있는 자료의 실측 표시, 공개 단가의 청구 실적 승격을 실패 시험으로 작성한다.
- **GREEN**: 원문 ID와 별도로 해석·적용 개정, provenance, reuseStatus, completeness, freshness를 구현한다. 기존 발행 단가와 환율의 고정 참조를 연결한다.
- **REFACTOR·완료 증거**: 계산 상태와 근거 수준을 별도 타입으로 유지한다. 누락값·시점·이용 범위를 원문과 대조하고 구형 근거의 읽기 회귀를 검증한다.

### TC2-2 InferenceX 원시 관측 수집

- [ ] **TC2-2 완료**
- **선행 작업**: TC2-1.
- **기존 연결 파일**: `src/infrastructure/ingestion/inferencex/inferencex-source-connector.ts`, `src/application/platform/ports/source-connector.ts`, `src/application/reference-data/benchmark-snapshot.ts`, `src/application/platform/use-cases/ingestion/execute-source-run.ts`.
- **신규 제안 파일**: `src/infrastructure/ingestion/inferencex/observation-parser.ts`, `src/domain/platform/evidence/benchmark-observation.ts`, `test/integration/ingestion/inferencex-observation.test.ts`.
- **RED**: 필터가 무시된 154개 응답, p99·전력 검증 상태 누락, reliability의 total=0, 압축·페이지 누락·parser 변경을 시험한다.
- **GREEN**: 원문 바이트와 원시 result ID, 동일 행의 구성·지연·전력·단위를 보존한다. 서버 요청 뒤 로컬 필터와 제외 사유를 기록하고 원시 관측 저장소를 추가한다.
- **REFACTOR·완료 증거**: 기존 271개 곡선을 변경하지 않는다. 고정 fixture의 154→64·제외90을 재현하고 실제 신규 응답은 별도 수집 후보로 기록한다.

### TC2-3 DOCX·PDF 첨부와 추출 포트

- [ ] **TC2-3 완료**
- **선행 작업**: TC2-1, TC1-5.
- **기존 연결 파일**: `src/application/platform/use-cases/catalog/read-evidence.ts`, `src/infrastructure/db/schema/ingestion.ts`, `src/infrastructure/config/server-container.ts`, `docs/operations/private-blob-setup.md`.
- **신규 제안 파일**: `src/application/platform/ports/evidence-attachment-store.ts`, `src/application/platform/ports/document-extractor.ts`, `src/infrastructure/db/schema/evidence-attachments.ts`, `test/integration/application/platform/evidence-attachments.test.ts`.
- **RED**: MIME 위장, 원문20MiB·DOCX 해제100MiB·PDF200페이지 초과, 외부 참조, 문서 내 지시, 추출 시간 초과와 원문 없는 성공을 시험한다.
- **GREEN**: 20MiB를 요청 본문 한 번에 전송할 수 있다고 가정하지 않고 업로드·저장 경로를 측정한다. 비공개 원문 업로드→확정→추출 작업→검토 후보를 연결하고 해시·문단·페이지 위치를 보존한다.
- **REFACTOR·완료 증거**: 추출 환경·재시도·시간·메모리 상한을 리소스 시험으로 확정한다. 허용 최대 파일의 전체 성공과 실패 정리 증거가 없으면 완료하지 않는다.

### TC2-4 ClusterMAX 수동 평가와 감사 입력

- [ ] **TC2-4 완료**
- **선행 작업**: TC2-1, TC2-3.
- **기존 연결 파일**: `src/application/platform/ports/ingestion.ts`, `src/application/platform/use-cases/ingestion/execute-source-run.ts`, `docs/design/tca-clustermax/03-provider-comparison.md`.
- **신규 제안 파일**: `src/domain/platform/evidence/operational-assessment.ts`, `src/infrastructure/ingestion/clustermax/audit-parser.ts`, `test/unit/domain/evidence/clustermax-assessment.test.ts`.
- **RED**: 미공개 점수의 0 변환, mixed 관찰의 긍정 요약, skipped의 pass 변환, 공식 등급과 환경 감사 혼동, 오래된 기준의 자동 채택을 시험한다.
- **GREEN**: 제공 문서·공식 페이지의 출처·위치·대상·버전·관찰 상태를 수동 등록한다. 감사 JSON·텍스트는 도구 버전·대상·시점·범위와 함께 조직 원문으로 저장한다.
- **REFACTOR·완료 증거**: 감사 명령을 실행하지 않고 미확인 결과 API를 전제하지 않는다. 근거 1개 이상의 등록→검수→비교 참조를 검증하며 공개 재사용 미확인은 보류한다.

### TC2-5 부가 단가·조건·임금·전력 참조

- [ ] **TC2-5 완료**
- **선행 작업**: TC2-1.
- **기존 연결 파일**: `src/infrastructure/ingestion/registered-source-connectors.ts`, `src/domain/platform/catalog/price-revision.ts`, `api/internal/scraping.py`, `docs/operations/scrapling-ingestion.md`.
- **신규 제안 파일**: `src/domain/platform/catalog/ancillary-rate.ts`, `test/unit/domain/catalog/ancillary-rate.test.ts`.
- **RED**: GB/GiB, node/GPU, 시간/월, 지원 요율 분모의 혼합과 참고 가격의 최신 견적 표시를 시험한다. 공개 임금에서 필요 FTE를 생성해서는 안 된다.
- **GREEN**: 저장·전송·지원·부가 서비스의 단위, 과금 구간, 포함 조건을 모델링한다. 기존 JSON·SDK·HTML Scrapling 또는 수동 입력으로 후보를 생성한다.
- **REFACTOR·완료 증거**: 근거 없는 할인·지역·임금·PUE 기본값을 생성하지 않는다. 적용 연도·계약·포함 범위·정격·실측을 구분하고 기존 가격 reader의 회귀를 확인한다.

### TC2-6 검토·발행·철회와 공개 근거 읽기

- [ ] **TC2-6 완료**
- **선행 작업**: TC2-2, TC2-4, TC2-5.
- **기존 연결 파일**: `src/application/platform/use-cases/model-performance/review-model-performance.ts`, `src/infrastructure/db/repositories/model-performance-publication-store.ts`, `src/infrastructure/db/repositories/db-evidence-store.ts`, `test/integration/application/platform/model-performance-review.test.ts`.
- **신규 제안 파일**: `src/application/platform/use-cases/operational-evidence/review-evidence.ts`, `src/infrastructure/db/schema/operational-evidence.ts`, `test/integration/application/platform/operational-evidence-publication.test.ts`.
- **RED**: 검토한 해시와 다른 후보의 발행, 기대 generation 충돌, 감사 실패 뒤 부분 저장, 최초 발행 철회와 독립 발행 근거의 공개 오류를 시험한다.
- **GREEN**: 자료군의 CHECK, dispatcher와 독립 publication/head를 연결한다. 가격 포인터와 분리하고 정상 발행·철회·이용 범위에 따라 원문 공개 여부를 판단한다.
- **REFACTOR·완료 증거**: 범위·출처별 CAS와 감사 기록의 원자성을 유지한다. 철회 후 과거 실행 읽기, 신규 채택 제한과 오래된 자료 보존을 함께 확인한다.

### TC2-7 자료 관리 UI·신선도·수집 관측

- [ ] **TC2-7 완료**
- **선행 작업**: TC2-6, TC1-6.
- **기존 연결 파일**: `src/application/platform/use-cases/catalog/model-source-health.ts`, `src/presentation/components/evidence-drawer.tsx`, `src/infrastructure/config/server-container.ts`, `test/unit/presentation/components/evidence-drawer.test.tsx`.
- **신규 제안 파일**: `src/presentation/components/operational-evidence-panel.tsx`, `test/e2e/platform/operational-evidence.spec.ts`.
- **RED**: 자료 없음·접근 실패·미대응·불완전·오래됨의 동일 표시, 수집 실패에 따른 이전 head 삭제와 연결 완료의 허위 표시를 시험한다.
- **GREEN**: 등록·검수·발행·철회 UI와 근거 상세를 연결한다. 수집 성공률·구조 실패·미대응률·필드 가용성·발행 지연을 실행·출처별로 기록한다.
- **REFACTOR·완료 증거**: 새 자료의 명시적 검토로 연결하며 자동 채택하지 않는다. 고정 fixture의 전체 흐름과 승인된 범위의 공개 GET 증거를 분리한다.

## TC3 TCA 원장·계산·화면

### TC3-1 경계·비용 행·분류 계약

- [ ] **TC3-1 완료**
- **선행 작업**: TC1-2, TC1-4, TC2-1.
- **기존 연결 파일**: `src/domain/value-objects/cost-boundary.ts`, `src/domain/value-objects/cost-value.ts`, `src/domain/value-objects/money.ts`, `src/domain/value-objects/decimal.ts`.
- **신규 제안 파일**: `src/domain/tca/cost-boundary-revision.ts`, `src/domain/tca/cost-line.ts`, `test/unit/domain/tca/cost-line.test.ts`.
- **RED**: 포함·제외·적용 불가와 미확인의 혼동, 태그에 따른 비용 중복 합산, 기간·통화·경제적 사건 ID 누락을 시험한다.
- **GREEN**: 분류 버전1과 비용 행의 상태·근거·부호·원통화·수량·분모·서비스 기간·현금 시점·포함 관계를 정의한다. 기존 5개 요소는 명시적으로 투영한다.
- **REFACTOR·완료 증거**: 미확인 항목 수와 금액 완전성을 구분한다. 알려진 비용의 비중을 전체 비용 확보율로 표시하지 않는지 검증한다.

### TC3-2 기존 엔진·요금의 원장 투영

- [ ] **TC3-2 완료**
- **선행 작업**: TC3-1, TC2-5.
- **기존 연결 파일**: `src/domain/entities/deployment-option.ts`, `src/domain/services/tco.ts`, `src/domain/platform/catalog/price-revision.ts`, `src/application/scenario/prepare-scenario.ts`.
- **신규 제안 파일**: `src/application/tca/project-engine-costs.ts`, `src/domain/tca/charge-calculation.ts`, `test/unit/domain/tca/charge-calculation.test.ts`.
- **RED**: 기존 총액과 투영 행의 중복 합산, API에 포함된 GPU·전력의 별도 합산, 지원료 자기 참조, 구간 요금 오류와 환불 기반 자동 추천을 시험한다.
- **GREEN**: 기존 API·GPU·좌석 결과를 engine_projection 행으로 변환한다. 부가 단가·지원 대상·구간 요금·세금·환불을 행별로 계산한다.
- **REFACTOR·완료 증거**: 단위 변환과 과금 정책을 순수 함수로 분리한다. 새 원장을 채택하지 않은 입력의 금액·5개 요소·해시를 유지한다.

### TC3-3 현금과 기간 원가

- [ ] **TC3-3 완료**
- **선행 작업**: TC3-1, TC3-2.
- **기존 연결 파일**: `src/domain/services/tco.ts`, `src/domain/value-objects/decimal.ts`, `docs/design/tca-clustermax/02-tca-ledger.md`.
- **신규 제안 파일**: `src/domain/tca/recognition.ts`, `test/unit/domain/tca/recognition.test.ts`.
- **RED**: 일회성 금액의 중복 월 반영, 선납과 사용 차감의 현금 중복, 새 달력 기간의 일괄730시간 처리, 미확인 잔존가치의 0 변환을 시험한다.
- **GREEN**: 현금과 기간 원가를 독립 계산한다. 달력 일수 비례·명시적 월 균등 정책, 서비스 기간과 현금 시점을 정책 버전으로 구분한다.
- **REFACTOR·완료 증거**: 현금82백만 원·월 원가54.5백만 원·교육 미확인 부분합54백만 원, 경계 월·윤년·기간 밖 사건을 검증한다. 법정 회계 정책을 자동 결정하지 않는다.

### TC3-4 포함 관계·공유 배분·총액 보존

- [ ] **TC3-4 완료**
- **선행 작업**: TC3-1, TC3-3.
- **기존 연결 파일**: `src/domain/services/shared-infrastructure.ts`, `src/domain/policies/comparability.ts`, `src/domain/value-objects/decimal.ts`.
- **신규 제안 파일**: `src/domain/tca/allocation.ts`, `src/domain/tca/inclusion-graph.ts`, `test/unit/domain/tca/allocation.property.test.ts`.
- **RED**: 포함 관계 순환·없는 부모·부모와 자식 동시 합산, 신규0가중치의 균등 배분, 합계90%의 재정규화와 반올림 잔액 손실을 시험한다.
- **GREEN**: 배분 정책2와 포함·분해 관계를 구현한다. 잔여는 미배분으로 유지하고 최대 잔여값 순서와 동률 업무 ID로 결정적으로 배분한다.
- **REFACTOR·완료 증거**: 2백만 원의60%·30%를1.2·0.6·미배분0.2로 계산한다. 행 순서·0가중치·큰 금액의 보존 속성과 구형 정책 회귀를 확인한다.

### TC3-5 원장 개정·원자 저장·멱등

- [ ] **TC3-5 완료**
- **선행 작업**: TC3-4, TC1-5.
- **기존 연결 파일**: `src/application/platform/revision-writer.ts`, `src/infrastructure/db/schema/projects.ts`, `src/infrastructure/config/server-container.ts`, `test/support/db.ts`.
- **신규 제안 파일**: `src/application/platform/ports/tca-ledger-repository.ts`, `src/infrastructure/db/schema/tca.ts`, `src/infrastructure/db/repositories/tca-ledger-repository.ts`, `test/integration/db/tca-ledger.test.ts`.
- **RED**: 교차 조직·프로젝트 참조, 같은 원문 행 재입력, expectedRevision 충돌, 비용 행 실패 뒤 개정만 남는 경우와 과거 개정 수정을 시험한다.
- **GREEN**: 경계·원장·비용 행·배분·개정 해시를 저장한다. 시나리오 내부 업무 키는 고정 projectWorkload 매핑으로 연결한다.
- **REFACTOR·완료 증거**: 행·배분·개정·감사를 같은 트랜잭션으로 처리한다. 전체 복구, 같은 해시 재사용, 새 내용의 새 개정과 동시 쓰기409를 증명한다.

### TC3-6 TCA 평가와 ResultDocument3

- [ ] **TC3-6 완료**
- **선행 작업**: TC3-5, TC1-2.
- **기존 연결 파일**: `src/application/engine-version.ts`, `src/application/mappers/result-document.ts`, `src/application/scenario/normalize-scenario-input.ts`, `src/infrastructure/persistence/result-document-schema.ts`, `test/unit/application/platform/calculation/decision-result-version.test.ts`.
- **신규 제안 파일**: `src/application/tca/evaluate-tca.ts`, `test/unit/application/tca/evaluate-tca.test.ts`.
- **RED**: 구형 엔진으로의 fallback, 부분합의 완전 총액 표시, 같은7입력의 브라우저·서버 차이와 해시의 인식·배분·근거 누락을 시험한다.
- **GREEN**: 공통 순수 엔진, tca-1 manifest, 비용 경계·근거 해시와 Result3 계획 결과를 연결한다. 아직 지원하지 않는 Goodput·가치 의미는 명시적으로 거부한다.
- **REFACTOR·완료 증거**: 화면 정렬은 해시를 바꾸지 않고 채택한 계산 근거는 해시에 반영한다. 구형1·2결과 바이트, 신형 결정성과 저장 reader 관계를 검증한다.

### TC3-7 경계·원장 API와 입력 보존

- [ ] **TC3-7 완료**
- **선행 작업**: TC3-6, TC1-3, TC1-6.
- **기존 연결 파일**: `src/application/platform/revision-writer.ts`, `src/application/platform/use-cases/scenarios/save-revision.ts`, `src/infrastructure/config/server-container.ts`, `src/app/saved-scenario-services.ts`, `src/application/platform/use-cases/budgets/approve-budget-baseline.ts`, `src/application/platform/use-cases/budgets/budget-mappers.ts`.
- **신규 제안 파일**: `src/infrastructure/http/routes/tca-api.ts`, `test/integration/http/tca-api.test.ts`.
- **RED**: JSON 가져오기·편집·환율 변경·후보 적용·복제에서7필드 소실, 미지원 쓰기 우회, 오래된 개정·중복 제출·권한 회수 뒤 재전송을 시험한다.
- **GREEN**: 경계·원장·개정·평가 API를 연결한다. 승인 가능 실행 검사와 snapshotOfRun에 승인 비용 기준·경계·금액 경로를 추가한다. 엄격한 body 검증과256KiB 시나리오 한도를 유지한다.
- **REFACTOR·완료 증거**: 모든 저장 경로에서 같은 정규화·참조 resolver를 사용한다. 쓰기 응답의 개정 ID·해시를 후속 평가·읽기·승인 스냅숏과 대조한다.

### TC3-8 TCA 명세·가정·배분 UI

- [ ] **TC3-8 완료**
- **선행 작업**: TC3-7, TC1-6.
- **기존 연결 파일**: `src/app/mix/mix-page.tsx`, `src/presentation/state/scenario-store.tsx`, `src/presentation/components/evidence-drawer.tsx`, `src/presentation/components/scroll-region.tsx`, `test/e2e/report.spec.ts`.
- **신규 제안 파일**: `src/presentation/components/tca-ledger-screen.tsx`, `src/presentation/view-models/tca-ledger.ts`, `test/e2e/tca-ledger.spec.ts`.
- **RED**: 인력900/교육 빈 값의 부분 입력 차단, 미확인의0변환, 기준과 상세 금액 불일치, 초기화 오조작·완료 버튼 문구·근거 초점 실패를 시험한다.
- **GREEN**: TCA 보기에 원장·공유 배분·인식 전환·미확인·가정·원문 상세를 연결한다. 현재 편집 초안 초기화에1회 되돌리기와 상태별 버튼을 제공한다.
- **REFACTOR·완료 증거**: 시안 금액은 fixture로만 사용한다. 부분합5,400만 원·미확인1개→5,450만 원→현금8,200만 원과 취소·복원·계정 변경·지연 응답을 검증한다.

## TC4 공급 상품과 운영 근거 비교

### TC4-1 공급 상품 식별·개정

- [ ] **TC4-1 완료**
- **선행 작업**: TC2-6, TC3-5.
- **기존 연결 파일**: `src/domain/platform/catalog/price-revision.ts`, `src/infrastructure/db/schema/publication.ts`, `src/domain/services/hardware-comparison.ts`.
- **신규 제안 파일**: `src/domain/providers/provider-offering.ts`, `src/infrastructure/db/schema/provider-offerings.ts`, `test/unit/domain/providers/provider-offering.test.ts`.
- **RED**: 같은 GPU라도 공급업체·지역·SKU·계약 기간이 다른 상품이 한 후보로 합쳐지는 경우와, 브랜드 변경으로 과거 평가가 자동 이전되는 경우를 시험한다.
- **GREEN**: 공급업체 ID와 원문 이름, 판매 경로, SKU, 구성, 최소 임대 단위, 네트워크, 지원 범위, 효력일을 독립 개정으로 저장한다. 미확인 필드는 null과 사유를 유지한다.
- **REFACTOR·완료 증거**: 임시 식별자는 정확히 검증된 식별자로 승격하지 않는다. 프로젝트 범위와 공개 상품·조직 계약 상품의 격리를 검증한다.

### TC4-2 공급 상품의 TCA 비용 구성

- [ ] **TC4-2 완료**
- **선행 작업**: TC4-1, TC3-6.
- **기존 연결 파일**: `src/domain/services/hardware-comparison.ts`, `src/domain/services/gpu-sizing.ts`, `src/domain/platform/catalog/price-revision.ts`.
- **신규 제안 파일**: `src/application/providers/build-offering-ledger.ts`, `test/unit/application/providers/offering-ledger.test.ts`.
- **RED**: 지원 범위가 다른 단가의 단순 순위, 노드 가격의 GPU 단가 오인, 예비 용량·이전비·최소 약정의 누락을 실패 시험으로 작성한다.
- **GREEN**: 상품의 GPU·저장·전송·지원·설정·공수·예비 용량을 같은 업무·기간·통화의 TCA 행으로 변환한다. 공시 기반 추정과 실제 견적을 구분한다.
- **REFACTOR·완료 증거**: 동일 업무량의 필요 용량을 다시 산정한다. 고정 64GPU 예시를 모든 수요에 일반화하지 않고, 포함 서비스와 지원 비용의 중복이 없는지 확인한다.

### TC4-3 가격·기술·운영 적용 판단

- [ ] **TC4-3 완료**
- **선행 작업**: TC4-1, TC2-4, TC2-6.
- **기존 연결 파일**: `src/application/reference-data/benchmark-snapshot.ts`, `src/domain/services/hardware-comparison.ts`, `docs/design/tca-clustermax/03-provider-comparison.md`.
- **신규 제안 파일**: `src/domain/providers/evidence-applicability.ts`, `test/unit/domain/providers/evidence-applicability.test.ts`.
- **RED**: GPU 이름만 같아 공급 환경의 실측으로 처리되거나, 회사 평가가 지역별 SKU에 자동 적용되거나, 미입수 평가가 0등급으로 표시되는 반례다.
- **GREEN**: 가격·기술·운영의 3개 관계에 exact/compatible/approximate/unknown/not_applicable을 각각 저장한다. 필요한 식별 키, 차이, 검토자, 사유와 개정을 기록한다.
- **REFACTOR·완료 증거**: 문자열 유사도는 검토 후보를 만드는 데만 사용한다. 독립된 관계 상태와 제약 조건을 UI·DTO·해시에 보존한다.

### TC4-4 비교 가능성·순위·민감도

- [ ] **TC4-4 완료**
- **선행 작업**: TC4-2, TC4-3.
- **기존 연결 파일**: `src/domain/services/hardware-comparison.ts`, `src/domain/policies/comparability.ts`.
- **신규 제안 파일**: `src/domain/providers/compare-offerings.ts`, `test/unit/domain/providers/compare-offerings.test.ts`.
- **RED**: blocked/cost_incomplete/conditions_differ인 후보의 자동 최저 비용 추천과, 미확인 운영 지표의 Pareto 우위 사용을 실패시킨다.
- **GREEN**: 필수 조건, 비용 범위, 기술 적용, 운영 근거의 순서로 비교하고 사유를 반환한다. 비교 가능한 범위와 명시적인 보수·기준·낙관 가정을 제공한다.
- **REFACTOR·완료 증거**: 근거 없는 신뢰도나 등급별 가용률을 생성하지 않는다. A 99,440달러·B 124,972달러와 유효 처리 단가를 재현하되, 같은 수요의 용량 재산정과 구분한다.

### TC4-5 비교 UI와 명시적 채택

- [ ] **TC4-5 완료**
- **선행 작업**: TC4-4, TC1-6, TC3-8.
- **기존 연결 파일**: `src/app/hardware/hardware-page.tsx`, `src/presentation/components/hardware-comparison-screen.tsx`, `src/presentation/state/scenario-store.tsx`, `test/e2e/hardware-draft.spec.ts`, `test/e2e/hardware-apply.spec.ts`.
- **신규 제안 파일**: `src/presentation/components/provider-comparison-screen.tsx`, `test/e2e/provider-comparison.spec.ts`.
- **RED**: 후보 선택 표시만 바뀌고 원장은 바뀌지 않는 경우, 확인 없이 저장 실행이 변경되는 경우, 취소 뒤 원본이 사라지는 경우를 시험한다.
- **GREEN**: 하드웨어 메뉴에 공급 상품 보기를 추가한다. 조건 차이, 가격·기술·운영의 기준일, 미확인 공수와 적용 전후 비용을 표시하고 명시적 채택을 제공한다.
- **REFACTOR·완료 증거**: 채택한 입력·근거를 1회 적용하고 새 저장 실행으로 연결한다. 기존 실행·승인 금액과 취소 전 입력이 유지되는지 확인한다.

### TC4-6 공급 비교 API·변경 이력

- [ ] **TC4-6 완료**
- **선행 작업**: TC4-5, TC2-6.
- **기존 연결 파일**: `src/infrastructure/config/server-container.ts`, `src/application/platform/revision-writer.ts`, `src/application/platform/use-cases/sharing/public-links.ts`.
- **신규 제안 파일**: `src/infrastructure/http/routes/provider-comparison-api.ts`, `test/integration/http/provider-comparison-api.test.ts`.
- **RED**: 새 평가 발행이 기존 가격·실행을 변경하거나, 조직 계약 조건이 공개 조회되거나, generation 변경 뒤 조용히 재평가되는 반례다.
- **GREEN**: 공급 상품·운영 평가 GET과 프로젝트 비교 POST를 기존 API 구성에 연결한다. 고정 참조를 해석하고 새 평가가 오면 재검토 대상만 표시한다.
- **REFACTOR·완료 증거**: 조회·저장·채택이 같은 개정 ID를 사용하는지 확인한다. 비교 상태를 내보내기 DTO에 보존하고 TC7 보고서 통합으로 전달한다.

## TC5 Goodput·유효 결과·학습·에너지

### TC5-1 결과 정의와 측정 계획 계약

- [ ] **TC5-1 완료**
- **선행 작업**: TC1-4, TC1-3, TC3-5.
- **기존 연결 파일**: `src/domain/entities/workload.ts`, `src/application/platform/use-cases/projects/project-context.ts`, `src/infrastructure/config/server-container.ts`.
- **신규 제안 파일**: `src/domain/outcomes/outcome-definition.ts`, `src/infrastructure/db/schema/outcome-definitions.ts`, `test/integration/application/platform/outcome-definitions.test.ts`.
- **RED**: 다른 결과 단위의 합산, 템플릿 키만으로 내부 자료를 결합하는 경우, 정의 변경을 과거 측정에 소급 적용하는 경우와 승인 전 계획 저장 차단을 시험한다.
- **GREEN**: 안정된 업무 UUID, 결과 단위, 중복·완료·품질·SLO·기간·재시도·검토 정책을 개정으로 저장한다. 비민감 measurementPlan은 project.read/scenario.write 권한으로 처리한다.
- **REFACTOR·완료 증거**: 정의가 미완성인 계획은 보존하되 관측 단가 생성은 제한한다. editor가 민감 증빙을 읽거나 계획 필드로 우회 입력하지 못하게 한다.

### TC5-2 공개 기술 운영점과 SLO

- [ ] **TC5-2 완료**
- **선행 작업**: TC2-2, TC5-1.
- **기존 연결 파일**: `src/application/reference-data/benchmark-snapshot.ts`, `src/domain/services/hardware-comparison.ts`.
- **신규 제안 파일**: `src/domain/goodput/operating-point.ts`, `test/unit/domain/goodput/operating-point.test.ts`.
- **RED**: 평균·TPOT의 p99 ITL 대체, 두 p99 조건의 99% 동시 통과율 변환, 평균 곡선 보간을 통한 p99 통과 확정과 원시 지배점 제거를 시험한다.
- **GREEN**: 동일 원시 행의 모델·정밀도·입출력 길이·부하·p99 지표로 운영점을 선택한다. 기존 평균 응답 곡선은 구형 계산용으로 유지한다.
- **REFACTOR·완료 증거**: 누락, 측정 범위 밖, 근사와 적용 불가를 구분한다. 선택·제외 사유와 원시 ID를 결과 근거에 보존한다.

### TC5-3 추론 손실과 필요 용량

- [ ] **TC5-3 완료**
- **선행 작업**: TC5-2, TC3-6.
- **기존 연결 파일**: `src/domain/entities/deployment-option.ts`, `src/domain/services/gpu-sizing.ts`, `src/domain/services/shared-infrastructure.ts`.
- **신규 제안 파일**: `src/domain/goodput/throughput.ts`, `test/unit/domain/goodput/throughput.test.ts`.
- **RED**: 유효 월 처리량에 가동률을 다시 곱하거나, 관측 처리량에 장애 손실을 다시 차감하거나, GPU 활동률과 배정률을 혼합하는 경우를 실패시킨다.
- **GREEN**: throughputBasis, includedLossDimensions와 periodNormalization을 검사한다. 아직 포함하지 않은 허용 계수만 1회 적용하고, 필요 GPU를 최소 임대 단위로 올림한다.
- **REFACTOR·완료 증거**: 손실 차원·단위 검사를 공통화한다. 이미 지불한 예비·유휴 비용을 다시 더하지 않고 용량과 TCA를 같은 엔진으로 재계산한다.

### TC5-4 업무 교집합·고유 결과·코호트

- [ ] **TC5-4 완료**
- **선행 작업**: TC5-1, TC3-6.
- **기존 연결 파일**: `src/domain/services/unit-cost.ts`, `src/domain/value-objects/cost-value.ts`.
- **신규 제안 파일**: `src/domain/outcomes/accepted-outcome-cost.ts`, `test/unit/domain/outcomes/accepted-outcome-cost.test.ts`.
- **RED**: 0.9×0.95의 기본 결합, 다른 모집단 비율의 결합 범위 생성, 재시도 3회를 결과 3개로 집계하는 경우와 미완료·0·미확인 분모 혼동을 시험한다.
- **GREEN**: 요청별 공동 판정, 명시적 가정 또는 동일 모집단의 수학적 범위를 계산한다. 기간 운영과 완결 코호트, 재시도 비용과 고유 결과를 구분한다.
- **REFACTOR·완료 증거**: 10,000×0.8=8,000, 1천만 원÷8,000=1,250원과 결합 범위 0.85~0.9를 검증한다. 0·누락·미완결은 각각 다른 상태를 반환해야 한다.

### TC5-5 학습 진척·장애·예비 용량

- [ ] **TC5-5 완료**
- **선행 작업**: TC5-3.
- **기존 연결 파일**: `src/domain/value-objects/decimal.ts`, `src/domain/services/gpu-sizing.ts`, `docs/design/tca-clustermax/04-goodput-and-outcomes.md`.
- **신규 제안 파일**: `src/domain/goodput/training-progress.ts`, `test/unit/domain/goodput/training-progress.test.ts`.
- **RED**: 겹친 노드 경보의 손실 중복, 예비 GPU 청구 누락이나 전체 시간 재차감, 예비 부족에도 복구를 보장하는 계산을 시험한다.
- **GREEN**: 실제 사건은 영향 GPU 집합과 시간 구간의 합집합으로 계산한다. 가정 모델에는 발견·재생·초기화·대기 시간과 주요·청구 용량을 명시한다.
- **REFACTOR·완료 증거**: 32GPU 작업 2건의 307.2/51.2 GPU-hour 손실, 주요 64GPU·청구 72GPU를 재현한다. 동시 사건·예비 부족은 시간축 입력이 없으면 산출을 제한한다.

### TC5-6 전력과 에너지 경계

- [ ] **TC5-6 완료**
- **선행 작업**: TC2-2, TC2-5, TC3-6.
- **기존 연결 파일**: `src/domain/value-objects/decimal.ts`, `src/domain/services/tco.ts`.
- **신규 제안 파일**: `src/domain/goodput/energy-boundary.ts`, `test/unit/domain/goodput/energy-boundary.test.ts`.
- **RED**: 통합 prefill/decode 칩 중복, GPU 에너지를 전체 시설 에너지로 표시, 출력 J/token과 총 토큰 혼합, 시설 실측에 PUE 재적용을 시험한다.
- **GREEN**: 물리 칩 식별, GPU·IT·시설 경계, 유효성 상태와 정격·실측 구분을 보존한다. J÷3,600,000의 kWh 변환과 명시적 전기요금 정책을 적용한다.
- **REFACTOR·완료 증거**: 알 수 없는 CPU·시설 소비는 null로 유지한다. GPU 참고 에너지와 시설 원가를 별도로 반환하고 TCA의 포함 비용 중복을 검사한다.

### TC5-7 민감도·임계값·개선 채택

- [ ] **TC5-7 완료**
- **선행 작업**: TC5-3, TC5-4, TC5-5, TC5-6, TC4-2.
- **기존 연결 파일**: `src/application/scenario/prepare-scenario.ts`, `src/domain/services/gpu-sizing.ts`, `test/e2e/platform/experiments.spec.ts`.
- **신규 제안 파일**: `src/application/goodput/evaluate-operational-experiment.ts`, `test/unit/application/goodput/operational-experiment.test.ts`.
- **RED**: 통과율에 따라 검수비가 바뀌는데 고정 비용 공식을 사용하거나, 최소 임대 단위의 불연속을 단일 해로 표시하거나, 미리보기를 두 번 적용하는 반례다.
- **GREEN**: 고정 조건에는 C/(N×v), 비선형 비용에는 같은 비용 엔진의 구간 탐색을 사용한다. 학습·에너지·공수·운영 손실은 별도 정책 ID로 계산한다.
- **REFACTOR·완료 증거**: 해 없음, 복수 구간, 허용 범위 밖과 필요 통과율 1 초과를 표시한다. 확률분포가 없는 3개 가정 시나리오를 P10/P50/P90로 명명하지 않는다.

### TC5-8 Goodput API·화면·표시 정확성

- [ ] **TC5-8 완료**
- **선행 작업**: TC5-7, TC1-6.
- **기존 연결 파일**: `src/app/mix/mix-page.tsx`, `src/presentation/components/platform/platform-tabs.tsx`, `src/presentation/view-models/format.ts`, `test/e2e/experiments.spec.ts`, `test/unit/presentation/view-models/decimal-text.test.ts`.
- **신규 제안 파일**: `src/infrastructure/http/routes/goodput-api.ts`, `src/presentation/components/goodput-screen.tsx`, `test/e2e/goodput.spec.ts`.
- **RED**: 월 원가와 현금 분자의 혼동, 통과율 0·범위 초과, 작은 양수의 0 표시, 큰 금액 잘림과 지연 응답의 새 입력 덮어쓰기를 시험한다.
- **GREEN**: Goodput 탭에 기술·업무·학습·에너지 보기를 연결한다. 같은 업무·기간·월 원가·결과 정의·근거 ID와 산식을 표시한다.
- **REFACTOR·완료 증거**: 입력 수정·취소·초기화·채택과 가정·실측 상태를 확인한다. 1원 미만, 0.001건, 최대 금액, 320px·키보드 검증 및 서버·브라우저 결과 동일성을 기록한다.

## TC6 실적·측정·가치 평가

### TC6-1 종류별 측정 업로드와 미리보기

- [ ] **TC6-1 완료**
- **선행 작업**: TC5-1, TC2-3.
- **기존 연결 파일**: `src/application/platform/use-cases/projects/project-context.ts`, `src/infrastructure/config/server-container.ts`, `test/integration/application/platform/billing-confirmation.test.ts`.
- **신규 제안 파일**: `src/application/measurements/parse-measurement-import.ts`, `src/infrastructure/db/schema/measurements.ts`, `test/integration/application/platform/measurement-import.test.ts`.
- **RED**: 결과·공수·장애를 청구 행으로 저장하거나, 2MiB·5,000행·자료형·기간·단위·정의 제한을 위반하거나, CSV 수식이 실행되는 경우를 시험한다.
- **GREEN**: 종류별 양식과 엄격한 파서, 원문·오류 행·자연키 중복·업무 매핑 미리보기를 구현한다. 대형 요청 로그는 집계 입력 포트로 분리하고 계측·청구 표준의 원문 버전과 매핑 버전을 보존한다.
- **REFACTOR·완료 증거**: 개인 이름과 원문 프롬프트를 기본 필드로 요구하지 않는다. 검증한 행, 누락, 미배분과 입력 자료의 완전성을 각각 보존한다.

### TC6-2 청구와 TCA의 공통 범위 매핑

- [ ] **TC6-2 완료**
- **선행 작업**: TC3-7, TC6-1.
- **기존 연결 파일**: `src/domain/platform/billing/actual-record.ts`, `src/domain/platform/billing/budget-actuals.ts`, `src/application/platform/use-cases/billing/budget-actuals.ts`, `test/integration/application/platform/billing-actuals.test.ts`.
- **신규 제안 파일**: `src/domain/economics/actual-cost-scope.ts`, `test/unit/domain/economics/actual-cost-scope.test.ts`.
- **RED**: TCA 예산 100과 API 실적 20을 전체 80 절감으로 표시하거나, 보고·청구·추정을 합산하거나, 근거 없는 일할·환율을 적용하는 경우를 시험한다.
- **GREEN**: charge/tax/credit/refund를 보존하고 별도 비용 계정 매핑을 추가한다. 같은 기간·업무·인식·세금·통화·확정 범위만 비교한다.
- **REFACTOR·완료 증거**: API 예산 25와 완전한 API 실적 20의 차이는 해당 범위의 -5다. 전체 TCA 절감을 만들지 않고 기존 원문·매핑·head를 재사용한다.

### TC6-3 측정 확정·대체·코호트 완전성

- [ ] **TC6-3 완료**
- **선행 작업**: TC6-1, TC1-5.
- **기존 연결 파일**: `src/infrastructure/db/repositories/actuals-repository.ts`, `test/integration/application/platform/billing-confirmation.test.ts`, `test/integration/http/mutation-replay-permissions.test.ts`.
- **신규 제안 파일**: `src/application/platform/use-cases/measurements/confirm-measurement.ts`, `src/infrastructure/db/repositories/measurement-repository.ts`, `test/integration/db/measurement-confirmation.test.ts`.
- **RED**: 같은 해시의 중복 배치, 다른 내용의 무단 대체, 확정 배치 부분 덮어쓰기, generation 충돌과 권한 회수 뒤 재전송을 시험한다.
- **GREEN**: preview/validated/confirmed/rejected와 명시적 replace를 구현한다. 불변 행과 종류별 head를 원자 저장하고 superseded 이력을 보존한다.
- **REFACTOR·완료 증거**: 동시 확정은 하나만 성공해야 한다. 자료 정정 후에도 과거 평가 해시가 유지되고, 후속 취소·재작업·관측 기한 변경이 새 개정으로 남는지 확인한다.

### TC6-4 비용 차이와 잔차 설명

- [ ] **TC6-4 완료**
- **선행 작업**: TC6-2, TC3-6.
- **기존 연결 파일**: `src/application/platform/use-cases/billing/budget-actuals.ts`, `src/domain/services/tco.ts`.
- **신규 제안 파일**: `src/domain/economics/variance-decomposition.ts`, `test/unit/domain/economics/variance-decomposition.test.ts`.
- **RED**: 잔차를 운영 손실에 임의 배분하거나, 모델 전환의 중간 상태에 잘못된 단가를 적용하거나, 요인 합계가 실제 차이와 다른 경우를 시험한다.
- **GREEN**: 범위→수요→구성→가격→운영→환율→세금 순서를 고정하고 기준 재현 조정, 각 증분, 잔차를 저장한다.
- **REFACTOR·완료 증거**: 20−12+5.4+1.6=15를 재현한다. 중간 상태가 유효하지 않으면 가능한 참고 설명과 미설명 차이를 보존하고 인과 효과로 단정하지 않는다.

### TC6-5 가치 주장·개정·비민감 초안

- [ ] **TC6-5 완료**
- **선행 작업**: TC6-1, TC5-1, TC1-3.
- **기존 연결 파일**: `src/application/platform/use-cases/projects/project-context.ts`, `src/domain/platform/access/permissions.ts`, `src/infrastructure/config/server-container.ts`.
- **신규 제안 파일**: `src/domain/economics/value-claim.ts`, `src/infrastructure/db/schema/value-claims.ts`, `test/integration/application/platform/value-claim-draft.test.ts`.
- **RED**: 공개 임금×시간을 실현 현금으로 표시하거나, editor가 관측·재무 확인 상태를 쓰거나, 개정이 과거 증빙을 덮어쓰는 경우를 실패시킨다.
- **GREEN**: 목표·원래 단위·기준선·기간·집단·품질·환산·재무상 도착점·중복 그룹을 형식화한 개정으로 구현한다. 비민감 계획·추정과 민감 관측 필드를 분리한다.
- **REFACTOR·완료 증거**: 필수 입력 중 근거가 가장 약한 수준을 환산 결과에 반영한다. 목표 입력을 observed로 전환하지 않고 허용된 필드만 저장·응답한다.

### TC6-6 기준선·효과 중복·비용 차감 대응

- [ ] **TC6-6 완료**
- **선행 작업**: TC6-5, TC3-5.
- **기존 연결 파일**: `src/domain/value-objects/decimal.ts`, `src/domain/platform/billing/budget-actuals.ts`, `docs/design/tca-clustermax/05-actuals-and-value.md`.
- **신규 제안 파일**: `src/domain/economics/value-reconciliation.ts`, `test/unit/domain/economics/value-reconciliation.test.ts`.
- **RED**: 같은 효과 10+10을 20으로 합산하거나, 매출·기여이익·자본·잠재 시간을 합산하거나, 이미 차감한 검수비를 다시 차감하는 경우를 시험한다.
- **GREEN**: 전후·대조·귀속 방법의 가정과 누락을 보존한다. 중복 그룹과 같은 기간의 TCA 행 대응으로 B_net−C_total+C_already_netted를 계산한다.
- **REFACTOR·완료 증거**: 8−5+2=5, 대응 행 금액 초과 거부, 같은 효과의 합계 10 또는 검토 대기, 다른 원래 단위의 합산 금지를 검증한다.

### TC6-7 가치 검토와 재무 확인 상태

- [ ] **TC6-7 완료**
- **선행 작업**: TC6-5, TC6-6, TC2-3.
- **기존 연결 파일**: `src/domain/platform/access/required-permission.ts`, `src/application/platform/use-cases/budgets/approve-budget-baseline.ts`, `src/infrastructure/config/server-container.ts`.
- **신규 제안 파일**: `src/application/platform/use-cases/value/review-value-claim.ts`, `test/integration/http/value-review.test.ts`.
- **RED**: 예산 승인으로 finance_confirmed를 생성하거나, 증빙 없이 확인하거나, 2인 정책에서 자기 확인하거나, 가치 반려가 과거 예산을 취소하는 반례다.
- **GREEN**: 검토 API와 추가형 사건으로 관측·검증·재무 확인·반려·대체 상태를 관리한다. booked/approved_counterfactual/nonfinancial과 적용 정책 ID를 고정한다.
- **REFACTOR·완료 증거**: 조직 정책에 따라 자기 검토를 기록하거나 제한한다. 내용 개정과 상태 사건을 분리하고 과거 승인·경제성 평가를 보존한다.

### TC6-8 고정 경제성 평가·ROI·transaction

- [ ] **TC6-8 완료**
- **선행 작업**: TC6-3, TC6-4, TC6-7, TC5-4.
- **기존 연결 파일**: `src/infrastructure/db/repositories/actuals-repository.ts`, `src/application/platform/use-cases/billing/budget-actuals.ts`, `src/infrastructure/config/server-container.ts`, `src/infrastructure/db/backup.ts`.
- **신규 제안 파일**: `src/application/platform/ports/economic-evaluation-repository.ts`, `src/application/economics/evaluate-economics.ts`, `src/infrastructure/db/schema/economic-evaluations.ts`, `test/integration/application/platform/economic-evaluation.test.ts`.
- **RED**: 읽기 전용 트랜잭션에 결과 저장, 평가 중 최신 포인터의 자료 혼합, ROI 분모 0 이하, 편익 미입수의 0% 표시와 권한 교집합 누락을 시험한다.
- **GREEN**: 읽기·쓰기 스냅숏에서 고정 입력·정책·현재 권한·기대 generation을 확인하고 순수 계산, EconomicEvaluationResult1, 감사 기록을 원자 저장한다. 외부 I/O는 트랜잭션 전에 끝낸다.
- **REFACTOR·완료 증거**: 같은 입력의 동일 결과와 정정 전후 평가 공존을 검증한다. 미산정·가정·재무 확인을 구분하고 정의하지 않은 투자 분모에는 ROI 대신 순편익만 표시한다.

### TC6-9 실적·측정 계획·가치 UI

- [ ] **TC6-9 완료**
- **선행 작업**: TC6-8, TC1-6.
- **기존 연결 파일**: `src/app/projects/[projectId]/actuals/actuals-page-client.tsx`, `src/presentation/components/platform/platform-tabs.tsx`, `test/unit/presentation/platform/actuals-page-client.test.tsx`, `test/e2e/platform/budget-actuals.spec.ts`.
- **신규 제안 파일**: `src/presentation/components/platform/economic-evaluation-screen.tsx`, `test/e2e/platform/economic-evaluation.spec.ts`.
- **RED**: 사내 자료 미입수의 0원/0% 표시, editor의 측정 계획 조회 차단, 읽기 실패의 미입수 변환과 과거 평가 자동 변경을 시험한다.
- **GREEN**: 자료 준비·공통 범위 비용·차이·업무 결과·가치 보기를 연결한다. 양식·미리보기·확정·정정과 비민감 측정 계획을 실제 유스케이스에 연결한다.
- **REFACTOR·완료 증거**: 자료가 없어도 J1·J8의 계획 저장을 완료한다. J4~J6은 합성 fixture와 시험 권한으로 검증하며 증빙 전에 실현 가치를 생성하지 않는다.

## TC7 전체 통합·검증·운영 전환

### TC7-1 공통 문맥·실행·채택 통합

- [ ] **TC7-1 완료**
- **선행 작업**: TC4-6, TC5-8, TC6-9.
- **기존 연결 파일**: `src/presentation/state/scenario-store.tsx`, `src/app/summary-page.tsx`, `src/app/scenario-store-client.tsx`, `src/app/saved-scenario-services.ts`, `test/e2e/platform/save-flow.spec.ts`.
- **신규 제안 파일**: `test/e2e/tca-workflow.spec.ts`.
- **RED**: 같은 화면의 업무·기간·통화·실행이 섞이거나, 기준안 변경 뒤 오래된 응답이 표시되거나, 추가 개선안이 두 번 채택되는 경우를 시험한다.
- **GREEN**: 4개 영역을 동일 입력·고정 참조·결과 정의·runId로 연결한다. 현재 편집값, 미리보기, 저장 실행과 승인 상태를 명확히 구분한다.
- **REFACTOR·완료 증거**: J1~J8의 경로, 새로고침, 뒤로 이동, 계정 변경과 동시 편집을 검증한다. 기존 6개 메뉴와 시나리오 경로를 재사용한다.

### TC7-2 TCA 승인 전체 흐름과 비용·성과 분리 검증

- [ ] **TC7-2 완료**
- **선행 작업**: TC7-1.
- **기존 연결 파일**: `src/application/platform/use-cases/budgets/approve-budget-baseline.ts`, `src/application/platform/use-cases/budgets/budget-mappers.ts`, `src/domain/platform/budgets/baseline-snapshot.ts`, `test/e2e/platform/budget.spec.ts`.
- **신규 제안 파일**: `test/integration/application/platform/tca-budget-approval.test.ts`.
- **RED**: 부분합의 전체 TCA 승인, 현금·기간 승인 금액의 모호함, 저장 실행을 현재 편집값으로 대체, 성과 미입수에 따른 비용 승인 일괄 차단을 시험한다.
- **GREEN**: TC3-7에서 연결한 승인 비용 기준·경계·금액 경로·조건부 사유를 전체 흐름에서 확인한다. 필수 비용이 산정되면 예상 예산을 승인하고 성과 미확인은 별도 표시한다.
- **REFACTOR·완료 증거**: 축소 범위 승인은 별도 명칭과 개정으로 저장한다. 가치 확인과 비용 승인을 자동 연결하지 않고 구형 스냅숏에 새 의미를 소급 추가하지 않는다.

### TC7-3 보고·CSV·공유·원문·복원 일치

- [ ] **TC7-3 완료**
- **선행 작업**: TC7-2, TC6-8.
- **기존 연결 파일**: `src/application/platform/use-cases/calculations/export-stored-run.ts`, `src/application/platform/calculation/result-table.ts`, `src/application/platform/use-cases/sharing/public-links.ts`, `src/presentation/components/platform/stored-report.tsx`, `src/infrastructure/db/backup.ts`, `test/integration/db/data-integration-restore.test.ts`.
- **신규 제안 파일**: `test/integration/http/economic-export.test.ts`, `test/integration/db/tca-restore.test.ts`.
- **RED**: 결과2 전용 분기에서 결과3 필드가 누락·공개되거나, 내보낼 때 최신 자료로 재계산되거나, fingerprint 불일치가 무시되는 경우를 시험한다.
- **GREEN**: 고정 결과3과 경제성 결과1의 전용 변환을 연결한다. 최신 엔진 없이 저장 결과를 내보내고 fingerprint 충돌409와 현재 권한을 검사한다.
- **REFACTOR·완료 증거**: 화면·CSV·JSON·A4의 금액·단위·기간·범위·실행·근거 일치를 증명한다. 내부 파생값 공개0건과 백업 복원 후 해시·참조 보존을 검증한다.

### TC7-4 반응형·키보드·확대·인쇄

- [ ] **TC7-4 완료**
- **선행 작업**: TC7-1, TC7-3.
- **기존 연결 파일**: `src/presentation/styles/tokens.css`, `src/presentation/components/scroll-region.tsx`, `src/presentation/components/evidence-drawer.tsx`, `test/e2e/layout.spec.ts`, `test/e2e/report.spec.ts`, `test/e2e/platform/verification-captures.spec.ts`.
- **신규 제안 파일**: `test/e2e/tca-accessibility.spec.ts`.
- **RED**: 긴 한국어·공백 없는 이름·큰 금액·작은 양수·표 스크롤·Escape·초점·실제 200% 확대·A4 잘림을 렌더링 반례로 작성한다.
- **GREEN**: 기존 토큰과 공통 컴포넌트에 맞춰 시안을 통합한다. 텍스트 상태, 44px 버튼, 16px 입력과 초점 표시를 확인하고 자동 검사 후 캡처를 검토한다.
- **REFACTOR·완료 증거**: 5개 해상도×2개 테마, 320px 경계, 실제 200% 확대와 인쇄 증거를 보존한다. 보류된 실제 화면 낭독·사용자 인쇄는 별도 미실행으로 기록한다.

### TC7-5 성능·경쟁·외부 실패·관측

- [ ] **TC7-5 완료**
- **선행 작업**: TC7-1, TC2-7, TC6-8.
- **기존 연결 파일**: `scripts/check-client-bundle.mjs`, `scripts/check-static-routes.mjs`, `test/integration/http/mutation-replay-permissions.test.ts`, `src/infrastructure/config/container.ts`.
- **신규 제안 파일**: `test/integration/application/tca-performance.test.ts`, `docs/operations/tca-clustermax/performance.md`.
- **RED**: 1,000행·50업무·20후보의 지연, 동시 head 변경·권한 회수·외부429/timeout·압축/스키마 변경·추출 중단과 비밀 로그 노출을 시험한다.
- **GREEN**: 같은 기기와 30회 이상 표본으로 계산 p95 300ms 목표를 측정하고 중복 계산을 개선한다. 저장 평가 조회의 외부 I/O 0건과 서버·클라이언트 번들 분리를 확인한다.
- **REFACTOR·완료 증거**: 외부 수집 실패에서도 이전 발행 자료를 보존한다. 실패·복구·미대응·필드 가용성·발행 지연의 지표와 운영 알림 기준 제안을 기록한다.

### TC7-6 전체 회귀와 수용 기준 증거

- [ ] **TC7-6 완료**
- **선행 작업**: TC7-2, TC7-3, TC7-4, TC7-5.
- **기존 연결 파일**: `package.json`, `vitest.config.mts`, `docs/plans/tca-clustermax/acceptance-implementation.csv`, `test/e2e/platform/cross-organization.spec.ts`.
- **신규 제안 파일**: `docs/operations/tca-clustermax/acceptance.md`.
- **RED**: 시험 없는 수용 기준, 실패·미실행을 PASS로 표시한 항목, 시안 시험으로 제품 증거를 대체한 항목을 확인한다.
- **GREEN**: 공통 11개 품질 명령과 변경된 Python 시험을 실행한다. 76개 설계 기준과 14개 UI 기준의 실제 시험명·로그·캡처·결과를 같은 커밋에 기록한다.
- **REFACTOR·완료 증거**: 기존 계층별 커버리지, 구형 golden 동일성과 자동 사용자 여정 통과를 확인한다. 외부 준비 부족과 사용자 보류는 각각 별도 상태로 남긴다.

### TC7-7 운영 전환 문서와 복구 리허설

- [ ] **TC7-7 완료**
- **선행 작업**: TC7-6, TC1-5.
- **기존 연결 파일**: `docs/operations/platform-runbook.md`, `docs/operations/decision-workflow-release-review.md`, `src/infrastructure/db/backup.ts`, `scripts/db-restore-check.ts`.
- **신규 제안 파일**: `docs/operations/tca-clustermax/release-review.md`, `docs/HANDOFF_tca-clustermax.md`.
- **RED**: 신형 저장 후 구형 reader 복원, writer 차단 후 직접 POST 성공, 발행 철회로 과거 원문 삭제, 증분 SQL 적용 후 기존 자료 손실을 격리 환경에서 시험한다.
- **GREEN**: 새 DB·기존 DB의 migration, reader, writer 차단·허용·재차단과 복원을 리허설한다. 대상 커밋·SQL·설정·출처·키 이름·확인 URL·복구 순서를 문서화한다.
- **REFACTOR·완료 증거**: 로컬 구현 완료, 운영 적용 승인, 실데이터 확인을 구분한다. 승인 뒤에만 push·운영 DB·설정·수집 활성화를 수행하고 실제 증거와 인수인계를 갱신한다.

## 실행 기록 양식

```text
작업 ID / 담당 / 현재 커밋:
RED 시험 이름·실패 원인·로그:
GREEN 변경 파일·시험 결과:
REFACTOR 및 관련 회귀 결과:
수용 기준 ID / 증거 경로:
DB·버전·권한·이관 영향:
미실행 조건과 다음 작업:
```

시험 이름과 실제 결과가 없는 체크는 완료 증거가 아니다. 계획의 신규 경로는 구현 전에 중복 책임이 없는지 확인하고, 실제 생성 경로가 달라지면 이 문서와 추적표를 함께 수정한다.
