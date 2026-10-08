# 원래 criterion의 실패와 다음 연결

baseline999283e·실제 localhost3192·synthetic fixture를 기준으로 아래 조작을 재현했습니다. 제품 수정은 하지 않았습니다. leaf API가 준비됐다는 사실과 사용자가 실제 조작할 수 있다는 판정을 구별합니다.

| 재현 | 실제 결과 | owning UI 연결 지점/기존 typed 필드 |
| --- | --- | --- |
|390px 전사 메뉴 Enter→Escape/현재 전사 현황 재선택|aria-expanded=true 유지|`enterprise-shell.tsx`의 Escape/close/current-link/focus; 공통 소유이므로 미수정|
|TC API금액5000000→-1 저장|422/generic VALIDATION_FAILED, value=-1·aria-invalid 없음|`server-ledger-tca-panel.tsx`, draft/lastValid/fieldErrors; reset/undo; 입력·부분·완료 CTA|
|인력900만/교육비unknown·예상0.001·양의1원미만 단가|API비용1행만 편집; 예상결과/Goodput entry 없음|기존 TCA typed ledger category/CostValue·ScenarioInput7 outcome·Result3 numerator; 새 DTO 복제 대신 typed editor 필요|
|금액 근거/row detail 키보드 조작|금액/후보 표에서 source/formula/include/allocation drawer entry 없음|동일 고정 revision 기반 evidence/action/view와 민감값 projection 연결|
|actuals에서 TC 보기 선택→reload|실적·경제성 탭으로 복원|보기 URL state와 계산 fingerprint를 분리한 복원 필요|
|cash/period_cost 전환|select1 option cash·TC서식period_cost|공통 context/basis, 제목/총액/행/CSV 같은 recognition basis; 공통 소유 미수정|
|S06 두팀배부/한팀중단|resource name/capacity unknown만 있음|investment resource/costLine/usage/allocation fixed refs, stop horizon/resourceChangePreview 계약 활용|
|S07 잔여3개월/전환시점|contract name/hypothesis 저장만 있음|기존 contractTransitionPreview의 switch date/obligations/overlap·typed contract refs|
|S08 A/B/C/S·dependency preview|name만 편집, checkbox0|PortfolioFields choices/selectedChoiceIds/dependsOnChoiceIds/constraints; missingS자동구매 금지|
|S09 독립 예산/투자 승인|선택selected·승인/예산 연결 전만 표시|BudgetBaseline/InvestmentAuthorization 독립 endpoint/현재권리/CAS와 approved target UI|
|S10 billing/labor/quality import|measurementKind=outcome 고정|기존 strict MeasurementPreviewFields measurementKind/source/mapping/cohort·same dataset replace CAS|
|S11 지원/증분/품질 editor|price/demand/limit/cost만 편집|Observation commercial_plan fields supportCost/incrementalCost/qualityRate와 동일 고정 report/CSV projection|
|수요 rejection/fallback|overflowDisposition=queued 고정;20000/18000/2000은 actual PASS|typed DemandPolicy overflowDisposition/alternativeQuality, 실제 policy와운영효과 분리|
|재투입 role/target/stage/period|operator/같은업무/planned 고정;5201분422·실제관측없음은 PASS|OperatingEventInput capacitySourceId/targetServiceId/targetServiceRevisionId/roleId/minutes/stage/execution/laborDatasetRevisionId 및 plan/source의 period·별도 actual 근거|
|CAS 다른revision 후0.62 저장|409+입력보존, generic retry/현재조회|원인별 비교/새 개정/취소 recovery를 분리; 현재조회draft보존은 PASS|

UX09는 사용자 지시상 진행 중인 자동 bridge 의존입니다. 새 offering adoption이 원장/근거를 한 번 적용하고 새 run을 만들며 취소/과거run을 유지하는 통합 후 재검증이 필요합니다. 이 작업에서 bridge를 구현하거나 공통 blob을 복사하지 않았습니다.

U04의 native browser toolbar200%와 U02의5상태 전체, C10 공개자료만의4화면/임계값, approved targets, 5경제상태, 상품 report/CSV, 실제 collector 실패, J08 mock clone 전체가 UNRUN으로 남습니다. 고객/실인증은 현재 delivery-scope의 별도 보류이며 새 credentials/외부시스템 연결을 만들지 않았습니다.
