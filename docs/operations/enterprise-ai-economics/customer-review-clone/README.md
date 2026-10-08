# J08 빈 고객 검토 생성 leaf

기준 `812226f1792e0e17940e8eb409d2337f68457d32`, 전용 branch `codex/windows-enterprise-customer-review`에서 구현했다. 기존 portfolio-state 작업본과 통합 작업본은 보존했다.

## 정확한 소비 API

`new CreateEnterpriseCustomerReview(ids, { unitOfWork, hasher })`를 사용한다.

- `prepare(fixtureId, publicReferences?)`: 기존 준비 계약을 보존한다. 저장하지 않는다.
- `execute(context, { scope, fixtureId, publicReferences?, logicalCommandId })`: 새 customer 입력서를 저장하고 현재 접근을 다시 검사해 반환한다. `scope.dataMode`는 customer만 허용하고 명령 키는 UUID다.
- `read(context, scope, id)`: 저장한 초기 입력서의 무결성·현재 권한·공개 pointer 접근을 검사하고 재조회한다.
- 의존성 없는 기존 `execute()`는 계속 실패한다. 서버 composition을 연결하지 않은 준비 객체를 실제 저장 결과로 표시하지 않는다.

반환은 기존 준비 객체에 `organizationId, schemaVersion:1, revisionNo:1, parentRevisionId:null, createdAt, createdBy, payloadHash, resultState:'not_evaluated'`를 추가한 `EnterpriseCustomerReview`다. ID와 개정 ID는 새 UUID이며 내부 값·관측은 비어 있다. 필요자료는 필드·질문·담당 역할과 missing 상태를 유지한다. 고객 연결은 `connection_deferred`, `CUSTOMER-01~03`다.

원래 fixture 값·원천 사건 namespace·기간·내부 개정·역할·권한을 복제하지 않는다. `derivedFrom.fixtureRevisionId`는 감사 전용 문자열이며 원문 read 대상이나 권한 증명이 아니다. 빈 입력서에는 합성 관측이 없으므로 `syntheticDependency:false`를 유지하고 결과는 not_evaluated다. 일부 필드를 available/confirmed로 재라벨하거나 합성 내부 참조를 넣는 것은 이 생성 계약에서 거부한다. 후속 자료 교체·평가·성과 승격은 실제 provenance를 검증하는 별도 자료 writer의 책임이다.

허용 공개 참조는 기존 `EnterprisePublicReferenceRequest`와 구조가 같은 gpu_price/benchmark/exchange_rate의 고정 pointer다. 값·원문·권리 object를 저장하지 않는다. latest/current/head·데모/조직 내부 prefix·확장 필드·중복·64개 초과는 거부한다. 공개 고정 자료의 존재와 현재 열람/참조 가능 상태는 아래 gate가 검사하며, 실제 공개 자료를 mock 값으로 바꾸지 않는다.

## 파일 소유와 연결 port

기존 수정은 `src/application/enterprise/use-cases/create-customer-review.ts` 한 개다. 신규 제품 파일은 `src/domain/enterprise/customer-review.ts`, `src/application/enterprise/ports/customer-review-repository.ts`, `src/application/enterprise/ports/customer-review-unit-of-work.ts`다. 전용 unit 시험 두 개와 memory support 한 개를 추가했다.

`EnterpriseCustomerReviewUnitOfWork`는 다음 두 범위를 받는다.

- `run<T>(work)`: currentAccess(write), customerReviews(full), publicReferences, customerReviewAudit를 같은 transaction에 결합한다.
- `readSnapshot<T>(work)`: currentAccess(read), customerReviews.getById, publicReferences만 제공한다. 반환 전 새 snapshot에서 다시 검사한다.

repository의 정확 메서드는 `lockCommand(scope,actorUserId,logicalCommandId)`, `findCreation(scope,actorUserId,logicalCommandId)`, `insertCreation(creation)`, `getById(scope,id)`다. `creation`은 `organizationId,dataMode:'customer',actorUserId,logicalCommandId,requestHash,review`다. command lock와 scoped uniqueness가 중복 생성을 막고 같은 body는 같은 ID를 반환한다. body가 다르면 `IDEMPOTENCY_KEY_REUSED`다.

`publicReferences.requireLinkAccess({ actor, scope, reference, now, purpose:'manual_reference_only' })`는 실제 고정 공개 pointer를 검사한다. 새로운 열람권/처리권/발행권을 부여하거나 저장할 수 없고, 철회·접근 불가·알 수 없는 고정 참조는 실패해야 한다. 기존 공개 참고의 unconfirmed 권리를 allowed로 바꾸면 안 된다. pointer 링크의 허용 여부와 값 채택·원문 저장·발행 권리는 구분한다.

