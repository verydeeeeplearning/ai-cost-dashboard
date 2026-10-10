# DWI-05 최소 자동 연동 계약

필요한 사실의 종류와 물리적인 연결을 구분했습니다. 원천 여러 개가 같은 연결을 사용하면 공수를 한 번만 계산합니다. 등록 원천의 capabilities로 비용·품질·계약·투자·실행 후 비교·상품 검토에 필요한 자료만 선택합니다. 공개 GPU·국내 전력·임금·환율·거시 자료는 별도의 추정 입력으로 두며 고객 시스템 연결을 필수로 추가하지 않습니다.

## 파일과 계약

- `src/domain/enterprise/decision-fact.ts`: 사용량·청구·결과/품질·공수·자원·계약·예산·실행·매출의 명시적 자료 타입입니다.
- `src/application/enterprise/dtos/decision-fact-feed.ts`: 연결·원천·batch·cursor·watermark·dataThrough 계약입니다.
- `src/application/enterprise/ports/decision-fact-feed.ts`: 동일한 describe/readBatch 포트입니다. 임의 URL·고객 자격 증명은 입력으로 받지 않습니다.
- `src/application/enterprise/use-cases/plan-decision-fact-feeds.ts`: 연결 목록 정리와 필요한 원천 선택입니다.

각 사실은 조직·mode·원천 key/revision·사건/관측 시각·효력 기간·정정/취소·대체 참조·합성 의존·누락·계보·hash를 갖습니다. 수치는 Decimal 문자열이고 미확인 값은 필요한 필드에서 null로 구분합니다. 수집 시각은 원천 관측 시각을 덮어쓰지 않고 DWI-07의 수신 기록에 별도로 저장합니다.

연동 부담은 제공된 `setupHours + customerPreparationHours + horizonMonths × monthlyMaintenanceHours`로 비교합니다. 기본 비교 기간은12개월이고1~36개월을 지원합니다. 이 값은 계획용 공수 추정이며 고객 견적·계약 금액이 아닙니다. 같은 원천에 필요한 자료가 이미 있으면 재사용하고, 새 DW를 만들기 위한 고객 측 가공 공수도 포함합니다. 주어진 후보와 공수가 같을 때 입력 순서와 무관한 결과를 반환합니다.

공수가 미확인이면 totalEstimatedHours를0으로 바꾸지 않습니다. 선택된 연결의 공수가 미확인이면 null이고, 대안 중 미확인 공수가 있으면 effortComparison이 incomplete입니다. 비용 비교가 불완전한 경우의 선택 목록은 잠정 계획이며 최저 비용의 확정 결과가 아닙니다.

`availableAnalyses`는 자료 종류의 확보 범위를 뜻합니다. 이것만으로 실제 비용·품질 통과·투자 승인을 확정하지 않습니다. 비교 기간·통화·모집단·근거·현재 권한은 실제 계산과 조회에서 다시 확인합니다. 반복 수동 입력·CSV·고객 DW 구축을 빠진 자료의 기본 해결책으로 만들지 않았습니다.

## 현재 고객 연결 보류

고객 어댑터는 describe를 호출하기 전에 차단합니다. 실제 고객 API·파일·계정은 연결하지 않았습니다. 합성 통합 프로필과 품질 분리 프로필이 동일 포트를 구현하며, [DWI-06 구현 기록](DWI-06-contract.md)에 실행 증거를 연결합니다. adapter의 scope 확인은 원천 범위 검사이며 실제 수집·저장의 현재 사용자 권한을 대신하지 않습니다.

원천 kinds만 보고 비용·품질이 확인됐다고 판정하지 않습니다. billing 금액·outcome 관측·contract 조건은 각각 필요한 읽기/처리 권한을 요구해야 하며, sourceKind가 synthetic_fixture라는 이유로 이 검사를 생략하지 않습니다. 이 연결은 DWI-07과 화면 조회 작업에서 계속합니다.

## 검증

프로필 선택12개 시험과 실제 합성 어댑터의 통합/분리 프로필 시험을 확인했습니다. 하나의 집계원 재사용, 같은 연결의 중복 계산 방지, DW 고객 가공 비용, 누락 품질, 조건부 계약/예산/매출, 미확인 공수, 현재 고객 연결 차단, 입력 순서 독립성과 식별 계약을 포함합니다.

서버 권한·SQL 저장·화면 조회·전체 수용 검증의 완료를 뜻하지 않습니다. 이 작업의 완료 범위는 최소 연동 프로필과 정규화 입력 포트 및 같은 포트로 동작하는 합성 프로필입니다.
