import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'
import { assertEnterpriseText } from './business-service'
import { assertEnterprisePeriod, parseEnterpriseDecimal, type EnterprisePeriod } from './context'
import { decimalRational, multiplyRational, rational, roundRational12 } from './discount-factor'
import { evaluateInvestmentCashFlow, type InvestmentCashFlowInput } from './investment-cash-flow'

interface MacroReference {
  readonly id: string
  readonly contentHash: string
  readonly sourceRef: string
  readonly sourcePeriod: EnterprisePeriod
  readonly syntheticDependency: boolean
}
export interface MacroDiscountReference extends MacroReference {
  readonly unit: 'fraction'
  readonly purpose: 'discount_rate'
  readonly rate: string | null
  readonly rateBasis: 'nominal' | 'real'
  readonly periodUnit: 'month' | 'year'
  readonly currency: string
  readonly adoptionReason: string
}
export interface MacroIndexReference extends MacroReference {
  readonly unit: 'index'
  readonly seriesId: string
  readonly kind: 'consumer_price' | 'labor_cost' | 'economic_growth'
  readonly baseYear: number
  readonly adjustment: 'unadjusted' | 'seasonally_adjusted'
  readonly value: string | null
}
function invalid(field: string): never {
  throw new InvalidInputError(
    field,
    '거시 자료의 목적·기준 기간·단위와 가정의 적용 범위를 확인해야 합니다.',
  )
}
function reference(value: MacroReference) {
  assertEnterpriseText(value.id, 'referenceId', 200)
  assertEnterpriseText(value.sourceRef, 'sourceRef', 1000)
  assertEnterprisePeriod(value.sourcePeriod)
  if (
    !/^[a-f0-9]{64}$/.test(value.contentHash) ||
    /^(latest|current|head)$/i.test(value.id.trim()) ||
    typeof value.syntheticDependency !== 'boolean'
  )
    invalid('reference')
}
/** 공개 금리·전망을 기업의 할인율로 자동 채택하지 않습니다. 명시한 가정의 기준만 기존 엔진에 연결합니다. */
export function evaluateMacroInvestment(
  input: InvestmentCashFlowInput,
  selected: MacroDiscountReference | null,
  periodUnit: 'month' | 'year',
) {
  if (
    !['month', 'year'].includes(periodUnit) ||
    (input.policy.kind === 'dated_effective_annual' && periodUnit !== 'year')
  )
    invalid('periodUnit')
  if (selected) {
    reference(selected)
    assertEnterpriseText(selected.adoptionReason, 'adoptionReason', 1000)
    if (
      selected.unit !== 'fraction' ||
      selected.purpose !== 'discount_rate' ||
      selected.periodUnit !== periodUnit ||
      selected.currency !== input.currency ||
      selected.rateBasis !== input.cashBasis ||
      selected.rateBasis !== input.rateBasis
    )
      invalid('discountBasis')
    if (selected.rate !== null) parseEnterpriseDecimal(selected.rate, 'discountRate')
    if (
      input.policy.rate !== null &&
      (selected.rate === null ||
        !parseEnterpriseDecimal(input.policy.rate).equals(parseEnterpriseDecimal(selected.rate)))
    )
      invalid('discountConflict')
  }
  return {
    engineVersion: 'decision-macro-reference/1' as const,
    reference:
      selected === null ? null : { ...selected, sourcePeriod: { ...selected.sourcePeriod } },
    inputManifest: {
      engineVersion: 'decision-macro-reference/1' as const,
      periodUnit,
      currency: input.currency,
      cashBasis: input.cashBasis,
      rateBasis: input.rateBasis,
      reviewPeriod: { ...input.reviewPeriod },
      baselineRevision: { ...input.baselineRevision },
      discountReference:
        selected === null ? null : { ...selected, sourcePeriod: { ...selected.sourcePeriod } },
      policy: { ...input.policy, rate: selected?.rate ?? null },
    },
    result: evaluateInvestmentCashFlow({
      ...input,
      policy: { ...input.policy, rate: selected?.rate ?? null },
    }),
    companyDemandConfirmed: false as const,
    realizedReturnConfirmed: false as const,
    syntheticDependency:
      input.dataMode === 'demo' ||
      selected?.syntheticDependency === true ||
      input.flows.some((flow) =>
        flow.evidence.some((evidence) => evidence.dataType === 'synthetic_fixture'),
      ),
  }
}
export function applyMacroCostIndex(input: {
  readonly amount: string
  readonly currency: string
  readonly from: MacroIndexReference
  readonly to: MacroIndexReference
  readonly purpose: 'cost_escalation' | 'wage_escalation'
  readonly syntheticDependency: boolean
}) {
  const { from, to } = input
  reference(from)
  reference(to)
  const expected =
    input.purpose === 'cost_escalation'
      ? 'consumer_price'
      : input.purpose === 'wage_escalation'
        ? 'labor_cost'
        : null
  for (const item of [from, to]) {
    assertEnterpriseText(item.seriesId, 'seriesId', 200)
    if (
      item.unit !== 'index' ||
      !Number.isSafeInteger(item.baseYear) ||
      item.baseYear < 1900 ||
      item.baseYear > 2200 ||
      !['unadjusted', 'seasonally_adjusted'].includes(item.adjustment) ||
      (item.value !== null && !parseEnterpriseDecimal(item.value, 'index').isPositive())
    )
      invalid('index')
  }
  if (
    typeof input.syntheticDependency !== 'boolean' ||
    !expected ||
    from.kind !== expected ||
    to.kind !== expected ||
    from.seriesId !== to.seriesId ||
    from.baseYear !== to.baseYear ||
    from.adjustment !== to.adjustment ||
    !isCurrencyCode(input.currency)
  )
    invalid('indexBasis')
  const amount = decimalRational(input.amount)
  let cost = unknownCost('MACRO_INDEX_UNCONFIRMED', ['macroIndex']) as
    ReturnType<typeof unknownCost> | ReturnType<typeof calculatedCost>
  let multiplier: string | null = null
  if (from.value !== null && to.value !== null) {
    const a = decimalRational(from.value),
      b = decimalRational(to.value)
    const ratio = rational(b.numerator * a.denominator, b.denominator * a.numerator),
      value = roundRational12(multiplyRational(amount, ratio))
    multiplier = roundRational12(ratio).toString()
    cost =
      amount.numerator !== 0n && value.isZero()
        ? unknownCost('MACRO_PRECISION_UNSUPPORTED', ['macroIndex'])
        : calculatedCost(Money.of(value, input.currency))
  }
  return {
    engineVersion: 'decision-macro-reference/1' as const,
    cost,
    multiplier,
    purpose: input.purpose,
    inputManifest: {
      ...input,
      from: { ...from, sourcePeriod: { ...from.sourcePeriod } },
      to: { ...to, sourcePeriod: { ...to.sourcePeriod } },
    },
    references: [
      { id: from.id, contentHash: from.contentHash },
      { id: to.id, contentHash: to.contentHash },
    ],
    syntheticDependency:
      input.syntheticDependency || from.syntheticDependency || to.syntheticDependency,
    companyDemandConfirmed: false as const,
  }
}
