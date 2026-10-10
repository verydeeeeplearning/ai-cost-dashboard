# DWI-18 비용 추이와 변화 분해 계산

2026-10-11에 G01의 기간·표시 계약과 G02의 순차 대체 계산을 추가했습니다. DWI-18은 `in_progress`입니다. 현재 제출물은 고정 입력을 계산·변환하는 기반이며, 실제 업무 workspace·화면·현재 권한·DB 저장 연결의 완료 증거가 아닙니다.

## 공통 산식과 oracle

`decision-cost-drivers.ts`는 외부에서 기여액을 받지 않습니다. 요청 집단별 처리량, 모델 비율, 모델별 추가 재시도 요청, cache 읽기 입력 토큰을 고정하고 기존 `calculateApiCost`로 순차 대체 전후 비용을 계산합니다. 정책은 `decision-cost-drivers/sequential-api/1`이며 처리량→모델 구성→재시도→cache 순서를 결과와 manifest에 남깁니다. 단가는 이전 기간의 고정 값입니다. 단가·환율·일회성 사건 변화는 이번 네 요인으로 임의 귀속하지 않습니다.

합성 oracle의 고정비는 1,000,000원입니다. 모델 A/B의 100만 입력 토큰당 단가는 100,000/120,000원이고 요청당 입력은 100만 토큰입니다. 이전 80건 전부 A, 현재 100건의 A/B 비율 0.8/0.2, A 추가 재시도 3건, A cache 읽기 700만 토큰·읽기 단가 0원을 사용합니다. 재계산 비용은 9,000,000→11,000,000→11,400,000→11,700,000→11,000,000원이며 기여는 +2,000,000/+400,000/+300,000/−700,000원입니다. 현재 수요 120건 반례도 산식으로 다시 계산했습니다. 이 수치·가격·수요는 합성 시험 자료입니다.

cache 읽기는 일반 입력과 cached 입력을 직접 분리해 공통 산식을 호출합니다. 비율을 나눠 되곱할 때의 반올림을 피하고 각 토큰을 한 번만 과금합니다. cache가 모델 구성에 이미 포함되면 구성 단계에서 함께 대체하고 별도 cache 기여는 `ALREADY_INCLUDED`로 반환합니다. 재시도가 처리량에 이미 포함되면 추가 요청을 다시 더하지 않습니다. cache 쓰기·배치·GPU 집단은 이번 API 분해 범위에 포함하지 않습니다.

## 미확인·부분합·비교 범위

원천이 없는 요인은 `amount:null`과 이유를 반환하며 고정한 이전 값을 유지합니다. 다른 확인된 기여와 전체 전후 총액으로 잔차를 계산합니다. 여러 집단 중 일부만 확인되면 전체 요인의 금액과 확인된 부분합을 구분합니다. `opening + knownContribution + residual = closing`은 Decimal 덧셈·뺄셈으로 보존합니다. 총액이 미산정 또는 부분합이면 전체 opening/closing과 residual은 null입니다. 원천 누락을 0이나 완전한 비교로 바꾸지 않습니다. 음수 credit 총액과 감소 기여는 허용하고 음수 수량·단가·비율은 거부합니다.

모델 비율 합은 1이며 모델·집단·고정 참조의 중복을 검사합니다. 현재 모델의 과거 단가가 없으면 반사실 비용은 미산정입니다. 요인 순서가 기여에 영향을 주므로 회계적 분해로 표시하며 `causalAttribution:false`를 유지합니다.

G01은 `observed/forecast/budget`, `reported_cost/invoiced_cost/usage_estimate/forecast/budget`, 대상 기간과 실제 표시 구간, `dataThrough`, 전체 금액과 부분합, 고정 참조를 구분합니다. 관측과 전망을 더해 실측 월 합계로 만들지 않습니다. 같은 범위의 관측·전망 구간이 겹치면 거부하고 예산은 별도 계열로 유지합니다. 관측 구간이 도착 기준시각을 넘으면 거부합니다.

## 서버·화면 소비 계약

`DecisionCostGraphInput`과 `createDecisionCostGraphs`는 순수 mapper입니다. 서버는 저장된 원장·TCA·snapshot·청구 대사 기록에서 값을 hydrate하고 총액·요인별 값과 참조 hash를 검증해야 합니다. 금액·기여를 클라이언트가 직접 지정해 저장하는 endpoint 계약이 아닙니다.

입력에는 양측 조직/mode·업무·기간·통화·비용 기준·비용 범위, `openingPins/closingPins`, `groups.factorSources`, `trend.pins`, `reconciliationPolicy`가 필요합니다. `engineArtifactHash`는 실제 소스에서 생성한 공통 분석 아티팩트를 사용하며 호출자가 지정하지 않습니다. 동일 기간 또는 명시적인 `sequential_periods` 정책을 사용하며, 조직/mode·업무·통화·비용 기준·범위·시간대가 다르면 기여와 잔차를 반환하지 않고 비교 제한을 표시합니다. 순차 기간의 겹침도 허용하지 않습니다. 양측 원통화·범위는 결과의 `beforeBasis/afterBasis`와 manifest에 보존합니다.

결과는 `ai-cost-dashboard/decision-cost-graphs` v1, `DecisionCostGraphsDto`입니다. 입력 manifest·result·fingerprint hash를 고정하며 각 막대의 `groups`에 대체 전후 입력·비용·원천을 남깁니다. 상세 재조회는 같은 고정 문서를 사용해야 합니다. 현재 권한은 mapper가 확인하지 않으며 `accessValidation=required_at_hydration_and_return`입니다. 서버의 기존 CurrentAccessReader·RequestContext로 manifest의 모든 참조와 파생 입력 권한을 hydrate할 때와 반환할 때 검사해야 합니다. 대사 참조가 있으면 정책을 생략할 수 없습니다.

## 검증과 남은 작업

모듈 부재 RED, cache 가격 계약 오류의 중간 실패와 수정 GREEN을 보존했습니다. 최종 신규 15개를 포함한 6개 파일·72개 시험이 통과했습니다. API 비용·청구 반사실·청구 범위 반사실·추정 정책 회귀를 함께 실행했습니다. 명령·파일 hash·저장 상한 기록은 [실행 증거](DWI-18-drivers/result.json)를 따릅니다. 시험은 기존 8GiB 상한 wrapper를 사용했습니다.

native 청구 대사·workspace·현재 권한·고정 문서 저장·실제 그래프와 막대 상세 조회는 통합 담당 작업에 남습니다. 전체 Quality Gate·브라우저·운영 반영은 확인하지 않았습니다. 기존 엔진·비용 원장·DB·공통 workspace와 배포된 snapshot은 수정하지 않았으며 고객 연결 보류를 유지했습니다.
