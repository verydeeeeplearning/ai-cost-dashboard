# J08 초기 입력서 저장 계약

공통 Next 수리는 `60f354b3`이다. 아래 저장 API는 실제 Next entry·공통 composition·정식 migration `0044`·production UoW·격리 disk PGlite에서 검증했다. 실제 Clerk, 고객 연결, TCP 브라우저 연결은 이 증거 범위 밖이다.

`base=/api/organizations/:organizationId/enterprise/customer-reviews`이다.

| 동작 | 요청 | 응답 |
| --- | --- | --- |
| 생성·같은 명령 재시도 | `POST base`, `Idempotency-Key`는 UUID | `201 EnterpriseCustomerReview` |
| 재조회 | `GET base/:reviewId?dataMode=customer` | `200 EnterpriseCustomerReview` |

POST 본문은 `{fixtureId,publicReferences?}`이다. `fixtureId`는 `PF-Q4|B-CASH|OPS-MONTH|P-PRODUCT`, `publicReferences`는 최대 64개이며 기본값은 빈 배열이다. 공개 참조는 값이나 권한을 담지 않는 고정 pointer만 허용한다.

```json
{"fixtureId":"PF-Q4","publicReferences":[{"kind":"gpu_price","revisionId":"gpu-prices-2026-10","entryId":"고정 catalog entry ID"}]}
```

pointer 모양은 `gpu_price:{kind,revisionId,entryId}`, `benchmark:{kind,revisionId,curveId}`, `exchange_rate:{kind,revisionId,currency}`이다. 기존 번들의 실제 고정 참조가 있어야 한다. 그 공개 출처가 DB에 등록됐으면 현재 상태·read 회수·만료를 다시 확인한다. `unconfirmed`를 `allowed`로 바꾸지 않는다.

DTO의 정확한 타입은 `src/domain/enterprise/customer-review.ts`의 `EnterpriseCustomerReview`이다. 서버가 새 `id`와 `revisionId`, `organizationId`, `createdBy`, `createdAt`, `payloadHash`를 고정한다. `schemaVersion=1`, `revisionNo=1`, `parentRevisionId=null`, `dataMode=customer`, `status=connection_deferred`, `resultState=not_evaluated`이다. `derivedFrom`는 고정 fixture revision과 `relationship=audit_only`이며 내부 값 `{}`, 관측 `[]`, 필요한 자료는 `missing/fixed:null`이다. 합성 금액·관측·승인·가정을 복사하지 않는다.

GET은 strict query로 중복·추가 필드를 400으로 거부한다. 생성 본문의 mode·값·관측·승인·rights 추가 필드도 400이다. 같은 키의 다른 요청은 409이고 같은 요청은 원래 문서를 반환하며 감사를 추가하지 않는다. 현재 멤버십 회수, 타 조직, 공개 참조 철회는 404로 노출을 차단한다. 익명은 401이다. 모든 성공 조회와 생성은 `private, no-store`이다.

이 경로는 leaf의 `(org,customer,actor,logicalCommandId)` 불변 receipt를 사용한다. 공통 외부 idempotency transaction으로 다시 감싸지 않는다. 실제 변경과 등록된 감사는 같은 transaction이며 감사 실패는 500과 전체 rollback이다. commit 뒤 새 read snapshot의 권한 검사에서 차단되면 문서가 저장됐을 수 있으므로 UI는 같은 명령 키로 다시 조회·시도한다. 새로운 클릭으로 다른 키를 만들지 않는다.

`ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED`의 기본값은 false다. 로컬 합성 검증 프로세스만 true로 켰다. 비활성 writer는 `422 ENGINE_VERSION_UNAVAILABLE`이다. 독립 PostgreSQL 경합 검증은 별도 미실행이다.

이 API는 초기 입력서 저장·재방문까지 제공한다. 부분 자료 교체·잔여 합성 의존·계산 재실행의 서버 계약은 아직 없다. UI의 `mock_draft`를 이 POST나 고객 관측값으로 보내지 않는다. 초기 저장 통과를 J08 전체 완료로 기록하지 않는다.
