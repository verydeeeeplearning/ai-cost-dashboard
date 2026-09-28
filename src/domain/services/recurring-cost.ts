import type { RecurringCost } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import type { CostComponent } from '@/domain/value-objects/cost-boundary'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'
import {
  createEvidence,
  evidenceInput,
  type CostCalculation,
} from '@/domain/value-objects/evidence'
import { Money } from '@/domain/value-objects/money'
import { MONTHS_PER_YEAR } from '@/domain/value-objects/units'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'

/** GPU 수 기준 반복 비용에 적용하는 GPU 수다. GPU 수를 확정하지 못하면 미산정 사유를 전달한다. */
export type ActiveGpus =
  | {
      readonly status: 'calculated'
      readonly count: Decimal
      /** 약정이 기간 안에 종료되면 정확한 GPU·개월로 산정하고, 평균 GPU 수로 다시 곱하지 않는다. */
      readonly gpuMonths?: Decimal
    }
  | {
      readonly status: 'unknown'
      readonly reasonCode: string
      readonly missingFields: readonly string[]
      /** 필요한 추가 수량이 미확인이어도 이미 시작한 약정의 GPU·개월은 확인할 수 있다. */
      readonly knownGpuMonths?: Decimal
    }

/** 비용 요소별 계산 결과다. 포함 범위에서 산정하는 요소만 포함한다. */
export type ComponentCosts = Readonly<Partial<Record<CostComponent, CostCalculation>>>

/** 반복 비용 목록을 비용 요소별 기간 비용으로 계산한다. */
export function calculateRecurringComponents(
  items: readonly RecurringCost[],
  months: Decimal,
  currency: string,
  activeGpus?: ActiveGpus,
): ComponentCosts {
  const components: Partial<Record<CostComponent, CostCalculation>> = {}
  for (const item of items) {
    if (components[item.component] !== undefined) {
      throw new InvalidInputError(
        'recurringCosts',
        `같은 비용 요소의 반복 비용을 두 번 지정할 수 없다: ${item.component}`,
      )
    }
    components[item.component] = calculateRecurringCost(item, months, currency, activeGpus)
  }
  return Object.freeze(components)
}

/**
 * 반복 비용을 기간 비용으로 환산한다. 월 단위 금액은 개월 수를 곱하고, 연 단위 금액은 개월 수 ÷ 12를 곱한다.
 * GPU 수 기준 금액은 GPU 수 × 월 금액 × 개월 수다.
 */
export function calculateRecurringCost(
  item: RecurringCost,
  months: Decimal,
  currency: string,
  activeGpus?: ActiveGpus,
): CostCalculation {
  const cost = periodCost(item, months, currency, activeGpus)
  const inputs = [
    evidenceInput('amount', item.amount, amountUnit(item, currency), item.sourceRef),
    evidenceInput('months', months, 'months'),
    ...(item.basis === 'per_gpu_month'
      ? [
          evidenceInput(
            'activeGpus',
            activeGpus?.status === 'calculated' ? activeGpus.count : null,
            'GPUs',
          ),
          ...(activeGpus?.status === 'calculated' && activeGpus.gpuMonths !== undefined
            ? [evidenceInput('activeGpuMonths', activeGpus.gpuMonths, 'GPU-months')]
            : []),
          ...(activeGpus?.status === 'unknown' && activeGpus.knownGpuMonths !== undefined
            ? [evidenceInput('confirmedGpuMonths', activeGpus.knownGpuMonths, 'GPU-months')]
            : []),
        ]
      : []),
  ]
  const assumptions = [
    { code: ASSUMPTION_CODES.costBasis, value: item.basis },
    ...(item.basis === 'per_year'
      ? [{ code: ASSUMPTION_CODES.monthsPerYear, value: MONTHS_PER_YEAR.toString() }]
      : []),
  ]
  const result: CostCalculation = {
    cost,
    evidence: createEvidence(FORMULA_IDS.recurringCost, inputs, assumptions),
  }
  return Object.freeze(result)
}

function periodCost(
  item: RecurringCost,
  months: Decimal,
  currency: string,
  activeGpus: ActiveGpus | undefined,
): CostValue {
  switch (item.basis) {
    case 'per_month':
      return calculatedCost(Money.of(item.amount.times(months), currency))
    case 'per_year':
      return calculatedCost(
        Money.of(item.amount.times(months).dividedBy(MONTHS_PER_YEAR), currency),
      )
    case 'per_gpu_month':
      if (activeGpus === undefined) {
        throw new InvalidInputError(
          'recurringCosts',
          'GPU 수 기준 반복 비용에는 GPU 수가 필요하다.',
        )
      }
      return activeGpus.status === 'calculated'
        ? calculatedCost(
            Money.of(
              activeGpus.gpuMonths === undefined
                ? item.amount.times(activeGpus.count).times(months)
                : item.amount.times(activeGpus.gpuMonths),
              currency,
            ),
          )
        : unknownCost(
            activeGpus.reasonCode,
            activeGpus.missingFields,
            activeGpus.knownGpuMonths === undefined
              ? undefined
              : Money.of(item.amount.times(activeGpus.knownGpuMonths), currency),
          )
  }
}

function amountUnit(item: RecurringCost, currency: string): string {
  switch (item.basis) {
    case 'per_month':
      return `${currency}/month`
    case 'per_year':
      return `${currency}/year`
    case 'per_gpu_month':
      return `${currency}/GPU-month`
  }
}
