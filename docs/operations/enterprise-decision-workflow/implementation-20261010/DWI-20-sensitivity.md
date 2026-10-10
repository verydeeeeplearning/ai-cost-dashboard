# DWI-20 수요 민감도와 불연속 계산 기반

상태는 `in_progress`입니다. 수요·FX 시나리오를 실제 기존 경제 계산기로 평가하는 어댑터와 G05의 구간·교차 분석을 추가했습니다. 분석 작업 저장·lease·API·화면·전체 TCA 고정 연결의 완료 증거는 아닙니다.

## 같은 계산기 사용

`DecisionDemandScenarioEvaluator`는 기존 `DecisionScenarioEvaluator` 포트를 구현합니다. DWI-15의 `evaluateDecisionEstimation`이 실제로 이 어댑터를 소비합니다. 각 대안의 고정 지급 일정은 `evaluateInvestmentCashFlow.cashTotal`을 음수 현금 유출에서 양수 지출로 옮기며, 수요·토큰·공수·환율 비용은 `evaluateOperatingSensitivity`로 계산합니다. 자원 용량은 `summarizeResourceUsage`로 검사합니다. 그래프를 위한 별도 비용 수식이나 fixture 콜백을 사용하지 않습니다.

결과는 `direct_only`, `conditional_cost`, `selectionRecommended:false`입니다. 비용 교차가 GPU 품질 통과·계약 충족·실현 절감이나 구매 추천으로 바뀌지 않습니다. 범위와 가격은 테스트의 합성 시연 가정이며 실제 공개 가격·확보한 고객 자료로 표시하지 않습니다. 제품 코드에 oracle 금액을 고정하지 않았습니다.

## 구간·교차 계약

- 수요 축의 유효 구간과 경계의 포함 여부를 고정합니다. GPU 증설처럼 정책이 바뀌는 경계는 별도 구간으로 평가합니다. 실제 시나리오와 경계 양쪽의 한계값을 구분하므로 한계값을 실제 적용된 비용으로 표시하지 않아야 합니다.
- 같은 구간에서는 모든 탐색 지점을 같은 계산기로 다시 평가합니다. 원값은 Decimal 문자열로 유지하고 `displayValue`의 두 자리 반올림을 다음 평가 입력으로 사용하지 않습니다. 반복 소수 교차는 정책 해상도 안의 하한·상한과 양쪽 비용 차이를 제공합니다.
- `pairs`는 기준안 대비 각 대안의 `none`, `crossing`, `multiple_crossings`, `contact`, `coincident`, `switch_only`, `undetermined`를 구분합니다. 불연속에 따른 우위 전환은 같은 비용의 정확한 교차로 만들지 않습니다. 계산 불가 구간이 있으면 이미 확인한 교차를 유지하면서 전체 판정은 미확인입니다.
- `breakpoints`는 대안별 연속·불연속·미확인을 반환합니다. `feasibleSegments`는 용량 경계를 추가로 나누고 계산 불가 구간의 보간을 금지합니다. 용량 초과·미확인 입력·유효 범위 밖은 0원이 아닌 미산정입니다.

## 고정 입력과 DWI-21 연결

`sourceManifest`는 구간별 운영 가정·실제 지급 일정·자원 개정·비교 기간·통화·월 수요 환산 배수를 보존합니다. `breakpointPolicy`는 구간·포함 경계·탐색 해상도·표시 정밀도·계산 상한을 보존합니다. 각 point의 입력 manifest에는 정책 ID/hash, 조직·mode·기간·통화·비용 범위, source hash, 분석 아티팩트 hash, 수요·FX 원값, 구간 ID와 실제 시나리오/한계값 종류가 들어갑니다. 각 point hash와 전체 input/result hash·fingerprint를 반환합니다.

새 공통 분석 identity `DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH`는 source manifest·포트 결과·point manifest·최상위 입력과 문서에 연결했습니다. 기존 workflow/TCA 아티팩트는 수정하지 않았습니다. 분석 job은 이 입력·point·artifact를 저장하고 현재 근거 접근을 다시 검증해야 합니다. 이번 계산 함수가 DB 권한 확인이나 저장을 대신하지 않으며 `accessValidation:required_at_caller`를 반환합니다.

계산 상한은 대안 16개, 명시 구간 32개, 실제 평가 지점 1024개, 교차 탐색 96회, 대안별 고정 현금 사건 128개입니다. `maxEvaluations`는 호출자가 더 낮게 지정할 수 있으며 상한을 넘으면 결과를 임의 축약하지 않고 거부합니다. 이는 유한 계산 계약이며 5초 처리 목표의 계측·job 정책 확정은 남았습니다.

## 검증과 남은 범위

`test/unit/domain/enterprise/decision-sensitivity-breakpoints.test.ts`는 실제 어댑터와 DWI-15 추정 경로의 임의 세 지점·독립 oracle, 교차 없음·접점·일치 구간·복수 교차·증설 우위 전환·용량 초과·미산정·계산 한도·manifest 재현을 검증합니다. 현금 비용 oracle은 설계의 150,000건 GPU 376,400,000원, 150,001건 GPU 452,400,720원/API 431,402,520원입니다. 교차 구간은 `215,000,000/1,800`과 `291,000,000/1,800`건/월을 포함합니다.

실행별 RED/GREEN·관련 회귀·lint·최종 source hash는 `DWI-20/result.json`과 `native/dwi20-sensitivity-*`를 따릅니다. 초기 전체 타입 검사에서 다른 병렬 lane 오류와 이 파일의 nullable 추론 오류를 발견했으며, 이 파일은 명시적인 종료 함수로 수정했습니다. 최종 전체 타입·계층·공통 품질 판정은 root 통합 검사에서 확인합니다.

현재 그래프 분석 축은 수요이며 같은 FX를 고정합니다. 추정 포트의 개별 시나리오에서는 FX 변경도 계산합니다. 임금·GPU 활용률 등 다른 축, 전체 TCA, 실행 권한/저장 연결, 실제 Next UI와 운영 배포는 남았습니다. 기존 운영 계산이 음수 고정비를 지원하지 않으므로 순환급 고정비는 미산정 사유로 제한합니다. 고객 API·비밀 파일·운영 자료·추가 브라우저·stage·commit·push를 사용하지 않았습니다.
