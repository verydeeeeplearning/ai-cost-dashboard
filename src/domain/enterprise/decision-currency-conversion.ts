import { InvalidInputError } from '@/domain/errors/domain-error'
import { currencyConversionOf } from '@/domain/services/currency-conversion'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { isCurrencyCode, type Money } from '@/domain/value-objects/money'
import type { Evidence } from '@/domain/value-objects/evidence'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { assertEnterpriseText } from './business-service'
import { assertEnterprisePeriod, parseEnterpriseDecimal, type EnterprisePeriod } from './context'
import { assertEnterpriseCostValue } from './alternative'

export interface DecisionFxReference {
  readonly id: string
  readonly contentHash: string
  readonly sourceRef: string
  readonly asOf: string
  readonly from: string
  readonly to: string
  readonly baseUnits: string
  readonly quoteAmount: string
  readonly syntheticDependency: boolean
}
export interface DecisionNativeCost {
  readonly id: string
  readonly currency: string
  readonly cost: CostValue
}
export interface DecisionCurrencyInput {
  readonly syntheticDependency: boolean
  readonly reportingCurrency: string
  readonly asOf: string
  readonly period: EnterprisePeriod
  readonly lines: readonly DecisionNativeCost[]
  readonly references: readonly DecisionFxReference[]
}
function invalid(field: string): never {
  throw new InvalidInputError(field, '원통화·고정 환율·방향·기준일을 확인해야 합니다.')
}
function validate(input: DecisionCurrencyInput) {
  assertEnterprisePeriod(input.period)
  if (
    typeof input.syntheticDependency !== 'boolean' ||
    !isCurrencyCode(input.reportingCurrency) ||
    !isCatalogDate(input.asOf) ||
    input.lines.length > 10000 ||
    input.references.length > 256
  )
    invalid('context')
  for (const rows of [input.lines, input.references]) {
    if (new Set(rows.map((v) => v.id)).size !== rows.length) invalid('duplicateId')
    rows.forEach((v) => assertEnterpriseText(v.id, 'id', 200))
  }
  for (const row of input.lines) {
    if (!isCurrencyCode(row.currency)) invalid('currency')
    assertEnterpriseCostValue(row.cost, row.currency)
  }
  for (const ref of input.references) {
    const units = parseEnterpriseDecimal(ref.baseUnits, 'baseUnits'),
      quote = parseEnterpriseDecimal(ref.quoteAmount, 'quoteAmount')
    assertEnterpriseText(ref.sourceRef, 'sourceRef', 1000)
    if (
      !units.isPositive() ||
      !units.isInteger() ||
      !quote.isPositive() ||
      !isCurrencyCode(ref.from) ||
      !isCurrencyCode(ref.to) ||
      ref.from === ref.to ||
      !isCatalogDate(ref.asOf) ||
      !/^[a-f0-9]{64}$/.test(ref.contentHash) ||
      /^(latest|current|head)$/i.test(ref.id.trim()) ||
      typeof ref.syntheticDependency !== 'boolean'
    )
      invalid('reference')
  }
}
/** 통화별 원량을 보존합니다. 역환율·교차환율·다른 기준일을 자동으로 추정하지 않습니다. */
export function convertDecisionCosts(input: DecisionCurrencyInput) {
  validate(input)
  const originals = new Map<string, CostValue[]>()
  const lines = input.lines.map((row) => {
    originals.set(row.currency, [...(originals.get(row.currency) ?? []), row.cost])
    let converted: CostValue = row.cost,
      fxReferenceId: string | null = null,
      fxReferenceHash: string | null = null,
      normalizedRate: string | null = null,
      originalBaseUnits: string | null = null,
      evidence: Evidence | null = null
    if (row.currency !== input.reportingCurrency && row.cost.status !== 'not_applicable') {
      const refs = input.references.filter(
        (v) => v.from === row.currency && v.to === input.reportingCurrency && v.asOf === input.asOf,
      )
      if (refs.length !== 1)
        converted = unknownCost(refs.length ? 'FX_AMBIGUOUS' : 'FX_REQUIRED', [
          `fx.${row.currency}.${input.reportingCurrency}`,
          ...(row.cost.status === 'unknown' ? row.cost.missingFields : []),
        ])
      else {
        const ref = refs[0]!,
          quote = parseEnterpriseDecimal(ref.quoteAmount),
          units = parseEnterpriseDecimal(ref.baseUnits),
          rate = quote.dividedBy(units)
        fxReferenceId = ref.id
        fxReferenceHash = ref.contentHash
        originalBaseUnits = ref.baseUnits
        if (!rate.isPositive() || !rate.times(units).equals(quote))
          converted = unknownCost('FX_PRECISION_UNSUPPORTED', ['fx.rate'])
        else {
          normalizedRate = rate.toString()
          const conversion = currencyConversionOf({
            rate: ExchangeRate.of(ref.from, ref.to, rate),
            asOf: ref.asOf,
            sourceRef: ref.sourceRef,
          })
          evidence = conversion.evidence
          const convert = (amount: Money) => conversion.rate.convert(amount)
          if (row.cost.status === 'calculated') {
            const value = convert(row.cost.value)
            converted =
              !row.cost.value.amount.isZero() && value.amount.isZero()
                ? unknownCost('FX_PRECISION_UNSUPPORTED', ['fx.amount'])
                : calculatedCost(value)
          } else if (row.cost.status === 'unknown') {
            const partial =
              row.cost.knownPartial === undefined ? undefined : convert(row.cost.knownPartial)
            converted =
              row.cost.knownPartial !== undefined &&
              !row.cost.knownPartial.amount.isZero() &&
              partial?.amount.isZero()
                ? unknownCost('FX_PRECISION_UNSUPPORTED', [
                    ...row.cost.missingFields,
                    'fx.knownPartial',
                  ])
                : unknownCost(row.cost.reasonCode, row.cost.missingFields, partial)
          }
        }
      }
    }
    return {
      id: row.id,
      currency: row.currency,
      original: row.cost,
      converted,
      fxReferenceId,
      fxReferenceHash,
      normalizedRate,
      originalBaseUnits,
      evidence,
    }
  })
  const total = sumCosts(lines.map((row) => row.converted))
  return {
    engineVersion: 'decision-currency-conversion/1' as const,
    reportingCurrency: input.reportingCurrency,
    asOf: input.asOf,
    originalTotals: Object.fromEntries(
      [...originals.entries()]
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([currency, costs]) => [currency, sumCosts(costs)]),
    ),
    lines,
    total,
    amount: total.status === 'calculated' ? total.value.amount.toString() : null,
    syntheticDependency:
      input.syntheticDependency || input.references.some((v) => v.syntheticDependency),
    settlementRateConfirmed: false as const,
  }
}
