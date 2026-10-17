import { parseEnterpriseDecimal, type EnterprisePeriod } from './context'
import { sameEnterprisePeriod } from './alternative'
import { InvalidInputError } from '../errors/domain-error'
import { Decimal } from '../value-objects/decimal'
import {
  assertDecisionDemandModel,
  decisionDemandSegment,
  evaluateDecisionDemandPoint,
  type DecisionDemandModel,
} from './decision-sensitivity-economics'
import { calculatedCost, unknownCost, type CostValue } from '../value-objects/cost-value'
import { Money } from '../value-objects/money'

export const DECISION_MULTI_AXIS_ENGINE_VERSION = 'decision-multi-axis-sensitivity/1' as const
export type DecisionSensitivityAxis =
  'wage_multiplier' | 'fx_rate' | 'gpu_utilization' | 'assumption_scenarios'
export interface DecisionAxisScenario {
  readonly id: string
  readonly demand: string
  readonly wageMultiplier: string
  readonly usdFxRate: string | null
  readonly gpuUtilization: string | null
}
export interface DecisionGpuCapacityBasis {
  readonly alternativeId: string
  readonly period: EnterprisePeriod
  readonly unit: string
  readonly instanceCount: string
  readonly availableHours: string
  readonly throughputPerInstanceHour: string
  readonly sourcePin: { readonly id: string; readonly payloadHash: string }
  readonly fixedCost: CostValue
  readonly usdCost: Money | null
  readonly usdFixedRate: string | null
  readonly usdComponentStatus: 'known' | 'unknown' | 'not_applicable'
  readonly laborComponentStatus: 'known' | 'unknown' | 'not_applicable'
  readonly costScopeCompatible: boolean
  readonly laborCost: Money | null
  readonly knownPartialComponents?: readonly ('model_api' | 'compute' | 'personnel')[]
}
export interface DecisionAxisComponentScope {
  readonly fixedUsdFxRate: string | null
  readonly usdTokenComponents: readonly {
    readonly alternativeId: string
    readonly input: { readonly amount: string; readonly unitQuantity: string } | null
    readonly output: { readonly amount: string; readonly unitQuantity: string } | null
  }[]
  readonly gpuAlternativeIds: readonly string[]
  readonly gpuCapacity: readonly DecisionGpuCapacityBasis[]
}
const invalid = (field: string): never => {
  throw new InvalidInputError(field, '명시 고정 근거와 단위·범위에 맞는 새 축 입력이 필요합니다.')
}
const positive = (value: string, field: string) => {
  const d = parseEnterpriseDecimal(value)
  if (!d.isPositive()) invalid(field)
  return d
}
/** 기존 보고 통화의 전체 비용에 환율을 곱하지 않고 원래 USD 가격을 다시 계산합니다. */
export function evaluateDecisionAxisPoint(
  model: DecisionDemandModel,
  scope: DecisionAxisComponentScope,
  scenario: DecisionAxisScenario,
  baselineId: string,
) {
  assertDecisionDemandModel(model)
  const wage = parseEnterpriseDecimal(scenario.wageMultiplier)
  if (
    wage.isNegative() ||
    model.template.sourceCurrency !== model.template.reportCurrency ||
    !parseEnterpriseDecimal(model.template.exchangeRate).equals(Decimal.ONE)
  )
    invalid('reportCurrency')
  const fixedFx =
    scope.fixedUsdFxRate === null ? null : positive(scope.fixedUsdFxRate, 'fixedUsdFxRate')
  const fx = scenario.usdFxRate === null ? fixedFx : positive(scenario.usdFxRate, 'usdFxRate')
  const utilization =
    scenario.gpuUtilization === null ? null : parseEnterpriseDecimal(scenario.gpuUtilization)
  if (utilization && (utilization.isNegative() || utilization.compare(Decimal.ONE) > 0))
    invalid('gpuUtilization')
  if (
    new Set(scope.usdTokenComponents.map((v) => v.alternativeId)).size !==
      scope.usdTokenComponents.length ||
    new Set(scope.gpuCapacity.map((v) => v.alternativeId)).size !== scope.gpuCapacity.length
  )
    invalid('sourceScope')
  const million = Decimal.parse('1000000')
  const usdToken = (quote: { amount: string; unitQuantity: string }, rate: Decimal) => {
    const amount = parseEnterpriseDecimal(quote.amount)
    if (amount.isNegative()) invalid('publicPrice')
    return Money.of(
      amount
        .times(million)
        .dividedBy(positive(quote.unitQuantity, 'priceUnitQuantity'))
        .times(rate),
      model.template.reportCurrency,
    )
  }
  const derived: DecisionDemandModel = {
    ...model,
    segments: model.segments.map((segment) => ({
      ...segment,
      alternatives: segment.alternatives.map((alternative) => {
        const binding = scope.usdTokenComponents.find((v) => v.alternativeId === alternative.id)
        if (!binding || !alternative.operating || scenario.usdFxRate === null || !fx || !fixedFx)
          return alternative
        const original = alternative.operating
        if (
          (binding.input &&
            !usdToken(binding.input, fixedFx).equals(original.inputPricePerMillion)) ||
          (binding.output &&
            !usdToken(binding.output, fixedFx).equals(original.outputPricePerMillion))
        )
          invalid('fixedPublicPrice')
        return {
          ...alternative,
          operating: {
            ...original,
            inputPricePerMillion: binding.input
              ? usdToken(binding.input, fx)
              : original.inputPricePerMillion,
            outputPricePerMillion: binding.output
              ? usdToken(binding.output, fx)
              : original.outputPricePerMillion,
          },
        }
      }),
    })),
  }
  const segment = decisionDemandSegment(derived, scenario.demand)
  const rows = evaluateDecisionDemandPoint(derived, segment, scenario.demand, '1', baselineId)
  const withoutLabor: DecisionDemandModel = {
    ...derived,
    segments: derived.segments.map((s) => ({
      ...s,
      alternatives: s.alternatives.map((a) => ({
        ...a,
        laborBasis: undefined,
        roleLaborBases: undefined,
        rolePhaseBinding: undefined,
        operating: a.operating
          ? { ...a.operating, humanPricePerMinute: Money.zero(model.template.reportCurrency) }
          : null,
      })),
    })),
  }
  const nonLabor = evaluateDecisionDemandPoint(
    withoutLabor,
    decisionDemandSegment(withoutLabor, scenario.demand),
    scenario.demand,
    '1',
    baselineId,
  )
  return rows.map((row, index) => {
    let cost = row.cost,
      capacity: typeof row.capacity = row.capacity
    if (
      scenario.usdFxRate !== null &&
      scope.usdTokenComponents.some((v) => v.alternativeId === row.id) &&
      (!fixedFx || !fx)
    )
      cost = unknownCost('USD_FX_BASIS_UNCONFIRMED', ['publicFx'])
    else if (!wage.equals(Decimal.ONE) && cost.status === 'calculated') {
      const other = nonLabor[index]!.cost
      cost =
        other.status === 'calculated'
          ? calculatedCost(other.value.plus(cost.value.minus(other.value).times(wage)))
          : other
    }
    if (scope.gpuAlternativeIds.includes(row.id)) {
      const basis = scope.gpuCapacity.find((v) => v.alternativeId === row.id)
      if (!basis || utilization === null) {
        cost = unknownCost('GPU_CAPACITY_UNCONFIRMED', ['capacity'])
        capacity = 'unknown'
      } else if (
        !sameEnterprisePeriod(basis.period, model.template.demand.period) ||
        basis.unit !== model.template.demand.unit ||
        !/^[a-f0-9]{64}$/.test(basis.sourcePin.payloadHash) ||
        !basis.sourcePin.id
      ) {
        cost = unknownCost('GPU_CAPACITY_SCOPE_MISMATCH', ['capacity'])
        capacity = 'unknown'
      } else {
        const available = positive(basis.instanceCount, 'instanceCount')
          .times(positive(basis.availableHours, 'availableHours'))
          .times(positive(basis.throughputPerInstanceHour, 'throughputPerInstanceHour'))
          .times(utilization)
        const demand = parseEnterpriseDecimal(scenario.demand).times(
          parseEnterpriseDecimal(model.demandMultiplier),
        )
        if (!segment) {
          cost = unknownCost('SENSITIVITY_OUTSIDE_DOMAIN', ['domain'])
          capacity = 'unknown'
        } else if (demand.compare(available) > 0) {
          cost = unknownCost('CAPACITY_EXCEEDED', ['capacity'])
          capacity = 'violated'
        } else {
          capacity = 'feasible'
          cost = basis.fixedCost
          if (!basis.costScopeCompatible) {
            const partial =
              cost.status === 'calculated'
                ? cost.value
                : cost.status === 'unknown'
                  ? cost.knownPartial
                  : undefined
            cost = unknownCost(
              'GPU_COST_SCOPE_MISMATCH',
              ['costScope', ...(cost.status === 'unknown' ? cost.missingFields : [])],
              partial,
            )
          }
          const complete = cost.status === 'calculated'
          const original = cost
          let value =
            cost.status === 'calculated'
              ? cost.value
              : cost.status === 'unknown'
                ? cost.knownPartial
                : undefined
          if (value) {
            if (value.currency !== model.template.reportCurrency) invalid('gpuCurrency')
            if (scenario.usdFxRate !== null && basis.usdComponentStatus !== 'not_applicable') {
              if (
                basis.usdComponentStatus !== 'known' ||
                !basis.usdCost ||
                basis.usdCost.currency !== 'USD' ||
                !basis.usdFixedRate ||
                !fx
              ) {
                cost = unknownCost('GPU_USD_COMPONENT_UNCONFIRMED', ['publicFx'])
                value = undefined
              } else
                value = value.plus(
                  Money.of(
                    basis.usdCost.amount.times(
                      fx.minus(positive(basis.usdFixedRate, 'gpuFixedFx')),
                    ),
                    value.currency,
                  ),
                )
            }
            if (!wage.equals(Decimal.ONE) && basis.laborComponentStatus !== 'not_applicable') {
              if (basis.laborComponentStatus !== 'known' || !basis.laborCost) {
                cost = unknownCost('GPU_LABOR_COMPONENT_UNCONFIRMED', ['labor'])
                if (
                  complete ||
                  !basis.knownPartialComponents ||
                  basis.knownPartialComponents.includes('personnel')
                )
                  value = undefined
              } else if (value) value = value.plus(basis.laborCost.times(wage.minus(Decimal.ONE)))
            }
            if (value)
              cost =
                complete && cost.status === 'calculated'
                  ? calculatedCost(value)
                  : unknownCost(
                      original.status === 'unknown'
                        ? original.reasonCode
                        : cost.status === 'unknown'
                          ? cost.reasonCode
                          : 'GPU_COST_SCOPE_MISMATCH',
                      [
                        ...new Set([
                          ...(original.status === 'unknown' ? original.missingFields : []),
                          ...(cost.status === 'unknown' ? cost.missingFields : []),
                        ]),
                      ],
                      value,
                    )
          }
        }
      }
    }
    return {
      ...row,
      cost,
      capacity,
      costComparison: cost.status === 'calculated' ? ('comparable' as const) : ('unknown' as const),
    }
  })
}
