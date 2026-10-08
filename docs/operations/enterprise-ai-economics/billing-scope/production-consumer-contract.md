# Billing projection leaf 분리 계약

기준 `120da38bb97e2d15337284daab29ce0cabdd9544`. 부모가 기존 billing 담당에게 별도 checkout을 배정할 수 있다. 통합 담당은 이 문서의 신규 leaf 파일을 수정하지 않는다. 새로운 worker/session은 통합 담당이 만들지 않는다. 기존 billing scope pure domain/usecase/reader 계약은 유지한다.

독립 소유 제안: 새 `src/domain/enterprise/billing-scope-mapping.ts`, `src/application/enterprise/ports/billing-scope-mapping-repository.ts`, `src/infrastructure/db/repositories/billing-scope-projection-reader.ts`, `src/infrastructure/db/schema/enterprise-billing-scope-mappings.ts`, `src/infrastructure/persistence/billing-scope-mapping-schema.ts`, 전용 fixture/tests, `billing-scope/production` 보고 및 unnumbered SQL. 이름 확정/필요 추가 포트는 바로 부모·통합에 전달한다. 기존 `billing-scope-reader.ts`, `compare-billing-scope.ts`, numbered SQL/journal/index/backup/UoW/audit/composition/platform confirm handler/공식180표는 통합 소유다.

현재 고정 port는 `BillingScopeProjectionReader.requiredReadReferences(selection)`, `readProjection(selection)`, `mapRecord(selection,record)`이다. production class는 부모의 같은 transaction DB와 `services/costLedgers/measurements/evidence/tcaEvaluations` typed readers, observation strict reader 및 서버 clock을 받는다. 새 transaction을 만들지 않는다. 미주입 source나 모르는 fixed schema는 fail closed다. 실제 storage metadata/payload/hash를 대사하는 불변 mapping revision을 제안하고, 최신 변동 자료를 고정 plan에 섞지 않는다.

mapping에는 organization/dataMode/serviceRevision, provider/account/costKind/UTC 기간, 고정 plan ledger·boundary·definition ID/hash, 명시 recognition/currency/scopeKey/component 정책, billing import/sourceHash/parserVersion 및 record 분류 규칙과 자료 mode proof가 필요하다. 기존 billing 테이블에 dataMode가 없으므로 고객 원문을 demo로 간주하거나 caller 라벨만 신뢰하지 않는다. demo synthetic import의 서버 검증 가능한 고정 출처·batch를 명시해야 한다. 비용행 분류/서비스 배부는 원본 billing record를 수정하지 않고 mapping으로 분리한다. economicEventId는 고정 원천 사건 기준이며 charge/tax/credit/refund를 구분하고 reported/invoiced/estimate 중복을 합산하지 않는다.

계획금액은 실제 고정 ledger/boundary의 인식 기간 비용으로 계산한다. ledger/head/hash/서비스/기간/통화/세금·credit 정책과 비교범위는 엄격히 일치해야 한다. 전체 경계가 아닌 selected scope를 whole TCA로 승격하지 않는다. 결과 비용·가치는 같은 service/period/definition/boundary로 strict dataset/value/Economic1에서 읽고 최신 rejected head가 있으면 새 분석에 과거 claim을 재사용하지 않는다. 값/기간 비례배분이나 FX를 자동 추정하지 않는다. 자료가 부족한 variance counterfactual은 null/unknown으로 유지하되 구체 미확인 이유와 fixed source를 보고한다. 외부 고객/유료호출은 하지 않는다.

단위시험뿐 아니라 실제 numbered baseline+own fixture DDL PGlite에서 고정 mapping 저장/strict 복원, complete/partial/overlap, wrong mode/org/service/head/hash, source read/process 회수, 자기일치 payload 변조 거부를 검증한다. pure facade의 기존 51시험을 기능 완료로 환산하지 않는다. 신규 DDL/schema/checkpoint를 먼저 전달하면 integration이 다음 numbered migration과 same-tx UoW·backup·strict API를 연결한다.

`ConfirmBillingImport` 원자 hook와 실제 correction signal은 통합 담당이 구현한다. hook에 필요한 port는 해당 조직/provider/account의 replaced import IDs로 영향을 받는 고정 mapping(service/dataMode)을 조회하는 typed method다. 원천 head 교체와 `Observations.revise(..., sameTransaction)`의 corrected/open signal·등록 감사가 한 transaction에서 성공하거나 모두 rollback해야 한다. callback 실패를 무시하거나 confirm 후 별도 transaction으로 signal을 쓰지 않는다. signal 자연키는 고정 condition/target/old import/new import이며 새 평가 연결은 null로 시작한다.

검증 명령: `pnpm exec vitest run <새 owning tests> <기존 billing scope 4files>`, `pnpm typecheck`, owning ESLint `--max-warnings 0`, owning Prettier, `pnpm lint:arch`. 정확 파일/port/생성자/checkpoint SHA를 인계한다. 실제 customer/Clerk/Next TCP/live PG·전체 V11/V14/180은 별도 미실행 경계로 기록한다.
