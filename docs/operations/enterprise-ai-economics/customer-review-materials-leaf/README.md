# J08 부분 자료 교체·새 평가 application/domain leaf

기준선은 b47dd22e86563113f5f71f88867a38c5469dc838이며, 확정 계약은 ../customer-review-production/material-replacement-leaf-contract.md다. 전용 worktree는 C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-customer-materials, branch는 codex/windows-enterprise-customer-materials다. 초기 생성 receipt와 기존 schemaVersion1 DTO·prepare·hash를 수정하지 않는다. 실제 고객 연동은 CUSTOMER-01~05 보류다.

## 소유 파일과 정확 API

신규 domain은 src/domain/enterprise/customer-review-materials.ts다. 신규 application은 src/application/enterprise/use-cases/revise-customer-review-materials.ts다. 신규 포트는 customer-review-material-repository.ts, customer-review-material-resolver.ts, customer-review-evaluation-dispatcher.ts, customer-review-material-unit-of-work.ts이며 모두 src/application/enterprise/ports/에 있다. 전용 support와 application/domain 시험 3개 파일을 추가했다. common SQL/Drizzle/storage reader/UoW/audit registry/backup/composition/HTTP/Next/UI는 수정하지 않았다.

```ts
const dependencies: CustomerReviewMaterialDependencies = { ids, hasher, unitOfWork }
const revise = new ReviseCustomerReviewMaterials(dependencies)
const evaluate = new EvaluateCustomerReviewMaterials(dependencies)
await revise.execute(context, {
  scope: { organizationId, dataMode: 'customer' }, reviewId, serviceId, period,
  expectedRevisionId: null, expectedGeneration: 0, logicalCommandId,
  changes: [{ requirementKey: 'quality', references: [
    { kind: 'measurement_dataset', revisionId, payloadHash },
  ] }],
})
await revise.read(context, scope, reviewId, materialRevisionId)
await evaluate.execute(context, {
  scope, reviewId, materialRevisionId, expectedGeneration, evaluationKind: 'tca',
  logicalCommandId,
})
await evaluate.read(context, scope, reviewId, evaluationLinkId)
await revise.authorizeReplay(context, input, sameTransactionWritePorts)

await evaluate.authorizeReplay(context, input, sameTransactionWritePorts)
// generic mutation이 이미 tx를 열었다면 세 번째 인자로 같은 leaf write ports를 전달한다.
await revise.execute(context, input, sameTransactionWritePorts)
await evaluate.execute(context, evaluationInput, sameTransactionWritePorts)
// 바깥 mutation commit 이후 성공/replay 응답을 반환하기 직전에 검사한다.
await revise.authorizeResponse(context, scope, reviewId, materialRevisionId)
await evaluate.authorizeResponse(context, scope, reviewId, evaluationLinkId)

```

모든 ID·명령 키는 UUID, 모든 hash는 소문자 SHA256이다. scope는 서버의 조직/customer 범위로 구성한다. client는 고정 자료 kind/revisionId/payloadHash만 제출한다. 금액·관측·제공 필드·합성 해제·권리·승인·resultHash 확장 선언은 거부한다. changes는 요구별 전체 참조 집합을 교체하는 patch이며, 빈 references는 해당 요구의 연결을 제거한다. 제출하지 않은 다른 요구는 이전 연결을 유지한다. 새 revision에서도 유지한 자료를 다시 typed resolve/current process 검사한다.

## 불변 자료 형식과 head

CustomerReviewMaterialRevision은 format=ai-cost-dashboard/customer-review-materials, schemaVersion=1이다. 초기 reviewId/reviewRevisionId, derivedFrom.relationship=audit_only, publicReferences는 고정한다. id, parentRevisionId, generation, createdAt/createdBy/payloadHash를 새로 생성한다. 첫 head는 { revisionId:null,generation:0 }이며, 이후 revision ID와 generation으로 CAS한다. 첫 자료 교체에서 serviceId와 period를 고정하며 이후 교체는 같은 범위로 제한한다. period는 ISO UTC start/end와 요청한 IANA timeZone을 보존한다.

