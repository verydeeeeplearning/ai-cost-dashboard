# 업무 매핑 leaf 인수인계

E03-1의 프로젝트 업무 등록, typed 분할 정책, 명시적 서비스 binding과 10개 HTTP factory를 구현했다. 기존 서비스 identity·revision 메서드는 보존했고 양도된 mapping 메서드와 소유 신규 leaf만 변경했다. 등록 수량은 서버 `declared_assumption`, `syntheticDependency: true`이며 고객 관측으로 승격하지 않는다.

- 전용 worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-workload-mapping`
- branch: `codex/windows-enterprise-workload-mapping`
- 기준선: `770df0420c13bdc138cd19fd326a0ff3c5839969`
- 공통 capability/audit 수신: `9db75a8` → 로컬 `118cebb`
- typed leaf checkpoint: `f25dddce5c2c8628cfb11607e42a26f9e2ba7941` → 통합 `f10fced`
- 최종 leaf SHA는 문서를 포함한 로컬 commit 후 부모에게 전달한다. 자신의 SHA를 파일에 재기입해 별도 commit을 만들지 않는다.

## 실제 구현

`WorkloadMappings`는 서버 UUID·actor·revision metadata를 만든다. 실제 고정 시나리오의 조직/프로젝트/개정/head/full input hash/template 존재를 대사한다. 동일 template 이름을 자동 연결하지 않고 별도 프로젝트의 workload UUID 재사용을 거부한다. 보존된 format3 원문 canonical 해시와 현재 정규화 canonical 해시를 확인하며 기존 JSON/해시를 재작성하지 않는다.

분할 정책은 source quantity, fixed service revision, quantity/share/unallocated와 근거를 엄격 저장한다. 여러 서비스에 배부하려면 실제 typed split-policy revision이 필요하고 binding의 모든 행이 그 고정 정책과 같아야 한다. 100 = 60 + 30 + 10, 1 = .6 + .3 + .1은 제품 계산을 재호출하지 않는 독립 기대값이다. 정책은 자체 상위 정책을 참조하지 않으며 과거 고정 개정은 head 교체 후에도 유지한다.

현재 DB 사용자/role, 실제 evidence scope/type/target, source current rights와 서비스 기간을 같은 transaction에서 확인한다. telemetry/labor의 알려진 원단위와 모집단도 등록 quantity와 대사한다. 현재 읽기는 read 권리를 사용하고 과거 자료에 process/internal_report를 소급 요구하지 않는다. 새 저장과 replay에는 현재 read/store/process 및 자료 읽기 역할을 요구한다.

등록 감사 3개는 `recordWorkloadMappingAudit` 단일 callback으로 연결한다. idempotency 부모 UoW 안에서 identity/revision/allocation/audit/완료를 저장하고 failure는 모두 rollback한다. 원문·수량·금액은 audit details에 넣지 않는다.

## 공통 연결 계약

- `DrizzleWorkloadMappingRepository(db, writable=false, sources?: Pick<EnterpriseReadPorts, 'services' | 'evidence'>, now=ISO clock)`
- `DrizzleWorkloadSplitPolicyRepository(db, writable=false, sources?: Pick<BusinessServiceRepository, 'getProjectWorkload' | 'getRevision'>)`
- reader 누락은 fail closed한다. database와 source ports는 같은 transaction이어야 한다.
- 별도 `WorkloadMappingUnitOfWork` read는 workloadMappings `readScenarioSource/getRegistration/getBinding/validateEvidence` 4개, splitPolicies `getById/getRevision/listRevisions` 3개만 노출한다. write는 full typed repositories다.
- common Enterprise UoW 확대, numbered SQL/journal/snapshot/index, strict backup, composition/Next 등록은 통합 담당 소유다.
- worker DDL은 `workload-mapping-schema.sql`이다. 통합의 강화된0034 및 scenario-head composite FK를 대신하지 않는다.

## HTTP 10개 handler

factory: `createWorkloadMappingRoutes`, dependencies: `WorkloadMappingApiDependencies`. 기본 경로는 `/api/organizations/:organizationId/enterprise`다.

| handler           | method/path                                                                    | 입력/출력                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| register          | POST project-workloads                                                         | dataMode + strict fields (project/scenario fixed UUID/head/inputHash/template/quantity/assumptionReason/optional existing workload UUID) → WorkloadRegistration |
| registration      | GET project-workloads/:projectWorkloadId                                       | dataMode + scenarioRevisionId → fixed registration                                                                                                              |
| source            | GET projects/:projectId/scenario-revisions/:scenarioRevisionId/workload-source | dataMode → fixed source metadata/available templates/registered UUIDs; raw JSON 없음                                                                            |
| list              | GET project-workloads/:projectWorkloadId/workload-bindings                     | dataMode + scenarioRevisionId → WorkloadBindingView[]                                                                                                           |
| createBinding     | POST workload-bindings                                                         | dataMode + fields → WorkloadBindingView                                                                                                                         |
| reviseBinding     | POST workload-bindings/:recordId/revisions                                     | fields + expectedRevisionId/expectedGeneration → fixed new revision                                                                                             |
| readBinding       | GET workload-bindings/:recordId                                                | dataMode + optional revisionId → fixed view                                                                                                                     |
| createSplitPolicy | POST workload-split-policies                                                   | dataMode + fields/reason → WorkloadSplitView                                                                                                                    |
| reviseSplitPolicy | POST workload-split-policies/:recordId/revisions                               | fields + expectedRevisionId/expectedGeneration → fixed new revision                                                                                             |
| readSplitPolicy   | GET workload-split-policies/:recordId                                          | dataMode + optional revisionId → fixed view                                                                                                                     |

GET은 private/no-store이며 중복/알 수 없는 query를400으로 거부한다. client actor/hash/scope/observed override는400이다. stale CAS/head/hash는409, source scope mismatch는404, 보존/정책/단위/기간/모집단/권리 부적합은 명시적인 거부다. writer flag 기본false는422다. 모든 binding/policy view에 declared_assumption 또는 legacy_declared 및 syntheticDependency=true를 표시한다. binding view에는 `splitPolicy: { entityId, revisionId } | null`을 포함하여 재방문 시 고정 정책과 정정용 안정 identity를 찾을 수 있다.

## 검증 증거

2026-10-07 UTC 14:36~14:49 Windows Node22/PGlite에서 owning30 + 관련31 = **11파일61시험 PASS**. `test/integration/http/enterprise/workload-mapping-api.test.ts` 21시험, `test/integration/db/enterprise/workload-mapping-repository.test.ts` 2시험, domain4시험, strict parser3시험이다. 관련 business-service repository/usecase/HTTP/domain/schema, service-workload-binding domain, workload audit contract도 통과했다.

RED: 신규 domain import가 없는 상태의 0시험 suite 실패를 확인한 뒤 domain4 GREEN. 신규 DB는 실제 scenario column과 fixture 계약을 고쳐2 GREEN. HTTP는 11 GREEN 후 source scope/typed policy/CAS/head/단위/모집단/기간/customer-mode/rollback 반례를 추가해21 GREEN으로 확인했다. 신규 leaf 시험 경로가 없는 결과를 성공으로 처리하지 않았다.

- `node node_modules/vitest/vitest.mjs run` + 위4 owning/7 related paths: PASS61, exit0.
- `pnpm typecheck`: PASS (현재 소유 코드/전체 타입; 새 secret/env 변경 없음).
- owning19 TypeScript 파일의 ESLint `--max-warnings 0`: PASS.
- owning Prettier code19TS + Markdown/manifest check: PASS.
- `pnpm lint:arch`: PASS 1438 modules/7180 dependencies.
- `pnpm db:check`: PASS 기존131-table baseline. 이 결과는 아직 numbered0034와135-table migration 확인이 아니다. isolated fixture는 table presence를 검사하고0034가 없을 때만 own DDL을 적용했다.
- `pnpm graft:map`: PASS 2088files/9102symbols/35281edges. Graft graph/cache는 commit하지 않았다.

[fixture manifest](workload-mapping-fixture-manifest.json)와 [수용 기준별 판정](workload-mapping-acceptance.csv)에 actual adapter/synthetic data/pass/unrun을 분리했다. 요청/응답은 실제 Request/Response HTTP factory와 같은 tx PGlite 저장소를 사용했다. 운영 Next composition·실로그인·실고객 관측을 검증했다는 뜻은 아니다.

## 최초 leaf의 남은 의존성 (아래 후속 검증에서 갱신)

통합 담당의 production 별도 same-tx UoW,0034/index/strict backup 및 Next/composition 등록 확인을 기다린다. S02 실제 브라우저 저장/재방문/정정/반복/취소/뒤로/모바일은 UI 담당 소유다. EE-FLOW-01의 안건별 과거 실행 전체는 E03-2/E03-7/E07-2 증거가 필요하다. 독립 PostgreSQL 다중 연결 경합, 전체180 기준/전체 Quality Gate, 운영·고객 효과 검증은 미실행이다. 전용3189 서버나 파일 DB는 시작하지 않았고 다른 worktree/process/DB를 변경·종료하지 않았다.

## 소유 변경 파일

- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-acceptance.csv`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-fixture-manifest.json`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-schema.sql`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-worker-handoff.md`
- `src/application/enterprise/dtos/workload-mapping.ts`
- `src/application/enterprise/ports/workload-mapping-repository.ts`
- `src/application/enterprise/ports/workload-mapping-unit-of-work.ts`
- `src/application/enterprise/use-cases/workload-mappings.ts`
- `src/domain/enterprise/workload-mapping.ts`
- `src/infrastructure/db/repositories/business-service-repository.ts`
- `src/infrastructure/db/repositories/workload-mapping-repository.ts`
- `src/infrastructure/db/repositories/workload-mapping-support.ts`
- `src/infrastructure/db/repositories/workload-split-policy-repository.ts`
- `src/infrastructure/db/schema/enterprise-workload-mapping.ts`
- `src/infrastructure/http/routes/enterprise-workload-mapping-api.ts`
- `src/infrastructure/persistence/enterprise-workload-mapping-schema.ts`
- `test/integration/db/enterprise/workload-mapping-repository.test.ts`
- `test/integration/http/enterprise/workload-mapping-api.test.ts`
- `test/support/enterprise-workload-mapping.ts`
- `test/support/workload-mapping-evidence.ts`
- `test/support/workload-mapping-fixtures.ts`
- `test/unit/domain/enterprise/workload-mapping.test.ts`
- `test/unit/infrastructure/enterprise/workload-mapping-schema.test.ts`

## 공통 연결 후속 교차검증

2026-10-07 UTC 15:01 이후 부모 요청으로 공통 `38bc120d65753f43bd1424eee57cbce37d891f6f`를 전용 worktree에 `8cdd1c0`으로 반영했다. 충돌이나 추가 선행이 없었고 기존 `636128d`와 최초 증거를 보존했다. 공통 소스는 직접 수정하지 않았다.

owning fixture의 별도 UoW 조립을 운영 `DrizzleWorkloadMappingUnitOfWork`로 교체하고 번호 없는 fixture DDL 실행을 제거했다. 실제 migration DB에 `workload_split_policies`가 없으면 시험을 실패시킨다. 0034 및 모든 적용 journal의 SHA-256·시각을 대사했고 실제 public 135table 목록을 최신 Drizzle snapshot과 정확히 비교했다. 고정 scenario head의 `(scenario_id, scenario_head_revision_id)` 복합 FK도 확인했다. 후속 migration이 추가되면 전체 journal과 최신 snapshot을 대사하도록 시험을 구성했다.

운영 UoW 기반 기존 owning30/common3 + 신규 owning4 + 관련31 = **13파일68시험 PASS**. 등록·분할 정책·binding·3감사를 HTTP로 저장한 실제 DB의 암호화 백업을 복원했고 call-through spy로 등록/정책/binding strict reader가 실행된 것을 확인했다. 격리 시험 DB에서만 immutable UPDATE 보호를 잠시 내려 자기일치 해시의 미등록 payload 필드를 만든 뒤 보호를 복구했다. 정상 dump와 행/제약 snapshot을 통과한 두 손상 백업(등록/정책)은 strict reader에서 `INTEGRITY_VIOLATION`으로 거부됐다.

전체 typecheck, owning20TS ESLint warning0/Prettier, lint:arch 1440modules/7195dependencies, db:check **135table/no drift**, 전용 문서 형식 검사를 실행했다. 정확한 명령과 원문 증거는 [후속 검증 보고서](workload-mapping-production-cross-check.md)와 [수용 증거](workload-mapping-acceptance.csv)에 기록한다. 최초131table/독립DDL 증거를 이번135table 증거로 소급하지 않는다.

현재 남은 의존성은 Next/composition10경로, S02 실제 브라우저, EE-FLOW-01 전체 안건 이력, 독립 PostgreSQL 경합, 실제 고객·운영이다. 공통 UoW/0034/strict backup의 전용 교차검증은 완료했다. 외부 시스템·운영DB·원본/다른 worktree를 변경하지 않았다.
