# E05-6 공통 연결 제안

worker 기준 a355e3fbeedf35f1656df817c528307e97612ead, 전용 enterprise-reviews/branch codex/windows-enterprise-reviews, 포트3192, 데이터 .data/reviews. 기존 investments/operations/mapping과 원본은 보존한다.

별도 EnterpriseReviewUnitOfWork.readSnapshot은 currentAccess와 enterpriseReviews read facade만 노출한다. DrizzleEnterpriseReviewReader의 constructor는 (db, common EnterpriseReadPorts, observations: Pick<EnterpriseObservationRepository, getRevision|current>|null)이며 모두 같은 transaction DB에 연결해야 한다. Common EnterpriseReadPorts를 늘리지 않는다. 워커 owning fixture가 정식 migration DB에서 이를 합성하여 증명하고, 운영 UoW/composition은 통합 담당이 연결한다.

cursor signer는 sign/verify 포트를 주입한다. leaf HMAC adapter는 서버에서 받은 key를 사용하며 worker가 credential/env를 생성하지 않는다. 조직/mode/현재 actor/filterHash/sort/asOf/seek/expiry를 서명한다. 키 미주입은 fail closed. server HMAC key wiring과 rotation keyId는 통합 담당 소유다.

HTTP factory 최소4handler: GET reviews, GET reviews/:reportKind/:runId, GET reviews/:reportKind/:runId/csv, GET reviews/:reportKind/:runId/print. reportKind=portfolio|decision|tca|economic, query expectedFingerprint 및 projection=full|restricted 명시. PDF render adapter port를 별도로 제공하며 실제 bytes 미검증이면 print HTML만 완료로 기록한다. GET은 audit/signal/business/idempotency writes0.

Durable export/share는 번호 없는 DDL 제안만 작성한다. 0037 예약 여부, enterprise.evaluation_exported audit/action/target 등록 및 실제 export command/UoW 연결은 통합 담당에게 확인 요청한다. 현 GET 다운로드에 승인·신호·감사 row를 쓰지 않는다. 기존 portfolio JSON/승인/예산 business rows를 수정하지 않는다.

목록 read는 org/mode/period/target/time-seek 후보를 찾은 뒤 current access를 확인하고 status와 이름 검색을 허용 projection에 적용한다. 제한 이름으로 검색하여 존재나 상태를 역산할 수 없다. 서명 커서는 암호화된 기밀 token이 아니며 payload에는 raw 검색어/금액을 넣지 않는다. filterHash만 포함한다.

출력은 원 고정 fingerprint와 허용 projectionHash를 구분한다. Economic1은 document fingerprint가 없으므로 저장 economic revision payloadHash를 fingerprint로 사용하며 `fingerprintBasis=revision_payload_hash`를 보존한다. 나머지 Portfolio1/Decision1/TC3은 native document fingerprint다. 원 문서·metadata·engine refs의 format/version/hash를 strict schema가 대사한다.

`durable-export-proposal.sql`은 미실행·미등록 제안이다. export receipt의 같은 tx 저장 및 audit/idempotency rollback은 아직 공통 계약이 필요하다. 외부 share의 용도 권리는 internal_report와 별개이며 이번 GET을 외부 공유로 연결하지 않는다.

권리의 효력 시각은 `authorizationNow?:()=>Date`를 사용하며 미주입이면 현재 서버 Date를 읽는다. cursor asOf/expiry는 request context 시각에 묶는다. 테스트만 고정 clock을 주입한다. PDF renderer latency 후 새 authorization time으로 rights 만료도 다시 검사한다.
