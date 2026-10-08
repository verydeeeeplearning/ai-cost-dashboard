# 원문 보존 API 계약

base: /api/organizations/:organizationId/enterprise/evidence/captures/:captureRevisionId

- GET /retention?dataMode=demo|customer: {captureRevisionId,policy:null|EvidenceRetentionPolicy,availability:available|expired|link_only,expiryEventId:null|UUID}. 현재 actor·원천 종류별 읽기·현재 source read를 새 범위에서 확인한다. private,no-store이며 GET은 저장/폐기를 만들지 않는다. 중복·unknown query400, 다른 org/mode404, 미인증401, 회수된 source read422.
- POST /retention: {dataMode:'demo',expectedGeneration:0이상정수,expiresAt:ISO,hold:boolean,reasonCode:서버형코드}. 현재 DB 조직 관리자와 writer flag 필요. 서버가 capture/blob/hash/ID/clock을 고정한다. 201 policy, stale generation409, 만료 뒤 정책 변경422. 최초 parent null, hold 해제는 새 개정이다.
- POST /expiry: {dataMode:'demo',expectedPolicyRevisionId:UUID}. 201 {eventId,status:'expired',captureRevisionId}. 현재 정책 불일치409, 정책 부재409 VALIDATION_REQUIRED, hold/미만료422. 모든 공유 capture의 현재 정책을 같은 transaction에서 대사한다. customer write422 ENGINE_VERSION_UNAVAILABLE. 원천 read 권리 만료와 보존 만료는 별도이며 관리자 만료 명령은 원문 bytes를 응답하지 않는다.

POST는 기존 Same-Origin/Bearer/Idempotency-Key 계약을 그대로 사용한다. 업무·등록 감사·성공 멱등은 같은 DB transaction이다. 감사 실패는 INTEGRITY_VIOLATION500으로 전체 rollback한다. 같은 성공 key는 현재 관리자·capture 범위를 다시 대사하고 원래 응답을 재전송한다. 다른 key로 이미 만료된 blob을 명령해도 사건/감사를 중복 생성하지 않는다.

EnterpriseEvidenceRepository.getCapture/readFixedEvidenceBinding는 등록된 event와 전체 capture/policy ID/hash를 검증한 경우 원래 고정 metadata를 복원한다. readCaptureBytes는 현재 read가 허용되면 만료 뒤 null, 회수되면 기존 권리 오류다. 새 원문 재파싱은 bytes를 획득할 수 없다. 원래 capture.bodyStored:true는 과거 저장 사실이며 현재 availability와 구분한다. 재수집은 새로운 blob/capture이며 과거 tombstone을 부활시키지 않는다.

독립 후속 검증은 새 시험/보고 파일만 소유할 수 있다. native PostgreSQL 두 connection에서 만료와 공유 capture 추가/hold 변경 경합의40001 rollback→새 snapshot 재시도, guard 우선의 폐기 후 새 blob 수집을 확인한다. 공통 source/0042/journal/backup/API는 통합 담당 소유다. 고객/운영 자료를 사용하지 않는다.
