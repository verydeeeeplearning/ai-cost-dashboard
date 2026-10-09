# 공급상품 공통 저장·조회 통합

기준 HEAD17109e1b 위에 공급상품6table의 정식 append0052, provider_offering 근거 target, same-tx UoW, 기본false capability, 등록 감사5동작, thin Next7파일/9handler, 고정 가격 history와 strict backup를 연결했다. 기존 migration/원본55 task ID/180 criterion과 사용자 output/는 보존했다.

## 실제 검증 범위

합성 demo 자료로 정식0000~0052를 적용한 메모리 PGlite에서 HTTP/DB10시험을 실행했다. 실제 현재 membership/권리, CAS/멱등, tx.audit, 고정 source/capture/rawBytesHash/captureRights/processingRights/evidence/applicability ID/hash, 두 독립 채널, frozen subtotal/manifest, 직접 SQL의 자기일치 hash 위조 거부, 감사 기록 후 rollback, 암호화 backup의 실제 strict 복원을 검증했다. 현재 process 회수 후 새로운 키·동일키 채택을 거부하고 과거 고정 문서는 같은 hash/금액으로 읽는다. 역할 제거 조회는 기존 조직 비노출404, viewer 쓰기/replay는403, 권리 처리 거부는 VALIDATION_BLOCKED422이다.

기존 provider4파일29시험과 원본 감사 전체 집합2/기능 허용2를 포함한6파일33회귀가 PASS이다. 최종 타입/scoped ESLint warning0/architecture 및 db:check169table no drift를 확인한다. 개별 명령/UTC/exit/4GiB·16GiB guard의 원본은 native/에 보존한다. native-red는 직접 SQL 미등록필드 허용 반례와 초기 시험 계약 불일치를 함께 보존하며, 중간 SQL head/응답 기대값 실패와 architecture 타입 순환 RED도 지우지 않았다.

## 고정 API 계약

Base `/api/organizations/:organizationId/enterprise/provider-offerings`. POST create body는 `{dataMode,...ProviderOfferingFields}`이며 반환은 `{offering,revision}`이다. GET read는 ProviderOfferingView로 미등록 두 채널과 score/grade/rank를 null/unknown으로 반환한다. revise/price/application/freeze body는 기존 leaf factory를 따르며 client ID/hash/result를 받지 않는다. GET `/:offeringId/prices?dataMode=demo&offeringRevisionId=fixedUUID`는 `{offering:{entityId,revisionId,hash},prices:ProviderPriceRevision[]}`를 반환한다. 가격과 현재 read 권리를 새 snapshot에서 다시 확인하며 strict extra/duplicate query 거부와 no-store를 유지한다.

Capability `provider_offerings`; env `ENTERPRISE_PROVIDER_OFFERING_WRITES_ENABLED` 기본false. Writer는 합성 demo 범위이며 customer 수입을 활성화하지 않는다. `ProviderFrozenInputView={input,approvalTarget}`는 calculation_input/approval_input 고정 자료이다. priceSubtotal은 전체 TCA 금액이 아니며 실제 승인·계약·지급·실현 절감 사건을 만들지 않는다.

## SQL 및 복원 경계

조직/mode/entity/revision 복합FK, channel 고정 FK, deferred current-head 검사, generation/parent/metadata/payload/hash 대사, UPDATE/DELETE/TRUNCATE 거부, 현재 source available와 read/process/internal_report·유효기간·rights head 대사를 등록했다. 과거 복원은 불변 pinned rights/binding을 대사하며 최신 process 권리를 과거 기록에 소급하지 않는다. backup는6table 모두의 typed revision/identity/channel head를 실제 reader로 검증한다.

## 남은 제품 연결

P02/P03/P06 전체 PASS로 올리지 않았다. 기존 TC/안건/승인이 ProviderOfferingApprovalTarget/frozen input을 실제 소비하는 연결과 canonical 화면의 저장·재방문·정정·현재 권리·CSV/공유 여정은 아직 미실행이다. public_reference/quote 값의 별도 추출·채택 정책과 source 단위/상품 조건 대사는 후속 소비자 연결에서 고정해야 하며, 본 시험은 합성 hypothesis 가격과 합성 평가를 검증했다. 실제 고객/Clerk/livePG 두connection 및 운영 DB는 별도 보류다. 전체 build/coverage와180 조합은 이 국소 증거로 대체하지 않는다.

## 실행 격리

UI PID14192/127.0.0.1:3192 preview·기존 캐시는 변경하지 않았다. 최신 기존6개 guard root와 새 preview output을 모두 유지하고 이 native report root만 추가해4GiB/16GiB와320MiB 예약으로 단일 fixture를 실행했다. 삭제/junction·다른 프로세스 종료·외부 호출·새 인증·main push/merge/배포는 수행하지 않았다.

최종 공급자 native-green-5 10/10(2026-10-09T09:50:02Z), 관련 회귀6파일33, type-3/lint-2/format-3/db169 PASS를 고정한다. 공급자 소스에 영향 없는 canonical UI assembly bed2d451 이후 typecheck도 PASS이며 architecture를 함께 재확인했다. source/native의 정확한 Git blob SHA는 proof-manifest.json에 기록한다.