감사 action은 `enterprise.customer_review_created`다. `EnterpriseCustomerReviewAuditEvent`는 기존 NewAuditEvent의 action만 이 literal로 좁힌 타입이다. details는 fixtureRevisionId, relationship:audit_only, dataMode:customer, status:connection_deferred, logicalCommandId만 기록한다. 저장과 감사 실패는 같은 transaction으로 rollback해야 한다.

## 통합 담당에게 전달하는 최소 연결 제안

1. 아래 초기 생성 receipt table 또는 동등한 typed 저장 구조를 추가한다. 번호·schema index·실제 repository는 통합 담당 소유다.
2. 기존 enterprise tx에서 위 port를 결합한다. `createEnterpriseReadPorts(db).currentAccess`와 `createEnterpriseTransactionalPorts(db).currentAccess`를 재사용하고, 중첩 transaction을 열지 않는다.
3. 실제 fixed public reference reader와 현재 참조/권리 정책을 `requireLinkAccess`에 연결한다. 이 leaf의 memory gate로 서버를 구성하지 않는다.
4. 감사 registry에 literal을 등록하고 기존 AuditLog adapter로 변환한다.
5. protected POST `/api/organizations/:organizationId/enterprise/customer-reviews`를 strict `{ fixtureId, publicReferences? }` body로 구성한다. `scope`는 route org와 server customer mode, `logicalCommandId`는 `MutationContext.idempotencyKey`를 사용한다. Generic mutation의 `context.transaction`이 있으면 leaf `run`은 해당 tx에 결합한 port로 work만 호출한다.
6. generic beforeReplay에서도 현재 권한·고정 pointer 검사와 native command 대사를 호출한다. 저장된 응답을 무검사 재생하지 않는다. GET `.../customer-reviews/:id?dataMode=customer`는 `read`를 호출하고 private,no-store로 반환한다.
7. POST/GET·실제 DB rollback/uniqueness·Next·J08 브라우저 재방문 증거를 별도로 기록한다. 실제 고객 시스템은 연결하지 않는다.

초기 receipt의 최소 DDL 제안이다. 실행하거나 numbered migration에 추가하지 않았다.

```sql
CREATE TABLE enterprise_customer_review_creations (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  data_mode text NOT NULL CHECK (data_mode = 'customer'),
  id uuid NOT NULL,
  revision_id uuid NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES users(id),
  logical_command_id uuid NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (organization_id, data_mode, id),
  UNIQUE (organization_id, data_mode, revision_id),
  UNIQUE (organization_id, data_mode, actor_user_id, logical_command_id),
  CHECK (id <> revision_id)
);
```

`lockCommand`는 존재하지 않는 명령도 잠가야 하므로 org/customer/actor/command 조합의 transaction advisory lock 또는 동등한 원자적 장치를 사용한다. `findCreation`·`getById`는 전체 scope로 조회하고 scalar ID·created_at·actor·request/payload hash를 JSON과 대사한다. domain assertion과 application SHA-256 검증을 유지한다. 이 receipt는 초기 빈 구조의 불변 사건이다. 이후 실제 자료 교체는 별도 개정/자료 관계로 보존하며 초기 receipt의 값을 덮어쓰지 않는다.

## 검증과 범위

전용 application·domain 시험은 memory transaction port와 합성 actor를 사용한다. rollback·동시 요청·현재 권리 철회의 port 계약을 검증하며 실제 PGlite/Postgres adapter·운영 인증을 검증한 것이 아니다. 공개 pointer 시험의 gate도 controlled mock이다. 공개 자료 수치·원문을 발명하지 않는다.

원래 `EE-FLOW-10`·`EE-DATA-11`의 초기 구조 복제·혼합 거부를 국소 검증한다. 후속 실제 자료 교체/평가의 provenance·합성 의존 라벨·승격, DB/HTTP/browser 통합은 UNRUN이다. 전체 J08·180개 기준이나 CUSTOMER-01~05 완료로 확대하지 않는다.

RED 6/6은 기존 execute stub에서 ENGINE_VERSION_UNAVAILABLE이었다. 초기 GREEN는 신규 6개와 기존 prepare 3개가 통과했다. 확장 58/59의 1개 실패는 통화 fixture가 기존 세 자리 대문자 형식 계약을 오해한 것이었고 소문자 반례로 수정했다. typecheck의 readonly delete·배열 callback 및 악의적 입력 cast 오류도 정리했다. 최종 명령·exit·native hash는 checks.json, 개별 pass/fail/unrun은 acceptance.json, 전체 파일 byte/hash는 artifact-manifest.json에 기록한다.

공통 UoW·composition·server-container·schema index·SQL·HTTP/Next·UI와 공식 진행 원장은 수정하지 않았다. actual 외부 고객 연동·credential·운영 DB·push·merge·배포는 수행하지 않았다.