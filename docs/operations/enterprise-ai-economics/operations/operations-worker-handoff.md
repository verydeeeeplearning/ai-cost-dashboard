# 운영 E03-5/6 leaf 인계

2026-10-07 Windows 전용 운영 worktree의 서버 leaf를 구현했습니다. 상태는 `leaf_ready`이며, 번호 migration·조립·화면·고객 인수의 최종 판정은 각 소유자의 후속 증거가 필요합니다. 수용 기준별 pass/unrun과 합성/실제 실행 경계는 [operations-worker-acceptance.csv](operations-worker-acceptance.csv)에 기록했습니다.

## 작업 위치와 전달 순서

- worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-operations`
- branch: `codex/windows-enterprise-operations`
- 기준선: `c1e47040eaeb888bcbaa8efb6ca94b6555edcc9c`
- leaf 계약 checkpoint: `975afbddbb86f0c7e00ec73cb0e016d33f15f72a` (통합 담당의 복제 `769e030`)
- 공통 감사/capability: `f6cde32a7614113e5d39dfd4398d8c8932db563f`; 이 checkout의 로컬 복제는 `ff12d1ee46a015077fff5ac38d3597ba977a0cc9`입니다. conflict는 통합 담당 지시에 따라 진행 기록을 공통 blob으로 보존하고 server-container에는 operations flag 한 줄만 연결했습니다.
- 공통 운영 소스: `a3e9d770b80df81973b54fd47e91b7a8f8f83e19`의 아래 3개 blob을 선택 반영했습니다. 넓은 cherry-pick은 `git reset --keep ff12d1e`로 해제했으며, 진행 중 소유 파일 6개의 SHA256이 유지된 것을 확인했습니다.
- 최종 전달은 checkpoint 다음의 **소유 leaf 변경 커밋만** cherry-pick합니다. 통합 담당이 가진 a3의 소스와 0033 연결을 사용합니다. 최종 SHA는 부모에게 전달한 완료 메시지의 `git rev-parse HEAD` 결과입니다.

최종 소유 커밋에서 제외하고 작업 사본에 남긴 공통 파일은 `src/infrastructure/db/enterprise-operating-unit-of-work.ts`, `src/infrastructure/db/schema/enterprise-operations.ts`, `src/infrastructure/enterprise/operating-audit-recorder.ts`입니다. 번호 SQL, journal, schema index, backup, 공통 운영 시험과 공식 progress는 통합 담당의 상태를 사용합니다. 이전 investments worktree는 수정하지 않았습니다.

## 구현과 실제 실행 경계

모델·수요 정책·재투입 계획에 서버 ID/시각/actor/hash를 붙이고, 고정 서비스/공수/근거/계산 참조를 typed 저장소로 확인합니다. 고정 개정과 사건은 SQL에서 불변이며 head+generation CAS로 정정합니다. 역할별 원천 용량을 고정하고, 다른 계획과 겹친 기간의 예약을 확인합니다. 조직 lock 다음 모델 head의 의미값을 유지하는 행 버전 guard를 사용해 오래된 repeatable-read writer가 DB 재시도로 돌아가도록 합니다.

조회는 `readSnapshot`의 조회 포트와 현재 read 권한을 사용합니다. 저장은 같은 transaction의 current-access/source/evidence/audit/idempotency를 사용합니다. 현재 process 권리가 회수되어도 read 권리가 남은 과거 고정 자료는 읽을 수 있습니다. 새 민감도 계산과 저장에는 현재 process 권리가 필요합니다. 합성 감사 실패는 실제 감사 append 후 발생시켜 전체 rollback을 확인했습니다.

월 고유 문의 20000건의 순공수는 q70%에서 5200분, q60%에서 -4800분, q64.8%에서 0분입니다. `human_time_threshold`와 `financialBreakEven: not_evaluated`를 구분합니다. 수요 한도는 거부·대기·대체량을 보존하며 `operationallyApplied: false`입니다. 재투입의 계획/배정 확인/실행/관측은 각기 별도 사건·감사로 저장합니다. 합성 관측은 `actualResultStatus: not_observed`입니다.

시험은 실제 Drizzle 운영 UoW/repository, typed 측정·근거·서비스·계산 run, 공통 등록 감사 사전과 격리 PGlite를 사용합니다. 업무 자료와 가격·환율 조건은 명시한 demo 합성 fixture입니다. 실제 고객 공수·실행 증거, 공개 시장 가격 조회, 외부 모델 호출은 이 시험에서 사용하지 않았습니다. 실행 reader 기본값은 null이며 실제 관측을 활성화하려면 고객 모드의 비합성 관측 공수와 별도 typed 고정 실행 proof가 필요합니다.

## HTTP factory 연결 계약

`createEnterpriseOperationsRoutes`는 `OperatingUnitOfWork`, hasher/ids, operations capability, 실제 감사 callback, currentActor와 공통 mutation dependencies를 받습니다. 11개 handler의 기본 경로는 `/api/organizations/:organizationId/enterprise`입니다.

| handler            | method | suffix                                  |
| ------------------ | ------ | --------------------------------------- |
| modelCreate        | POST   | `/operating-models`                     |
| modelRevise        | POST   | `/operating-models/:recordId/revisions` |
| modelRead          | GET    | `/operating-models/:recordId`           |
| demandCreate       | POST   | `/demand-policies`                      |
| demandRevise       | POST   | `/demand-policies/:recordId/revisions`  |
| demandRead         | GET    | `/demand-policies/:recordId`            |
| redeploymentCreate | POST   | `/redeployment-plans`                   |
| redeploymentRead   | GET    | `/redeployment-plans/:recordId`         |
| eventAppend        | POST   | `/redeployment-plans/:recordId/events`  |
| sensitivity        | POST   | `/operating-models/sensitivity`         |
| list               | GET    | `/services/:serviceId/operations`       |

읽기는 `dataMode`와 선택 `revisionId` query를 사용하며 중복 query를 거부하고 `Cache-Control: private, no-store`를 반환합니다. 모든 body는 strict schema입니다. 수정/사건은 `expectedRevisionId`와 `expectedGeneration`을 요구합니다. sensitivity는 저장 없는 read-only/idempotencyExempt 명령입니다. 운영 flag는 공통 `ENTERPRISE_OPERATIONS_WRITES_ENABLED`이고 기본 false입니다.

시험의 감사 callback은 애플리케이션 `recordOperatingAudit`를 실제 `tx.audit`에 연결합니다. 공통 `recordEnterpriseOperatingAudit`도 같은 사전·필드를 쓰므로 최종 composition에서는 한 구현을 재사용하면 됩니다. 운영 row/원문·공수·금액을 감사 details에 복사하지 않습니다.

## 검증 기록

최초 RED는 새 운영 domain import가 없어 실패한 1 suite/0 tests였습니다. checkpoint GREEN은 소유 2파일/4시험입니다. 추가 고정 실행 반례에서 기대 HTTP 상태를 공통 `responses.ts`와 대사했습니다: 분류 검증 누락은 409 `VALIDATION_REQUIRED`, 결과 해시 위조는 500 `INTEGRITY_VIOLATION`, 단계 건너뛰기/실행 누락/위조 target은 422입니다. 거부된 요청은 사건을 저장하지 않습니다.

최종 owning 결과는 2026-10-07T22:19:47 UTC 시작 실행에서 30.12초에 완료했습니다. 소유 시험 3파일/25시험과 직접 관련 기존 회귀 7파일/46시험을 함께 실행했습니다.

| 검사            | 결과/범위                                                           |
| --------------- | ------------------------------------------------------------------- |
| Vitest          | PASS, 10파일/71시험 (소유25 + 관련46), exit0                        |
| typecheck       | PASS (`tsc --noEmit`)                                               |
| scoped ESLint   | PASS, 소유 TS 14파일, warnings 0                                    |
| Prettier        | PASS, 소유 TS14파일 + 인계 Markdown                                 |
| lint:arch       | PASS, 1346 modules / 6910 dependencies                              |
| db:check        | PASS, 기준선 index/journal 124tables; 운영0033 검증은 포함하지 않음 |
| Graft map/check | PASS wiring graph; 최종 fixture 수정 후 map/check 재확인            |

```powershell
pnpm exec vitest run test/unit/domain/enterprise/operating-revisions.test.ts test/integration/db/enterprise/operating-repository.test.ts test/integration/http/enterprise/operations-api.test.ts test/unit/domain/enterprise/operating-model.test.ts test/unit/domain/enterprise/operating-time.test.ts test/unit/domain/enterprise/demand-policy.test.ts test/unit/domain/enterprise/redeployment-plan.test.ts test/unit/domain/enterprise/sensitivity.test.ts test/unit/domain/goodput/throughput.test.ts test/unit/application/platform/operating-audit-contract.test.ts
pnpm typecheck
pnpm lint:arch
pnpm db:check
pnpm graft:map
pnpm graft:check
```

소유 14개 TS 파일은 domain/2ports/DTO/usecase/parser/repository/HTTP factory와 fixture3/시험3입니다. ESLint는 이 목록을 개별 인자로 `node node_modules/eslint/bin/eslint.js <paths> --max-warnings 0`에 전달했고, Prettier는 같은 목록과 이 Markdown을 검사했습니다. fixture는 `to_regclass`로 table 존재를 확인하여 통합된 0033 뒤에는 별도 DDL을 다시 실행하지 않습니다. 번호 migration이 없는 기준선에서만 소유 `operations-schema.sql`을 실행합니다.

## 소유 산출물 목록

아래 14개 TypeScript 파일을 개별 인자로 국소 ESLint/Prettier에 전달합니다. checkpoint와 최종 후속 커밋에 나뉘어 포함됩니다.

```text
src/domain/enterprise/operating-revisions.ts
src/application/enterprise/ports/operating-repository.ts
src/application/enterprise/ports/operating-unit-of-work.ts
src/application/enterprise/dtos/operating-records.ts
src/application/enterprise/use-cases/enterprise-operations.ts
src/infrastructure/persistence/enterprise-operating-schema.ts
src/infrastructure/db/repositories/enterprise-operating-repository.ts
src/infrastructure/http/routes/enterprise-operations-api.ts
test/support/enterprise-operations-fixtures.ts
test/support/enterprise-operations.ts
test/support/enterprise-operations-sources.ts
test/unit/domain/enterprise/operating-revisions.test.ts
test/integration/db/enterprise/operating-repository.test.ts
test/integration/http/enterprise/operations-api.test.ts
```

checkpoint의 `src/infrastructure/db/schema/enterprise-operations.ts`는 통합 담당이 보강한 a3 공통 blob으로 사용하며 후속 소유 커밋에서는 제외합니다. `docs/operations/enterprise-ai-economics/operations/operations-schema.sql`과 이 인계·인수 CSV가 나머지 소유 자료입니다. 최종 후속 커밋에는 12개 소유 변경 파일을 포함합니다.

## 남은 통합 검증

통합 담당은 0033/journal/index/backup·공통 운영 UoW와 thin Next route/composition을 연결하고 전체 선행 checkout에서 HTTP 회귀를 재실행해야 합니다. UI 담당은 S05에서 저장·재방문·정정·반복클릭·취소·뒤로가기·모바일 흐름을 실제 브라우저로 검증해야 합니다. 실제 고객 실행/실현 효과 인수, 전체 TCA의 임대 정책·효과 채택/원장 연결과 live PostgreSQL 두 connection 경쟁은 미실행입니다. PGlite Promise.all 저장 하나의 결과를 실제 PostgreSQL 동시성 증거로 확대하지 않습니다.

포트3186의 서비스는 시작하지 않았습니다. 격리 시험 DB만 사용했으며 `.data/enterprise-operations`, 다른 서비스/프로세스/DB, 운영 DB·실인증·credentials·전역 설정을 변경하지 않았습니다. push/merge/배포는 실행하지 않았습니다.
