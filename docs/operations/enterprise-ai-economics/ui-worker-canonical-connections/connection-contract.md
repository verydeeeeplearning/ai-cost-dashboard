Orchestrator·통합 담당에게 필요한 정확한 연결 계약

수신 요청 대상: `01a11856-9de6-75b7-a70c-571e8d28803b`, `01a115b8-b66b-71c7-89b6-02a1af47d0b4`. 소스 `8654ceb61de2179dcb026e5b68f92aaecf4d4a37`. 다른 worker DTO를 복제하거나 공통 runtime을 임의 업그레이드하지 않았습니다.

TC/CSV

실제 파일은 `src/app/enterprise/server/server-ledger-tca-panel.tsx`, `src/app/enterprise/server-workspace-client.tsx`, `src/presentation/enterprise/server-tca-panel.tsx`입니다. `server-tca-editor-panel.tsx`는 frozen checkout에 없습니다. leaf는 `src/app/enterprise/server/server-tca-lineage-panel.tsx`입니다. props는 기존 scope/api/initialRunId/onProjection과 신규 optional `download:EnterprisePostDownload`입니다. download는 기존 `EnterprisePostFileClient.download(path,body,signal)`에 위임합니다. 반환은 기존 `application/ports/result-exporter.ts`의 ExportedFile이며 DTO 추가가 없습니다.

```tsx
const download = (path: string, body: unknown, signal?: AbortSignal) =>
  files.download(path, body, signal)
// 성공한 freeze/read의 ID를 별도 state로 보존하고 view가 null이어도 mount를 유지합니다.
<ServerTcaLineagePanel
  key={`${scope.organizationId}:${scope.dataMode}:${lineageRunId}`}
  scope={scope}
  initialRunId={lineageRunId}
  api={serverWorkspaceApi}
  download={download}
  onProjection={(next) => {
    setView(next)
    setFixedLedger(null)
    setPreview(null)
    setFile(null)
    setDetailReadFailed(false)
  }}
/>
```

이 snippet은 제안이며 common 적용/타입/browser를 완료했다고 기록하지 않습니다. callback(null)이 leaf를 unmount하는 `view && leaf` 형태는 현재 조회와 focus를 취소합니다. canonical의 정적 fixed TcaResultDetail를 이 leaf drawer로 조립할 정확한 slot/prop 경계와 source SHA가 필요합니다. preview용 정적 상세는 유지할 수 있습니다. common이 수행하는 다른 pending command와 leaf pending 조회도 서로 오래된 projection을 되살리지 않게 조정해야 합니다. 기존 full CSV 본문 textarea와 file는 같은 callback에서 제거해야 하며 이전 성공 파일을 재사용하지 않습니다. 조직/mode/runId만 저장하고 doc·CSV bytes는 local/sessionStorage에 저장하지 않습니다.

기존 API POST `/api/organizations/{org}/enterprise/tca-evaluations/{runId}/export` body `{dataMode,expectedFingerprint,projection:'full'|'restricted'}`입니다. fresh GET 전후 동일 run/org/mode/fingerprint를 확인하며 full restricted면 file:null, 명시 restricted는 서버 메타 CSV만 요청합니다. 파일 반환 뒤 추가 현재 read가 실패하면 다운로드와 금액 adoption 모두 실패합니다. current report 허용은 POST 서버가 재확인합니다. 다운로드 Blob/anchor·파일명·URL revoke는 단위 시험으로 확인했으며 canonical native browser/full403/restricted metadata bytes는 새 coordinated browser 전 UNRUN입니다.

EE-UX-08

parent가 제공한 leaf SHA `f5ba6f3ad1135321fa72d72d421708e77e063dcd`, 통합 leaf 수신 `49b33b9324536d1fcc7b5d84739eae70de599aaa`를 읽었습니다. 기존 `ui-worker-tca-lineage/pending-ee-ux08-assembly.patch`는 own UI 기준 적용 검사 PASS0의 미적용 조립안입니다. 새 ServerContractTransitionPanel에 fixed contract/scope/parentBusy를 넘기는 조립만 수행합니다. 기존 resource/portfolio CF는 유지합니다.

