import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'
import {
  assertSameEnterpriseQuantityBasis,
  assertSameEnterpriseScope,
  type EnterpriseQuantity,
  type EnterpriseScope,
} from './context'
import { assertOperatingIdentifier, nonnegativeOperatingDecimal } from './operating-model'
import {
  calculateAssistedOperatingTime,
  type AiAssistedWorkInput,
  type AssistedOperatingTime,
} from './operating-time'

export interface OperatingSensitivityAlternative {
  readonly id: string
  readonly assumptions: AiAssistedWorkInput
  readonly inputPricePerMillion: Money
  readonly outputPricePerMillion: Money
  readonly humanPricePerMinute: Money
  readonly additionalCost: Money
}

export interface OperatingSensitivityScenario {
  readonly id: string
  readonly demand: EnterpriseQuantity
  readonly exchangeRate: string
  readonly sourceCurrency: string
  readonly reportCurrency: string
}

export interface OperatingSensitivityResult {
  readonly interpretation: 'scenario_range'
  readonly claimBasis: 'conditional_cost'
  readonly scenarios: readonly {
    readonly id: string
    readonly alternatives: readonly {
      readonly id: string
      readonly operating: AssistedOperatingTime
      readonly cost: Money
      readonly differenceFromBaseline: Money
    }[]
  }[]
  readonly differenceRanges: readonly {
    readonly alternativeId: string
    readonly minimum: Money
    readonly maximum: Money
  }[]
}

export interface CostRange {
  readonly minimum: Money
  readonly maximum: Money
}

/** 서로 독립된 구간에만 사용하는 가능한 차이 범위다. 확률이나 신뢰구간을 만들지 않는다. */
export function differencePossibleRange(
  baseline: CostRange,
  alternative: CostRange,
): CostRange & { readonly interpretation: 'possible_range' } {
  if (
    baseline.minimum.compare(baseline.maximum) > 0 ||
    alternative.minimum.compare(alternative.maximum) > 0
  )
    throw new InvalidInputError('range', '구간의 최솟값은 최댓값 이하여야 한다.')
  return {
    minimum: alternative.minimum.minus(baseline.maximum),
    maximum: alternative.maximum.minus(baseline.minimum),
    interpretation: 'possible_range',
  }
}

/** 같은 시나리오의 수요와 환율을 모든 대안에 적용한 뒤 비용 차이의 범위를 계산한다. */
export function evaluateOperatingSensitivity(
  scope: EnterpriseScope,
  alternatives: readonly OperatingSensitivityAlternative[],
  scenarios: readonly OperatingSensitivityScenario[],
  baselineId: string,
): OperatingSensitivityResult {
  if (
    alternatives.length === 0 ||
    scenarios.length === 0 ||
    alternatives.length > 100 ||
    scenarios.length > 100
  )
    throw new InvalidInputError(
      'sensitivity',
      '민감도에는 1~100개의 대안과 공통 시나리오가 필요하다.',
    )
  const alternativeIds = new Set<string>()
  for (const alternative of alternatives) {
    assertOperatingIdentifier(alternative.id, 'alternativeId')
    assertSameEnterpriseScope(scope, alternative.assumptions.scope)
    if (alternativeIds.has(alternative.id))
      throw new InvalidInputError('alternativeId', '대안 식별자가 중복됐다.')
    alternativeIds.add(alternative.id)
  }
  if (!alternativeIds.has(baselineId))
    throw new InvalidInputError('baselineId', '기준안이 대안 목록에 없다.')
  const scenarioIds = new Set<string>()
  const reportCurrency = scenarios[0]!.reportCurrency
  const evaluated = scenarios.map((scenario) => {
    assertOperatingIdentifier(scenario.id, 'scenarioId')
    if (scenarioIds.has(scenario.id))
      throw new InvalidInputError('scenarioId', '공통 시나리오 식별자가 중복됐다.')
    scenarioIds.add(scenario.id)
    const exchangeRate = nonnegativeOperatingDecimal(scenario.exchangeRate, 'exchangeRate')
    if (
      exchangeRate.isZero() ||
      !isCurrencyCode(scenario.reportCurrency) ||
      !isCurrencyCode(scenario.sourceCurrency) ||
      scenario.reportCurrency !== reportCurrency ||
      (scenario.sourceCurrency === scenario.reportCurrency && !exchangeRate.equals(Decimal.ONE))
    )
      throw new InvalidInputError('exchangeRate', '환율과 보고 통화가 일관돼야 한다.')
    const rows = alternatives.map((alternative) => {
      assertSameEnterpriseQuantityBasis(scenario.demand, {
        ...alternative.assumptions.demand,
        value: scenario.demand.value,
      })
      const operating = calculateAssistedOperatingTime({
        ...alternative.assumptions,
        demand: scenario.demand,
      })
      const amounts = [
        alternative.inputPricePerMillion,
        alternative.outputPricePerMillion,
        alternative.humanPricePerMinute,
        alternative.additionalCost,
      ]
      if (
        amounts.some((amount) => amount.currency !== scenario.sourceCurrency || amount.isNegative())
      )
        throw new InvalidInputError(
          'prices',
          '가격은 공통 시나리오의 원통화와 같고 0 이상이어야 한다.',
        )
      const million = Decimal.fromInteger(1000000)
      const sourceCost = alternative.inputPricePerMillion
        .times(operating.inputTokens.dividedBy(million))
        .plus(alternative.outputPricePerMillion.times(operating.outputTokens.dividedBy(million)))
        .plus(alternative.humanPricePerMinute.times(operating.alternativeMinutes))
        .plus(alternative.additionalCost)
      return {
        id: alternative.id,
        operating,
        cost: Money.of(sourceCost.amount.times(exchangeRate), reportCurrency),
      }
    })
    const baseline = rows.find((row) => row.id === baselineId)!
    return {
      id: scenario.id,
      alternatives: rows.map((row) => ({
        ...row,
        differenceFromBaseline: row.cost.minus(baseline.cost),
      })),
    }
  })
  const differenceRanges = alternatives
    .filter((alternative) => alternative.id !== baselineId)
    .map((alternative) => {
      const differences = evaluated.map(
        (scenario) =>
          scenario.alternatives.find((row) => row.id === alternative.id)!.differenceFromBaseline,
      )
      return {
        alternativeId: alternative.id,
        minimum: differences.reduce((left, right) => (left.compare(right) <= 0 ? left : right)),
        maximum: differences.reduce((left, right) => (left.compare(right) >= 0 ? left : right)),
      }
    })
  return {
    interpretation: 'scenario_range',
    claimBasis: 'conditional_cost',
    scenarios: evaluated,
    differenceRanges,
  }
}
