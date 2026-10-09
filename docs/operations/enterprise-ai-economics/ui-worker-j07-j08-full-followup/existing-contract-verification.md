# 기존 root·TC CSV·portfolio GET 계약 확인 정정

부모가 전달한 원본을 읽고 현재 UI checkout `1705038175ac48d91af508b091ac1e09b919b5aa`와 Git blob SHA256을 대조했다. **root/CSV·portfolio GET 계약 부재나 DTO 충돌은 없다.** 이전 재요청은 원본 SHA/provenance 확인 상태와 제품 계약 부재를 구분하지 못한 보고 오류였으며 해당 요청을 철회한다. 원본 commit이 own HEAD의 ancestor가 아닌 것만으로 제품 버전을 판단하면 안 된다. 선택 수신 제품 파일은 이미 들어와 있다.

- root/TC CSV `8c3207b13492adb32d85e9c05cdec57c45f3a5e5`: `src/app/enterprise/server-workspace-client.tsx`, `src/application/tca/evaluations.ts` 둘 다 byte-exact다. root는 bootstrap typed 문맥과 screen activeArea/navigation을 사용한다. query 표시 문맥을 권한이나 계산 원본으로 사용하지 않는다. `TcaEvaluations.exportCsv`의 recognitionBasis는 7번째 열이며 full은 같은 고정 Result3의 기준을 사용한다. restricted는 기준·금액·통화 열을 비운다.
- portfolio leaf `e810a4aea4c90bba5bacc1d6702ed3fa45f2728e` → 통합 `ddbd48ddd41d9ed704928b517e9b42772d67308a`: `read-portfolio-budget-state.ts`, `portfolio-budget-link-repository.ts`, `enterprise-investment-state-api.ts` 3파일은 원본과 byte-exact다. reader는 통합본과도 byte-exact다. `currentAuthorization`은 `PortfolioAuthorizationRecord|null`, `budgetLinks`는 `PortfolioBudgetReadState{authorization,links,summary}`를 반환한다. summary는 `limit/limitUsed/cashPaid/remaining`이며 wire Money는 `{amount,currency}`다. 승인 없음은 null/[]/null을 반환하고 금액0으로 대신하지 않는다.
- GET 경로는 기존 `/api/organizations/{org}/enterprise/portfolios/{portfolioId}/authorizations?dataMode=demo|customer`, `/budget-links?dataMode=demo|customer`다. 엄격 query는 dataMode만 허용하고 중복·unknown key를 거부한다. 현재read·고정 evaluation/mapping/evidence를 확인하며 `private, no-store`다.
- Next entry `3bfcc377ebc1058e457ae2da41824764fc9a21a1`의 조립 형태는 다르다. own의 두 wrapper는 기존 `bindEnterpriseInvestmentStateRoute(enterpriseDependencies, handlerId)`이고 지정 entry는 중앙 `enterpriseInvestmentStateRoute(handlerId)`다. own composition에는 최신 billing/material 선택 수신도 있어 전체 blob을 복사하면 안 된다. 이는 조립 버전 차이이며 GET endpoint·handler·DTO 부재 또는 DTO 충돌이 아니다. 공통 파일을 수정하거나 복사하지 않았다.
- own UI adapter `src/infrastructure/api-client/enterprise-investment-workflows-api-client.ts`는 `ReadPortfolioBudgetState`를 type import하고 `EnterpriseWire<Awaited<ReturnType<...>>>`로 두 GET을 이미 소비한다. 새 DTO 복제나 endpoint 구현이 필요하지 않다.

이번 확인은 읽기 전용이다. 새 시험/typecheck/build/browser/DB 실행을 하지 않았으며 이전146 unit/DOM PASS를 새 서버·브라우저 증거로 확대하지 않는다. 기존 J07 전체FAIL/J08 전체UNRUN/C10 UNRUN과 acceptance 원문은 유지한다. **남은 서버 계약 요청은 actual billing admission → 고정 native TC 원장 projection이다.** 부모가 통합 담당에게 이미 전달한 요청을 유지한다.

[8파일 대사 원본](evidence/existing-contract-blob-comparison.json) · [정확 계약·판정](existing-contract-verification.json)
