import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertSameEnterpriseQuantityBasis,
  assertSameEnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseQuantity,
  type EnterpriseScope,
} from './context'
import { nonnegativeOperatingDecimal } from './operating-model'

export interface DemandPolicy {
  readonly scope: EnterpriseScope
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly unit: 'item' | 'request'
  readonly limit: string
  readonly overflowDisposition: 'rejected' | 'queued' | 'alternative'
  readonly alternativeQuality: 'equivalent' | 'different' | 'unknown' | null
}

export interface DemandPolicyResult {
  readonly requested: Decimal
  readonly served: Decimal
  readonly rejected: Decimal
  readonly queued: Decimal
  readonly alternative: Decimal
  readonly qualityImpact: 'unchanged' | 'different' | 'unknown'
}

/** 초과량도 결과에 남긴다. 실제 서비스의 사용 한도를 변경하지 않는다. */
export function applyDemandPolicy(
  scope: EnterpriseScope,
  requested: EnterpriseQuantity,
  policy: DemandPolicy,
): DemandPolicyResult {
  assertSameEnterpriseScope(scope, policy.scope)
  assertSameEnterpriseQuantityBasis(requested, {
    value: policy.limit,
    unit: policy.unit,
    period: policy.period,
    populationId: policy.populationId,
  })
  if (
    !['item', 'request'].includes(policy.unit) ||
    !['rejected', 'queued', 'alternative'].includes(policy.overflowDisposition)
  )
    throw new InvalidInputError('policy', '수요 단위와 초과 처리 정책이 유효해야 한다.')
  if (
    policy.overflowDisposition === 'alternative'
      ? !['equivalent', 'different', 'unknown'].includes(policy.alternativeQuality ?? '')
      : policy.alternativeQuality !== null
  )
    throw new InvalidInputError(
      'alternativeQuality',
      '대체 처리에는 품질 영향이 필요하고 다른 처리에는 대체 품질을 적용하지 않는다.',
    )
  const demand = nonnegativeOperatingDecimal(requested.value, 'requested')
  const limit = nonnegativeOperatingDecimal(policy.limit, 'limit')
  const served = demand.compare(limit) <= 0 ? demand : limit
  const overflow = demand.minus(served)
  return {
    requested: demand,
    served,
    rejected: policy.overflowDisposition === 'rejected' ? overflow : Decimal.ZERO,
    queued: policy.overflowDisposition === 'queued' ? overflow : Decimal.ZERO,
    alternative: policy.overflowDisposition === 'alternative' ? overflow : Decimal.ZERO,
    qualityImpact:
      policy.overflowDisposition === 'alternative' &&
      !overflow.isZero() &&
      policy.alternativeQuality !== 'equivalent'
        ? (policy.alternativeQuality as 'different' | 'unknown')
        : 'unchanged',
  }
}
