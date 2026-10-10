# DWI-02 공통 화면 응답 계약

`src/application/enterprise/dtos/decision-views.ts`에 view version1·비교 문맥·지표 상태·G01~G10 기본 자료 형식을 추가했습니다. `mappers/decision-views.ts`는 기존 고정 안건·평가·CostValue를 화면 계약으로 변환합니다. 실제 조회 API와 차트 소비자는 후속 DWI-22/23에서 연결합니다.

| 계약 | 구현 |
| --- | --- |
| 기존 저장 형식 | calculated/unknown/not_applicable을 그대로 유지하고 화면에서 known/estimated/unknown/not_applicable로 변환합니다. |
| 제한 상태 | restricted는 value null과 제한 사유만 갖습니다. 금액·범위·원천·부분합 필드가 없는 별도 union입니다. 실제 현재 권한 투영은 DWI-03에서 연결합니다. |
| 정밀도 | Decimal.toString으로 값과 부분합을 직렬화합니다. 금액을 Number로 바꾸지 않습니다. |
| 비교 문맥 | 고정 안건과 같은 scope/case의 기준안만 사용합니다. 기간·비용 기준·통화·결과 단위·모집단·조건 개정을 전달합니다. |
| 비용 표시 | 결과당 비용의 단위는 KRW/item처럼 분모를 포함합니다. 산정 값에 분모 단위가 없으면 거부합니다. |
| 비교 결론 | 기존 엔진의 comparability·claimEligibility를 사용합니다. period/denominator 불일치에서 전체 순위를 허용하지 않습니다. 비용 비교에서 품질 통과·승인·실행을 생성하지 않습니다. |
| 합성 의존 | 전달된 간접 합성 의존과 직접 synthetic_fixture 참조를 보존합니다. 공개 가격을 사용해도 합성 입력 의존을 제거하지 않습니다. |
| 비용 기준 | cash→nominal_cash, period_cost→period_cost를 명시적으로 연결하고 다른 Enterprise 비용 기준은 TCA의 두 기준으로 강제 변환하지 않습니다. |
| 화면 템플릿 | 기존8개 decisionType에 연결합니다. 저장 enum을 늘리지 않습니다. |

신규 graph 계약은 series마다 대안 revision과 metric point를 갖는 공통 형식입니다. 실제 그래프별 payload·정책·범위는 DWI-18~22에서 확장합니다. 상세 설계의 축약 예시는 이 contract_ready 형식과 구분합니다.

시험은 `decision-view-contracts.test.ts`의20개와 기존 평가 시험14개입니다. RED는 새 mapper가 없어 import 단계에서 실패했습니다. 첫 GREEN에서는 비교 기간을 바꾼 시험 fixture의 결과 기간이 이전 값으로 남아1개가 실패했습니다. 같은 대안 안의 결과 기간을 맞춰 유효한 비교 반례로 수정했고34개가 통과했습니다. 이 실패 로그도 보존합니다.

품질 미확인·분모0·부분 비용·큰 Decimal·음수 credit·통화 불일치·직접 합성 표시 누락을 확인했습니다. 제품 엔진을 복제해 기대값을 만들지 않았으며 상태·상수·고정 비교 결과로 검증했습니다. SQL/HTTP/브라우저와 전체180개 기준 완료는 아직 아닙니다.
