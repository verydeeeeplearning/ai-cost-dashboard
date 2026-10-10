# 55개 실행 작업의 상세 명세

상태는 **로컬 구현 진행 중**입니다. 개별 완료와 남은 통합 검증은 아래 상태와 실행 원장으로 구분합니다. 상위 [구현계획](../PLAN_enterprise-ai-economics-implementation.md)의 55개 ID·범위·검증 목적을 유지하고 변경 파일·준비 산출물·반례·연결 순서를 구체화합니다. 기존 사실의 파일·행 근거는 [통합 계약](01-integration-contracts.md), 화면의 필드·행동은 [화면 구현계획](03-screen-implementation.md)을 함께 읽습니다.

## 1 작업을 시작하고 닫는 기준

2026-10-07 사용자가 실제 고객 데이터 연결을 보류했습니다. 각 작업의 공개/합성 구현·검증과 고객 연결을 [현재 범위 변경](05-current-delivery-scope.md)에 따라 나눕니다. 고객 연결의 보류를 계산·저장·권한의 합성 검증까지 생략하는 근거로 사용하지 않습니다.

각 작업은 `planned → contract_ready → implemented → verified`로 추적합니다. `contract_ready`는 타입·엄격한 DTO·오류·참조·fixture와 소비자가 사용할 포트가 준비됐다는 뜻입니다. mock만 있는 상태를 기능 구현 완료로 표시하지 않습니다. `implemented`는 실제 어댑터와 유스케이스의 국소 시험을 통과한 상태이며, 전체 연결 기준의 완료와 구분합니다.

상위 표의 선행 작업은 필요한 **계약·입력 산출물**입니다. 그 작업의 모든 화면·운영 검증이 끝나야 착수한다는 뜻이 아닙니다. 아래 각 작업의 ‘착수에 필요한 산출물’을 확인합니다. 기존 TC52의 116개 선행 관계는 원본 검증 순서로 보존하며, E 묶음에 접어 넣어 새로운 전체 완료 의존 관계로 만들지 않습니다.

| 순환 대기를 막을 연결 | 먼저 제공할 산출물                     | 실제 연결 완료를 확인할 시점                    |
| --------------------- | -------------------------------------- | ----------------------------------------------- |
| E02-2 ↔ E02-5         | 개정·head·CAS·철회 저장 포트와 fixture | TC2-2/4/5 수집 뒤 TC2-6 발행 통합               |
| E03-7 ↔ E07-3         | 순수 비교·고정 평가의 응답/명령 계약   | TC4-4 계산 → TC4-5 UI 채택 → TC4-6 API 통합     |
| E07·E05·E08           | 각 화면의 실제 기능 연결               | TC7-1 → TC7-2 → TC7-3 → TC7-4 및 TC7-5 → TC7-6  |
| 주담당 ↔ 보조 검증    | 주담당의 국소 구현·시험                | 후속 증거가 모인 뒤 기준 전체를 verified로 판정 |

보조 작업 목록은 통합 검증 책임이며 자동 착수 선행이 아닙니다. 예를 들어 선택 기록 E05-4를 구현한 뒤 가치 확인 E06-3을 개발할 수 있지만, 둘의 분리를 확인하는 EE-FLOW-03 전체 기준은 후속 증거까지 있어야 완료입니다.

각 작업에서 RED는 새 동작 또는 반례의 실패를 기록합니다. 보존해야 하는 기존 동작은 처음부터 통과하는 회귀 기준선일 수 있으며, 억지로 코드를 깨뜨리지 않습니다. GREEN은 실제 유스케이스까지 연결하고, REFACTOR에서는 도메인·포트·DB·HTTP·표시의 중복을 제거한 뒤 같은 반례를 다시 검사합니다.

‘신규 제안 파일’은 현재 존재하거나 확정된 최종 파일 수가 아닙니다. 같은 책임은 합칠 수 있으나 ID·계약·반례를 삭제하지 않습니다. 현재 존재하는 연결 파일은 생성 시 파일 존재를 확인했습니다. 실제 변경 전에 파일별 AGENTS와 설치된 Next.js 안내를 확인합니다.

## 2 작업 명세

### E01-1 현재 HEAD·dirty 경로·구형 입력·결과·승인 금액 기준선 수집

