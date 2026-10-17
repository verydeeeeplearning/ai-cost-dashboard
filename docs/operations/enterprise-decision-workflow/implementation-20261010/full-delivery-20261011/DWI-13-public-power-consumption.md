# 과거 공개 요금과 시스템 전력 설정의 고정 소비

2026-10-12 작업 기록입니다. 새 모델·계산 artifact·DB migration은 추가하지 않습니다. 기존 2026년 한국전력 안내문의 이용 제한도 보존합니다.

## 자료와 적용 범위

공공데이터포털의 한국전력 2024-07-01 HWPX를 새 공개 원천으로 사용합니다. 원문 SHA-256은 `2c612e31e9a910f3cf26c890fcd3a4f7e68b38b398a41f2945a749c86c2877cb`입니다. 현재 고객의 확정 요금·청구서로 해석하지 않습니다.

회사의 부하·PUE·요금 적용 전력·배부 비율은 버전이 있는 합성 시스템 설정에서 공급합니다. 화면과 명령은 고정 안건·평가·대안을 선택하며 사용자가 금액을 다시 입력하지 않습니다. 기본료의 청구 월은 합성 계약 정책이 정한 UTC 달력의 정확한 한 달에 한정합니다. 부분 월·복수 월·시작 시각이 다른 기간은 자동 채택을 거절합니다.

기본료 청구액과 업무 배부액을 합산하지 않습니다. 업무 배부 기본료와 전력량 요금만 확인 부분에 포함합니다. 현재 지역 적용·기후환경요금·연료비 조정·세금·청구 반올림은 미확인으로 유지합니다. 임대 GPU에 전력이 포함됐거나 포함 여부가 미확인이면 별도 설비 전력을 추가하지 않습니다.

## 기존 저장 경로

공개 원문과 합성 설정은 정상 E02 source·rights·capture·evidence·applicability 명령으로 저장합니다. 두 근거를 가진 기존 v1 `facility_energy` 행은 `manual_assumption`과 `mixed`로 기록합니다. 여기서 가정은 서버의 명시된 시스템 정책이며 수동 금액 입력을 뜻하지 않습니다.

`historical-public-electricity/1`의 고정 근거 pin은 전용 이용 guard와 저장소 reader가 검증합니다. 원문·근거 hash와 고정 설정을 읽어 기존 전력 계산으로 확인 부분을 다시 계산하며 금액 위조를 거절합니다. 일반 가정 행의 허용 범위를 확장하지 않습니다. 현재 권리·보존 기간은 같은 snapshot에서 다시 확인합니다.

정상 TCA 평가를 저장한 뒤 원래 안건 평가의 다른 TCA pin을 보존한 새 평가에 해당 대안의 전력 원장을 명시적으로 연결합니다. 해당 대안에 이미 다른 TCA 비용이 있으면 임의로 덮어쓰지 않고 결합 원장이 필요하다고 거절합니다. 전체 비용 범위는 여전히 부분이며 전체 대안 순위를 만들지 않습니다.

## 검증 상태

- 계산·고정 공개 자료·청구 월 경계·기존 공개 자료 회귀: `dwi-public-power-unit-green-03`, 4개 파일 14건 통과.
- 변경된 저장소 재계산 reader의 scoped lint: `dwi-public-power-proof-lint-01` 통과.
- 실제 SQL/HTTP `dwi-public-power-http-green-04`은 1개 fixture로 통과했습니다(50.76초). `green-03`의 기존 engine projection 전용 저장 정책 실패를 확인한 뒤 기존 혼합 근거 가정 경로로 수정했습니다.
- 실제 SQL fixture는 공개 원문 저장, 부분 TCA와 새 안건 평가, 기존 pin 보존, GET 무쓰기, 멱등 재전송, 금액 위조와 현재 권리 회수 반례를 검사합니다.
- 실제 Next 화면에서 새 평가 E1의 전력 근거가 조회되지 않는 결함을 발견했습니다. `dwi-public-power-followup-red-01`로 실패를 확인한 뒤, E1의 정확한 TCA·원장 pin을 따라 원래 E0의 profile과 공개 원문을 검증하도록 수정했습니다. `dwi-public-power-followup-green-01`은 1개 fixture로 통과했습니다(63.03초).
- 새 평가의 GET은 원래 전력 금액·profile·근거 hash를 보존하며 쓰기를 수행하지 않습니다. 기존 TCA가 있는 대안은 `canCreateEvaluation: false`와 `EXISTING_COSTS_REQUIRE_COMBINED_LEDGER`를 반환해 중복 평가 생성을 제한합니다.

## 공개 GPU와 거시 자료의 다음 경계

공식 AWS PriceList의 Tokyo 버전 `20261009203134` 원문은 별도로 보존했습니다. 응답 CSV SHA-256은 `ef5e6d14a24f6b5141850d81df531aaac5c3c3e22b7e55e1c7033f58f6dcd623`이며 288,632,157bytes를 gzip 15,975,012bytes로 저장했습니다. 기존 웹 가격 JSON은 수정하지 않습니다. 정상 사용 중인 Linux·Shared·OnDemand·RunInstances 행과 인스턴스당 GPU 수를 고정해야 하며 예약 용량의 0원 행을 일반 가격으로 사용하지 않습니다. 새 reader의 단위시험과 Main→legacy 원장→TCA→안건 소비는 아직 남아 있습니다.

거시 자료는 기존 `evaluateMacroInvestment`의 명시된 할인율 참고만 연결할 수 있습니다. 현재 투자·예산 명령에는 고정 현금흐름과 할인 정책 생산 경로가 없으므로 필요한 공개 참고의 적용 계약을 먼저 대조합니다. 공개 금리를 기업 WACC로, GDP를 고객 수요로 자동 채택하지 않습니다.
