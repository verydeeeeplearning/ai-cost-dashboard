# 로컬 공유 API 계약

공통 prefix는 `/api/organizations/:organizationId/enterprise/review-shares`다. 인증·SameOrigin·멱등 정책은 기존 플랫폼을 사용한다. GET은 private no-store/nosniff이며 사건·감사·권한을 만들지 않는다. query는 dataMode 하나만 허용하고 중복/추가 query는400이다.

| 메서드·경로 | 요청 | 결과 |
| --- | --- | --- |
| POST prefix | dataMode, logicalCommandId(UUID), exportId(UUID), expectedContentHash(SHA256), Idempotency-Key header | 201 share |
| GET prefix/:shareId?dataMode=demo | 현재 인증 | 200 {share, receipt}; 취소 후 receipt:null |
| GET prefix/:shareId/download?dataMode=demo | 현재 인증·현재 source 권리 | 저장 원본 bytes, X-Content-Hash/Fixed-Fingerprint/Projection-Hash; 취소 후404 |
| POST prefix/:shareId/revoke | dataMode, logicalCommandId(UUID), Idempotency-Key header | 작성자200 share; 첫 취소만 immutable event |

share에는 organizationId/dataMode/id/exportId/createdBy/logicalCommandId/commandHash/createdAt/revokedAt/revocationEventId만 있다. 취소 전 마지막 둘은 null이다. 외부 수신처/token/grant는 schema에 없고 추가 필드는400이다. 현재 source 권리가 회수되면 생성·active GET/download·성공 replay도403이다. 작성자의 취소는 현재 조직 자격을 확인하되 source 권리 회수 뒤에도 가능하다. 기존 receipt/file/run은 바꾸지 않는다. 다른 현재 사용자 취소403, 조직 membership 회수404, 익명401, writer 비활성 새 write422다.

동일 사용자·조직·mode·logical command는 하나의 참조다. canonical 요청 hash가 다르면409이며 처음 생성의 logical command를 취소에 재사용해도409 rollback이다. 취소된 생성 replay는404다. 반복 취소는 기존 revoked 상태를 반환하며 사건·감사가 늘지 않는다. contentHash 불일치409, 존재하지 않거나 다른 scope404다. 문서와 금액은 기존 strict receipt/현재 projection/access 검사에만 의존한다.
