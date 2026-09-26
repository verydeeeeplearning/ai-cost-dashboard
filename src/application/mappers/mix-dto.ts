import type {
  ComparabilityDto,
  ComponentCostDto,
  MixOptionTotalDto,
  MixTotalsDto,
  OptionPeriodDto,
} from '@/application/dtos/mix-view'
import type { ComparabilityResult, MixEvaluation } from '@/application/scenario/mix-evaluation'
import { required } from '@/application/scenario/required'
import type { MixOptionPeriod, MixResult } from '@/domain/services/mix'
import { COST_COMPONENTS } from '@/domain/value-objects/cost-boundary'
import { sumCosts } from '@/domain/value-objects/cost-value'
import { toCostValueDto, toEvidenceDto } from './domain-dto'

export function toMixTotalsDto(evaluation: MixEvaluation): MixTotalsDto {
  const { result } = evaluation
  return Object.freeze({
    selection: Object.freeze({ ...evaluation.selection }),
    periods: Object.freeze(
      result.periods.map((period) => {
        const tco = required(
          result.tco.find((item) => item.periodId === period.periodId),
          `tco.${period.periodId}`,
        )
        return Object.freeze({
          periodId: period.periodId,
          total: toCostValueDto(period.total),
          cumulative: toCostValueDto(tco.cumulative),
          cumulativeEvidence: toEvidenceDto(tco.evidence),
          options: Object.freeze(period.options.map(toOptionPeriodDto)),
        })
      }),
    ),
    options: Object.freeze(selectedOptionTotals(result)),
    cumulative: toCostValueDto(evaluation.cumulative),
  })
}

/** 선택한 대안마다 모든 기간의 비용을 계산 엔진의 합산 규칙으로 더한다. */
function selectedOptionTotals(result: MixResult): MixOptionTotalDto[] {
  const optionIds = [
    ...new Set(result.periods.flatMap(({ options }) => options.map(({ optionId }) => optionId))),
  ]
  return optionIds.map((optionId) => {
    const periods = result.periods.flatMap(({ options }) =>
      options.filter((option) => option.optionId === optionId),
    )
    return Object.freeze({
      optionId,
      workloadIds: Object.freeze([...new Set(periods.flatMap(({ workloadIds }) => workloadIds))]),
      cumulative: toCostValueDto(sumCosts(periods.map(({ cost }) => cost))),
    })
  })
}

export function toOptionPeriodDto(option: MixOptionPeriod): OptionPeriodDto {
  const { selfHostPeriod, seatSubscription } = option
  const dto: OptionPeriodDto = {
    optionId: option.optionId,
    workloadIds: Object.freeze([...option.workloadIds]),
    cost: toCostValueDto(option.cost),
    sharedCost: toCostValueDto(option.sharedCost),
    directCosts: Object.freeze(
      option.directCosts.map(({ workloadId, calculation }) =>
        Object.freeze({
          workloadId,
          cost: toCostValueDto(calculation.cost),
          evidence: toEvidenceDto(calculation.evidence),
        }),
      ),
    ),
    components: componentDtos(option),
    allocations: Object.freeze(
      option.allocation.allocations.map((allocation) =>
        Object.freeze({
          workloadId: allocation.key,
          ...(allocation.share === undefined ? {} : { share: allocation.share.toString() }),
          cost: toCostValueDto(allocation.cost),
        }),
      ),
    ),
    allocationEvidence: toEvidenceDto(option.allocation.evidence),
    ...(selfHostPeriod === undefined
      ? {}
      : {
          sizingEvidence: toEvidenceDto(selfHostPeriod.sizing.evidence),
          ...(selfHostPeriod.activeGpus === undefined
            ? {}
            : { activeGpus: selfHostPeriod.activeGpus.toString() }),
          ...(selfHostPeriod.purchasedGpus === undefined
            ? {}
            : { purchasedGpus: selfHostPeriod.purchasedGpus.toString() }),
        }),
    ...(seatSubscription === undefined ? {} : { seats: seatSubscription.seats.toString() }),
  }
  return Object.freeze(dto)
}

/** 공유 비용의 요소별 금액이다. 비용 요소 순서를 따른다. */
function componentDtos(option: MixOptionPeriod): readonly ComponentCostDto[] {
  return Object.freeze(
    COST_COMPONENTS.flatMap((component) => {
      const calculation = option.sharedComponents[component]
      return calculation === undefined
        ? []
        : [
            Object.freeze({
              component,
              cost: toCostValueDto(calculation.cost),
              evidence: toEvidenceDto(calculation.evidence),
            }),
          ]
    }),
  )
}

export function toComparabilityDto(comparability: ComparabilityResult): ComparabilityDto {
  return Object.freeze({
    comparable: comparability.comparable,
    optionIds: Object.freeze([...comparability.optionIds]),
    issues: Object.freeze(
      comparability.issues.map((issue) =>
        Object.freeze(
          issue.code === 'COST_BOUNDARY'
            ? {
                code: issue.code,
                optionId: issue.optionId,
                missingComponents: Object.freeze([...issue.missingComponents]),
              }
            : {
                code: issue.code,
                entries: Object.freeze(issue.entries.map((entry) => Object.freeze({ ...entry }))),
              },
        ),
      ),
    ),
  })
}