- [x] **E01-1 검증 완료**
- **책임 역할:** 플랫폼·호환성. **현재 상태:** verified. 구형 입력·결과·승인 금액 기준선과 관련 회귀 121개를 확인했습니다. [검증 근거와 한계](../../operations/enterprise-ai-economics/baseline.md)를 함께 읽습니다.
- **연결 선행:** 없음. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 현재 HEAD·브랜치와 구형 입력/결과·baseline의 비밀 없는 fixture가 식별돼 있어야 합니다.
- **기존 연결 파일:** [scenario-input.ts](../../../src/application/dtos/scenario-input.ts), [scenario-schema.ts](../../../src/infrastructure/persistence/scenario-schema.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [unit-of-work.ts](../../../src/infrastructure/db/unit-of-work.ts), [platform-composition.ts](../../../src/infrastructure/http/routes/platform-composition.ts), [AGENTS.md](../../../AGENTS.md), [HANDOFF_decision-workflow.md](../../../docs/HANDOFF_decision-workflow.md), [package.json](../../../package.json), [0020_performance_model_mappings.sql](../../../drizzle/0020_performance_model_mappings.sql).
- **신규 제안 파일:** `test/support/enterprise/legacy-baselines.ts`, `docs/operations/enterprise-ai-economics/baseline.md`.
- **이어받는 TC 작업:** TC1-1
- **RED — 먼저 검증할 실패:** 구형 1·2 이관, 3~6 저장 입력, 결과 1·2, 승인 금액·해시를 비교하는 characterization 시험을 작성합니다. 기존 코드가 맞는 보존 시험을 일부러 실패시키지는 않습니다.
- **GREEN — 구현 순서:** 현재 HEAD 1a2d908를 조사 기준으로 기록하고 착수 시 다시 확인합니다 → 기존 미커밋 경로와 새 작업 범위를 분리합니다 → 입력 정규화·결과 reader·공유·백업·예산의 실제 연결점과 기준값을 저장합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 같은 fixture의 정규화 JSON·해시·엔진·결과·baseline 금액을 새 코드 전후 대조합니다. 운영 자료를 fixture로 복제하지 않습니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** T01, C02, EE-SYS-01, EE-VERIFY-03
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E01-2 ID·기간·통화·분모·자료 출처·개정·상태 타입 및 오류 계약

- [ ] **E01-2 검증 완료**
- **책임 역할:** 플랫폼·호환성. **현재 상태:** contract_ready. 공통 타입·엄격한 파서와 70개 국소 시험이 준비됐습니다. HTTP와 저장 경계의 통합 검증은 남아 있습니다.
- **연결 선행:** E01-1. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** ID·revision·기간·단위·자료 mode·상태·엄격한 DTO 계약이 문서와 타입으로 일치해야 합니다.
- **기존 연결 파일:** [scenario-input.ts](../../../src/application/dtos/scenario-input.ts), [scenario-schema.ts](../../../src/infrastructure/persistence/scenario-schema.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [unit-of-work.ts](../../../src/infrastructure/db/unit-of-work.ts), [platform-composition.ts](../../../src/infrastructure/http/routes/platform-composition.ts).
- **신규 제안 파일:** `src/domain/enterprise/context.ts`, `src/domain/enterprise/revision.ts`, `src/application/enterprise/dtos/context.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 다른 조직 ID, demo/customer 내부 참조 혼합, 종료<=시작, 통화 없는 금액, 잘못된 결과 단위, 추가 DTO 필드를 거부합니다.
- **GREEN — 구현 순서:** 조직 내부 문맥과 공개 참조를 구분합니다 → Decimal 문자열의 길이·범위를 파서에서 검사하고 기간은 시작 포함·종료 제외로 고정합니다 → CostValue의 unknown.knownPartial과 적용 불가를 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 필수/선택 필드, 서버가 결정하는 필드, 400/422 오류, 직렬화 왕복 표본을 고정합니다. 0과 미입수는 다른 fixture입니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** A05, T08, G03, UX04, EE-MODEL-01, EE-CALC-01, EE-DATA-06, EE-SYS-03, EE-VERIFY-08
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E01-3 기존 입력/결과 reader 보존, 새 형식 registry·hash·engine 구분

- [ ] **E01-3 검증 완료**
- **책임 역할:** 플랫폼·호환성. **현재 상태:** planned.
- **연결 선행:** E01-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 입력·엔진·결과 형식의 허용 조합과 읽기/쓰기 가능 상태를 테스트로 고정돼 있어야 합니다.
- **기존 연결 파일:** [scenario-input.ts](../../../src/application/dtos/scenario-input.ts), [scenario-schema.ts](../../../src/infrastructure/persistence/scenario-schema.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [unit-of-work.ts](../../../src/infrastructure/db/unit-of-work.ts), [platform-composition.ts](../../../src/infrastructure/http/routes/platform-composition.ts), [engine-version.ts](../../../src/application/engine-version.ts), [result-document.ts](../../../src/application/dtos/result-document.ts), [decision-scenario-contract.test.ts](../../../test/integration/infrastructure/decision-scenario-contract.test.ts), [decision-result-version.test.ts](../../../test/unit/application/platform/calculation/decision-result-version.test.ts), [revision-writer.ts](../../../src/application/platform/revision-writer.ts), [run-repository.ts](../../../src/infrastructure/db/repositories/run-repository.ts), [backup.ts](../../../src/infrastructure/db/backup.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [url-share-state-codec.ts](../../../src/infrastructure/persistence/url-share-state-codec.ts).
- **신규 제안 파일:** `src/application/enterprise/dtos/evaluation-document.ts`, `src/infrastructure/persistence/enterprise-evaluation-schema.ts`, `src/application/enterprise/capabilities.ts`.
- **이어받는 TC 작업:** TC1-2, TC1-5
- **RED — 먼저 검증할 실패:** 지원 목록에만 신형 버전을 넣어 구형 엔진으로 떨어지는 경우, format 불일치, 구형 목록에서 신형 하나 때문에 전체가 실패하는 경우를 시험합니다.
- **GREEN — 구현 순서:** 기존 정규화와 결과 reader를 유지합니다 → TC Input7/Result3/Economic1 및 별도 decision/portfolio v1의 dispatcher를 추가합니다 → 새 reader를 먼저 연결하고 기능별 writer gate를 직접 POST·fork·import·재시도에도 적용합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 구형 1·2 입력 이관, 3~6 의미 보존, 결과 1·2 재현, 신형 미지원 거부와 백업 왕복을 확인합니다. 형식 번호와 엔진 버전은 별도입니다.
- **주담당 수용 기준:** C01, C02, EE-SYS-01, EE-SYS-02
- **보조 검증 기준:** T01, T06, C03, UX12, EE-MODEL-02, EE-UX-02, EE-DATA-02, EE-SYS-09, EE-VERIFY-03
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-evaluation-format-engine-compatibility.test.ts`, `test/integration/application/platform/enterprise/proposed-legacy-schema-hash-budget-compatibility.test.ts`, `test/unit/application/tca/proposed-schema-engine-compatibility.test.ts`

### E01-4 역할·행동·자료별 출력 권한과 감사·멱등 정책 확장

- [ ] **E01-4 검증 완료**
- **책임 역할:** 플랫폼·호환성. **현재 상태:** planned.
- **연결 선행:** E01-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 행동별 역할·자료 권한·응답 허용 필드·감사 details 목록과 replay 권한 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [scenario-input.ts](../../../src/application/dtos/scenario-input.ts), [scenario-schema.ts](../../../src/infrastructure/persistence/scenario-schema.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [unit-of-work.ts](../../../src/infrastructure/db/unit-of-work.ts), [platform-composition.ts](../../../src/infrastructure/http/routes/platform-composition.ts), [permissions.ts](../../../src/domain/platform/access/permissions.ts), [required-permission.ts](../../../src/domain/platform/access/required-permission.ts), [project-context.ts](../../../src/application/platform/use-cases/projects/project-context.ts), [read-evidence.ts](../../../src/application/platform/use-cases/catalog/read-evidence.ts), [public-links.ts](../../../src/application/platform/use-cases/sharing/public-links.ts), [mutation-replay-permissions.test.ts](../../../test/integration/http/mutation-replay-permissions.test.ts).
- **신규 제안 파일:** `src/application/enterprise/access.ts`, `src/domain/enterprise/audit-actions.ts`.
- **이어받는 TC 작업:** TC1-3
- **RED — 먼저 검증할 실패:** 가격 contract.read만으로 실계약 조회, 권한 회수 뒤 같은 멱등 키 재전송, 공개 수익-비공개 비용 차액 노출, 플랫폼 운영자의 조직 자료 자동 접근을 거부합니다.
- **GREEN — 구현 순서:** 기존 Permission·ROLE_PERMISSIONS·PlatformAction·오류/감사 사전을 함께 확장합니다 → commercial_contract 권한을 기존 가격 계약과 분리합니다 → 조회·평가·내보내기는 사용한 내부 입력의 권한 교집합과 현재 membership을 검사합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** viewer/editor/budget_approver/admin 및 타 조직·플랫폼 역할 표를 HTTP·유스케이스 양쪽에서 검증합니다. 임의 details JSON과 클라이언트 숨김만으로 통과하지 않습니다.
- **주담당 수용 기준:** C07, EE-DATA-09, EE-DATA-10, EE-SYS-04, EE-SYS-11
- **보조 검증 기준:** V13, C04, UX10, UX13, EE-MODEL-04, EE-MODEL-11, EE-MODEL-12, EE-UX-05, EE-UX-06, EE-DATA-12, EE-SYS-03, EE-SYS-05, EE-SYS-07, EE-SYS-13
- **제안 시험 경로:** `test/integration/http/enterprise/proposed-cross-organization-data-paths.test.ts`, `test/integration/http/enterprise/proposed-derived-data-access-revocation.test.ts`, `test/integration/http/enterprise/proposed-enterprise-export-sharing-isolation.test.ts`, `test/integration/http/enterprise/proposed-evaluation-cache-download-revocation.test.ts`, `test/integration/http/proposed-tca-data-isolation.test.ts`

### E01-5 전사 read/write snapshot 포트와 어댑터 경계

- [ ] **E01-5 검증 완료**
- **책임 역할:** 플랫폼·호환성. **현재 상태:** planned.
- **연결 선행:** E01-3, E01-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 전사 typed 저장 포트·read snapshot·read/write snapshot·lock 순서·멱등 경계의 계약 시험이 준비돼 있어야 합니다.
- **기존 연결 파일:** [scenario-input.ts](../../../src/application/dtos/scenario-input.ts), [scenario-schema.ts](../../../src/infrastructure/persistence/scenario-schema.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [unit-of-work.ts](../../../src/infrastructure/db/unit-of-work.ts), [platform-composition.ts](../../../src/infrastructure/http/routes/platform-composition.ts).
- **신규 제안 파일:** `src/application/enterprise/ports/enterprise-unit-of-work.ts`, `src/infrastructure/db/enterprise-unit-of-work.ts`, `src/infrastructure/http/routes/enterprise-composition.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** read-only Actuals snapshot에서 평가 저장, head 해석 중 동시 변경, 감사 실패 후 결과만 남음, prepare의 외부 처리가 재전송마다 중복되는 경우를 시험합니다.
- **GREEN — 구현 순서:** 읽기와 쓰기 snapshot을 별도 포트로 구현합니다 → 같은 transaction에 개정/결과·감사·멱등 완료를 묶고 정해진 조직/자원 ID 순서로 잠급니다 → prepare에는 외부 부수효과를 숨기지 않고 파일 수입은 독립 작업 ID로 보호합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 동시 연결 2개를 이용한 rollback·CAS·중복 요청과 권한 재검사를 기록합니다. 일반 DrizzleUnitOfWork.run이 격리를 보장한다고 가정하지 않습니다.
- **주담당 수용 기준:** T10, C06, C08, EE-MODEL-11, EE-SYS-05, EE-SYS-06, EE-SYS-13
- **보조 검증 기준:** P06, U06, EE-MODEL-05, EE-UX-10, EE-UX-12, EE-DATA-04, EE-DATA-12, EE-SYS-10, EE-VERIFY-05
- **제안 시험 경로:** `test/integration/db/enterprise/proposed-enterprise-evaluation-snapshot.test.ts`, `test/integration/db/proposed-tca-ledger.test.ts`, `test/integration/http/enterprise/proposed-enterprise-fixed-revision-reads.test.ts`, `test/integration/http/enterprise/proposed-enterprise-mutation-replay.test.ts`, `test/integration/http/proposed-economic-export.test.ts`, `test/integration/http/proposed-tca-api.test.ts`

### E01-6 추가 테이블·인덱스·개정 head 규칙의 로컬 이행 초안

- [ ] **E01-6 검증 완료**
- **책임 역할:** 플랫폼·호환성. **현재 상태:** planned.
- **연결 선행:** E01-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 추가 스키마·복합 FK·revision head·generation·불변 제약과 migration 분할 원칙이 확정돼 있어야 합니다.
- **기존 연결 파일:** [scenario-input.ts](../../../src/application/dtos/scenario-input.ts), [scenario-schema.ts](../../../src/infrastructure/persistence/scenario-schema.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [unit-of-work.ts](../../../src/infrastructure/db/unit-of-work.ts), [platform-composition.ts](../../../src/infrastructure/http/routes/platform-composition.ts), [workload.ts](../../../src/domain/entities/workload.ts), [default-scenario.ts](../../../src/application/scenario/default-scenario.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts), [ingestion.ts](../../../src/infrastructure/db/schema/ingestion.ts), [publication.ts](../../../src/infrastructure/db/schema/publication.ts).
- **신규 제안 파일:** `src/infrastructure/db/schema/enterprise-context.ts`, `src/infrastructure/db/repositories/enterprise-revisions.ts`.
- **이어받는 TC 작업:** TC1-4
- **RED — 먼저 검증할 실패:** 타 조직 부모 연결, 중복 revisionNo, 확정 개정 UPDATE, 오래된 head 교체, 기존 report kind에 전사 결과 삽입을 거부합니다.
- **GREEN — 구현 순서:** project_workloads와 서비스 연결을 위한 기반을 TC 책임과 맞춥니다 → 기존 행을 덮어쓰지 않는 추가 테이블과 조직/기간별 인덱스를 생성합니다 → 기존 데이터가 있는 DB와 새 DB에서 migration·journal·파일 해시 검사를 수행합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 마지막 로컬 SQL은 조사 시 0020이며 번호는 생성 직전 확인합니다. 기존 입력 JSON에 새 서비스 ID를 주입하지 않는 결과를 남깁니다.
- **주담당 수용 기준:** C04, EE-SYS-03
- **보조 검증 기준:** T07, EE-MODEL-04, EE-DATA-09, EE-SYS-09
- **제안 시험 경로:** `test/integration/db/enterprise/proposed-enterprise-typed-foreign-keys.test.ts`, `test/integration/http/proposed-tca-data-isolation.test.ts`

### E02-1 출처·사용 권리·확인일·적용 범위·신뢰 구분 registry

- [ ] **E02-1 검증 완료**
- **책임 역할:** 자료·근거. **현재 상태:** planned.
- **연결 선행:** E01-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 출처·사용 권리·적용 범위·확인일·신뢰 구분과 공개/조직 근거 포트가 준비돼 있어야 합니다.
- **기존 연결 파일:** [source-evidence.ts](../../../src/domain/platform/catalog/source-evidence.ts), [db-evidence-store.ts](../../../src/infrastructure/db/repositories/db-evidence-store.ts), [ingestion.ts](../../../src/application/platform/ports/ingestion.ts), [scraping.py](../../../api/internal/scraping.py), [model-source-health.ts](../../../src/application/platform/use-cases/catalog/model-source-health.ts), [evidence-store.test.ts](../../../test/integration/db/evidence-store.test.ts).
- **신규 제안 파일:** `src/domain/enterprise/source-rights.ts`, `src/application/enterprise/ports/evidence.ts`.
- **이어받는 TC 작업:** TC2-1
- **RED — 먼저 검증할 실패:** 무료 열람만 가능한 자료의 재배포, 캡처하지 않은 원문의 해시 생성, 공개 벤치마크를 고객 품질 통과율로 채택하는 경우를 거부합니다.
- **GREEN — 구현 순서:** 기존 source/evidence 모델 위에 권리 개정·대상 적용 판단을 연결합니다 → 원문 위치 또는 link_only와 실제 원문 바이트 해시를 구분합니다 → source·capture·normalization·applicability·evaluation 계보를 정의합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 권리 미확인 자료의 신규 발행 제한과 허용된 수동 참조를 구분합니다. 공개 권리가 조직 메모 공개 권한으로 번지지 않습니다.
- **주담당 수용 기준:** A02, A04, A09, P07
- **보조 검증 기준:** A01, A07, P05, V06, C09, EE-CALC-04, EE-DATA-01, EE-DATA-03, EE-DATA-04
- **제안 시험 경로:** `test/unit/domain/evidence/proposed-clustermax-assessment.test.ts`, `test/unit/domain/evidence/proposed-evidence-revision.test.ts`

### E02-2 원본·개정·정정·철회·현재 head·고정 참조

- [ ] **E02-2 검증 완료**
- **책임 역할:** 자료·근거. **현재 상태:** planned.
- **연결 선행:** E01-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 원문·개정·head·CAS·철회 포트와 fixture 검증까지 준비돼 있어야 합니다. 실제 수집 결과의 발행 연결은 나중에 검증합니다.
- **기존 연결 파일:** [source-evidence.ts](../../../src/domain/platform/catalog/source-evidence.ts), [db-evidence-store.ts](../../../src/infrastructure/db/repositories/db-evidence-store.ts), [ingestion.ts](../../../src/application/platform/ports/ingestion.ts), [scraping.py](../../../api/internal/scraping.py), [review-model-performance.ts](../../../src/application/platform/use-cases/model-performance/review-model-performance.ts), [model-performance-publication-store.ts](../../../src/infrastructure/db/repositories/model-performance-publication-store.ts), [model-performance-review.test.ts](../../../test/integration/application/platform/model-performance-review.test.ts).
- **신규 제안 파일:** `src/application/enterprise/use-cases/revise-evidence.ts`, `src/application/enterprise/use-cases/read-evidence-state.ts`.
- **이어받는 TC 작업:** TC2-6
- **RED — 먼저 검증할 실패:** 철회 후 저장된 500만 원이 바뀌는 경우, 같은 근거의 정정이 기존 report를 재작성하는 경우, 새 평가가 철회 상태를 무시하는 경우를 시험합니다.
- **GREEN — 구현 순서:** 발행 개정은 append-only로 두고 상태 사건을 분리합니다 → 저장 당시 값과 현재 접근·철회 상태 projection을 함께 반환합니다 → 수집기 연결 후 TC2-2/4/5 다음에 TC2-6 발행 통합을 검증합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 계약 준비와 발행 통합 완료를 구분해 E02-5와 순환 대기하지 않습니다. 과거 값 불변과 현재 사용 제한을 각각 증명합니다.
- **주담당 수용 기준:** A10, C05, EE-MODEL-12, EE-DATA-04, EE-DATA-12
- **보조 검증 기준:** A04, A06, A09, P06, EE-FLOW-04, EE-MODEL-05, EE-MODEL-13, EE-CALC-20, EE-UX-12, EE-DATA-03, EE-SYS-12, EE-VERIFY-05
- **제안 시험 경로:** `test/e2e/platform/proposed-operational-evidence.spec.ts`, `test/integration/application/platform/enterprise/proposed-data-review-confirmation-replacement.test.ts`, `test/integration/application/platform/enterprise/proposed-evidence-change-impact.test.ts`, `test/integration/application/platform/enterprise/proposed-evidence-retention-and-correction.test.ts`, `test/integration/application/platform/proposed-economic-evaluation.test.ts`

### E02-3 공개 참조와 조직 내부 자료의 분리·필드별 lineage

- [ ] **E02-3 검증 완료**
- **책임 역할:** 자료·근거. **현재 상태:** planned.
- **연결 선행:** E01-4, E02-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 모든 내부 참조의 organization/dataMode와 공개 참조의 권리·정확 개정 전파 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [source-evidence.ts](../../../src/domain/platform/catalog/source-evidence.ts), [db-evidence-store.ts](../../../src/infrastructure/db/repositories/db-evidence-store.ts), [ingestion.ts](../../../src/application/platform/ports/ingestion.ts), [scraping.py](../../../api/internal/scraping.py).
- **신규 제안 파일:** `src/domain/enterprise/lineage.ts`, `src/application/enterprise/resolve-input-manifest.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 같은 이름의 다른 업무 자동 join, demo 내부 revision의 customer 계산 참조, 계보 중간에 syntheticDependency 제거, 캐시를 통한 타 조직 자료 노출을 시험합니다.
- **GREEN — 구현 순서:** 내부 참조마다 소유·mode·형식·hash를 확인합니다 → derivedFrom은 감사 관계로만 사용합니다 → 공개 값은 공유하되 고객 가격·메모·판단은 조직 문맥에 묶습니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 계보 traversal의 각 노드에 필요한 권한과 합성 의존이 최종 응답·보고에 전달되는 fixture를 남깁니다.
- **주담당 수용 기준:** EE-MODEL-04, EE-DATA-01, EE-DATA-03
- **보조 검증 기준:** A03, P02, EE-FLOW-10, EE-MODEL-08, EE-DATA-02, EE-DATA-09, EE-DATA-11, EE-SYS-07
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-evidence-lineage-and-timestamps.test.ts`, `test/integration/application/platform/enterprise/proposed-provenance-and-synthetic-dependency.test.ts`, `test/integration/db/enterprise/proposed-organization-and-data-mode-isolation.test.ts`

### E02-4 합성 fixture, 고객 자료 입력서, 예시에서 빈 고객 검토 생성

- [ ] **E02-4 검증 완료**
- **책임 역할:** 자료·근거. **현재 상태:** planned.
- **연결 선행:** E02-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 합성 fixture ID·입력서·원천 사건 대응 및 복제 허용 필드 목록이 준비돼 있어야 합니다.
- **기존 연결 파일:** [source-evidence.ts](../../../src/domain/platform/catalog/source-evidence.ts), [db-evidence-store.ts](../../../src/infrastructure/db/repositories/db-evidence-store.ts), [ingestion.ts](../../../src/application/platform/ports/ingestion.ts), [scraping.py](../../../api/internal/scraping.py).
- **신규 제안 파일:** `test/support/enterprise/fixtures.ts`, `src/application/enterprise/use-cases/create-customer-review.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 합성 비용·공수·실적을 label만 바꿔 복사, 같은 ID 재사용, 초기 실증과 월간 운영 예시를 같은 실행으로 join하는 경우를 거부합니다.
- **GREEN — 구현 순서:** PF-Q4/B-CASH/OPS-MONTH/P-PRODUCT fixture를 서로 다른 scope로 만듭니다 → 고객 공간에는 구조와 허용 공개 참조만 새 ID로 생성합니다 → 필요한 고객 자료는 미입수와 담당 역할로 남깁니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** K08 전후 원래 demo 불변·새 공간의 내부 금액/관측 없음·출력 합성 표시를 확인합니다. 배포 시 자동 고객 seed를 만들지 않습니다.
- **주담당 수용 기준:** EE-FLOW-10, EE-DATA-11
- **보조 검증 기준:** G11, C10, UX11, EE-CALC-05, EE-CALC-06, EE-UX-09, EE-DATA-07, EE-VERIFY-06, EE-VERIFY-08
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-demo-customer-transition.test.ts`

### E02-5 필요한 공개 가격·성능·환율을 기존 수집·발행 경로에 연결

- [ ] **E02-5 검증 완료**
- **책임 역할:** 자료·근거. **현재 상태:** planned.
- **연결 선행:** E02-1, E02-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** E02-1 권리 계약과 E02-2 개정 저장 포트가 준비돼 있어야 합니다. 실제 발행 완료는 착수 조건은 아닙니다.
- **기존 연결 파일:** [source-evidence.ts](../../../src/domain/platform/catalog/source-evidence.ts), [db-evidence-store.ts](../../../src/infrastructure/db/repositories/db-evidence-store.ts), [ingestion.ts](../../../src/application/platform/ports/ingestion.ts), [scraping.py](../../../api/internal/scraping.py), [inferencex-source-connector.ts](../../../src/infrastructure/ingestion/inferencex/inferencex-source-connector.ts), [source-connector.ts](../../../src/application/platform/ports/source-connector.ts), [benchmark-snapshot.ts](../../../src/application/reference-data/benchmark-snapshot.ts), [execute-source-run.ts](../../../src/application/platform/use-cases/ingestion/execute-source-run.ts), [read-evidence.ts](../../../src/application/platform/use-cases/catalog/read-evidence.ts), [ingestion.ts](../../../src/infrastructure/db/schema/ingestion.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [private-blob-setup.md](../../../docs/operations/private-blob-setup.md), [03-provider-comparison.md](../../../docs/design/tca-clustermax/03-provider-comparison.md), [registered-source-connectors.ts](../../../src/infrastructure/ingestion/registered-source-connectors.ts), [price-revision.ts](../../../src/domain/platform/catalog/price-revision.ts), [scrapling-ingestion.md](../../../docs/operations/scrapling-ingestion.md).
- **신규 제안 파일:** `src/application/enterprise/ports/document-extraction.ts`, `src/infrastructure/enterprise/document-extraction.ts`, `src/application/enterprise/use-cases/review-public-reference.ts`.
- **이어받는 TC 작업:** TC2-2, TC2-3, TC2-4, TC2-5
- **RED — 먼저 검증할 실패:** 부분 페이지 응답을 전체라고 표시, DOCX/PDF 열 순서 오인, ClusterMAX 평가를 공급 가용성으로 채택, 단가의 지역·시간·통화를 소실하는 경우를 시험합니다.
- **GREEN — 구현 순서:** TC2-2 원시 관측, TC2-3 문서 추출, TC2-4 수동 평가, TC2-5 부가 단가를 각각 구현합니다 → HTML은 Scrapling, JSON/API는 기존 어댑터를 사용합니다 → 자동 발행 전에 단위·모델 대응·권리·유효 범위를 검토합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 조회 응답·원문 hash·parser 버전·누락과 제외 근거를 남깁니다. 57개 출처 전체 연결을 최초 통합의 선행으로 두지 않습니다.
- **주담당 수용 기준:** A06, A07, A08, P08, EE-DATA-05
- **보조 검증 기준:** A09, P01, P07, G04, G13, G14
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-partial-import-coverage.test.ts`, `test/integration/ingestion/proposed-inferencex-observation.test.ts`

### E02-6 필요 자료 목록, 자료 담당 역할, 출처 상세·권한 응답

- [ ] **E02-6 검증 완료**
- **책임 역할:** 자료·근거. **현재 상태:** planned.
- **연결 선행:** E02-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 지표별 필요한 자료·책임 역할·현재 접근·미확인 이유를 반환하는 응답이 준비돼 있어야 합니다.
- **기존 연결 파일:** [source-evidence.ts](../../../src/domain/platform/catalog/source-evidence.ts), [db-evidence-store.ts](../../../src/infrastructure/db/repositories/db-evidence-store.ts), [ingestion.ts](../../../src/application/platform/ports/ingestion.ts), [scraping.py](../../../api/internal/scraping.py), [model-source-health.ts](../../../src/application/platform/use-cases/catalog/model-source-health.ts), [evidence-drawer.tsx](../../../src/presentation/components/evidence-drawer.tsx), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [evidence-drawer.test.tsx](../../../test/unit/presentation/components/evidence-drawer.test.tsx).
- **신규 제안 파일:** `src/application/enterprise/use-cases/list-required-evidence.ts`, `src/presentation/enterprise/evidence-drawer.tsx`.
- **이어받는 TC 작업:** TC2-7
- **RED — 먼저 검증할 실패:** 권한 없음과 미입수를 같은 상태로 표시, 갱신 실패 때 편집 입력 삭제, 자료 목록의 차액/순위로 제한 금액을 역산하는 경우를 시험합니다.
- **GREEN — 구현 순서:** 필요 자료 목록을 계산 completeness에서 생성합니다 → 담당 역할·출처·확인일·권리·적용 범위로 상세를 엽니다 → 실패한 출처와 사용 가능한 고정 참조를 함께 표시합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 자료 관리 UI와 신선도·수집 상태는 별도 축입니다. drawer 닫기·뒤로 가기와 재시도 후 선택·초점을 보존합니다.
- **주담당 수용 기준:** A01, EE-DATA-08, EE-SYS-12
- **보조 검증 기준:** A10, P03, C10, UX07, UX14, EE-UX-12, EE-DATA-05
- **제안 시험 경로:** `test/e2e/platform/proposed-operational-evidence.spec.ts`, `test/integration/application/platform/enterprise/proposed-decision-evidence-coverage.test.ts`, `test/integration/application/platform/enterprise/proposed-source-outage-isolation.test.ts`

### E03-1 BusinessService, 결과 정의·품질 기준, 프로젝트 업무 연결

- [ ] **E03-1 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E01-2, E02-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 업무·결과 정의 참조·project_workload 대응과 분할/미배분 규칙이 준비돼 있어야 합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts).
- **신규 제안 파일:** `src/domain/enterprise/business-service.ts`, `src/application/enterprise/use-cases/revise-business-service.ts`, `src/application/enterprise/use-cases/bind-project-workload.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 템플릿 문자열 같은 프로젝트 자동 연결, 하나의 원량 전체를 두 서비스에 매핑, 분모 정의가 다른 결과 합산을 거부합니다.
- **GREEN — 구현 순서:** 지속 업무 UUID와 개정·ownerRole·요구 조건을 저장합니다 → 기존 시나리오를 변경하지 않는 매핑 개정을 추가합니다 → 분할 비중·수량·미배분과 기간을 검증합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 업무 이름 변경·프로젝트 종료·매핑 개정 후에도 기존 JSON·hash·baseline이 동일함을 확인합니다.
- **주담당 수용 기준:** EE-FLOW-01, EE-MODEL-01, EE-MODEL-02, EE-MODEL-03, EE-DATA-02
- **보조 검증 기준:** EE-CALC-07
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-service-binding-import.test.ts`, `test/integration/application/platform/enterprise/proposed-service-decision-history.test.ts`, `test/integration/db/enterprise/proposed-legacy-binding-immutability.test.ts`, `test/integration/db/enterprise/proposed-service-workload-bindings.test.ts`, `test/unit/domain/enterprise/proposed-service-demand-allocation.test.ts`

### E03-2 DecisionCase·Alternative·기존 방식·보류·대안 범위 개정

- [ ] **E03-2 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E03-1, E01-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 안건·대안·유형별 대상 참조·비교 범위·보류의 DTO/저장 포트가 준비돼 있어야 합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts).
- **신규 제안 파일:** `src/domain/enterprise/decision-case.ts`, `src/domain/enterprise/alternative.ts`, `src/application/enterprise/use-cases/revise-decision-case.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 보류를 기존 전체 비용 0으로 표시, 혼합 대안의 원천 중복, 타 조직 resource/contract 참조, 구형 계산 결과에 mutable 최신값 덧씌우기를 거부합니다.
- **GREEN — 구현 순서:** 현상 유지·사람 작업·공급 전환·축소·종료를 변경 방식으로 구분합니다 → 각 component가 참조하는 고정 실행·원천 비용·기간을 저장합니다 → 가정·미확인과 비교 기준 참조를 분리합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** B+S 800만 원·120시간과 보류 신규 실증 지출 0/기존 업무 비용 미확인의 비교를 재현합니다.
- **주담당 수용 기준:** P01, P05, EE-FLOW-02
- **보조 검증 기준:** P08, UX09, EE-FLOW-01, EE-FLOW-05
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-decision-baseline.test.ts`, `test/unit/application/providers/proposed-offering-ledger.test.ts`, `test/unit/domain/providers/proposed-provider-offering.test.ts`

### E03-3 기존 TC 계산을 현금·기간 원가·공수·수요로 확장

- [ ] **E03-3 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E02-2, E03-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 원장 행·비용 경계·원천 사건·현금/기간 원가·포함 관계·배부·평가 DTO가 준비돼 있어야 합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts), [cost-boundary.ts](../../../src/domain/value-objects/cost-boundary.ts), [money.ts](../../../src/domain/value-objects/money.ts), [deployment-option.ts](../../../src/domain/entities/deployment-option.ts), [tco.ts](../../../src/domain/services/tco.ts), [price-revision.ts](../../../src/domain/platform/catalog/price-revision.ts), [02-tca-ledger.md](../../../docs/design/tca-clustermax/02-tca-ledger.md), [shared-infrastructure.ts](../../../src/domain/services/shared-infrastructure.ts), [comparability.ts](../../../src/domain/policies/comparability.ts), [revision-writer.ts](../../../src/application/platform/revision-writer.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [db.ts](../../../test/support/db.ts), [engine-version.ts](../../../src/application/engine-version.ts), [result-document.ts](../../../src/application/mappers/result-document.ts), [normalize-scenario-input.ts](../../../src/application/scenario/normalize-scenario-input.ts), [result-document-schema.ts](../../../src/infrastructure/persistence/result-document-schema.ts), [decision-result-version.test.ts](../../../test/unit/application/platform/calculation/decision-result-version.test.ts), [save-revision.ts](../../../src/application/platform/use-cases/scenarios/save-revision.ts), [saved-scenario-services.ts](../../../src/app/saved-scenario-services.ts), [approve-budget-baseline.ts](../../../src/application/platform/use-cases/budgets/approve-budget-baseline.ts), [budget-mappers.ts](../../../src/application/platform/use-cases/budgets/budget-mappers.ts).
- **신규 제안 파일:** `src/domain/enterprise/cost-ledger.ts`, `src/application/enterprise/project-calculation-ledger.ts`, `src/application/enterprise/use-cases/evaluate-tca.ts`.
- **이어받는 TC 작업:** TC3-1, TC3-2, TC3-3, TC3-4, TC3-5, TC3-6, TC3-7
- **RED — 먼저 검증할 실패:** 엔진 비용+동일 청구 중복, 포함 부모와 자식 동시 합산, 실제0/unknown 혼동, 원장과 감사 중 일부만 저장, 구형 결과에 TCA 전체라는 이름만 붙이는 경우를 시험합니다.
- **GREEN — 구현 순서:** TC3-1~4의 행·투영·현금·관리 원가·배부 순서를 구현합니다 → TC3-5 원장 개정과 TC3-6 Result3 평가를 원자 저장합니다 → TC3-7 엄격한 API와 입력 보존을 연결합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 원천 행 합계/부분합/미배분 보존과 불변 실행의 재현을 검증합니다. 공개 가격만 있으면 직접비 참고로 남깁니다.
- **주담당 수용 기준:** T01, T02, T03, T07, T08, T09, G01, G02, G03, G11, G12, G13, G14, C03, EE-MODEL-06, EE-CALC-02, EE-CALC-05
- **보조 검증 기준:** A02, T05, T06, T11, T12, P05, G08, G15, V04, C01, EE-CALC-03, EE-CALC-10, EE-CALC-14, EE-SYS-02, EE-VERIFY-04
- **제안 시험 경로:** `test/unit/application/tca/proposed-evaluate-tca.test.ts`, `test/unit/domain/enterprise/proposed-economic-measure-contracts.test.ts`, `test/unit/domain/enterprise/proposed-source-event-cost-deduplication.test.ts`, `test/unit/domain/enterprise/proposed-workload-call-token-economics.test.ts`, `test/unit/domain/goodput/proposed-energy-boundary.test.ts`, `test/unit/domain/goodput/proposed-throughput.test.ts`, `test/unit/domain/goodput/proposed-training-progress.test.ts`, `test/unit/domain/tca/proposed-allocation.property.test.ts`, `test/unit/domain/tca/proposed-charge-calculation.test.ts`, `test/unit/domain/tca/proposed-recognition.test.ts`

### E03-4 원가 항목·누락 범위·단위 결과 비용·품질 조건

- [ ] **E03-4 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E03-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 품질/결과 정의·원가 항목·누락 이유·공급 상품·기술 운영점의 비교 응답이 준비돼 있어야 합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts), [price-revision.ts](../../../src/domain/platform/catalog/price-revision.ts), [publication.ts](../../../src/infrastructure/db/schema/publication.ts), [hardware-comparison.ts](../../../src/domain/services/hardware-comparison.ts), [gpu-sizing.ts](../../../src/domain/services/gpu-sizing.ts), [benchmark-snapshot.ts](../../../src/application/reference-data/benchmark-snapshot.ts), [03-provider-comparison.md](../../../docs/design/tca-clustermax/03-provider-comparison.md), [workload.ts](../../../src/domain/entities/workload.ts), [project-context.ts](../../../src/application/platform/use-cases/projects/project-context.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [deployment-option.ts](../../../src/domain/entities/deployment-option.ts), [shared-infrastructure.ts](../../../src/domain/services/shared-infrastructure.ts), [unit-cost.ts](../../../src/domain/services/unit-cost.ts), [04-goodput-and-outcomes.md](../../../docs/design/tca-clustermax/04-goodput-and-outcomes.md), [tco.ts](../../../src/domain/services/tco.ts).
- **신규 제안 파일:** `src/domain/enterprise/unit-economics.ts`, `src/domain/enterprise/outcome-comparability.ts`, `src/application/enterprise/use-cases/evaluate-provider-option.ts`.
- **이어받는 TC 작업:** TC4-1, TC4-2, TC4-3, TC5-1, TC5-2, TC5-3, TC5-4, TC5-5, TC5-6
- **RED — 먼저 검증할 실패:** 품질/SLO의 주변 비율을 곱해 855건을 생성하거나, 다른 표본을 결합하는 경우를 시험합니다. 분모 0/미입수/미완료의 혼동, inference loss의 이중 적용, 학습·에너지 경계 누락도 확인합니다.
- **GREEN — 구현 순서:** 공급 상품·TCA 구성·적용 판단을 TC4-1~3에 따라 연결합니다 → TC5-1~6 결과 정의·SLO·추론 용량·교집합·학습·전력을 보존합니다 → unknown.knownPartial과 분모 상태를 유지해 전체 단가의 생성 조건을 검사합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 같은 모집단 1000건의 850~900 범위, 다른 표본의 미산정 상태, 정확한 필요 용량·학습/에너지 oracle를 연결합니다. 세부 공식은 원 TC 문서가 원본입니다.
- **주담당 수용 기준:** A05, G04, G05, G06, G07, G08, G09, G10, EE-FLOW-05, EE-CALC-07, EE-CALC-08, EE-CALC-09
- **보조 검증 기준:** A03, A08, T02, T04, T09, P04, G01, G02, G16, V01, V07, V12, UX01, UX03, UX06, EE-CALC-01, EE-CALC-05, EE-CALC-13, EE-CALC-15, EE-UX-05, EE-UX-06, EE-DATA-08
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-partial-decision-scope.test.ts`, `test/unit/domain/enterprise/proposed-accepted-outcome-economics.test.ts`, `test/unit/domain/enterprise/proposed-joint-outcome-populations.test.ts`, `test/unit/domain/enterprise/proposed-operating-outcome-boundaries.test.ts`, `test/unit/domain/goodput/proposed-operating-point.test.ts`, `test/unit/domain/outcomes/proposed-accepted-outcome-cost.test.ts`, `test/unit/domain/tca/proposed-cost-line.test.ts`

### E03-5 업무 단계의 사람 시간, 채택·미채택 분기, 운영 공수

- [ ] **E03-5 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E03-1, E03-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** human/assist/automated 단계·분기·상한 있는 재시도·분 단위 원량 계산 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts).
- **신규 제안 파일:** `src/domain/enterprise/operating-model.ts`, `src/domain/enterprise/operating-time.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 채택 수정과 미채택 직접 처리를 모두 실행, 반복 횟수 무제한, 사람 시간과 대기/처리시간 합침, 동일 사람 용량 중복 제공을 거부합니다.
- **GREEN — 구현 순서:** 업무 선행 그래프와 명시적 retry 정책을 구분합니다 → 월간 고유 문의와 호출·토큰을 별도 계수합니다 → 검수·수정·미채택·추가 운영 공수를 같은 모집단에서 합산합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 기준 160000분, q70% 154800분, q60% 164800분과 차이를 정확한 원량으로 재현합니다. 시간 표시는 마지막에 변환합니다.
- **주담당 수용 기준:** EE-MODEL-07, EE-CALC-06
- **보조 검증 기준:** EE-CALC-07, EE-DATA-07, EE-VERIFY-04
- **제안 시험 경로:** `test/unit/domain/enterprise/proposed-execution-dependencies-and-capacity.test.ts`, `test/unit/domain/enterprise/proposed-human-ai-work-effort.test.ts`

### E03-6 수요 정책·재투입 계획·민감도·가정 변화

- [ ] **E03-6 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E03-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 한도·초과 처리·역할별 재투입 보존식과 공통 시나리오 민감도 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts), [gpu-sizing.ts](../../../src/domain/services/gpu-sizing.ts), [experiments.spec.ts](../../../test/e2e/platform/experiments.spec.ts).
- **신규 제안 파일:** `src/domain/enterprise/demand-policy.ts`, `src/domain/enterprise/redeployment-plan.ts`, `src/domain/enterprise/sensitivity.ts`.
- **이어받는 TC 작업:** TC5-7
- **RED — 먼저 검증할 실패:** 한도 축소 후 거부량 누락, 확보 시간을 두 업무에 이중 배정, 범위를 신뢰구간으로 표시, 채택 효과를 엔진과 원장에 중복 적용하는 경우를 시험합니다.
- **GREEN — 구현 순서:** 대기·거부·대체 처리량과 품질 영향을 반환합니다 → 재투입 계획/배정 확인/실행/관측을 별도 사건으로 저장합니다 → TC5-7의 임계값과 효과 채택을 같은 함수·고정 정책으로 재계산합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** q64.8%에서 순시간 차이가 0인 조건과 금전 손익분기 조건의 차이, 공통 환율/수요 시나리오를 확인합니다. 근거 없는 현금 절감은 보류합니다.
- **주담당 수용 기준:** G15, G16, EE-CALC-18
- **보조 검증 기준:** C03, EE-MODEL-07, EE-CALC-06, EE-CALC-09, EE-UX-13, EE-UX-14
- **제안 시험 경로:** `test/unit/application/goodput/proposed-operational-experiment.test.ts`, `test/unit/domain/enterprise/proposed-coupled-sensitivity.test.ts`, `test/unit/domain/goodput/proposed-throughput.test.ts`

### E03-7 고정 안건 평가, 비교 가능성, 선택 이유·재검토 조건

- [ ] **E03-7 검증 완료**
- **책임 역할:** 비용·업무 도메인. **현재 상태:** planned.
- **연결 선행:** E03-4, E03-6, E01-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 고정 안건 manifest·순수 평가·응답·선택 참조 계약이 준비돼 있어야 합니다. UI 뒤의 비교 통합 검증은 후속으로 검증합니다.
- **기존 연결 파일:** [decimal.ts](../../../src/domain/value-objects/decimal.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [prepare-scenario.ts](../../../src/application/scenario/prepare-scenario.ts), [revision-input-hash.ts](../../../src/application/platform/revision-input-hash.ts), [hardware-comparison.ts](../../../src/domain/services/hardware-comparison.ts), [comparability.ts](../../../src/domain/policies/comparability.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [revision-writer.ts](../../../src/application/platform/revision-writer.ts), [public-links.ts](../../../src/application/platform/use-cases/sharing/public-links.ts).
- **신규 제안 파일:** `src/application/enterprise/use-cases/evaluate-decision.ts`, `src/domain/enterprise/decision-evaluation.ts`.
- **이어받는 TC 작업:** TC4-4, TC4-6
- **RED — 먼저 검증할 실패:** 기간/분모/품질 다른 후보 순위, 평가 중 최신값 혼합, 같은 원천 편익 중복, 저장 후 현시점 정책으로 재계산하는 경우를 시험합니다.
- **GREEN — 구현 순서:** 하위 TC 평가와 서비스·계약·자원 개정을 고정합니다 → comparability/completeness/constraints를 별도 필드로 반환합니다 → TC4-4 비교 계산을 연결하고 TC4-5 UI 채택 뒤 TC4-6 API 통합을 검증합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 다른 조건은 참고 비교이며 전체 우열을 만들지 않습니다. 동일 fingerprint 재현과 새 평가 생성, 현재 접근 projection을 확인합니다.
- **주담당 수용 기준:** A03, T11, P02, P03, P04, P06, EE-FLOW-04, EE-MODEL-05, EE-CALC-01, EE-CALC-20
- **보조 검증 기준:** G05, V05, C05, U05, U06, UX09, EE-FLOW-01, EE-FLOW-02, EE-MODEL-13, EE-CALC-18, EE-UX-10, EE-DATA-06, EE-DATA-08, EE-SYS-06, EE-SYS-13
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-evaluation-manifest.test.ts`, `test/integration/application/platform/enterprise/proposed-frozen-decision-references.test.ts`, `test/integration/application/platform/enterprise/proposed-frozen-enterprise-evaluation.test.ts`, `test/integration/http/proposed-provider-comparison-api.test.ts`, `test/unit/domain/enterprise/proposed-decision-comparability.test.ts`, `test/unit/domain/providers/proposed-compare-offerings.test.ts`, `test/unit/domain/providers/proposed-evidence-applicability.test.ts`, `test/unit/domain/tca/proposed-charge-calculation.test.ts`

### E04-1 ResourcePool, 용량·사용·원천 비용 개정

- [ ] **E04-1 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E01-5, E02-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 계획/관측 자원·단위·기간·용량·원천 비용·사용 개정의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/resource-pool.ts`, `src/application/enterprise/use-cases/revise-resource-pool.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 계획 GPU를 이미 사용 가능한 자원으로 표시하거나, 단위/기간이 다른 사용량을 합산하는 경우를 거부합니다. 관측 없는 이용률 0 생성과 한 원천의 동일 사용을 중복 참조하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 자원 identity/revision과 usage revision을 분리합니다 → 단위 변환·적용 기간·용량 근거를 고정합니다 → 실측 미입수인 신규 S 구축을 계획으로 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** S 300만 원·40시간·용량 미확인과 실제 사용 fixture를 분리합니다. 공개 벤치마크를 가용 재고로 승격하지 않습니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** EE-FLOW-06
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E04-2 업무·대안의 공유 자원 의존 관계와 배부 정책

- [ ] **E04-2 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E04-1, E03-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 의존성 그래프·배부 분모·원량·미배분과 원천 보존식이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/resource-dependencies.ts`, `src/domain/enterprise/resource-allocation.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 실행 선행의 순환, 일반 상호 참조를 실행 순환으로 오판하는 경우, 가중치 0의 자동 균등 배부, 반올림 뒤 총액이 달라지는 경우를 시험합니다.
- **GREEN — 구현 순서:** 사용 참조와 실행 선행 간선을 다른 종류로 저장합니다 → 배부 기준·소비 서비스·적용 기간을 개정으로 고정합니다 → 단위 반올림 잔여는 고정 ID 순서로 분배하고 원량을 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 300만 원의 60%/30%/미배분 10%, 100원의 34/33/33을 재현합니다. 공통 비용은 원천에서 한 번만 계산합니다.
- **주담당 수용 기준:** T05, T06, T12, EE-CALC-10
- **보조 검증 기준:** T07, EE-MODEL-03, EE-MODEL-07, EE-MODEL-09, EE-CALC-02, EE-CALC-11, EE-VERIFY-04
- **제안 시험 경로:** `test/unit/domain/enterprise/proposed-shared-resource-allocation.test.ts`, `test/unit/domain/tca/proposed-allocation.property.test.ts`

### E04-3 공동 사용·일부 전용·축소·종료 시 증분·회피 비용

- [ ] **E04-3 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E04-2, E03-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 원천 유지/해소·기간·계약 의무·실제 제거 가능한 직접비의 변경 시나리오가 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/resource-change-cost.ts`, `src/application/enterprise/use-cases/evaluate-resource-change.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** B 배부액 290만 원을 중단 절감으로 표시하거나, 미확인 계약의 해지를 0으로 계산하는 경우를 시험합니다. 다른 업무의 남은 사용을 누락하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 공동 사용/일부 전용/중단의 수요·필요 자원을 전체 재계산합니다 → 남는 공유비·전환·보존·잔여 의무를 유지합니다 → 배부 변화와 조직 증분/회피 비용을 다른 필드로 제공합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 합성 조직의 900만→700만·회피 200만과 배부액 290만의 차이를 확인합니다. 근거 없는 회피액은 미산정입니다.
- **주담당 수용 기준:** EE-FLOW-06, EE-CALC-11
- **보조 검증 기준:** 후속 통합 검증에서 해당 입력·출력의 연결을 확인합니다.
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-shared-resource-decision.test.ts`, `test/unit/domain/enterprise/proposed-avoidable-organization-cost.test.ts`

### E04-4 CommercialContract 개정, 지급·기간·의무·해지·갱신

- [ ] **E04-4 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E01-4, E02-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 가정/견적/체결·효력·지급·해지·갱신·사용 권리의 개정과 권한 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/commercial-contract.ts`, `src/application/enterprise/use-cases/revise-commercial-contract.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 가격 릴리스로 체결 계약 생성, editor의 가정 입력으로 실계약 원문 조회, 조건 미확인인데 잔여 의무 확정, 갱신 통보기간 시간대 누락을 거부합니다.
- **GREEN — 구현 순서:** commercial_contract.*에 실제 계약 조회/개정을 연결합니다 → 가상 구매 조건은 명시적인 가정으로 관리합니다 → 계약 개정·근거·지급·인식 정책과 미확인 조건을 저장합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 같은 공개 가격을 참조해도 계약 상태가 바뀌지 않으며 민감 원문·파생 금액의 권한을 확인합니다.
- **주담당 수용 기준:** EE-MODEL-08, EE-SYS-07
- **보조 검증 기준:** EE-FLOW-03, EE-FLOW-07, EE-CALC-03, EE-CALC-14
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-commercial-contract-identity.test.ts`, `test/integration/http/enterprise/proposed-commercial-contract-catalog-separation.test.ts`

### E04-5 전환·중복 운영·현금 일정·기간 원가·의무 비교

- [ ] **E04-5 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E04-4, E03-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 지급 이벤트·서비스 기간·원가 인식·전환/중복 운영·잔여 의무 계산 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/contract-cash-schedule.ts`, `src/application/enterprise/use-cases/evaluate-contract-transition.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 선납을 매월 현금으로 반복하거나 남은 기존 의무를 누락하는 경우를 거부합니다. 신규 단가의 30% 인하만으로 절감을 생성하거나, 해지 조건 미확인을 자동 허용하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 계약 유지와 전환 시점별 현금 일정을 계산합니다 → 같은 사건의 현금·기간 원가를 별도 projection으로 제공합니다 → 누락된 해지·중복 운영 입력과 영향 지표만 보류합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** B의 300/100/100만 원, 유지 300만/즉시 전환 610만/증분 310만을 범위별 독립 fixture로 재현합니다.
- **주담당 수용 기준:** EE-FLOW-07, EE-CALC-14
- **보조 검증 기준:** T03, EE-MODEL-06, EE-CALC-15, EE-CALC-16, EE-UX-08
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-contract-renewal-decision.test.ts`, `test/unit/domain/enterprise/proposed-contract-transition-cash.test.ts`

### E04-6 자원·계약·대안의 고정 참조와 근거 출력

- [ ] **E04-6 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E04-3, E04-5, E04-7, E04-8. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 자원·계약·소비·자본의 고정 참조와 출력 허용 필드 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/application/enterprise/resolve-resource-contract-inputs.ts`, `src/application/enterprise/use-cases/read-resource-contract-evidence.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** head 갱신 후 과거 평가 변경, 계약만 차단했지만 자원 배부액·차액에서 가격 노출, 내보내기의 최신 가격 재조회 등을 시험합니다.
- **GREEN — 구현 순서:** 자원·계약 입력 manifest를 순수 평가에 전달합니다 → 원천 사건 중복과 하위 평가 포함 관계를 검증합니다 → 보고·CSV는 현재 권한과 당시 개정을 함께 검사합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 같은 평가의 저장값·화면·허용 출력이 일치하고 현재 철회 경고는 계산 hash를 바꾸지 않습니다.
- **주담당 수용 기준:** EE-UX-06
- **보조 검증 기준:** 후속 통합 검증에서 해당 입력·출력의 연결을 확인합니다.
- **제안 시험 경로:** `test/e2e/enterprise/proposed-cost-lineage-and-projection.spec.ts`

### E04-7 ContractConsumptionRevision의 기초·사용·만료·기말 잔액과 선납 원가 인식

- [ ] **E04-7 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E04-4, E03-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 기초+추가-사용-만료=기말과 이월/환급·SKU/지역·우선 소비의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/contract-consumption.ts`, `src/application/enterprise/use-cases/revise-contract-consumption.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 다른 단위의 약정 사용, 만료분 재사용, 같은 사용 배치의 2회 차감을 거부합니다. 미사용액을 환급/회피 현금으로 처리하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 사용 배치 ID·기간·계약 개정과 소비 순서를 고정합니다 → 정정은 과거 사용을 덮지 않는 대체 개정입니다 → 선납 현금·관리 원가·미사용 잔액·향후 지급을 분리합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** EE-CALC-03의 2400만 선납·월 200만·3개월 후 1800만 잔액·향후 지급 0과 환급 불가 조건을 검증합니다.
- **주담당 수용 기준:** EE-CALC-03
- **보조 검증 기준:** EE-MODEL-06, EE-UX-08, EE-VERIFY-04
- **제안 시험 경로:** `test/unit/domain/enterprise/proposed-contract-prepayment-recognition.test.ts`

### E04-8 CapitalPlanRevision의 구매·임대·운영·유지·매각·잔존 가치 개정과 현금/기간 원가 계산

- [ ] **E04-8 검증 완료**
- **책임 역할:** 자원·계약 도메인. **현재 상태:** planned.
- **연결 선행:** E04-4, E03-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 구매/임대·사용기간·운영/유지·매각·잔존·정책의 현금과 원가 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [money.ts](../../../src/domain/value-objects/money.ts), [cost-value.ts](../../../src/domain/value-objects/cost-value.ts), [projects.ts](../../../src/infrastructure/db/schema/projects.ts).
- **신규 제안 파일:** `src/domain/enterprise/capital-plan.ts`, `src/domain/enterprise/capital-cash-schedule.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 36개월 잔존 가치를 12개월 현금 유입으로 넣거나, 소유 자원과 클라우드 과금을 이중 원가로 계산하는 경우를 거부합니다. 미확인 세무/회계 정책을 법적으로 확정된 것으로 표시하는 경우도 확인합니다.
- **GREEN — 구현 순서:** CapitalPlanRevision을 구매 대안과 연결합니다 → 시점별 현금과 관리상 인식 계획을 별도로 계산합니다 → 검토 기간 밖 사건은 표시하되 기간 합계에 포함하지 않습니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** EE-CALC-15의 12개월 구매 원가 800만·현금 1680만과 임대 960만을 검증합니다. 별도 매각 견적 없이는 회수 현금을 만들지 않습니다.
- **주담당 수용 기준:** EE-CALC-15
- **보조 검증 기준:** EE-CALC-16, EE-VERIFY-04
- **제안 시험 경로:** `test/unit/domain/enterprise/proposed-capital-purchase-lease.test.ts`

### E05-1 Portfolio, 후보·기간·현금·인력·품질 제약의 개정

- [ ] **E05-1 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E03-2, E01-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 후보 개정·선택 대안·시점/규모·기간별 제약·상호 배제·자료 범위의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts).
- **신규 제안 파일:** `src/domain/enterprise/portfolio.ts`, `src/application/enterprise/use-cases/revise-portfolio.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 같은 안건의 배타적 대안을 동시에 선택하거나, 월별 한도를 분기 총액으로 우회하는 경우를 거부합니다. 다른 통화/품질을 숨겨 합산하거나, 사용자별 임의 점수로 순위를 확정하는 경우도 확인합니다.
- **GREEN — 구현 순서:** PortfolioRevision과 mutable 편집 generation을 분리합니다 → 기간별 현금·인력·용량과 미확인 제약을 저장합니다 → 표 정렬/검색은 계산 대상 변경이 되지 않도록 합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 후보 식별·기준안·자료 mode·선택이 고정 입력에 포함되고 순서만 바꿔 계산값이 변하지 않는 시험을 남깁니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** EE-FLOW-08, EE-CALC-17
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E05-2 공유 기반 추가 미리보기·명시적 포함 확인·중복 제거

- [ ] **E05-2 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E04-2, E05-1. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 필수 공통 기반·중복 원천·추가 영향·포함 확인 상태의 미리보기 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts).
- **신규 제안 파일:** `src/domain/enterprise/portfolio-dependencies.ts`, `src/application/enterprise/use-cases/preview-dependency-inclusion.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** B 선택만으로 S를 구매/승인하거나, B와 C가 각각 포함한 S를 600만으로 합산하는 경우를 거부합니다. 제거 후 다른 소비자의 필수 S를 누락하거나 오래된 미리보기를 확인하는 경우도 검사합니다.
- **GREEN — 구현 순서:** 필요한 공통 기반과 추가 금액/시간을 계산합니다 → 함께 추가·취소를 명시적 명령으로 처리합니다 → 미리보기 hash와 편집 generation이 맞을 때만 현재 조합에 반영합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** BCS 1100만·150시간과 S의 1회 반영, 취소·제거·재전송·충돌을 확인합니다. 포함 확인은 자원 예약이 아닙니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** EE-FLOW-08, EE-CALC-17, EE-UX-07
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E05-3 선택 조합 평가와 검토안 고정·저장 조합 비교

- [ ] **E05-3 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E03-7, E04-6, E05-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 포트폴리오 manifest·제약 결과·미확인·고정 snapshot·비교 응답 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts).
- **신규 제안 파일:** `src/domain/enterprise/portfolio-evaluation.ts`, `src/application/enterprise/use-cases/evaluate-portfolio.ts`, `src/application/enterprise/use-cases/freeze-portfolio-review.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 비용을 14백만으로 이중 합산하거나, 품질 자료 없이 실행 가능(feasible)으로 확정하는 경우를 시험합니다. 평가 중 입력 변경 뒤 이전 결과를 고정하거나, 저장 조합을 열어 편집 조합을 변경하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 기간별 비용·인력·의존성·benefit 중복을 전체 재계산합니다 → 편집 미리보기와 영속 고정 평가를 구분합니다 → 두 저장 조합의 같은 범위·차이와 현재 권한을 검사합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** BCS 1100만/150h·예산 100만 초과와 ACS 1000만/130h·품질 미확인을 재현합니다. 전역 최적해 주장을 생성하지 않습니다.
- **주담당 수용 기준:** EE-FLOW-08, EE-MODEL-09, EE-CALC-17
- **보조 검증 기준:** V09, V10, EE-CALC-10, EE-CALC-11, EE-CALC-12, EE-UX-03, EE-SYS-02, EE-SYS-06, EE-VERIFY-04
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-portfolio-constraints-and-choice.test.ts`, `test/unit/domain/enterprise/proposed-organization-source-event-aggregation.test.ts`, `test/unit/domain/enterprise/proposed-portfolio-constraints-and-dependencies.test.ts`

### E05-4 조합 선택·개별 안건 결정·이유·다음 확인 조건

- [ ] **E05-4 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E05-3. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 안건/포트폴리오 선택 사건·이유·조건·담당 역할·대체 참조의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts).
- **신규 제안 파일:** `src/domain/enterprise/decision-record.ts`, `src/application/enterprise/use-cases/record-decision.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 선택 이유만 저장했는데 승인/실행 상태가 바뀌거나, 다른 평가 fingerprint를 선택하는 경우를 거부합니다. 같은 요청으로 두 결정을 생성하거나 변경 가능한(mutable) 결정 본문을 덮어쓰는 경우도 확인합니다.
- **GREEN — 구현 순서:** 대상의 고정 평가와 대안/조합을 검증합니다 → 선택·유보·추가 검증의 불변 사건을 기록합니다 → 후속 조건과 대체 결정을 연결하되 원래 선택은 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 권한·멱등·감사·기대 상태와 계약/가치/승인의 부수효과가 없음을 검증합니다. 후속 영역의 증거가 없으면 연결 기준은 pending입니다.
- **주담당 수용 기준:** EE-FLOW-03
- **보조 검증 기준:** EE-FLOW-08, EE-FLOW-09, EE-MODEL-10, EE-CALC-20, EE-UX-03, EE-UX-07, EE-SYS-08
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-independent-decision-authorizations.test.ts`

### E05-5 투자 한도 승인, 프로젝트 예산 연결·취소·대체 기록

- [ ] **E05-5 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E05-4, E01-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 승인의 고정 대상·조건·한도와 reserved/linked/released/superseded의 보존식 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts), [approve-budget-baseline.ts](../../../src/application/platform/use-cases/budgets/approve-budget-baseline.ts), [budget-mappers.ts](../../../src/application/platform/use-cases/budgets/budget-mappers.ts), [baseline-snapshot.ts](../../../src/domain/platform/budgets/baseline-snapshot.ts), [budget.spec.ts](../../../test/e2e/platform/budget.spec.ts).
- **신규 제안 파일:** `src/domain/enterprise/portfolio-authorization.ts`, `src/domain/enterprise/budget-commitment-link.ts`, `src/application/enterprise/use-cases/authorize-portfolio.ts`.
- **이어받는 TC 작업:** TC7-2
- **RED — 먼저 검증할 실패:** 조합 선택으로 기존 baseline을 교체하거나, 예약 400만+baseline 400만+지급 100만을 사용 900만으로 합산하는 경우를 거부합니다. 동시 증액으로 한도를 초과하거나 권한 회수 뒤 재전송으로 승인하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 투자 한도 승인과 프로젝트 baseline 승인을 별도 명령으로 유지합니다 → 연결은 같은 allocation의 예약을 대체하고 부분 연결은 명시적으로 분할합니다 → 한도·현재 링크·기대 개정을 같은 transaction에서 검증합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 한도 1000만·사용 400만·지급 100만·미배정 600만과 취소/대체 이력을 검증합니다. 전체 TC7-2 연결 검증은 TC7-1 후에 수행합니다.
- **주담당 수용 기준:** EE-MODEL-10, EE-SYS-08
- **보조 검증 기준:** V13, V14, EE-FLOW-03, EE-MODEL-11, EE-CALC-20, EE-UX-03
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-portfolio-authorization-budget-links.test.ts`, `test/integration/application/platform/enterprise/proposed-portfolio-budget-independence.test.ts`

### E05-6 전사 검토 목록·파생 상태·보고서·비교 링크

- [ ] **E05-6 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E05-3, E05-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 전사 검토 목록·고정 보고·필터/cursor·허용 출력의 read 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts).
- **신규 제안 파일:** `src/application/enterprise/use-cases/list-enterprise-reviews.ts`, `src/application/enterprise/use-cases/export-portfolio-review.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 목록 GET으로 재검토 사건을 생성하거나 제한 비용을 차액으로 역산하는 경우를 거부합니다. 필터 변경 후 다른 범위의 cursor를 재사용하거나 export에 최신값을 섞는 경우도 확인합니다.
- **GREEN — 구현 순서:** 목록 상태는 read projection으로 집계합니다 → 같은 고정 fingerprint의 보고/CSV를 권한별 허용 필드로 생성합니다 → UI가 돌아올 대상·필터·선택 위치를 명시합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** GET 전후 업무 테이블의 불변성, PDF/CSV 권한 canary와 역산 반례, 조건 변경 시 cursor 거부를 검증합니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** EE-UX-01
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E05-7 기준안 대비 고정 증분 현금 흐름·할인 정책·NPV·명목 회수 시점

- [ ] **E05-7 검증 완료**
- **책임 역할:** 투자·승인. **현재 상태:** planned.
- **연결 선행:** E04-5, E04-8, E03-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 시점·통화·증분 관계·할인 정책·지원 지수·정밀도/연산 상한·보류 조건의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [idempotency.ts](../../../src/application/platform/idempotency.ts), [budgets.ts](../../../src/infrastructure/db/schema/budgets.ts), [route.ts](../../../src/infrastructure/http/route.ts).
- **신규 제안 파일:** `src/domain/enterprise/discount-factor.ts`, `src/domain/enterprise/investment-cash-flow.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 할인율 미입수에 10% 기본값을 넣거나, 밑수<=0·지원하지 않는 기간 분수를 허용하는 경우를 거부합니다. Math.pow로 조용히 우회하거나, 연말 유입을 20개월로 보간하거나, 기간 밖 잔존 유입을 포함하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 정수 periodic 지수와 명시적 기간 정책별 할인계수를 결정적으로 계산합니다 → 분수 지수는 내부 BigInt 고정 정밀도 알고리즘과 오차 oracle가 검증된 정책만 지원합니다 → 미지원/정밀도 실패 시 NPV만 보류하고 명목 현금·회수 일정은 유지합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** EE-CALC-16의 50,000,000/121원·회수 2년 말과 음수/0 할인율·불규칙 시점·다중 통화 반례를 검증합니다. 완성 전에 분수 지수를 지원한다고 표시하지 않습니다.
- **주담당 수용 기준:** EE-CALC-16
- **보조 검증 기준:** EE-VERIFY-04
- **제안 시험 경로:** `test/unit/domain/enterprise/proposed-investment-npv-payback.test.ts`

### E06-1 청구·공수·품질 관측의 입력·매핑·미리보기

- [ ] **E06-1 검증 완료**
- **책임 역할:** 관측·가치. **현재 상태:** planned.
- **연결 선행:** E02-3, E03-1. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 자료 종류·기간·원단위·원문 hash·열 매핑·batch ID·행 오류의 입력 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [actuals-repository.ts](../../../src/infrastructure/db/repositories/actuals-repository.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [audit-recorder.ts](../../../src/application/platform/audit-recorder.ts), [project-context.ts](../../../src/application/platform/use-cases/projects/project-context.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [billing-confirmation.test.ts](../../../test/integration/application/platform/billing-confirmation.test.ts).
- **신규 제안 파일:** `src/application/enterprise/use-cases/preview-measurement-import.ts`, `src/infrastructure/enterprise/measurement-parser.ts`.
- **이어받는 TC 작업:** TC6-1
- **RED — 먼저 검증할 실패:** 같은 파일 재전송으로 중복 관측을 생성하거나 spreadsheet 수식 셀을 해석하는 경우를 거부합니다. 필수 열 누락, 다른 기간/단위 행의 혼합, CSV 청구를 매출로 매핑하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 원문 수입과 파싱·검증·미리보기를 분리합니다 → billing/labor/quality/outcome/revenue별 엄격한 schema를 적용합니다 → 초안 매핑과 행별 오류·제외 사유를 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 미리보기만으로 실적/신호/가치가 확정되지 않고 외부 처리 재시도가 동일 작업 ID에 대해 안전함을 확인합니다.
- **주담당 수용 기준:** C09, EE-DATA-06, EE-DATA-07
- **보조 검증 기준:** T10, G06, G07, G10, G12, V03, V08, UX10, EE-CALC-02, EE-CALC-08, EE-DATA-05
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-billing-measurement-scope-adapters.test.ts`, `test/integration/application/platform/enterprise/proposed-synthetic-measurement-import.test.ts`, `test/integration/application/platform/proposed-evidence-attachments.test.ts`

### E06-2 관측 확정·정정·대체·closed cohort·부분 기간

- [ ] **E06-2 검증 완료**
- **책임 역할:** 관측·가치. **현재 상태:** planned.
- **연결 선행:** E06-1, E01-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** preview→validated→confirmed/rejected·superseded와 기간 완전성/코호트 상태의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [actuals-repository.ts](../../../src/infrastructure/db/repositories/actuals-repository.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [audit-recorder.ts](../../../src/application/platform/audit-recorder.ts), [billing-confirmation.test.ts](../../../test/integration/application/platform/billing-confirmation.test.ts), [mutation-replay-permissions.test.ts](../../../test/integration/http/mutation-replay-permissions.test.ts).
- **신규 제안 파일:** `src/application/enterprise/use-cases/confirm-measurement-import.ts`, `src/application/enterprise/use-cases/replace-measurement-dataset.ts`.
- **이어받는 TC 작업:** TC6-3
- **RED — 먼저 검증할 실패:** 미리보기 후 권한 회수, stale mapping의 확정, 일부 기간을 전체로 확정하는 경우를 거부합니다. 정정이 기존 실행을 변경하거나 중복 confirm으로 사건 2개를 만드는 경우도 확인합니다.
- **GREEN — 구현 순서:** 확정 직전에 원문·매핑·generation·현재 권한을 재검사합니다 → 정정·대체는 새 dataset revision과 supersedes 관계로 저장합니다 → 완결 코호트·모집단·관측 창과 unknown을 반환합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 원문/이전 관측/과거 평가의 불변성, 확정/대체/감사의 원자성과 closed/open 코호트 반례를 검증합니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** T10, G09, V02, V14, C05, C08, EE-CALC-09, EE-DATA-04, EE-SYS-10
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E06-3 계획 대비 실적·가치 귀속·재무 확인

- [ ] **E06-3 검증 완료**
- **책임 역할:** 관측·가치. **현재 상태:** planned.
- **연결 선행:** E06-2, E05-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 계획-실적 범위 매핑·가치 주장/근거/중복군·재무 확인·경제성 평가 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [actuals-repository.ts](../../../src/infrastructure/db/repositories/actuals-repository.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [audit-recorder.ts](../../../src/application/platform/audit-recorder.ts), [actual-record.ts](../../../src/domain/platform/billing/actual-record.ts), [budget-actuals.ts](../../../src/domain/platform/billing/budget-actuals.ts), [budget-actuals.ts](../../../src/application/platform/use-cases/billing/budget-actuals.ts), [billing-actuals.test.ts](../../../test/integration/application/platform/billing-actuals.test.ts), [tco.ts](../../../src/domain/services/tco.ts), [project-context.ts](../../../src/application/platform/use-cases/projects/project-context.ts), [permissions.ts](../../../src/domain/platform/access/permissions.ts), [server-container.ts](../../../src/infrastructure/config/server-container.ts), [decimal.ts](../../../src/domain/value-objects/decimal.ts), [05-actuals-and-value.md](../../../docs/design/tca-clustermax/05-actuals-and-value.md), [required-permission.ts](../../../src/domain/platform/access/required-permission.ts), [approve-budget-baseline.ts](../../../src/application/platform/use-cases/budgets/approve-budget-baseline.ts), [backup.ts](../../../src/infrastructure/db/backup.ts).
- **신규 제안 파일:** `src/domain/enterprise/actuals-comparison.ts`, `src/application/enterprise/use-cases/review-realized-value.ts`.
- **이어받는 TC 작업:** TC6-2, TC6-4, TC6-5, TC6-6, TC6-7, TC6-8
- **RED — 먼저 검증할 실패:** 전체 예산 1억-부분 청구 2천만을 8천만 절감으로 표시하거나, 동일 편익을 2회 반영하는 경우를 시험합니다. 비용 차감+편익을 2회 반영하거나, 공수 감소만으로 현금 효과를 생성하거나, 자료 입수로 재무 확인을 확정하는 경우도 검사합니다.
- **GREEN — 구현 순서:** TC6-2의 공통 범위와 TC6-4의 차이/잔차를 연결합니다 → TC6-5~7의 가치 초안·귀속·중복·재무 확인을 별도 사건으로 구현합니다 → TC6-8 Economic1을 고정 비용/결과/가치 manifest로 저장합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** API 예산 2500만·완전 청구 2000만의 제한 차이 -500만과 전체 미산정을 함께 검증합니다. 비민감 가치 초안은 실적 조회 권한 없이 편집할 수 있습니다.
- **주담당 수용 기준:** V01, V02, V03, V04, V05, V06, V07, V08, V09, V10, V12, V13, EE-CALC-04, EE-CALC-12, EE-CALC-13
- **보조 검증 기준:** A02, V11, C01, EE-FLOW-03, EE-FLOW-09, EE-MODEL-09, EE-CALC-19, EE-DATA-01, EE-DATA-06, EE-DATA-07
- **제안 시험 경로:** `test/integration/application/platform/proposed-economic-evaluation.test.ts`, `test/integration/application/platform/proposed-value-claim-draft.test.ts`, `test/integration/http/proposed-value-review.test.ts`, `test/unit/domain/economics/proposed-actual-cost-scope.test.ts`, `test/unit/domain/economics/proposed-value-reconciliation.test.ts`, `test/unit/domain/economics/proposed-variance-decomposition.test.ts`, `test/unit/domain/enterprise/proposed-benefit-cost-reconciliation.test.ts`, `test/unit/domain/enterprise/proposed-organization-benefit-deduplication.test.ts`, `test/unit/domain/enterprise/proposed-time-value-claim-eligibility.test.ts`

### E06-4 후속 검토 조건·기한·정정 신호·새 평가

- [ ] **E06-4 검증 완료**
- **책임 역할:** 관측·가치. **현재 상태:** planned.
- **연결 선행:** E06-3, E03-7. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 조건 종류·대상 개정·기간/단위·판단 자료·중복 원인 키·상태 전이의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [actuals-repository.ts](../../../src/infrastructure/db/repositories/actuals-repository.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [audit-recorder.ts](../../../src/application/platform/audit-recorder.ts).
- **신규 제안 파일:** `src/domain/enterprise/review-condition.ts`, `src/application/enterprise/use-cases/record-review-signal.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 자료 부족을 not_matched로 표시하거나, GET으로 signal을 insert하는 경우를 거부합니다. 같은 원인의 중복 알림, 조건 충족으로 기존 결정/승인을 변경하는 경우, 임의 자연어 조건의 실행도 확인합니다.
- **GREEN — 구현 순서:** 수동·기한·근거 사건·지표 임계값 조건을 typed 구조로 구현합니다 → matched/not_matched/undetermined를 읽기 projection으로 제공합니다 → 확정 이벤트 후 또는 명시적 POST로만 영속 신호를 기록합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** open/acknowledged/resolved/deferred 상태, 같은 조건/대상/원인의 유일성, 새 평가 연결을 검증합니다. 외부 알림/스케줄러는 자동 설정하지 않습니다.
- **주담당 수용 기준:** V14, EE-FLOW-09, EE-MODEL-13
- **보조 검증 기준:** EE-FLOW-04, EE-MODEL-12, EE-UX-14, EE-DATA-12, EE-VERIFY-06
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-follow-up-observation-state.test.ts`, `test/integration/application/platform/enterprise/proposed-review-conditions-and-signals.test.ts`, `test/integration/application/platform/proposed-economic-evaluation.test.ts`

### E06-5 고객 AI 상품의 단위·가격·한도·지원·환불 가정

- [ ] **E06-5 검증 완료**
- **책임 역할:** 관측·가치. **현재 상태:** planned.
- **연결 선행:** E03-4, E04-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 개인정보 없는 고객군·제공 단위·가격/한도/지원/환불·기간·품질 가정의 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [actuals-repository.ts](../../../src/infrastructure/db/repositories/actuals-repository.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [audit-recorder.ts](../../../src/application/platform/audit-recorder.ts).
- **신규 제안 파일:** `src/domain/enterprise/service-commercial-plan.ts`, `src/application/enterprise/use-cases/revise-commercial-plan.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 공개 경쟁 단가를 지불 의향으로 사용하거나, 청구 credit과 유효 완료를 자동으로 동일시하는 경우를 거부합니다. 미확인 수요로 매출을 생성하거나 정책 선택으로 실제 과금을 변경하는 경우도 확인합니다.
- **GREEN — 구현 순서:** CustomerSegmentRevision과 ServiceCommercialPlanRevision을 업무·대안에 연결합니다 → 전체 원가·고객 추가 증분 원가·지원/환불을 분리합니다 → 요금 구간과 초과 처리의 불연속을 시나리오로 평가합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 가정 30,000건·600원·비용 900만의 조건을 표시하고 실매출 없음/지원 조건 미확인 상태를 유지합니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** EE-CALC-19
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E06-6 상품 수요·수익·품질 민감도와 실제 매출 연결

- [ ] **E06-6 검증 완료**
- **책임 역할:** 관측·가치. **현재 상태:** planned.
- **연결 선행:** E06-5, E06-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 매출 dataset·거래/서비스 기간·인식 기준·가격/수요/품질의 대응과 현재 권한 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [actuals-repository.ts](../../../src/infrastructure/db/repositories/actuals-repository.ts), [unit-of-work.ts](../../../src/application/platform/ports/unit-of-work.ts), [audit-recorder.ts](../../../src/application/platform/audit-recorder.ts).
- **신규 제안 파일:** `src/domain/enterprise/product-unit-economics.ts`, `src/application/enterprise/use-cases/evaluate-commercial-plan.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 비용 청구 행에 매출을 섞거나 환불을 누락하는 경우를 시험합니다. 관측 기간 불일치, 같은 지원비의 이중 차감, 예상 수익을 영업이익으로 명명하는 경우도 확인합니다.
- **GREEN — 구현 순서:** RevenueDatasetRevision과 사용량/결과 정의를 고정합니다 → 전체/증분/배부 원가와 예상/관측 수익을 분리합니다 → 노출할 수 없는 내부 입력이 있으면 차액/순위도 제한합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 300원/결과·1800만원 예상 수익·900만원 범위 내 차액과 미확인 분모·가격·실매출의 반례를 검증합니다.
- **주담당 수용 기준:** EE-CALC-19
- **보조 검증 기준:** 후속 통합 검증에서 해당 입력·출력의 연결을 확인합니다.
- **제안 시험 경로:** `test/unit/domain/enterprise/proposed-service-commercial-economics.test.ts`

### E07-1 공통 셸·조직/기간/자료 mode·메뉴·타이포·행동 상태

- [ ] **E07-1 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E01-2, E01-4. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 확정 시안·조직/사용자/mode/개정의 query 문맥·화면 상태·실제 API 경계가 준비돼 있어야 합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx), [saved-scenario-services.ts](../../../src/app/saved-scenario-services.ts), [saved-scenario-services.test.tsx](../../../test/unit/presentation/state/saved-scenario-services.test.tsx), [summary-page.tsx](../../../src/app/summary-page.tsx), [scenario-store-client.tsx](../../../src/app/scenario-store-client.tsx), [save-flow.spec.ts](../../../test/e2e/platform/save-flow.spec.ts).
- **신규 제안 파일:** `src/presentation/enterprise/enterprise-shell.tsx`, `src/presentation/enterprise/enterprise-context.ts`, `src/app/enterprise/layout.tsx`.
- **이어받는 TC 작업:** TC1-6, TC7-1
- **RED — 먼저 검증할 실패:** 조직 변경 후 지연 응답에 이전 금액이 표시되거나, 탭 이동으로 계산 hash가 바뀌는 경우를 시험합니다. 뒤로 가기로 다른 초안을 복원하거나 저장 형식의 필드가 UI에서 유실되는 경우도 확인합니다.
- **GREEN — 구현 순서:** 기존 usePlatformOrganization과 shell을 유지하며 enterprise 진입을 추가합니다 → ViewModel·컴포넌트와 도메인 계산을 분리합니다 → 현재 선택/편집 미리보기/고정 결과와 데이터 mode를 항상 식별합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** TC1-6의 공통 문맥과 최종 TC7-1의 전체 채택 통합을 별도로 검증합니다. 도구 receipt는 기존 시안 선택과 구분합니다.
- **주담당 수용 기준:** UX02, UX08, UX11, UX12, UX13, EE-UX-01, EE-UX-02, EE-UX-09
- **보조 검증 기준:** U01, U02, U04, UX14, EE-VERIFY-01
- **제안 시험 경로:** `test/e2e/enterprise/proposed-enterprise-context-navigation.spec.ts`, `test/e2e/enterprise/proposed-legacy-routes-without-service-binding.spec.ts`, `test/e2e/enterprise/proposed-synthetic-label-and-recalculation.spec.ts`, `test/e2e/proposed-tca-accessibility.spec.ts`, `test/e2e/proposed-tca-workflow.spec.ts`, `test/unit/presentation/view-models/proposed-tca-screen-state.test.ts`

### E07-2 S01 전사 현황, S02 업무 상세

- [ ] **E07-2 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E03-1, E05-6. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** S01 목록·S02 업무/매핑의 read DTO와 동작 계약이 준비돼 있어야 합니다. 전체 보고의 완료를 기다리지는 않습니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx).
- **신규 제안 파일:** `src/presentation/enterprise/overview-screen.tsx`, `src/presentation/enterprise/service-screen.tsx`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 필터 변경을 후보 제외로 저장하거나 알림 행을 별도 투자 금액으로 합산하는 경우를 시험합니다. 서비스 보기에서 월간 예시를 같은 프로젝트 실적으로 연결하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 검토 항목 3건과 실증 후보 3+공통 1을 구분합니다 → 업무의 결과 정의·매핑·안건·의존성을 편집/상세에 연결합니다 → 복귀 시 선택 위치·기간·범위를 유지합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** S01/S02 데스크톱·모바일과 K01/K03/K04/K08의 조회·생성·범위 전환을 03 화면 계획대로 검증합니다.
- **주담당 수용 기준:** 직접 담당 기준은 없으며 아래 보조 연결과 작업 자체의 완료 증거를 검증합니다.
- **보조 검증 기준:** UX08, EE-FLOW-01, EE-UX-01
- **제안 시험 경로:** `acceptance-task-map.csv`의 보조 기준 시험과 작업별 국소 시험으로 연결합니다.

### E07-3 S03 대안, S04 원가, S05 업무 운영

- [ ] **E07-3 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E03-7. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 비교/TCA/Goodput/업무 계산의 순수 응답과 명령 계약이 준비돼 있어야 합니다. TC4-6의 최종 통합은 UI 구현 뒤에 수행합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx), [mix-page.tsx](../../../src/app/mix/mix-page.tsx), [evidence-drawer.tsx](../../../src/presentation/components/evidence-drawer.tsx), [scroll-region.tsx](../../../src/presentation/components/scroll-region.tsx), [report.spec.ts](../../../test/e2e/report.spec.ts), [hardware-page.tsx](../../../src/app/hardware/hardware-page.tsx), [hardware-comparison-screen.tsx](../../../src/presentation/components/hardware-comparison-screen.tsx), [hardware-draft.spec.ts](../../../test/e2e/hardware-draft.spec.ts), [hardware-apply.spec.ts](../../../test/e2e/hardware-apply.spec.ts), [platform-tabs.tsx](../../../src/presentation/components/platform/platform-tabs.tsx), [format.ts](../../../src/presentation/view-models/format.ts), [experiments.spec.ts](../../../test/e2e/experiments.spec.ts), [decimal-text.test.ts](../../../test/unit/presentation/view-models/decimal-text.test.ts).
- **신규 제안 파일:** `src/presentation/enterprise/alternative-screen.tsx`, `src/presentation/enterprise/cost-screen.tsx`, `src/presentation/enterprise/operations-screen.tsx`.
- **이어받는 TC 작업:** TC3-8, TC4-5, TC5-8
- **RED — 먼저 검증할 실패:** 부분 TCA를 총액으로 표시하거나 기준이 다른 최저가를 강조하는 경우를 시험합니다. 분기를 순차 과정으로 그리거나, 효과를 중복 채택하거나, 공수 시간을 현금 절감으로 표시하는 경우도 확인합니다.
- **GREEN — 구현 순서:** S03 대안과 S04 근거 행을 고정 대상에 연결합니다 → S05 수요/재투입·결과 정의·미확인 상태를 구현합니다 → TC3-8/4-5/5-8의 기존 TCA·공급·Goodput 범위를 탭/상세에 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 같은 선택의 화면·API·고정 실행이 일치하고 미리보기/채택/기록이 구분되는지 검증합니다. 화면 계획 03의 키보드·모바일 조건을 따릅니다.
- **주담당 수용 기준:** T04, C10, UX01, UX03, UX05, UX06, UX09, EE-UX-04, EE-UX-13, EE-UX-14
- **보조 검증 기준:** UX04, UX08
- **제안 시험 경로:** `test/e2e/enterprise/proposed-cash-period-cost-consistency.spec.ts`, `test/e2e/enterprise/proposed-demand-policy-and-unserved-work.spec.ts`, `test/e2e/enterprise/proposed-redeployment-plan-and-observation.spec.ts`, `test/e2e/platform/proposed-economic-evaluation.spec.ts`, `test/e2e/proposed-goodput.spec.ts`, `test/e2e/proposed-provider-comparison.spec.ts`, `test/e2e/proposed-tca-ledger.spec.ts`

### E07-4 S06 공유 자원, S07 계약·현금

- [ ] **E07-4 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E04-6. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** S06/S07의 원천·배부·지급·약정·자본·할인 평가 DTO와 현재 접근 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx).
- **신규 제안 파일:** `src/presentation/enterprise/resource-screen.tsx`, `src/presentation/enterprise/contract-screen.tsx`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 배부 감소를 절감으로 표시하거나 신규 S를 운영 중으로 표시하는 경우를 시험합니다. 선납 잔액을 환급으로, 기간 밖 잔존을 현금으로, 미확인 할인 평가를 0으로 표시하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 자원·계약 상세에 원천 근거를 연결합니다 → 약정 소비·구매/임대·현금/기간 원가·NPV 패널을 명세대로 구현합니다 → 필수 정책이 없으면 해당 결과만 보류합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 월별 300/100/100만·선납 잔액·자본 800/1680/960만·할인 oracle를 별도 scope로 표시하고 권한 없는 파생값을 보내지 않습니다.
- **주담당 수용 기준:** EE-UX-08
- **보조 검증 기준:** EE-FLOW-06, EE-FLOW-07, EE-UX-04
- **제안 시험 경로:** `test/e2e/enterprise/proposed-contract-transition-timeline.spec.ts`

### E07-5 S08 투자 조합, S09 고정 검토·승인

- [ ] **E07-5 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E05-6. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** S08의 편집/미리보기/고정과 S09의 선택/승인/예산 연결 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx).
- **신규 제안 파일:** `src/presentation/enterprise/portfolio-screen.tsx`, `src/presentation/enterprise/review-screen.tsx`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** S 자동 구매, 선택 즉시 승인, 상태 모순, 고정값 편집, stale 미리보기 고정과 중복 재전송을 시험합니다. 모바일의 작은 가로 표도 확인합니다.
- **GREEN — 구현 순서:** 후보와 제약·저장 조합·근거의 확정 배치를 구현합니다 → 모바일은 미리보기 후 확인 화면에서 고정합니다 → 선택 이유·한도 승인·예산 연결을 서로 다른 명령과 버튼 상태로 처리합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** S08/S09와 K02/K04/K07, ACS/BCS 합계·품질 미확인·고정 불변·충돌 시 입력 보존을 실제 브라우저에서 검증합니다.
- **주담당 수용 기준:** EE-UX-03, EE-UX-07
- **보조 검증 기준:** EE-UX-01
- **제안 시험 경로:** `test/e2e/enterprise/proposed-draft-preview-run-approval-states.spec.ts`, `test/e2e/enterprise/proposed-portfolio-dependency-preview.spec.ts`

### E07-6 S10 실적·후속, S11 상품 제공 조건

- [ ] **E07-6 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E06-4, E06-6. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** S10 수입/정정/후속과 S11 정책/수익의 응답·행 오류·명령 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx), [actuals-page-client.tsx](../../../src/app/projects/[projectId]/actuals/actuals-page-client.tsx), [platform-tabs.tsx](../../../src/presentation/components/platform/platform-tabs.tsx), [actuals-page-client.test.tsx](../../../test/unit/presentation/platform/actuals-page-client.test.tsx), [budget-actuals.spec.ts](../../../test/e2e/platform/budget-actuals.spec.ts).
- **신규 제안 파일:** `src/presentation/enterprise/actuals-screen.tsx`, `src/presentation/enterprise/commercial-plan-screen.tsx`.
- **이어받는 TC 작업:** TC6-9
- **RED — 먼저 검증할 실패:** 미입수를 0 절감으로 표시하거나 자료 등록을 재무 확인으로 확정하는 경우를 시험합니다. 일부 기간을 연간 효과로, 예정 상품 차액을 실매출로 표시하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 기존 실적 preview/confirm/replace와 새 typed 자료를 연결합니다 → 측정 계획·가치 초안·재무 확인·새 평가를 분리합니다 → 상품 한도/지원/환불·수요 민감도와 권한을 표시합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** TC6-9를 포함해 업로드 오류/수정/정정/기간 선택/새 평가와 K09 재시도 후 초안 보존을 검증합니다.
- **주담당 수용 기준:** V11, UX10
- **보조 검증 기준:** C10
- **제안 시험 경로:** `test/e2e/platform/proposed-economic-evaluation.spec.ts`

### E07-7 K01~K09, 입력 폼·근거 drawer·확인 dialog

- [ ] **E07-7 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E07-1 및 연결 유스케이스. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** K01~K09의 상태 enum·오류 응답·권한별 허용 자료·폼 저장 계약이 준비돼 있어야 합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx).
- **신규 제안 파일:** `src/presentation/enterprise/components/evidence-state.tsx`, `src/presentation/enterprise/components/conflict-dialog.tsx`, `src/presentation/enterprise/components/dependency-preview.tsx`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 로딩 중 이전값을 현재 결과로 표시하거나 숨긴 배경에 민감 금액을 남기는 경우를 시험합니다. ESC 후 초점 유실, 복구 버튼의 파괴적 초기화, 철회 근거의 자동 재평가도 확인합니다.
- **GREEN — 구현 순서:** 공통 문맥과 개별 오류를 분리한 상태 컴포넌트를 구현합니다 → drawer/dialog/확인 폼에 접근 가능한 이름·초점 복원을 연결합니다 → 현재 데이터와 허용된 과거 데이터의 출처를 표시합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 실제 컴포넌트 시험과 연결 화면의 E2E를 구분합니다. 동일 로딩/권한 컴포넌트의 증거는 재사용하되 화면별 자료 노출 반례는 유지합니다.
- **주담당 수용 기준:** U02, UX04, UX07, UX14, EE-UX-05, EE-UX-12
- **보조 검증 기준:** A01, A10, T04, V11, U03, UX01, UX05, UX13, EE-FLOW-02, EE-FLOW-05, EE-FLOW-10, EE-UX-06, EE-UX-11, EE-DATA-11, EE-SYS-12
- **제안 시험 경로:** `test/e2e/enterprise/proposed-enterprise-error-recovery.spec.ts`, `test/e2e/enterprise/proposed-enterprise-value-and-access-states.spec.ts`, `test/e2e/platform/proposed-operational-evidence.spec.ts`, `test/e2e/proposed-goodput.spec.ts`, `test/e2e/proposed-tca-accessibility.spec.ts`, `test/e2e/proposed-tca-workflow.spec.ts`

### E07-8 P01 출력, 모바일 11개, 접근성·반응형

- [ ] **E07-8 검증 완료**
- **책임 역할:** 프런트엔드. **현재 상태:** planned.
- **연결 선행:** E07-2~E07-7. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 11개 화면의 동작 연결과 고정 보고 DTO가 준비돼 있어야 합니다. 최종 공유/복원 통합은 TC 순서대로 후속 검증합니다.
- **기존 연결 파일:** [app-services.ts](../../../src/app/app-services.ts), [shell-client.tsx](../../../src/app/shell-client.tsx), [scenario-store.tsx](../../../src/presentation/state/scenario-store.tsx), [nav-rail.tsx](../../../src/presentation/components/nav-rail.tsx), [tokens.css](../../../src/presentation/styles/tokens.css), [scroll-region.tsx](../../../src/presentation/components/scroll-region.tsx), [evidence-drawer.tsx](../../../src/presentation/components/evidence-drawer.tsx), [layout.spec.ts](../../../test/e2e/layout.spec.ts), [report.spec.ts](../../../test/e2e/report.spec.ts), [verification-captures.spec.ts](../../../test/e2e/platform/verification-captures.spec.ts).
- **신규 제안 파일:** `src/presentation/enterprise/print-review.tsx`, `src/presentation/enterprise/enterprise-responsive.css`.
- **이어받는 TC 작업:** TC7-4
- **RED — 먼저 검증할 실패:** 390px에서의 넘침·표머리 유실·200% 확대 시 잘림·키보드 이동 제한을 시험합니다. 인쇄물의 숨긴 민감값과 모바일에서 다른 범위의 금액이 보이는 경우도 확인합니다.
- **GREEN — 구현 순서:** 확정한 11개 모바일 화면과 상세 패널을 구현합니다 → P01은 같은 고정 평가와 현재 권한으로만 생성합니다 → 필수 5개 해상도와 중간 768px, 키보드·확대·reduced motion을 검증합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** TC7-4는 TC7-3 보고/공유 통합 뒤에 최종 판정합니다. 정적 이미지 비교와 DOM/접근성 시험 증거를 분리합니다.
- **주담당 수용 기준:** U01, U03, U04, U05, U06, EE-UX-10, EE-UX-11
- **보조 검증 기준:** C01, C06, C07, C09, UX02, UX03, EE-UX-04, EE-UX-09, EE-DATA-10, EE-SYS-04, EE-SYS-11, EE-VERIFY-01, EE-VERIFY-07
- **제안 시험 경로:** `test/e2e/enterprise/proposed-enterprise-accessibility.spec.ts`, `test/e2e/enterprise/proposed-frozen-screen-report-export-parity.spec.ts`, `test/e2e/proposed-tca-accessibility.spec.ts`, `test/integration/http/proposed-economic-export.test.ts`

### E08-1 공통 fixture·180개 기준의 실제 시험 파일 연결

- [ ] **E08-1 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** E01-2부터 병행. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 180개 기준의 원문·담당·fixture·독립 oracle·증거 위치와 TC52의 추적 관계가 준비돼 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts), [benchmark-sample-selection.json](../../../docs/design/tca-clustermax/evidence/benchmark-sample-selection.json).
- **신규 제안 파일:** `test/support/enterprise/oracles.json`, `docs/operations/enterprise-ai-economics/acceptance-evidence.csv`.
- **이어받는 TC 작업:** TC1-7
- **RED — 먼저 검증할 실패:** 누락 ID·중복 주담당·값 변경을 검출합니다. 존재하지 않는 시험을 passed로 표시하거나 구현 함수를 oracle에 재사용하는 경우도 확인합니다.
- **GREEN — 구현 순서:** TC90+EE90 기준을 개별 E 작업과 실제 시험에 연결합니다 → 시험 파일은 같은 책임의 반례로 묶되 기준 ID는 보존합니다 → TC1-7의 공통 fixture를 초기에 구현하고 후속 증거를 누적합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 기준 전체의 pending/verified 상태와 작업의 contract_ready/implemented/verified 상태를 별도로 대사합니다.
- **주담당 수용 기준:** EE-VERIFY-02, EE-VERIFY-04, EE-VERIFY-08
- **보조 검증 기준:** A06, EE-VERIFY-01
- **제안 시험 경로:** `test/integration/application/enterprise/proposed-acceptance-delivery-coverage.test.ts`, `test/integration/application/platform/enterprise/proposed-independent-work-package-contracts.test.ts`, `test/unit/domain/enterprise/proposed-enterprise-independent-oracles.test.ts`

### E08-2 기존 프로젝트·계산·예산·실적 회귀와 전사 통합

- [ ] **E08-2 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** 연결 유스케이스. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 각 연결의 실제 어댑터·유스케이스·고정 fixture가 준비돼 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts), [export-stored-run.ts](../../../src/application/platform/use-cases/calculations/export-stored-run.ts), [result-table.ts](../../../src/application/platform/calculation/result-table.ts), [public-links.ts](../../../src/application/platform/use-cases/sharing/public-links.ts), [stored-report.tsx](../../../src/presentation/components/platform/stored-report.tsx), [backup.ts](../../../src/infrastructure/db/backup.ts), [data-integration-restore.test.ts](../../../test/integration/db/data-integration-restore.test.ts), [package.json](../../../package.json), [acceptance-implementation.csv](../../../docs/plans/tca-clustermax/acceptance-implementation.csv), [cross-organization.spec.ts](../../../test/e2e/platform/cross-organization.spec.ts).
- **신규 제안 파일:** `test/integration/enterprise/end-to-end-evaluations.test.ts`, `test/integration/enterprise/export-backup-roundtrip.test.ts`.
- **이어받는 TC 작업:** TC7-3, TC7-6
- **RED — 먼저 검증할 실패:** 구형 계산/예산의 회귀, 동일 보고의 hash 불일치, 백업 복원 누락을 시험합니다. 공유 링크의 신형 원문 노출과 미지원 형식을 삭제해 fallback하는 경우도 확인합니다.
- **GREEN — 구현 순서:** 순수 계산→저장→HTTP→화면→보고 연결을 분리해 검증합니다 → TC7-3의 동일 실행 보고/CSV/공유/복원을 검증합니다 → TC7-6의 기존 회귀와 신규 전체 기준을 대사합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 실제 응답·DB 행·fingerprint·허용 다운로드와 복원 후 재현을 기록합니다. 현재 앱이 실행 가능한 상태와 새 기능의 완료를 혼동하지 않습니다.
- **주담당 수용 기준:** EE-VERIFY-03
- **보조 검증 기준:** C02, UX12, EE-MODEL-02, EE-MODEL-10, EE-UX-02, EE-SYS-01, EE-SYS-08
- **제안 시험 경로:** `test/integration/application/platform/enterprise/proposed-enterprise-legacy-regression.test.ts`

### E08-3 조직 격리·권한·공개 출력·재전송·동시성 반례

- [ ] **E08-3 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** E01-4, E05-5. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 역할·조직·mode, 동시성 실행 환경과 변경 명령이 준비돼 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts).
- **신규 제안 파일:** `test/integration/enterprise/access-replay-concurrency.test.ts`, `test/integration/enterprise/derived-output-privacy.test.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 다른 조직·권한 회수·중복 요청·stale head의 반례를 작성합니다. 같은 키에 다른 본문을 보내는 경우, 동시 요청으로 한도를 초과하는 경우, 비공개 비용의 역산도 확인합니다.
- **GREEN — 구현 순서:** API/유스케이스의 직접 호출과 내보내기를 같은 정책으로 검증합니다 → 2개 독립 DB 연결의 충돌·rollback과 최종 한도 보존을 확인합니다 → 로그·감사·CSV 수식 문자와 권한별 projection을 검사합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 공개 1800만원 수익과 비공개 비용의 차액/순위가 노출되지 않고 GET 전후 업무 테이블이 동일하다는 증거를 남깁니다.
- **주담당 수용 기준:** EE-VERIFY-05
- **보조 검증 기준:** C04, C07, EE-DATA-09, EE-DATA-10, EE-SYS-04, EE-SYS-11
- **제안 시험 경로:** `test/integration/db/enterprise/proposed-enterprise-correction-revocation-concurrency-restore.test.ts`

### E08-4 실제 브라우저 11화면·공통 상태·모바일 흐름

- [ ] **E08-4 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** E07-8. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 실제 page/API/테스트 DB와 browser fixture가 연결돼 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts).
- **신규 제안 파일:** `test/e2e/enterprise-decision-journeys.spec.ts`, `test/e2e/platform/enterprise-permissions.spec.ts`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 복귀/계정 변경/느린 응답/충돌/재시도/직접 URL/확대/모바일에서 정상 흐름만 통과하는 허점을 시험합니다.
- **GREEN — 구현 순서:** J01~J10 여정과 S01~S11·K01~K09·P01을 연결합니다 → 로컬 합성 fixture를 seed하고 승인/선택/실적 단계를 실제로 클릭합니다 → request/DB/assertion/스크린샷을 같은 실행 ID로 묶습니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 정적 PNG를 스크린샷 검증 통과로 사용하지 않습니다. 일반 E2E와 인증 플랫폼 E2E의 실행 환경·미실행 사유를 구분합니다.
- **주담당 수용 기준:** EE-VERIFY-01
- **보조 검증 기준:** U01, U02, U03, U04, UX02, EE-UX-11, EE-VERIFY-07
- **제안 시험 경로:** `test/e2e/enterprise/proposed-enterprise-journeys.spec.ts`

### E08-5 성능 계측·인덱스·pagination·큰 자료 수입

- [ ] **E08-5 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** E08-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 관측할 목록·평가·수입의 fixture 크기와 cold/warm 측정 절차가 준비돼 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts), [check-client-bundle.mjs](../../../scripts/check-client-bundle.mjs), [check-static-routes.mjs](../../../scripts/check-static-routes.mjs), [mutation-replay-permissions.test.ts](../../../test/integration/http/mutation-replay-permissions.test.ts), [container.ts](../../../src/infrastructure/config/container.ts).
- **신규 제안 파일:** `test/performance/enterprise-benchmarks.ts`, `src/infrastructure/db/repositories/enterprise-page-cursor.ts`.
- **이어받는 TC 작업:** TC7-5
- **RED — 먼저 검증할 실패:** 다른 필터의 cursor 재사용, 같은 정렬 시각의 중복/누락, 권한 cache의 누출을 시험합니다. 대량 수입 시 메모리 사용 급증과 평가 중 외부 호출 대기도 확인합니다.
- **GREEN — 구현 순서:** cursor의 정렬/필터/조직/mode fingerprint를 검사합니다 → 고정 환경의 30개 표본에서 p50/p95·쿼리 수·메모리·응답 크기를 기록합니다 → 기존 TC 성능 기준과 비교해 인덱스/페이지/배치 크기를 조정합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 기기·브라우저·dataset·cold/warm·원시 표본이 있어야 성능 통과로 판정합니다. 측정 전에 새 큐/캐시 서비스를 필수 도입하지 않습니다.
- **주담당 수용 기준:** EE-SYS-10, EE-VERIFY-07
- **보조 검증 기준:** 후속 통합 검증에서 해당 입력·출력의 연결을 확인합니다.
- **제안 시험 경로:** `test/integration/application/enterprise/proposed-enterprise-performance-and-rendering-evidence.test.ts`, `test/integration/application/platform/enterprise/proposed-enterprise-job-failure-retry-cancel.test.ts`

### E08-6 추가 스키마 이행·복원 연습·운영 체크 문서

- [ ] **E08-6 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** E01-6, E08-2. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 추가 SQL·reader/writer gate·복원 시험 DB·배포 revision 대응표가 준비돼 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts).
- **신규 제안 파일:** `docs/operations/enterprise-ai-economics/migration-rehearsal.md`, `docs/operations/enterprise-ai-economics/recovery-runbook.md`.
- **이어받는 TC 작업:** 전사 확장 책임입니다. 관련 TC 계산·권한 계약은 해당 포트로 재사용합니다.
- **RED — 먼저 검증할 실패:** 새 writer를 끌 때 reader도 사라지거나, 기존 migration을 수정하거나, 불완전 backfill 후 강제 연결하는 경우를 시험합니다. 구버전 rollback으로 새 결과를 열람할 수 없는 경우도 확인합니다.
- **GREEN — 구현 순서:** 새 DB와 기존 자료가 있는 DB에서 이행/복원을 연습합니다 → reader 유지→writer 검증→기능 활성의 순서를 기록합니다 → 운영 중지 시 새 쓰기만 막고 과거 실행·감사·승인을 보존합니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** 파괴적 down migration 없이 복원 가능한 앱/DB 상태와 미실행 운영 조건을 기록합니다. 실제 운영 변경은 승인 후에 수행합니다.
- **주담당 수용 기준:** EE-SYS-09
- **보조 검증 기준:** EE-VERIFY-05
- **제안 시험 경로:** `test/integration/db/enterprise/proposed-enterprise-reader-writer-restore.test.ts`