requirements에는 key/disposition/requiredFields/materials/providedFields/missingFields/status가 있다. 서버가 submittedRequirementKeys/unsubmittedRequirementKeys/missingFields/remainingSyntheticDependencies/syntheticDependency/completeness를 산출한다. missingFields는 requirementKey.field 문자열이다. 남은 합성 의존 목록은 아직 교체하지 않은 template 입력 자리와 합성 자료가 제공한 필드를 포함한다. 이 목록은 예시 숫자를 가져왔다는 뜻이 아니다. 숫자는 manifest에 복제하지 않는다. 미입수는 unknown/partial로 보존하며 0으로 채우지 않는다. 일부 자료만 교체한 결과의 syntheticDependency=true 라벨을 유지한다. 모든 요구에 검증된 비합성 자료가 제공된 뒤에도 approvalState=not_approved와 고객 연결 보류는 유지한다.

payloadHash는 payloadHash 필드만 제외한 canonicalJson 전체의 SHA256이다. 초기 문서, 기존 자료 revision, 과거 엔진 문서와 평가 link를 덮어쓰지 않는다. GET은 조회 대상의 고정 manifest/hash를 확인하며 현재 head로 바꾸거나 재계산하지 않는다. 반환값은 별도 객체다.

## Typed resolver의 지원 범위

현재 지원 kind는 tca_ledger/measurement_dataset/commercial_contract/revenue_dataset이며, normalized schemaVersion과 nativeSchemaVersion은 1이다. 알려지지 않은 종류와 native schema는 거부한다. 실제 typed reader는 integration 소유다. port의 resolve 결과는 클라이언트 DTO가 아니다.

ResolvedCustomerReviewMaterial은 reference, 조직/customer, serviceId, period, providedFields, unavailableReason, syntheticDependency, lineage, fixedSources를 반환한다. lineage의 각 조직 자료는 같은 org/customer와 revisionId/payloadHash/syntheticDependency를 가져야 하며 자기 고정 ID/hash를 포함한다. 합성 계보나 synthetic_fixture 원천을 syntheticDependency=false로 지울 수 없다. fixedSources는 정확 EnterpriseEvidenceRef와 rightsRevisionId UUID다. 공개 원천은 scope=public로 보존하고, 조직 원천에 demo 자료를 섞을 수 없다.

providedFields는 field/semantic/path/valueHash/lineageRevisionIds다. valueHash는 단위·모집단을 포함한 검증된 의미 값의 canonical hash이며 계보는 별도로 보존한다. 동일 field에 서로 다른 valueHash가 연결되면 충돌로 거부한다. domain의 CUSTOMER_REVIEW_FIELD_PROOFS registry와 정확히 일치하고 요구의 requiredFields 안에 있어야 한다. 이름만 붙인 field 선언은 공급 증거가 아니다. integration adapter는 원래 strict reader의 bytes/hash/schema/scope 및 실제 의미를 먼저 검증하고 이 증명을 산출해야 한다.

| kind | 허용 field | 의미와 실제 adapter 조건 |
| --- | --- | --- |
| tca_ledger | incrementalCash | lines + 고정 boundary의 같은 기간 incremental cash. 일반 총원가·배부원가·현금과 바꾸지 않는다. 고정 boundary와 line 계보를 포함한다. |
| measurement_dataset | qualityPopulation | populationId 및 고정 정의/코호트/품질 모집단 대사. 표본·미확인 모집단을 전체로 승격하지 않는다. |
| measurement_dataset | acceptedOutcomes | records.outcome.status의 같은 정의·기간 완료/공동 품질 판정. draft·marginal-only·부분 관측을 완료 관측으로 바꾸지 않는다. |
| measurement_dataset | reviewMinutes | records.labor.value의 검증된 검토 역할·phase·단위·기간. 일반 labor row만으로 검토 공수를 선언하지 않는다. |
| commercial_contract | paymentEvents/servicePeriod/terminationTerms | paymentEvents/effectivePeriod/termination의 고정 계약 의미. 실제 업무 연결과 같은 범위를 입증하고 hypothesis/quote/unknown을 체결·확정 지급으로 승격하지 않는다. |
| revenue_dataset | recognizedRevenue/refunds | records.recognized/records.refund의 같은 기간·통화·정의·인식 정책. 불완전 source를 전체 실매출로 바꾸지 않는다. |

