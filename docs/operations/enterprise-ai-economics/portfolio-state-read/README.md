# 현재 투자 승인·예약 조회 leaf

기준 `8bc6e9e489fc107065db4f87870c7c22e2e62ba5`, 전용 branch `codex/windows-enterprise-portfolio-state`의 독립 구현이다. 고객 사건은 합성 fixture이며, 기존 공개 고정 catalog 자료는 보존했다.

## 전달 계약

`createEnterpriseInvestmentStateRoutes(dependencies)`는 `portfolioCurrentAuthorization`와 `portfolioBudgetLinksRead` GET handler를 반환한다. `EnterpriseInvestmentStateApiDependencies`는 기존 투자 API 의존성에서 mutation의 `idempotency`만 제외한다. `unitOfWork`, `currentActor`, `hasher`, `ids`, `capabilities`, 기존 HTTP 기반 의존성, 선택적 `requestNow`를 사용한다.

- `GET /api/organizations/:organizationId/enterprise/portfolios/:portfolioId/authorizations?dataMode=demo|customer`: 현재 승인 record 또는 `null`. 기존 평가 ID·fingerprint·portfolio 개정을 그대로 읽는다.
- `GET /api/organizations/:organizationId/enterprise/portfolios/:portfolioId/budget-links?dataMode=demo|customer`: `{ authorization, links, summary }`. 승인 없음은 `{ authorization: null, links: [], summary: null }`.
- `summary`는 `{ limit, limitUsed, cashPaid, remaining }` Money JSON이며 금액은 문자열이다. 지급을 한도 사용에 중복 합산하지 않는다. 전용 read oracle는 총 400만 배정을 원래 BudgetBaseline에 연결한 금액과 나머지 예약으로 나누고 지급 100만을 별도 표시한다.
- `links`는 기존 불변 사건과 `baselineMappingRevisionId`, `mappingRevision`를 제공한다. 과거 head는 `superseded`로 투영하고 현재 `reserved`·`linked` 사건만 사용 금액에 반영한다.
- 내부 `baselineMappingEvidenceTargets`는 반환하지 않는다. mapping FK는 `enterprise_budget_links.baseline_mapping_revision_id`, 적용 대상은 실제 저장된 applicability 개정과 기존 strict fixed reader에서 읽는다.
- 모든 응답은 `private, no-store`다. 조직·mode·UUID·단일 query를 검사하고 현재 권한과 근거 권리를 반환 전 다시 검사한다.

기존 두 Next route의 POST export는 보존하고 GET만 추가했다. wrapper는 기존 `enterpriseDependencies` 공급 함수와 leaf의 `bindEnterpriseInvestmentStateRoute`를 사용한다. 공통 composition 담당은 이 factory를 중앙 registry에 등록할 수 있다. 기존 UoW의 bound `listAuthorizationLinks`에 read projection이 전달되므로 공통 UoW·SQL·schema 변경은 필요 없다.

## 기존 파일 수정 범위

1. `src/application/enterprise/ports/portfolio-budget-link-repository.ts`: 저장 DTO 변경 없는 read projection 타입.
2. `src/infrastructure/db/repositories/enterprise-budget-link-repository.ts`: `listAuthorizationLinks`에 고정 mapping FK·실제 적용 대상 read projection.
3. `src/app/api/organizations/[organizationId]/enterprise/portfolios/[portfolioId]/authorizations/route.ts`: GET export.
4. `src/app/api/organizations/[organizationId]/enterprise/portfolios/[portfolioId]/budget-links/route.ts`: GET export.

새 use case·HTTP factory·전용 fixture·시험·이 보고서 외의 공통 파일을 수정하지 않았다. mutation 메서드, migrations, UoW, server-container, composition, UI는 수정하지 않았다.

## 증거의 의미

`verify.mjs`가 전용 HTTP owning 시험, 선택한 기존 예산·mapping·현재 검토안·투자조합 회귀, typecheck, architecture, 해당 ESLint·Prettier, DB drift를 실행한다. 결과의 정확한 명령·exit code·시간·원본 로그 hash는 `checks.json`에 있다. 개별 수용 근거와 PASS/FAIL/UNRUN은 `acceptance.json`에 기록한다.

격리 PGlite DB에 실제 strict repository로 저장하고 HTTP factory를 직접 호출한다. 고객 승인·지급·권리 원문은 mock이며, 실제 고객 연결·운영 승인·브라우저 통합을 검증했다고 주장하지 않는다. 기존 BudgetBaseline F2 승인과 공개 고정 참조는 기존 실제 코드·fixture를 사용한다.

중간 실패 이력은 별도 raw log·JSON으로 보존했다. `red.json`은 초기 stub RED이며 oracle fixture의 지급 대상도 불완전했다. 이후 `green-initial`, `green-fixture`, `green-proof` 실패는 각각 연결 대상·근거 종류·catalog bridge 형식의 fixture 문제였다. native capture와 저장된 applicability를 사용하는 정식 근거 fixture로 바로잡은 `green-resumed`는 8/8, `green-expanded`는 21/21이었다. 후속 owning 22/23 실패는 동일 배정의 금액 변경을 금지하는 기존 CAS 계약에 맞춰 명시 해제·새 배정 fixture로 수정했다. 초기 회귀 27/29 실패는 구형 불투명 applicability ID를 UUID로 암묵 변환하는 새 read query에서 발생했다. ID의 text 비교로 조회 호환성을 유지하고 새 GET은 고정 target이 없으면 계속 VALIDATION_REQUIRED로 거부한다. 이어진 query-typo 실행의 실패는 문자열 치환에서 SQL 괄호를 잘못 배치한 수정 오류였으며 정확한 한 줄 치환으로 바로잡았다. 최초 typecheck 오류는 읽기 의존성 타입·계약 scope·fixture UUID 인자 및 projection 추가 중 시점의 반환 타입 문제였고 `typecheck-fixed`에서 통과했다.

권리 검사를 생략하는 `user_assumption` 예외 제안은 자동 승인 검토에서 보안 경계 약화로 거절됐다. 그 예외를 추가하지 않았고, 현재 구현은 정식 source·rights·native capture·evidence·applicability와 실제 fixed binding으로 검증한다.

## 남은 통합과 보류

- 공통 composition registry 등록·통합 작업본 검증은 통합 담당의 범위다. 현재 Next wrapper는 기존 의존성 공급 함수를 이용해 독립 연결한다.
- UI 저장·재방문·취소·뒤로가기·모바일 브라우저 인수는 이 backend leaf에서 UNRUN이다.
- 전체 55작업·180기준 완료나 실제 고객 인수로 확대하지 않는다. 실제 고객 연동과 운영 검증은 `05-current-delivery-scope.md`의 CUSTOMER-01~05로 보류한다.
- push·merge·배포·운영 DB·실인증 설정·외부 발송·실제 모델 호출은 수행하지 않았다.

`*.raw`·`*.json`은 native bytes를 보존한다. 최종 `artifact-manifest.json`은 제출할 기록의 byte 수·SHA-256을 대조한다. Windows 긴 경로는 개별 git 명령의 `-c core.longpaths=true`로 처리했으며 전역 설정은 변경하지 않았다.