### E08-7 공통 Quality Gate·사용자 화면 확인·운영 반영 검토

- [ ] **E08-7 검증 완료**
- **책임 역할:** 검증·운영. **현재 상태:** planned.
- **연결 선행:** E08-3~E08-6. 전체 완료가 아닌 필요한 계약 준비 여부를 확인합니다.
- **착수에 필요한 산출물:** 보안·E2E·성능·이행 증거와 TC52/EE 기준의 대사가 끝나 있어야 합니다.
- **기존 연결 파일:** [application.ts](../../../test/support/application.ts), [db.ts](../../../test/support/db.ts), [vitest.config.mts](../../../vitest.config.mts), [playwright.config.ts](../../../playwright.config.ts), [playwright.platform.config.ts](../../../playwright.platform.config.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts), [platform-runbook.md](../../../docs/operations/platform-runbook.md), [decision-workflow-release-review.md](../../../docs/operations/decision-workflow-release-review.md), [backup.ts](../../../src/infrastructure/db/backup.ts), [db-restore-check.ts](../../../scripts/db-restore-check.ts).
- **신규 제안 파일:** `docs/operations/enterprise-ai-economics/release-review.md`, `docs/operations/enterprise-ai-economics/acceptance-evidence.csv`.
- **이어받는 TC 작업:** TC7-7
- **RED — 먼저 검증할 실패:** 미실행 명령을 passed로 표시하거나 보조 작업의 국소 시험만으로 기준 전체를 verified로 표시하는 경우를 검출합니다. 모든 화면 검토를 합성 계산만으로 대체하는 누락도 확인합니다.
- **GREEN — 구현 순서:** 공통 품질 명령 11개와 원래 TC 순서의 최종 검증을 수행합니다 → 남은 운영·접근성 사용자 확인·고객 효과를 별도 수준으로 기록합니다 → 실제 변경·migration·복구·위험과 검증을 운영 반영 검토서에 모읍니다.
- **REFACTOR:** 계산은 도메인, 현재 권한·개정 해석은 유스케이스, 저장·외부 처리는 어댑터에 둡니다. 실제로 변경한 경로의 중복을 정리하고 동일 반례·관련 기존 회귀를 다시 확인합니다.
- **완료 증거:** TC7-7과 180개 기준의 증거를 연결한 검토서를 제공하고 승인 후 push/운영 반영을 수행합니다. 계획 수립만으로 새 자동화나 실행 목표를 만들지 않습니다.
- **주담당 수용 기준:** EE-VERIFY-06
- **보조 검증 기준:** EE-VERIFY-02
- **제안 시험 경로:** `test/integration/application/enterprise/proposed-delivery-evidence-states.test.ts`

