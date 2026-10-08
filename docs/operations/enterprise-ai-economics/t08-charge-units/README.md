# T08 단위·단가 분모·GB/GiB 독립 구현

## 범위와 기준선

전용 branch는 codex/windows-enterprise-charge-units이고 기준선은 3c55713a560abedcb07bf68b6373f31d960680a2다. 제품 변경은 신규 src/domain/tca/charge-units.ts 1개다. 기존 CostLineRevision v1, assertCostLineRevision, evaluateCostLedger, costLineRevisionSchema, parser, persistence, backup, DB와 공통 연결은 수정하지 않는다. 결과는 독립 leaf 검증이고, T08의 제품 전체 통합 완료나 고객 인수를 뜻하지 않는다.

원래 oracle는 docs/design/tca-clustermax/02-tca-ledger.md §5와 acceptance-task-map.csv의 T08이다. 사용량을 명시 단가 분모로 나누고, 통화·분모·GB/GiB 불일치에서 근거 없는 금액을 생성하지 않는 조건을 검증한다. 기존 Decimal/Money 및 enterprise 유리수 helper의 12자리 half-even 계약을 재사용한다.

## 소비 계약

export calculateChargeAmount(input: ChargeAmountInput): ChargeAmountResult를 직접 호출한다. 이 함수는 순수 domain leaf이며 HTTP, DB, scope 조회나 외부 패키지를 사용하지 않는다. consumer는 새 versioned rate-unit/parser/persistence/ledger 경로에서 아래 입력을 구성한다.

| 필드 | 정확 계약 |
| --- | --- |
| quantity | null 또는 { value: string, unit: ChargeUnit 또는 null } |
| rate | null 또는 { price: Money 또는 null, per: { quantity: string, unit: ChargeUnit 또는 null } 또는 null } |
| currency | 목표 통화 string 또는 null. Money와 같은 3자리 대문자 형식을 사용한다. |
| unitConversion | null 또는 { fromUnit, toUnit, factor, evidence } |
| fxConversion | null 또는 { fromCurrency, toCurrency, factor, evidence } |
| ChargeUnit | { id: string, dimension: string }. 두 값 모두 명시하며 최대 200자다. 공백 제거·별칭·대소문자 정규화는 하지 않는다. |
| ChargeRationalFactor | { numerator: string, denominator: string }. 양의 정수 문자열이며 각각 최대 40자리다. |
| ChargeConversionPin | { revisionId: UUID string, payloadHash: 소문자 SHA256 64자리 string, adopted: boolean }. adopted는 true여야 한다. |

quantity.unit과 rate.per.unit의 ID와 차원이 모두 같으면 명시한 동일 단위로 계산한다. 단가 분모 단위를 사용량 단위에서 복사하거나 누락값을 기본 단위로 채우면 안 된다. ID가 다르면 같은 차원 안에서 방향이 일치하는 고정·채택 전환이 필요하고, 차원이 다르면 전환 계수와 관계없이 unknown이다. GB/GiB, tokens/million tokens, 달/시간 등의 계수는 내장하지 않으며 근거의 역수나 전환 경로를 자동 추론하지 않는다.

단위 계수는 사용량 단위에서 단가 분모 단위로 향한다. FX 계수는 rate.price.currency에서 currency로 향한다. 명시한 동일 단위 또는 동일 통화에 불필요한 전환이 공급되면 CHARGE_UNEXPECTED_CONVERSION으로 제한한다. consumer는 사용할 전환만 선택하고, 이 leaf는 자동 선택하지 않는다.

계산식은 quantity × unitFactor ÷ rate.per.quantity × rate.price.amount × fxFactor다. 전 과정을 BigInt 유리수로 계산하고, 최종 출력 Money에만 12자리 half-even을 한 번 적용한다. 신용·환불의 음수 Money도 그대로 지원하며 chargeType 부호 검증은 기존 비용 행의 책임이다. quantity와 분모의 외부 소수는 기존 최대 40자·소수 12자리 계약이고, quantity는 0 이상, 분모는 양수다.

