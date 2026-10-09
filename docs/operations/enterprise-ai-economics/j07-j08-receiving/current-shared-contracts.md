# 현재 공통 계약 회신

통합은 UI 후속 `59bb41aa`·보고 `17050381`·증거 교정 `ec0cdf24`까지 반영했다. 원본22/53/7 file blob과 native44개는 [추가 대사](extra-bytes-verification.json)에서 불일치0이다. Root·CSV·portfolio 계약은 기존 구현을 사용하며, 아래 청구 원장 계약을 추가했다.

## Root 문맥 및 TC CSV

공통 수리 SHA는 `8c3207b13492adb32d85e9c05cdec57c45f3a5e5`다. `src/app/enterprise/server-workspace-client.tsx`가 `EnterpriseShell`의 `context`에 `workspaceShellContext(bootstrap)`을 전달하고, 각 화면 링크에도 `enterpriseContextHref`로 같은 문맥을 고정한다.

- `src/app/enterprise/server/server-workspace-shell-context.ts`: `workspaceShellContext`, `useWorkspaceShellContext`.
- 타입은 `src/application/enterprise/dtos/ui-editing.ts`의 `EnterpriseShellWorkspaceContext`다. 필수는 `scope`, `service{id,entityId,name}`, `period`, `boundary{reportingCurrency,recognitionBasis}`, `baseline{baselineAlternativeRevisionId}`다. 선택 `ledger{ledgerId}`, `evaluation{runId}`를 사용한다.
- TC CSV factory는 `src/infrastructure/http/routes/enterprise-tca-api.ts`의 `createEnterpriseTcaRoutes().tcaExport`이며 중앙 composition에 등록돼 있다.
- URL은 `POST /api/organizations/:organizationId/enterprise/tca-evaluations/:runId/export`, body는 `{dataMode,expectedFingerprint,projection:'full'|'restricted'}`다. GET CSV URL을 새로 만들지 않는다.
- `src/application/tca/evaluations.ts`의 `TcaEvaluations.exportCsv`가 새 현재 접근·internal_report 권리 확인 뒤 고정 Result3의 `result.rows[*].cost`를 쓴다. 금액 기준은 `recognitionBasis` 열에 고정한다. CSV는 UTF-8 BOM/CRLF, formula 문자열 이스케이프, `private,no-store`이며 restricted projection은 금액을 비운다. 파일명은 `tca-<runId>.csv`다.

## Portfolio 현재 승인·예약 GET

leaf SHA는 `ddbd48ddd41d9ed704928b517e9b42772d67308a`, 중앙 등록 SHA는 `3bfcc377ebc1058e457ae2da41824764fc9a21a1`다.

- `src/infrastructure/http/routes/enterprise-investment-state-api.ts`: `createEnterpriseInvestmentStateRoutes`, `EnterpriseInvestmentStateApiDependencies`.
- 중앙 `src/infrastructure/http/routes/enterprise-composition.ts` 및 기존 Next wrapper의 GET에 연결돼 있다.
- `GET /api/organizations/:organizationId/enterprise/portfolios/:portfolioId/authorizations?dataMode=demo|customer`: handler `portfolioCurrentAuthorization`, 반환 현재 `PortfolioAuthorizationRecord|null`.
- 같은 접두사의 `/budget-links?dataMode=demo|customer`: handler `portfolioBudgetLinksRead`, 반환 `PortfolioBudgetReadState{authorization,links,summary}`. 승인 없음은 null/[]/null이다.
- 타입은 `src/application/enterprise/use-cases/read-portfolio-budget-state.ts`의 `PortfolioBudgetReadState`, `PortfolioBudgetReadLink`다. link는 `baselineMappingRevisionId`, `mappingRevision`을 포함한다. summary는 Money JSON의 `limit`, `limitUsed`, `cashPaid`, `remaining`이며 금액은 문자열이다. 현재 reserved/linked만 사용 한도에 넣고 지급은 별도다.
- GET은 현재 멤버십 및 고정 근거 권리를 재확인하며 업무·감사·signal을 저장하지 않는다. 과거 승인·평가 ID/fingerprint를 새 승인으로 해석하지 않는다.

## 실제 청구 → native 원장

`enterprise-billing-scope-api.ts`의 `createBillingProductionRoutes`에 `billingLedgerMaterialize`와 `billingLedgerRead`를 추가했다. 기존 `enterpriseBillingProductionRoute` 구성과 두 thin Next wrapper를 사용한다. 정확한 입력·응답·조건은 [API 계약](../billing-scope/ledger-materialization/api-contract.md), 국소 저장·권한·계보 증거는 [검증 보고](../billing-scope/ledger-materialization/README.md)를 따른다.

청구 원열에서 서버가 읽은 `recordId/importId/sourceHash/parserVersion/original`과 고정 admission/parser/업무 mapping·현재 head fingerprint를 대사해 `origin:'organization_record'` 비용행을 생성해야 한다. 합성 demo의 `syntheticDependency:true`는 유지하며 `manual_assumption`으로 금액을 복사하지 않는다. 명시 component/경제 사건·UTC 기간·통화·인식 기준을 유지하고 source 근거와 별도 불변 binding을 저장한다. 수량/금액·권리·결과 hash는 client input으로 받지 않는다.

같은 transaction에서 멤버십/현재 process 권리, ledger CAS, binding 및 등록 audit·멱등을 처리한다. 청구 head의 fingerprint가 달라지면409로 거부한다. UI는 초안을 유지하고 비교를 새로 조회해야 한다. 조회는 과거 고정 원장을 current read 권리로 복원한다. 청구에 없는 지급 시각이나 현금 흐름을 임의로 만들지 않는다.

- `POST /api/organizations/:organizationId/enterprise/billing-scope-mappings/:mappingId/ledger-materializations`에 `BillingLedgerMaterializeInput`과 `Idempotency-Key`를 전달한다. 최초 생성은 `ledgerId:null,expectedRevisionId:null,expectedGeneration:0`, 정정은 같은 원장의 고정 revision과 generation을 보낸다.
- 201 응답의 `{ledgerId,generation,boundary,revision,materialization}`에서 `revision.id`와 `boundary.id`를 TC 입력에 고정한다. 기존 계획 원장은 변경하지 않는다.
- `GET /api/organizations/:organizationId/enterprise/billing-ledger-materializations/:ledgerRevisionId?dataMode=demo`는 같은 고정 응답을 현재 read 권리로 복원한다. 업무·감사 쓰기는 없다.
- DTO는 `src/application/enterprise/use-cases/materialize-billing-ledger.ts`의 `BillingLedgerMaterializeInput`/`BillingLedgerMaterializationView`, 전체 원천 binding은 `src/domain/enterprise/billing-ledger-materialization.ts`다. 별도 UI DTO 복제를 피한다.
- period_cost demo만 저장한다. nominal_cash는 지급 증거 부재로422, 여러 비용 category/owner 매핑은 명시 규칙 부재로422다. 고객 수입·지급·전체 ROI 검증으로 확대하지 않는다.

새 UI prepared browser spec은 `ENTERPRISE_UI_J08_FULL_FOLLOWUP=true` 게이트에서 실행한다. 현재146 단위/DOM 증거를 browser/DB/build PASS로 확대하지 않으며 대형 실행은 부모 순서 조율을 기다린다. 삭제·junction 변경·정리 대상9폴더의 새 쓰기는 하지 않는다.
