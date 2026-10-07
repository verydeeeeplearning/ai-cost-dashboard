import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseQuantity,
  assertEnterpriseScope,
  type EnterpriseQuantity,
  type EnterpriseScope,
} from './context'
import {
  assertAppliedEffectsOnce,
  assertRetryPolicy,
  nonnegativeOperatingDecimal,
  operatingFraction,
  type AppliedEffectRef,
  type RetryPolicy,
} from './operating-model'

export interface AiAssistedWorkInput {
  readonly scope: EnterpriseScope
  readonly demand: EnterpriseQuantity
  readonly baselineMinutesPerItem: string
  readonly reviewMinutesPerItem: string
  readonly acceptedAdjustmentMinutesPerItem: string
  readonly fallbackMinutesPerItem: string
  readonly acceptedFraction: string
  readonly retryPolicy: RetryPolicy
  readonly inputTokensPerCall: string
  readonly outputTokensPerCall: string
  readonly operationsMinutes: string
  readonly appliedEffectRefs: readonly AppliedEffectRef[]
}

export interface AssistedOperatingTime {
  readonly inquiries: Decimal
  readonly calls: Decimal
  readonly inputTokens: Decimal
  readonly outputTokens: Decimal
  readonly acceptedItems: Decimal
  readonly fallbackItems: Decimal
  readonly baselineMinutes: Decimal
  readonly reviewMinutes: Decimal
  readonly acceptedAdjustmentMinutes: Decimal
  readonly fallbackMinutes: Decimal
  readonly operationsMinutes: Decimal
  readonly alternativeMinutes: Decimal
  readonly netMinutes: Decimal
}

export function calculateAssistedOperatingTime(input: AiAssistedWorkInput): AssistedOperatingTime {
  assertEnterpriseScope(input.scope)
  assertEnterpriseQuantity(input.demand)
  if (input.demand.unit !== 'item' && input.demand.unit !== 'request')
    throw new InvalidInputError('demand.unit', '고유 업무량은 건 또는 요청 단위여야 한다.')
  assertRetryPolicy(input.retryPolicy)
  assertAppliedEffectsOnce(input.appliedEffectRefs)
  const inquiries = nonnegativeOperatingDecimal(input.demand.value, 'demand.value')
  const fraction = operatingFraction(input.acceptedFraction, 'acceptedFraction')
  const retryFraction = operatingFraction(input.retryPolicy.retryFraction, 'retryFraction')
  let retryMultiplier = Decimal.ONE
  let attemptFraction = Decimal.ONE
  for (let attempt = 0; attempt < input.retryPolicy.maxAdditionalAttempts; attempt++) {
    attemptFraction = attemptFraction.times(retryFraction)
    retryMultiplier = retryMultiplier.plus(attemptFraction)
  }
  const calls = inquiries.times(retryMultiplier)
  const acceptedItems = inquiries.times(fraction)
  const fallbackItems = inquiries.minus(acceptedItems)
  const baselineMinutes = inquiries.times(
    nonnegativeOperatingDecimal(input.baselineMinutesPerItem, 'baselineMinutesPerItem'),
  )
  const reviewMinutes = inquiries.times(
    nonnegativeOperatingDecimal(input.reviewMinutesPerItem, 'reviewMinutesPerItem'),
  )
  const acceptedAdjustmentMinutes = acceptedItems.times(
    nonnegativeOperatingDecimal(
      input.acceptedAdjustmentMinutesPerItem,
      'acceptedAdjustmentMinutesPerItem',
    ),
  )
  const fallbackMinutes = fallbackItems.times(
    nonnegativeOperatingDecimal(input.fallbackMinutesPerItem, 'fallbackMinutesPerItem'),
  )
  const operationsMinutes = nonnegativeOperatingDecimal(
    input.operationsMinutes,
    'operationsMinutes',
  )
  const alternativeMinutes = reviewMinutes
    .plus(acceptedAdjustmentMinutes)
    .plus(fallbackMinutes)
    .plus(operationsMinutes)
  return {
    inquiries,
    calls,
    inputTokens: calls.times(
      nonnegativeOperatingDecimal(input.inputTokensPerCall, 'inputTokensPerCall'),
    ),
    outputTokens: calls.times(
      nonnegativeOperatingDecimal(input.outputTokensPerCall, 'outputTokensPerCall'),
    ),
    acceptedItems,
    fallbackItems,
    baselineMinutes,
    reviewMinutes,
    acceptedAdjustmentMinutes,
    fallbackMinutes,
    operationsMinutes,
    alternativeMinutes,
    netMinutes: baselineMinutes.minus(alternativeMinutes),
  }
}

/** 표시를 위한 환산이다. 이후 계산은 원량인 분을 사용한다. */
export function personMinutesToDisplayHours(minutes: Decimal): Decimal {
  return minutes.dividedBy(Decimal.fromInteger(60))
}

export type HumanTimeBreakEven =
  | {
      readonly status: 'within_range' | 'outside_range'
      readonly fraction: Decimal
      readonly interpretation: 'human_time_threshold'
    }
  | { readonly status: 'no_unique_threshold'; readonly interpretation: 'human_time_threshold' }

/** 나머지 공수와 재시도 가정을 고정한 선형 사람 시간 함수의 임계값이다. 금전 손익분기가 아니다. */
export function calculateHumanTimeBreakEvenFraction(
  input: AiAssistedWorkInput,
): HumanTimeBreakEven {
  const q0 = calculateAssistedOperatingTime({ ...input, acceptedFraction: '0' })
  const q1 = calculateAssistedOperatingTime({ ...input, acceptedFraction: '1' })
  const gain = q1.netMinutes.minus(q0.netMinutes)
  if (gain.isZero())
    return { status: 'no_unique_threshold', interpretation: 'human_time_threshold' }
  const fraction = Decimal.ZERO.minus(q0.netMinutes).dividedBy(gain)
  return {
    status:
      fraction.isNegative() || fraction.compare(Decimal.ONE) > 0 ? 'outside_range' : 'within_range',
    fraction,
    interpretation: 'human_time_threshold',
  }
}