## 3 상태와 증거 기록

2026-10-10 사용자가 중단된 구현의 재개를 지시했습니다. E03-1의 고정 작업량 연결 seed/HTTP 재검증과 E07-3·E07-6의 공급 가격 UI 연결을 이어갑니다. [재개 기록](../../operations/enterprise-ai-economics/resume-20261010/README.md)에 수정·RED/GREEN·실제 브라우저 결과를 구분해 기록합니다. 사용자 승인으로 시험 누적 상한은 8GiB이며 최소 여유 16GiB와 기존 자료 보존 조건은 유지합니다. 하위 국소 시험 통과만으로 상위 작업의 검증 완료 체크박스를 변경하지 않습니다.

- [x] E03-1 국소 연결: 새 동일 범위 seed의 실제 HTTP·브라우저 저장, TC 고정·재방문과 이전 결과 보존을 확인했습니다.
- [x] E07-3·E07-6 국소 연결: 공급 가격→원장/TC/상품 원가의 실제 브라우저와 화면 결함 5개 회귀를 확인했습니다.
- [x] 상품 일반 정정의 공급 참조 보존·현재 읽기 실패의 파생값 제거와 TC 재방문 복원을 RED→GREEN으로 확인했습니다. 상품/공급 화면 7개, TC 관련 20개 회귀는 별도 실행 기록입니다.
- [x] S07·TC/CSV·업무 연결 3개 브라우저 재검증과 별도 정상 승인·공급 소비 2개 여정을 확인했습니다. 전체 11화면 완료 판정은 아닙니다.
- [ ] P06 정상 투자 승인과 공급 고정 입력의 연결 및 정정 후 불변 검증을 완료합니다.
- [ ] 최신 전체 품질 결과와 원래 180개 기준을 최종 대사합니다.

