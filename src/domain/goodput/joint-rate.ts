import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseUuid,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { calculateCostPerRequest } from '@/domain/services/unit-cost'
import { unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { fraction, nonNegative, text } from './validation'

export interface JointRatePopulation {
  readonly populationId: string
  readonly definitionRevisionId: string
  readonly count: string
  readonly unit: 'item' | 'request'
  readonly period: EnterprisePeriod
}
type Marginal = { readonly population: JointRatePopulation; readonly rate: string | null }
function population(value: JointRatePopulation) {
  text(value.populationId, 'populationId')
  assertEnterpriseUuid(value.definitionRevisionId, 'definitionRevisionId')
  assertEnterprisePeriod(value.period)
  if (!['item', 'request'].includes(value.unit))
    throw new InvalidInputError('unit', '같은 고유 결과 단위가 필요합니다.')
  const count = nonNegative(value.count, 'count')
  if (!count.isInteger()) throw new InvalidInputError('count', '모집단 건수는 정수여야 합니다.')
  return count
}

/** 동일 모집단 주변 비율의 Frechet 경계입니다. 독립성이나 통계적 신뢰구간을 가정하지 않습니다. */
export function jointRateBounds(quality: Marginal, slo: Marginal) {
  const qualityCount = population(quality.population),
    sloCount = population(slo.population)
  const q = quality.rate === null ? null : fraction(quality.rate, 'qualityRate'),
    s = slo.rate === null ? null : fraction(slo.rate, 'sloRate')
  if (q === null || s === null)
    return { status: 'unknown' as const, reasonCode: 'RATE_UNCONFIRMED' }
  if (
    quality.population.populationId !== slo.population.populationId ||
    quality.population.definitionRevisionId.toLowerCase() !==
      slo.population.definitionRevisionId.toLowerCase() ||
    quality.population.unit !== slo.population.unit ||
    !qualityCount.equals(sloCount) ||
    !sameEnterprisePeriod(quality.population.period, slo.population.period)
  )
    return { status: 'unknown' as const, reasonCode: 'POPULATION_DIFFERENT' }
  if (qualityCount.isZero()) return { status: 'unknown' as const, reasonCode: 'EMPTY_POPULATION' }
  const lower = q.plus(s).minus(Decimal.ONE)
  return {
    status: 'bounded' as const,
    low: lower.isNegative() ? Decimal.ZERO : lower,
    high: q.compare(s) < 0 ? q : s,
    interpretation: 'mathematical_bounds' as const,
  }
}

/** 명시한 가정의 결과 단가입니다. 주변 비율을 곱해 공동 통과율을 만들지 않습니다. */
export function assumedOutcomeCost(
  total: CostValue,
  requests: string | null,
  jointRate: string | null,
) {
  const count = requests === null ? null : nonNegative(requests, 'requests'),
    rate = jointRate === null ? null : fraction(jointRate, 'jointRate')
  if (count !== null && !count.isInteger())
    throw new InvalidInputError('requests', '요청 수는 정수여야 합니다.')
  if (count === null || rate === null)
    return {
      quantity: null,
      cost: unknownCost('DENOMINATOR_UNCONFIRMED', ['requests', 'jointRate']),
      confidence: 'assumed' as const,
    }
  const quantity = count.times(rate)
  return {
    quantity,
    cost: calculateCostPerRequest(total, quantity).cost,
    confidence: 'assumed' as const,
  }
}
