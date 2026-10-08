# T09 지원료 production 소비 계약

기준은 4100210013e64103328e4c6eef8b3bf8d2f8f419입니다. 신규 leaf의 계약 제안이며 통합 담당의 승인·production 연결은 아직 확인하지 않았습니다. 공통 파일은 변경하지 않았습니다.

## 공개 API

- domain: src/domain/tca/support-charge.ts
- strict policy reader: src/infrastructure/persistence/support-charge-policy-schema.ts
- parseSupportChargePolicy(raw: unknown): SupportChargePolicy
- normalizeSupportChargePolicy(policy: SupportChargePolicy): SupportChargePolicy
- calculateSupportCharge(input: SupportChargeInput): SupportChargeResult
- formulaVersion: support-charge/1, policy.version: 1

정책 공통 필드는 currency, rateBasis(list/contract/declared_assumption), minimumAmount와 maximumAmount입니다. 하한·상한은 문자열 또는 명시 null이며 암묵적인 할인·최소료가 없습니다. kind별 필드는 fixed.amount, rate.rate, graduated/volume.tiers뿐입니다. 저장 reader는 다른 필드·숫자형 금액·지수 표기·12자리 초과 소수·지원하지 않는 버전을 거부하고 숫자 문자열을 정규화합니다.

rate 0.1은 10%입니다. 지원 모수는 money 단위이며 금액과 구간 상한은 같은 currency입니다. 요율은 음수가 아닌 명시 비율이며 공개 정책에 자동 계약 할인이나 실행 상태를 부여하지 않습니다.

## 구간과 정액의 의미

- graduated: 각 구간 폭에 해당 요율을 적용하고 정확한 곱을 합산합니다.
- volume: 전체 모수에 해당 최종 구간 요율을 적용합니다. 모수가 upTo와 같으면 그 구간이며, 초과하면 다음 구간입니다.
- 구간은 0부터 시작하고 유한 상한이 엄격히 증가하며 마지막 상한만 null입니다.
- minimumAmount는 기본료/최소료의 하한입니다. 요율 금액에 기본료를 더하는 정책이 아닙니다.
- maximumAmount는 하한 적용 뒤의 상한입니다. 최대액이 최소액보다 작으면 거부합니다.
- fixed는 모수 없이 명시한 정액을 사용합니다. fixed에 baseLineIds를 지정하면 거부합니다.
- 구간 곱은 BigInt 정수 유리수로 합산하고 하한/상한을 적용한 뒤 소수12자리 half-even을 한 번 수행합니다. 통화 최소단위 표시 반올림은 기존 출력 규칙의 책임입니다.

합성 정책의 구간은 1000 USD까지10%, 5000 USD까지5%, 초과2%입니다. 6000 USD는 graduated320 USD와 volume120 USD입니다. 확인한 공개 계약 사례로 표시하지 않습니다.

## 호출자가 제공할 고정 입력

SupportChargeInput은 EnterpriseScope(organizationId,dataMode), supportLineId, currency, period, policy, baseLineIds, lines를 요구합니다. period는 EnterprisePeriod입니다.

lines의 각 SupportChargeBaseLine은 같은 조직/mode/기간/시간대/통화, unit:money, lineId, cost:CostValue, dependsOnLineIds를 가집니다. lineId는 소비 adapter가 고정한 CostLineRevision.id를 사용하고 supportLineId는 생성할 지원료 행의 revision ID입니다. UI 표시 ID나 최신 head fallback을 사용하지 않습니다.

baseLineIds는 포함할 모수 revision ID의 명시 목록입니다. 목록에 없는 행은 산술 모수에서 제외합니다. 입력 rows에는 선택한 행과 전이 의존 그래프를 포함하고 모두 같은 scope/기간/통화로 대사합니다. row/선택 ID 중복은 대소문자를 정규화해 거부합니다.

의존 그래프는 지원료 출력→선택 모수→그 모수의 전이 의존 행입니다. 직접 자기 참조, 간접 자기 참조, 선택 모수에서 도달하는 지원 행 순환을 거부합니다. 공유된 DAG 의존은 허용합니다. 모수 또는 의존 metadata가 없으면 미산정입니다. 잘못된 순환과 누락 metadata는 같은 상태가 아닙니다.

10,000행·1,000구간·100,000의존 link를 넘으면 명시적으로 거부합니다. 깊은 그래프는 반복 DFS로 검사하며 행을 조용히 잘라내지 않습니다.

## 기존 원장에 넣는 순서

1. 현재 actor의 write/read/process 권리, scope, boundary 개정, expected revision과 멱등 키를 공통 UoW에서 확인합니다.
2. 모수 행과 전이 의존의 고정 revision을 typed reader로 같은 transaction에서 읽습니다. FX/인식/포함 관계와 같은 경제적 사건의 중복 처리는 기존 원장/자동 bridge가 맡습니다. 서로 다른 currency를 leaf가 환산하지 않습니다.
3. 기존 recognition 계산으로 같은 boundary의 금액을 산정한 뒤 parseSupportChargePolicy와 calculateSupportCharge를 호출합니다. 원시 invoice.amount를 다른 기간 모수로 그대로 사용하지 않습니다.
4. 새로운 CostLineRevision에서 categoryId:maintenance_support, legacyComponent:maintenance, originalAmount:result.cost를 사용합니다. scope·economicEventId·revision·서비스기간·현금일·인식 정책·근거·가정은 서버가 고정합니다. quantity/rate/rateUnitQuantity로 이미 계산한 요금을 다시 곱하지 않습니다.
5. 고정 정책 wrapper의 revision, 선택 모수 refs, 전이 의존 refs, formulaVersion, canonical 정책과 result를 기존 실행 manifest/해시에 포함합니다. 기존 저장된 RecurringCost와 과거 result/engine/hash를 변경하지 않습니다.
6. 저장·감사·성공 멱등 완료는 같은 write transaction에 묶습니다. raw DTO에서 권한이나 observed/actual 라벨을 신뢰하지 않습니다.

반환 cost는 기존 CostValue입니다. unknown 모수의 knownPartial은 result.base에 보존하지만 result.cost는 unknown이며 partial 요금을 전체 지원료로 생성하지 않습니다. volume은 구간 전환에서 요율이 내려갈 수 있어 부분 모수의 요금을 하한으로도 제시하지 않습니다. 모든 선택 모수가 not_applicable이면 요금도 not_applicable입니다. 명시 calculated 0은 0이고 명시 minimum이 있다면 최소료가 적용됩니다. 크레딧은 선택한 금액 합계에서 차감하되 최종 음수 모수는 거부합니다.

## 남은 공통 연결

Typed 정책 revision/원장 모수 projection을 저장할 wrapper, Input7/Result3/engine registry의 정책 manifest, UoW/HTTP/composition/UI 등록은 통합 담당 소유입니다. numbered SQL·schema index·backup·감사 사전·공식 진행 원장은 수정하지 않았습니다.

통합 thread 메시지 전송 도구가 현재 세션의 해당 thread ID를 인식하지 않아 직접 조율 메시지는 전달되지 않았습니다. 이 문서의 계약을 먼저 대사한 뒤 production 연결을 진행해야 합니다. 본 leaf의 통과를 production HTTP/화면/고객 인수 통과로 확대하지 않습니다.