Notes & Learnings: 전체 재시험은 8,245 PASS/실패 0/보류 48이지만 애플리케이션 87.32%·인프라 79.37%의 분기 커버리지 미달로 명령은 실패했습니다. 현재 상세 조회와 고정 참조·파생값의 생명주기를 함께 검증하고, 기존 기록의 단위 시험 통과를 최종 품질 통과로 확대하지 않습니다.

작업 상태는 [execution-ledger.csv](execution-ledger.csv)에, 기준별 주담당·보조·fixture·oracle는 [acceptance-task-map.csv](acceptance-task-map.csv)에 기록합니다. 기준 원문은 TC·EE 원본 CSV가 우선합니다. 제안 시험 경로 127개를 반드시 127개 파일로 만들 필요는 없습니다. 실제 시험 경로·실행 커밋·명령·환경·결과·증거를 채운 뒤에만 해당 기준을 verified로 바꿉니다.

원래 [TC52 작업](tc-work-package-map.csv)의 완료 체크와 기준 180개의 완료 상태도 별도로 대사합니다. 주담당 구현이 끝났어도 보조 증거가 없으면 기준은 pending입니다. 코드·DB·API·브라우저·운영·고객 효과는 서로 다른 증거 수준이며 정적 시안 승인으로 대체하지 않습니다.
