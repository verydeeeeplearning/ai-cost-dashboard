import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { fraction, integer, nonNegative } from './validation'

export const LOSS_DIMENSIONS = [
  'demand_idle',
  'scheduling',
  'outage',
  'restart',
  'checkpoint',
  'network',
  'memory',
  'SLO_rejection',
  'quality_rejection',
] as const
export type LossDimension = (typeof LOSS_DIMENSIONS)[number]
export interface ThroughputProjectionInput {
  readonly throughputBasis: 'raw_measured' | 'effective_monthly_estimate' | 'observed_effective'
  /** raw는 초당·물리 칩당, estimate는 칩당 기간 값, observed는 전체 관측 기간 값입니다. */
  readonly value: string
  readonly physicalChips: number
  readonly hours: string
  readonly includedLossDimensions: readonly LossDimension[]
  readonly factors: readonly {
    readonly value: string
    readonly dimensions: readonly LossDimension[]
  }[]
}

/** 공개 운영점의 시나리오를 실제 업무 통과량으로 승격하지 않습니다. 손실 차원은 한 번만 반영합니다. */
export function projectThroughput(input: ThroughputProjectionInput) {
  const quantity = nonNegative(input.value, 'value'),
    hours = nonNegative(input.hours, 'hours')
  integer(input.physicalChips, 'physicalChips', 1)
  if (hours.isZero())
    throw new InvalidInputError('hours', '선언한 관측·계획 기간의 시간이 필요합니다.')
  if (
    !['raw_measured', 'effective_monthly_estimate', 'observed_effective'].includes(
      input.throughputBasis,
    )
  )
    throw new InvalidInputError('throughputBasis', '처리량의 표현을 명시해야 합니다.')
  const dimensions = new Set<LossDimension>()
  const add = (dimension: LossDimension) => {
    if (!LOSS_DIMENSIONS.includes(dimension) || dimensions.has(dimension))
      throw new InvalidInputError('dimensions', '정의되지 않았거나 이미 포함한 손실입니다.')
    dimensions.add(dimension)
  }
  input.includedLossDimensions.forEach(add)
  if (input.throughputBasis === 'observed_effective' && input.factors.length > 0)
    throw new InvalidInputError(
      'factors',
      '전체 기간의 유효 관측에는 손실 계수를 다시 적용하지 않습니다.',
    )
  let result =
    input.throughputBasis === 'raw_measured'
      ? quantity
          .times(Decimal.fromInteger(input.physicalChips))
          .times(hours)
          .times(Decimal.fromInteger(3600))
      : input.throughputBasis === 'effective_monthly_estimate'
        ? quantity.times(Decimal.fromInteger(input.physicalChips))
        : quantity
  for (const factor of input.factors) {
    if (factor.dimensions.length === 0)
      throw new InvalidInputError('dimensions', '계수의 손실 범위를 명시해야 합니다.')
    factor.dimensions.forEach(add)
    result = result.times(fraction(factor.value, 'factor'))
  }
  return {
    quantity: result,
    unit: 'token' as const,
    interpretation:
      input.throughputBasis === 'observed_effective'
        ? ('effective_observation' as const)
        : ('scenario' as const),
    includedLossDimensions: [...dimensions],
  }
}

function units(value: Decimal): bigint {
  const [whole, part = ''] = value.toString().split('.')
  return BigInt(whole!) * 1000000000000n + BigInt(part.padEnd(12, '0'))
}
const ceilDiv = (value: bigint, divisor: bigint) => (value + divisor - 1n) / divisor

/** 용량 올림은 반올림 전 정수 비율로 계산합니다. 0 수요여도 명시한 잔여 약정은 유지합니다. */
export function sizeProvisionedCapacity(input: {
  readonly demand: Decimal
  readonly perChipQuantity: Decimal
  readonly rentalUnit: number
  readonly minimumCommittedChips?: number
}) {
  integer(input.rentalUnit, 'rentalUnit', 1)
  const minimum = integer(input.minimumCommittedChips ?? 0, 'minimumCommittedChips')
  if (input.demand.isNegative() || input.perChipQuantity.isNegative())
    throw new InvalidInputError('capacity', '수요와 용량은 0 이상이어야 합니다.')
  if (input.perChipQuantity.isZero() && input.demand.isPositive())
    return { status: 'unknown' as const, reasonCode: 'ZERO_CAPACITY' as const }
  const requiredChips = input.demand.isZero()
    ? 0n
    : ceilDiv(units(input.demand), units(input.perChipQuantity))
  const reserved = requiredChips > BigInt(minimum) ? requiredChips : BigInt(minimum)
  const provisionedChips = ceilDiv(reserved, BigInt(input.rentalUnit)) * BigInt(input.rentalUnit)
  return {
    status: 'calculated' as const,
    requiredChips,
    provisionedChips,
    unassignedChips: provisionedChips - requiredChips,
  }
}
