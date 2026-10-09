# 통합 담당용 정확한 연결 요청

이 문서와 번호 없는 SQL은 제안입니다. 아래 공통 파일은 이 worker가 수정하지 않았습니다.

1. EnterpriseApplicabilityTarget에 `{type:'provider_offering',entityId:string,revisionId:string}`을 추가하고 공통 strict parser와 target reader에 같은 variant를 추가합니다. 조직+dataMode+entityId+revisionId는 신규 provider_offering_revisions와 정확히 대사해야 합니다. public source를 쓰는 경우에도 applicability target은 조직 scope입니다. business_service/catalog_reference를 대신 쓰면 leaf가 거부합니다.
2. common EnterpriseReadPorts.providerOfferings는 ProviderOfferingReader, write ports는 ProviderOfferingRepository로 연결합니다. 같은 실제 read/write snapshot의 DB 객체로 `new DrizzleProviderOfferingRepository(tx,false|true)`를 만듭니다. 구조적 ProviderOfferingUnitOfWork.readSnapshot/writeSnapshot/run 계약을 그대로 충족하고 기존 evidence/currentAccess/idempotency/audit를 같은 tx에 제공합니다.
3. common provider_offerings capability를 writerEnabled에 연결합니다. 등록 전에는 false를 유지합니다. recordProviderAudit callback은 필수이며 별도 transaction을 열지 않습니다. 5 action과 정확한 4 details·UUID before/after/owner 계약은 integration-contract.md와 ProviderAuditEvent에 있습니다.
4. 6 table: provider_offerings / provider_offering_revisions / provider_price_revisions / provider_application_heads / provider_application_revisions / provider_frozen_inputs. 신규 Drizzle leaf 파일은 index에 등록하지 않았습니다. 공통 담당이 실제 번호·journal/metadata·backup/restore를 등록합니다. deferred current/parent FK, fixed channel FK와 immutable/insert 대사 trigger는 unnumbered SQL 제안에서 가져갑니다. 제안의 constraint 이름/Drizzle metadata를 실제 migration 생성·검증 과정에서 대사해야 합니다.
5. 공통 SQL guard에 provider fixed E02 target을 추가합니다. 가격·평가·새 frozen input의 source→capture→captureRights→evidence→applicability가 같은 제공상품 개정과 public 또는 같은 org/mode에 연결되어야 합니다. capture/rawBytesHash·고정 hash를 대사하고 현재 source state=available, read/process/internal_report 허용, processingRights=head를 같은 실제 write tx에서 검사합니다. 예전 가격·평가 행을 재사용한 새 frozen input도 검사합니다. 과거 읽기는 고정 processingRights ID/hash를 유지하면서 현재 read 접근을 별도 확인합니다. JS 저장소에는 이 대사가 있지만 직접 SQL write guard 시험은 UNRUN입니다.
6. createProviderOfferingRoutes의 5 POST(create/revise/price/application/freeze), 3 GET(list/read/readFrozen)를 thin Next wrapper와 조합합니다. unitOfWork, hasher, writerEnabled, recordProviderAudit와 기존 mutation route auth/idempotency deps가 필요합니다. GET/POST 모두 no-store이고 GET query는 extra/duplicate key를 거부합니다.
7. 기존 계산/원장/실행/승인에는 ProviderOfferingApprovalTarget과 ProviderFrozenInput의 고정 refs/hash를 실제 소비하도록 연결합니다. 이 worker는 기존 decision/evidence API를 바꾸지 않았으며 subtotal은 전체 TCA와 다릅니다. 실제 승인 상태·승인 이벤트·새 정책을 leaf가 만들지 않습니다.

실제 SQL 통합 후 필요한 최소 oracle은: 두 채널 독립 CAS·cross-channel direct SQL 거부·불변 UPDATE/DELETE 거부·scope/target/row-payload 위조 거부·동시 같은 channel stale update·감사 실패 rollback·권리 회수/철회 후 같은 키 replay 차단·후속 평가/가격/권리 갱신 뒤 기존 실행·승인 금액/hash 보존입니다. 새 입력은 새 평가·권리 개정 hash를 사용해야 합니다. UI에서도 unknown/null 표기와 실제 제공상품 승인 흐름을 확인해야 P02/P03/P06 전체 PASS가 가능합니다.

이번 worker는 node memory/query mock·정적 검사만 실행했습니다. disk DB·heavy test·build·browser·운영 DB는 UNRUN이며 부모 실행 조율 조건을 유지합니다.