각 증명의 정확 semantic/path 문자열은 registry가 원본이다. investmentLimit/dependencies/supportHours는 현재 등록한 typed 의미가 없으므로 missing이다. 지원 종류라도 요구에 유의미한 필드를 제공하지 못하면 providedFields=[]와 SEMANTIC_NOT_PROVIDED/PARTIAL_SOURCE를 반환한다. 잘못된 org/mode/service/기간/hash는 unknown으로 숨기지 않고 거부한다. 계약에 명시 service 연결이 없거나 기간이 다르면 요청 값으로 채우지 않는다. 필요한 고정 typed 연결·projection이 없으면 처리하지 않는다.

requireService(context,target)는 실제 조직/customer 서비스의 존재·읽기 범위를 확인한다. resolve(context,target,reference)는 실제 strict typed reader의 고정 의미를 읽는다. requireCurrentUse(context,target,material,purpose)는 실제 fixed 자료/계보/hash를 대사하고 현재 자료 읽기 권리와 source state를 확인한다. process는 read/process/internal_report를 모두 요구한다. read는 read만 요구하며 과거 입력에 process 권리를 소급 요구하지 않는다. 권리 미확인·거부·만료를 허용으로 바꾸지 않는다. materialResolver와 publicReferences gate의 mock을 server fallback으로 설치하지 않는다.

## 새 고정 엔진 run 연결

CustomerReviewEvaluationDispatcher.freeze(context,{runId,evaluationKind,material})는 기존 실제 TC Result3 또는 Economic1 dispatcher를 동일 DB tx에서 호출하여 지정한 새 runId로 고정 문서를 저장한다. 이미 저장된 ID는 재사용하지 않는다. 기존 engine 저장 API의 UUID 공급이 내부에 있다면 request.runId를 해당 새 저장에 정확히 결합한다. native dispatcher의 권한·quota·capabilities와 고정 재현 규칙을 유지한다. 새 비용/ROI 산식을 leaf에서 구현하거나 demo fixture의 결과를 복사하지 않는다. 입력 부족은 기존 엔진의 unknown/partial 표현을 사용한다. 실제 엔진 입력으로 변환할 수 없는 경우 실제 연결 완료라고 기록하지 않는다.

TC receipt: format=ai-cost-dashboard/result, version=3, engineVersion=tca-1.0.0.
Economic receipt: format=ai-cost-dashboard/economic-evaluation, version=1, engineVersion=enterprise-economic-1.0.0.

CustomerReviewEvaluationRun에는 같은 org/customer/service/period, runId, evaluationKind, inputHash/resultHash, materialRevisionId/materialManifestHash, missingFields/remainingSyntheticDependencies/syntheticDependency/resultState/nextInput이 있다. native inputHash는 엔진 원래 입력을 해시한 값이며 자료 hash를 대신 넣지 않는다. native resultHash도 원래 고정 결과의 hash다. adapter는 엔진 실제 입력 manifest와 전체 고객 자료 manifest 사이의 대응을 입증해야 한다. materialManifestHash는 자료 revision payloadHash와 같다. missingFields 및 합성 의존 목록은 자료 문서와 정확히 대사한다. nextInput은 미입수 필드 목록이며 미입수가 있는데 complete를 반환할 수 없다.

leaf는 freeze 반환 후 readFixed(context,scope,runId)로 실제 같은 tx 저장 run을 읽고 receipt가 동일한지 확인한다. readFixed는 실제 strict TC/Economic reader와 고정 입력 manifest를 대사하는 어댑터이며 현재 read를 요구한다. fake receipt echo는 production 연결 증거가 아니다.

CustomerReviewEvaluationLink: format=ai-cost-dashboard/customer-review-evaluation-link/schemaVersion1, 별도 id, 초기 review ID/개정, material ID/hash, run receipt, resultLabel, approvalState=not_approved, CUSTOMER-01~05, createdAt/createdBy/payloadHash. 합성 의존이 남으면 resultLabel=synthetic_dependent이며, 제거되면 customer_input이다. 두 라벨 모두 고객 실적·성과 승인 상태를 만들지 않는다.

## 저장·트랜잭션·감사 연결 요구

CustomerReviewMaterialUnitOfWork의 run(callback)는 아래 write ports를 기존 DB transaction에 결합한다. 별도 중첩 transaction을 열지 않는다. readSnapshot(callback)는 성공/replay 응답 직전의 새 읽기 snapshot이어야 한다. createEnterpriseReadPorts(db)/createEnterpriseTransactionalPorts(db)와 같은 DB handle을 사용할 수 있다.

