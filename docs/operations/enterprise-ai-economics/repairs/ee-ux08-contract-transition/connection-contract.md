# EE-UX-08 leaf 연결 계약

기준44364cbb7c48c07b1e91b418a6d8244b39eaf6b3. 기존 POST /api/organizations/:organizationId/enterprise/contract-transition-previews의 keep/change fixed contract refs + period/asOf/currency/dataMode는 유지한다. asOf는 실제 ISO 시각을 엄격 검증한다. 지급 사건의 at/amount/paymentStatus는 변경하거나 삭제하지 않는다. 비교 구간은 max(period.start,asOf)~period.end이며 구간 이전 paid는 sunk, 모든 due는 의무에 남긴다. overdue due의 지급일을 만들지 않아 cash는 unknown이다.

## 인식 policy reader

신규 application/enterprise/ports/contract-transition-recognition-reader.ts의 ContractTransitionRecognitionReader.readFixed(context,scope,contractRevisionId,policyRevisionId)는 strict payload/hash, 현재 역할·E02 read/process 권리를 검증한 고정 정책만 반환한다. 정책 ID는 계약 recognitionPolicyRevisionId에서 가져오며 요청은 금액·정책 payload를 받지 않는다. policy 없음 또는 reader 미연결은 periodCost unknown이다. 현 commercial contract repository가 nonnull recognitionPolicyRevisionId를 거부하므로 고정 policy 저장·strict reader 연결은 통합 담당의 선행이다.

반환 domain ContractTransitionRecognitionRevision은 EnterpriseScope+EnterpriseRevision, contractRevision:fixed ref, method:as_reported/calendar_days/equal_months, provenance, lines:[{cashEventId,servicePeriod,inclusion:included|excluded,exclusionReason:null|string}]이다. 모든 지급 사건을 한 번만 명시한다. 서비스 기간은 고정 계약 기간 안의 같은 timezone이며 제외 이유가 필수다. 금액은 그 고정 지급 사건에서 파생한다. fixed hash를 서버에서 다시 대사한다. as_reported는 전체 구간만, equal_months는 해당 timezone의 월 첫날 자정 경계만 확정한다. calendar_days는 해당 timezone의 자정/일수 경계에서 누적 인식액 차이를 계산해 반올림 보존한다. 실제 지급·이행 금액을 만들어 내지 않는다.

EnterpriseInvestmentComparisons.contractTransition(context,input,recognitionReader|null=null)의 세 번째 인자와 createEnterpriseInvestmentComparisonRoutes의 optional contractTransitionRecognitionReader만 추가했다. 기존 constructor/common UoW/SQL/schema/composition은 보존했다. integration factory 구성에 reader adapter를 주입하면 된다. reader는 마지막 응답 직전 재조회에서도 현재 권리를 확인해야 한다. 미연결 상태는 명시 unknown이므로 기존 경로를 조용히 확정 금액으로 바꾸지 않는다.

## 반환 DTO

application/enterprise/dtos/contract-transition-preview.ts의 ContractTransitionPreviewResult와 InvestmentContractTransition은 같은 typed 서버 응답이다. cash.{keepCash,keepOutflow,switchCash,switchOutflow}는 기존 Money wire 또는 unknown CostValue wire다. periodCost는 change와 같은 CostValue, periodCosts.{keep,change,incremental}, incrementalOutflow, keepObligations/changeObligations.{confirmed,hypothetical,futureConfirmed,futureHypothetical}, sunk.{keep,change}, missingObligations/preservedCashEventIds/overdueObligations, comparisonPeriod|null, overlap.{basis:fixed_contract_service_periods,actualExecution:false,hours,intervals}, syntheticDependency와 claimEligibility.realizedSavings:false를 함께 반환한다. 전체 packet의 manifest에 asOf·고정 계약/정책 hash·transitionPolicyVersion이 들어간다. 엔진 외곽 문서 형식은 기존 계약을 유지하며 persisted/authorizationCreated는false다.

## 독립 UI 조립 patch

신규 src/app/enterprise/server/server-contract-transition-panel.tsx는 기존 EnterpriseInvestmentWorkflowsApiClient.contractTransition을 재사용하며 serializable scope/고정 contract/parentBusy props를 받는다. 기존 server-investment-workflows-panel.tsx의 contract 전용 JSX(:468~550, 기준44364cbb)를 이 panel로 조립하는 patch만 UI 담당이 적용한다. 옛 contract 전용 input/result state를 제거할지 여부도 UI 담당이 소유한다. 해당 파일을 직접 수정하지 않았다.

```tsx
import { ServerContractTransitionPanel } from './server-contract-transition-panel'

{
  kind === 'contract' && 'paymentEvents' in revision && (
    <ServerContractTransitionPanel
      key={`${scope.organizationId}:${scope.dataMode}:${revision.id}`}
      scope={scope}
      contract={revision}
      parentBusy={parentBusy || command.busy}
    />
  )
}
```

위 command.busy는 기준44364cbb의 기존 useServerCommand 변수(:101)와 대사했다. key는 조직·모드·고정 계약 변경에서 새 편집 상태를 시작하는 연결 계약이다. 시점 수정/고정 refs 변경/취소/오류 시 이전 네 지표를 함께 제거하고 같은 새 packet만 표시한다. 시점 편집의 250ms 예약 요청도 취소할 수 있다. 저장·승인 의미를 확장하지 않는다. reader와 조립 후 실제 브라우저 재방문·정정·반복 클릭·취소·뒤로가기·모바일은 UI 우선 여정 뒤 순서대로 검증해야 하며 jsdom PASS로 대체하지 않는다.
