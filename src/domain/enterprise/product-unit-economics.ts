import { Decimal } from '@/domain/value-objects/decimal'
import { parseEnterpriseDecimal } from './context'
import { assertCommercialPlanFields, type CommercialPlanFields } from './service-commercial-plan'
export function evaluateCommercialPlan(plan: CommercialPlanFields) {
  assertCommercialPlanFields(plan)
  const unknown = (reasonCode: string) => ({
    status: 'unknown' as const,
    reasonCode,
    observedRevenue: null,
  })
  if (plan.unit !== 'effective_completion' && !plan.outcomeUnitsPerBillingUnit)
    return unknown('UNIT_MAPPING_UNKNOWN')
  if (plan.demand === null || (plan.price === null && !plan.priceTiers?.length))
    return unknown('DEMAND_OR_PRICE_UNKNOWN')
  if (plan.priceBasis === 'public_competitor') return unknown('WILLINGNESS_TO_PAY_UNKNOWN')
  if (plan.qualityRate === null) return unknown('QUALITY_UNKNOWN')
  if (!plan.cost.complete) return unknown('COST_INCOMPLETE')
  let delivered = parseEnterpriseDecimal(plan.demand).times(
    parseEnterpriseDecimal(plan.qualityRate),
  )
  if (
    plan.unitLimit !== null &&
    plan.overagePolicy === 'block' &&
    delivered.compare(parseEnterpriseDecimal(plan.unitLimit)) > 0
  )
    delivered = parseEnterpriseDecimal(plan.unitLimit)
  const billable = delivered.minus(parseEnterpriseDecimal(plan.includedUnits))
  let usageCharge = Decimal.ZERO
  if (plan.priceTiers?.length) {
    let remaining = billable.isPositive() ? billable : Decimal.ZERO,
      lower = Decimal.ZERO
    for (const tier of plan.priceTiers) {
      const width = tier.upTo === null ? remaining : parseEnterpriseDecimal(tier.upTo).minus(lower)
      const quantity = remaining.compare(width) > 0 ? width : remaining
      usageCharge = usageCharge.plus(quantity.times(parseEnterpriseDecimal(tier.price)))
      remaining = remaining.minus(quantity)
      if (tier.upTo !== null) lower = parseEnterpriseDecimal(tier.upTo)
      if (!remaining.isPositive()) break
    }
  } else
    usageCharge = (billable.isPositive() ? billable : Decimal.ZERO).times(
      parseEnterpriseDecimal(plan.price!),
    )
  const revenue = parseEnterpriseDecimal(plan.baseFee)
    .plus(usageCharge)
    .minus(parseEnterpriseDecimal(plan.discount))
    .minus(parseEnterpriseDecimal(plan.refund))
  const support =
    plan.cost.supportIncluded || plan.supportCost === null
      ? Decimal.ZERO
      : parseEnterpriseDecimal(plan.supportCost)
  const total = parseEnterpriseDecimal(plan.cost.amount).plus(support)
  const effectiveCompletions = delivered.times(
    plan.unit === 'effective_completion'
      ? parseEnterpriseDecimal('1')
      : parseEnterpriseDecimal(plan.outcomeUnitsPerBillingUnit!),
  )
  return {
    status: 'calculated' as const,
    unit: plan.unit,
    deliveredUnits: delivered.toString(),
    effectiveCompletionUnits: effectiveCompletions.toString(),
    costPerEffectiveCompletion: effectiveCompletions.isPositive()
      ? total.dividedBy(effectiveCompletions).toString()
      : null,
    unitCost: delivered.isPositive() ? total.dividedBy(delivered).toString() : null,
    expectedRevenue: revenue.toString(),
    scopeMargin: revenue.minus(total).toString(),
    incrementalCost: plan.incrementalCost,
    observedRevenue: null,
    supportStatus: plan.supportCost === null ? ('unknown' as const) : ('specified' as const),
    currency: plan.currency,
    conclusion: 'assumed_scope_margin' as const,
  }
}
