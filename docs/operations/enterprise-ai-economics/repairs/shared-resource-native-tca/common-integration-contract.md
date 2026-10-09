# 공유 자원 → native TC 공통 연결 제안

기준: a74a63c3648555dce9229e3fd0d95eebd35c1b9e. 신규 leaf만 소유한다. 공통 소스·SQL·Next·운영 기록은 수정하지 않는다.

## 소유 파일

- src/domain/tca/shared-resource-allocation.ts
- src/application/tca/ports/shared-resource-allocation.ts
- src/application/tca/shared-resource-allocation-source.ts
- src/application/tca/shared-resource-ledger-commands.ts
- src/infrastructure/db/repositories/tca-shared-resource-allocation-reader.ts
- src/infrastructure/http/routes/tca-shared-resource-ledgers-api.ts
- test/support/shared-resource-{allocation-fixture,memory}.ts와 해당 신규 scoped 시험·보고 파일

## 동일 transaction 계약

기존 EnterpriseReadPorts의 resources.getRevision / allocations.getAllocationRevision / services.getRevision을 그대로 사용한다. 공통 UoW 확장 없이 readFixedSharedResourceAllocation(tx,scope,allocationRevisionId)로 고정 refs를 조회한다. DrizzleSharedResourceAllocationReader(database)는 그 database/transaction으로 strict typed 저장소를 생성하며 독립 transaction을 열지 않는다. 저장은 기존 tx.costLedgers 및 audit/idempotency 포트를 사용한다.

## 공통 저장소·SQL 연결

1. DrizzleCostLedgerStore의 allocationPolicyRevisionId 차단은 단순 삭제하지 않는다. boundary 저장·읽기 양쪽에서 같은 tx reader로 정책→pool→원천 cost line→모든 수신 service 고정 개정을 대사한다. scope·서비스 identity/revision·정확한 기간/통화·인식 기준·포함 상태를 검사한다. exported validateSharedResourceBoundary 또는 DrizzleSharedResourceAllocationReader.validateBoundary를 연결한다. allocation_policy_revision_id INSERT는 실제 고정 ID를 저장한다.
2. shared_pool 행은 verifySharedResourceCostLine(tx,boundary,line,hasher)로 원천에서 재생성한 엄격한 payload/hash와 비교한 뒤 저장·복원한다. 임의 입력 금액·가중치·사건·기간·포함 관계를 허용하지 않는다. 기존 비공유/engine/evidence 차단은 유지한다.
3. numbered migration은 boundary allocation_policy_revision_id에 (organization_id,data_mode,id) 복합 FK를 추가한다. 공유 행 JSON scope는 pool identity/revision 및 boundary policy의 sourceCostLineId와 원 경제적 사건, 서비스 몫을 대사한다. typed row/payload/hash·period/currency·현재 권한을 adapter와 SQL 양쪽에서 보존한다. ck_tca_boundary_policy IS NULL과 공유 scope validator는 이 검증이 준비된 후에만 확장한다. schema/index/backup은 통합 담당이 관리한다.
4. 저장된 공유 행의 generic TC read/evaluate/export에는 readAccessibleSharedResourceBindings를 호출해 현재 source 역할 교집합을 확인한다. 역사 조회에는 새 process 권리를 소급 요구하지 않는다. 새 저장·preview의 외부 원문 처리는 source 처리 권리와 고정 증거가 있을 때만 허용한다. 현재 leaf가 받는 합성/user_assumption 원천은 E02 자료가 없는 선언 가정이다. organization_invoice/public source는 E02 고정 원문 association이 없으므로 UNSUPPORTED_SCHEMA_VERSION으로 fail closed 한다. 단순 임의 evidence ref를 붙여 actual로 승격하지 않는다.
5. createSharedResourceLedgerRoutes의 sharedResourcePreview/Create/Read 3개를 composition·Next에 연결한다. POST preview는 읽기 전용, POST create는 기존 멱등/UoW transaction과 enterprise.cost_ledger_revised 감사 사용, GET은 fixed ledgerRevisionId 조회다. 기존 tca feature flag 사용. 신규 감사 action은 필요하지 않는다.

## 회계 의미

서비스 TC 행에는 고정 선택 서비스의 몫만 들어간다(200만원×60%=120만원). 전체 원금 200만원·다른 서비스 60만원·미배분 20만원은 같은 고정 allocation chain 대사로 반환한다. 이를 서비스 합계에 다시 더하지 않는다. 조직 총액은 sumSharedResourceOriginals(scope,fixed[])로 원 사건·고정 원천을 한 번만 집계한다. 서로 다른 policy/version/perspective의 동일 사건 동시 합산은 거부한다. 이 helper만으로 기존 조직 화면이 연결됐다고 기록하지 않는다.

현금 원천에 지급일이 없으면 cashDate:null 유지 → native TC unknown. 기간비용은 정확히 같은 기간으로 as_reported 인식한다. currency 변환·commitment→cash/기간 전환·임의 capacity/technical SLO·실현 절감은 하지 않는다. unknown/knownPartial/negative/0weights/미배분 상태를 보존한다.