포트 이름: currentAccess/customerReviews/publicReferences/reviewMaterials/materialResolver/evaluationDispatcher/materialAudit.
customerReviews/publicReferences는 초기 생성 leaf와 같은 실제 현재 접근 reader다. read/write currentAccess는 클라이언트 actor의 roles를 신뢰하지 않고 DB의 현재 actor를 반환해야 한다.

reviewMaterials의 정확 메서드:
lockCommand(scope,actorUserId,logicalCommandId), lockHead(scope,reviewId), findCommand(scope,actorUserId,logicalCommandId), insertCommand(command), getHead(scope,reviewId), getRevision(scope,id), insertRevision(revision), compareAndSwapHead(scope,reviewId,expected,next), getEvaluationLink(scope,id), insertEvaluationLink(link).

명령 scope unique는 (organizationId,customer,actorUserId,logicalCommandId)다. kind/reviewId/requestHash/resultId를 strict 저장한다. 다른 review나 다른 operation에 동일 키를 재사용하면 충돌한다. requestHash는 canonicalJson({kind,...normalizedInput})의 SHA256이다. 명령 lock은 없는 row도 보호하는 tx advisory lock 또는 동등한 방법이 필요하다. head도 초기 없는 row까지 serialize해야 한다. insertRevision→CAS→insertCommand→audit 또는 engine freeze→link→command→audit가 한 tx이며 실패하면 전부 rollback한다. 초기 receipt와 과거 문서는 immutable이다.

최소 storage 제안은 4개 typed table이다. 실제 numbered SQL/Drizzle/strict reader/backup 연결은 integration 소유이며 이 leaf에서 실행하지 않았다.

| 테이블 제안 | 최소 scalar/unique/FK 조건 |
| --- | --- |
| customer_review_material_revisions | org/mode/customer check, id PK scope, review_id/review_revision_id, parent_revision_id, generation, service_id, start/end/timezone, creator/time/hash/payload. unique(org,mode,review_id,generation). 초기 receipt와 parent의 정확 scope를 FK로 대사한다. |
| customer_review_material_heads | PK(org,mode,review_id), revision_id/generation. 초기 null/0 또는 실제 material revision scope. SQL CAS에서 expected id/generation 모두 비교한다. |
| customer_review_material_commands | PK 또는 unique(org,mode,actor_id,logical_command_id), review_id, kind, request_hash,result_id. kind에 맞는 revision/link를 strict 대사한다. |
| customer_review_evaluation_links | PK(org,mode,id), review_id/initial_revision_id/material_id/material_hash/run_id/input_hash/result_hash/engine_version/creator/time/payload_hash/payload. material 및 native run의 org/mode/정확 복합 scope를 확인한다. |

실제 native TC/Economic 저장 표의 FK key는 해당 schema의 unique와 정확히 맞춘다. tca ledger를 참조한다면 boundary_revision_id 포함 4개 scope를 보존한다. strict storage reader는 scalar/JSON 모든 ID·org/mode/service/period/generation/hash를 대사하고 domain assertions + canonical payload hash 검사를 사용한다. restore에서도 동일 불변식과 parent/head/command/link/native run 관계를 확인한다. 기존 JSON blob에 임의 필드를 저장하는 방식으로 대체하지 않는다.

감사 action 2개를 공통 registry에 등록해야 한다.
enterprise.customer_review_materials_revised: target enterprise_customer_review/reviewId, before 초기 또는 이전 material revision, after 새 material revision.
enterprise.customer_review_evaluated: target enterprise_customer_review_evaluation/linkId, before null, after linkId.
감사에는 실제 actor/org/request/time, logicalCommandId, 초기 ID/개정, material ID/hash, generation 또는 run/inputHash/resultHash/engineVersion, audit_only 관계와 합성 라벨만 포함한다. 원문 숫자·roles·권리를 복제하지 않는다.

## 보호 HTTP 연결 제안과 UNRUN

새 endpoint는 아직 등록하지 않았다. 실제 leaf 완료 뒤 integration이 기존 보호 mutation/query wrapper에 연결한다.