필요한 확정 파일은 `src/application/enterprise/dtos/contract-transition-preview.ts`, `src/domain/enterprise/contract-transition-timeline.ts`, `src/application/enterprise/ports/contract-transition-recognition-reader.ts`, 이에 의존하는 comparison use-case·strict HTTP factory·reader adapter·server-container·동일 transaction repository/SQL/schema closure와 `src/app/enterprise/server/server-contract-transition-panel.tsx`입니다. own frozen4702에는 새 DTO/reader가 없습니다. common의 fixed recognition policy 저장 및 strict reader 연결이 포함된 exact commit/path/hash closure를 전달해 주세요. `readFixed(context,scope,contractRevisionId,policyRevisionId)`는 현재 role/E02 read/process와 fixed contract/policy hash를 검증하고 마지막 응답 직전에도 현재 권리를 확인해야 합니다.

새 packet에서 사용할 필드는 `cash.{keepOutflow,switchOutflow}`, `periodCosts.{keep,change,incremental}`, `periodCost`, `keepObligations/changeObligations`, `sunk`, `missingObligations/preservedCashEventIds/overdueObligations`, `comparisonPeriod`, `overlap.{basis,actualExecution,hours,intervals}`, manifest의 fixed contract/policy hash·asOf·transitionPolicyVersion입니다. 정책 없음/reader 미연결은 periodCost unknown입니다. persisted:false/authorizationCreated:false/claimEligibility.realizedSavings:false를 유지합니다. 이 DTO를 UI에 복사하지 않고 확정 typed import로 사용합니다.

공급상품 P02/P03/P06

parent source SHA `98433b34c8198bdf5928f2a0a48305d5cf846b74`의 typed source를 읽었습니다. common 수신 완료 SHA와 `src/application/providers/dtos/provider-offerings.ts`, `src/domain/providers/provider-offering.ts`, `provider-evidence-applicability.ts`, `src/infrastructure/http/routes/provider-offerings-api.ts` 및 E02 `provider_offering{entityId,revisionId}` 대상/동일 transaction repository/UoW/capability/audit/schema/Next closure가 필요합니다. 실제 source 기반 public API 가격 후보를 합성 공급상품으로 대체하지 않고 기존 비교·승인 UI에 연결합니다.

현재 ProviderOfferingView는 offering/revision/publicAssessment/technicalMeasurement/rating만 반환하며 price list가 없습니다. 재방문한 기존 화면에서 priceRevisionId를 선택할 **가격 개정 read projection/GET 경로·typed 반환 필드**를 확정해 주세요. 마지막 POST price 응답만 기억하는 방식은 재방문/current read 확인을 충족하지 않습니다. 임의 prices 필드나 API를 만들지 않았습니다.

ProviderFrozenInputView의 `input`, `approvalTarget`은 고정 계약입니다. approvalTarget의 정확한 필드는 `type:'provider_offering'`, `offeringId`, `offeringRevisionId`, `priceRevisionId`, `frozenInputId`, `frozenInputHash`입니다. 이 target을 기존 결정·원장·승인에 채택하는 **각 소비 API 경로/request field와 typed DTO 파일**, fixed input 검증/현재 read/process 및 idempotency/CAS 요구를 확정해 주세요. leaf 보고는 해당 소비 연결이 통합 담당 선행이라고 명시하며 consumer request는 제공하지 않습니다. approval_input은 불변 입력이며 실제 승인/체결/집행이 아닙니다. priceSubtotal을 전체 TCA로 표시하지 않습니다. public_assessment·technical_measurement는 독립 channel이며 미등록 score/grade/rank는 null/unknown을 유지합니다.

브라우저 실행

공통 계약을 받은 뒤 현재 결과가 없는 오류·권한 회수, 고정 refs/asOf 정정, 예약 취소/반복 클릭, reload/back, 모바일 및 full/restricted 실제 CSV 다운로드를 확인할 수 있도록 통합 native 검증과 시간대를 조율해야 합니다. 다음 browser 시작 전 own/integration cache·모든 report/output 논리 파일 bytes와 디스크 free를 다시 측정합니다. 현재 보고는 새 browser/storage reservation이나 고객 수용을 주장하지 않습니다.