결과 cost는 기존 CalculatedCost 또는 UnknownCost다. exactAmount는 반올림 전 약분한 유리수 문자열 또는 null이고, rounding은 { scale: 12, mode: 'half_even' }이다. appliedConversionPins는 사용한 단위·환율 순서의 복제된 불변 고정 근거 목록이다. unknown에는 Money, knownPartial, exactAmount나 적용한 근거 목록을 생성하지 않으며, 실제 0과 구분한다.

## 통합 담당의 필수 연결

고정 revisionId/payloadHash 형식만으로 자료의 진실성·권한·채택을 증명할 수 없다. consumer의 scoped reader가 현재 접근 권한, organization/dataMode, 고정 개정 존재, 내용 해시, 원문의 단위·분모·계수, 채택 정책과 적용 범위를 먼저 검증한 후 입력을 구성해야 한다. adopted=true 또는 합법적인 SHA 문자열을 사용자 요청에서 그대로 신뢰하면 안 된다. 해당 lookup와 auth는 이 leaf에서 수행하지 않는다.

새 schema/version과 canonical hash에 quantity unit, rate.per의 숫자 분모·unit·dimension, 선택한 전환 방향·계수·revisionId·payloadHash·채택 개정을 고정해야 한다. 기존 v1의 rateUnitQuantity만으로 rate.per.unit을 추론하면 안 되며 v1 golden과 과거 engine을 유지해야 한다. 원래 originalAmount와 새 계산 결과의 일치 검사, 정정·불변 저장, backup reader, rollback과 재현 dispatcher는 통합 담당의 소유다.

Money의 계산 값은 BigInt로 큰 정수를 보존하므로 Number.MAX_SAFE_INTEGER 제한을 추가하지 않는다. 외부 문자열의 40자 제한과 내부 집계 Money의 길이 제한을 구분한다. 결과가 40자를 넘으면 현재 enterpriseDecimalSchema의 외부 저장 경계가 거부할 수 있으므로 consumer가 저장 지원 범위를 확인해야 한다. 이 leaf는 기존 Money의 계산 가능 범위를 임의로 줄이지 않는다.

## 자료와 증거 구분

NIST의 [binary prefixes](https://physics.nist.gov/cuu/Units/binary.html)를 2026-10-08에 확인했다. GB=1000000000 bytes, GiB=1073741824 bytes의 공개 정의는 실제 자료이고, fixture의 SHA256은 해당 정의·URL·확인일을 담은 고정 객체의 JSON을 해시한다. 웹 페이지 전체 원문을 보관한 해시라는 뜻은 아니다. 채택 ID와 상태, 단가, 환율, 사용자 자료는 합성 mock fixture다.

정의와 다른 임의 반올림 시험 계수는 calibration_A/calibration_B라는 합성 단위를 사용한다. 합성 FX 1400과 7/3은 시장 환율을 뜻하지 않는다. 실제 고객 연동·실인증·운영 DB·모델 호출·배포는 시험하지 않는다.

## 검증과 재실행

verify.mjs를 worktree root에서 node로 실행하면 owning, 선택한 v1 회귀, typecheck, lint:arch, 해당 eslint와 prettier를 기록한다. checks.json의 종료 코드와 owning.json/regression.json의 assertion 결과가 원본 증거다. RED 66개는 구현 전 CHARGE_NOT_IMPLEMENTED leaf에서 모두 실패했고, green-initial.json의 같은 66개는 모두 통과했다. 최종 추가 경계 시험은 owning.json에 기록한다.

선택한 회귀는 ledger, strict v1 schema, archived engine registry와 archive integrity/replay, legacy baseline, tca evaluation repository다. 전역 전체시험, coverage, build와 180개 수용 기준을 재실행하지 않는다. 수용 기준별 상태와 남은 통합 시험은 acceptance.csv에 작성한다.

최종 owning은 70개 PASS이고, 그중 유리수 상쇄 property는 seed 20261008로 128회 실행했다. 선택한 기존 회귀는 8파일 64개 PASS이며 typecheck, lint:arch, 해당 eslint와 prettier는 모두 exit 0이다. 최초 typecheck의 nullable 통화 오류와 수정 후 결과는 typecheck-initial.log.raw와 checks-initial.json, 최종 checks.json에 구분해 보존한다. acceptance.csv는 leaf PASS와 제품 통합·고객 인수 UNRUN을 구분한다.
