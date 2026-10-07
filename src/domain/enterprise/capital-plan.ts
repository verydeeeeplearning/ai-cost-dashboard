import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseTimestamp,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from './context'
import { assertEnterpriseRevisionRef, type EnterpriseRevisionRef } from './revision'
import {
  addRational,
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
} from './discount-factor'

interface CapitalPlanBase extends EnterpriseScope {
  readonly revision: EnterpriseRevisionRef
  readonly startsAt: string
  readonly confidence: 'hypothesis' | 'confirmed'
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly monthlyOperatingCost: Money
}
export type CapitalPlan =
  | (CapitalPlanBase & {
      readonly kind: 'purchase'
      readonly purchasePrice: Money
      readonly lifeMonths: number
      readonly residualValue: Money | null
    })
  | (CapitalPlanBase & { readonly kind: 'lease'; readonly monthlyRent: Money })

export function assertCapitalPlan(plan: CapitalPlan): void {
  assertSameEnterpriseScope(plan, plan)
  assertEnterpriseRevisionRef(plan.revision)
  assertEnterpriseTimestamp(plan.startsAt, 'startsAt')
  if (
    !['hypothesis', 'confirmed'].includes(plan.confidence) ||
    plan.evidence.length === 0 ||
    plan.monthlyOperatingCost.isNegative()
  )
    throw new InvalidInputError('plan', '자본 계획의 근거와 운영비를 확인해야 한다.')
  for (const ref of plan.evidence) assertEnterpriseEvidenceRef(ref, plan)
  if (plan.kind === 'purchase') {
    if (
      !Number.isSafeInteger(plan.lifeMonths) ||
      plan.lifeMonths < 1 ||
      plan.lifeMonths > 1200 ||
      plan.purchasePrice.isNegative()
    )
      throw new InvalidInputError(
        'lifeMonths',
        '관리상 사용기간은 1~1200개월이며 구매액은 0 이상이어야 한다.',
      )
    plan.purchasePrice.plus(plan.monthlyOperatingCost)
    if (
      plan.residualValue !== null &&
      (plan.residualValue.isNegative() || plan.residualValue.compare(plan.purchasePrice) > 0)
    )
      throw new InvalidInputError('residualValue', '잔존 가치는 0 이상 구매액 이하여야 한다.')
  } else if (plan.kind === 'lease') {
    if (plan.monthlyRent.isNegative())
      throw new InvalidInputError('monthlyRent', '임대료는 0 이상이어야 한다.')
    plan.monthlyRent.plus(plan.monthlyOperatingCost)
  } else throw new InvalidInputError('kind', '자본 계획은 구매 또는 임대여야 한다.')
}

/** 전체 기간 원가를 유리수로 합친 뒤 한 번 반올림합니다. 월 표시액을 다시 곱하지 않습니다. */
export function capitalPeriodCost(plan: CapitalPlan, months: number): CostValue {
  assertCapitalPlan(plan)
  if (
    !Number.isSafeInteger(months) ||
    months < 0 ||
    months > 1200 ||
    (plan.kind === 'purchase' && months > plan.lifeMonths)
  )
    throw new InvalidInputError('months', '원가 인식 기간은 지원 월수와 사용기간 안이어야 한다.')
  const operating = multiplyRational(
    decimalRational(plan.monthlyOperatingCost.amount.toString()),
    rational(BigInt(months)),
  )
  if (plan.kind === 'purchase' && plan.residualValue === null)
    return unknownCost(
      'RESIDUAL_VALUE_UNCONFIRMED',
      ['residualValue'],
      Money.of(roundRational12(operating), plan.purchasePrice.currency),
    )
  const currency =
    plan.kind === 'purchase' ? plan.purchasePrice.currency : plan.monthlyRent.currency
  const acquisition =
    plan.kind === 'purchase'
      ? multiplyRational(
          decimalRational(plan.purchasePrice.minus(plan.residualValue!).amount.toString()),
          rational(BigInt(months), BigInt(plan.lifeMonths)),
        )
      : multiplyRational(
          decimalRational(plan.monthlyRent.amount.toString()),
          rational(BigInt(months)),
        )
  return calculatedCost(Money.of(roundRational12(addRational(acquisition, operating)), currency))
}