- POST /api/organizations/:organizationId/enterprise/customer-reviews/:reviewId/material-revisions: body={serviceId,period,expectedRevisionId,expectedGeneration,changes}. logicalCommandId는 UUID Idempotency-Key/MutationContext에서 가져온다.
- POST .../:reviewId/evaluations: body={materialRevisionId,expectedGeneration,evaluationKind}.
- GET .../:reviewId/material-revisions/:revisionId, GET .../:reviewId/evaluations/:evaluationLinkId: private,no-store, 현재 read와 고정 manifest 검사.
- generic beforeReplay는 leaf authorizeReplay(context,originalInput,ctx.transaction의 write ports)를 반드시 실행한다. native command가 없으면 새 문서를 자동 생성하지 않고 INTEGRITY_VIOLATION을 반환한다.
- mutation wrapper가 이미 tx를 열었다면 execute(context,input,sameTxLeafPorts)의 세 번째 인자로 ctx.transaction과 같은 DB handle의 leaf write ports를 전달한다. 내부 run을 다시 호출하지 않는다. readSnapshot은 별도의 새 현재 읽기 범위다. 바깥 audit/idempotency와 native command/engine/link 모두 같은 transaction을 사용한다.
- execute 중 fresh snapshot은 이미 고정된 입력·초기 receipt와 현재 처리 권리를 검사한다. 아직 commit하지 않은 새 material/link/run을 다른 snapshot에서 조회하지 않는다. native 저장/run 대사는 같은 tx 안에서 수행한다.
- 바깥 mutation commit 뒤 성공/replay 응답 단계에서 authorizeResponse(context,scope,reviewId,returnedId)를 실행한다. 실제 저장된 문서/run과 현재 write/read/process/internal_report를 다시 확인한다. 현재 defineMutationRoute에는 전용 afterCommit hook이 없으므로 integration route factory가 commit 뒤 응답 단계를 감싸거나 공통 hook을 추가해야 한다. 이 연결은 UNRUN이다.
- 평가 요청은 이미 고정된 material revision을 대상으로 한다. 초기 receipt 생성이나 새 원천 수입을 같은 미커밋 batch의 입력으로 자동 소비하지 않는다.

- STALE_REVISION의 currentHead 정보를 UI가 받아도 입력 draft를 덮어쓰지 않는다. 제출 body는 leaf에서 수정하지 않는다.

실제 adapter/UoW/current rights/native dispatcher/SQL/strict restore/HTTP/Next/UI/browser는 integration/UI 담당의 후속 검증이며 UNRUN이다. 테스트는 실제 application/domain 코드 + 통제된 memory transaction/typed resolver/engine port fixture 기준이다. 실제 고객·실인증·외부 연결·운영 DB 시험이 아니다.

## 검증 판정

checks.json과 원문 log, owning-final.json/관련 회귀 JSON, acceptance.json이 실제 증거다. 원래 EE-FLOW-10/EE-DATA-11의 이 leaf 담당 조건과 integration/customer acceptance를 구분한다. 전체 pnpm typecheck는 기준선의 test/unit/infrastructure/persistence/enterprise-ui-customer-preparation.test.ts:81에서 이미 존재하던 악성 internalValues fixture의 TS2345로 FAIL이다. 공통/UI 파일 소유권 때문에 수정하지 않았다. baseline-typecheck-evidence.json에서 기준선 blob과 현재 파일을 대사한다. tsconfig-leaf.json은 그 정확한 1개 파일만 제외한 진단이고 공통 tsconfig를 변경하지 않는다. 진단 PASS를 전체 typecheck PASS로 표시하지 않는다.

기준선 UI fixture의 추가 회귀는 3개 FAIL이다. test/unit/infrastructure/persistence/enterprise-ui-customer-preparation.test.ts:29의 ID 공급자가 first-1/first-2와 같은 문자열을 반환하여 초기 prepare의 UUID 검사에서 실패한다. 이 파일은 b47dd22e 기준선 blob ad07b13d80021069707bc384847ad1b34d197411과 동일하다. 통합/UI 소유자가 유효한 mock UUID 공급자와 81행 악성 입력의 의도적인 타입 경계 cast를 수정해야 한다. 신규 leaf는 이 시험을 수정하지 않았다. baseline-regression.json은 3개 실패를 보존하고, regression.json은 이 파일을 제외한 초기 복제·근거·실제 초기 customer HTTP의 관련 회귀 증거다.
