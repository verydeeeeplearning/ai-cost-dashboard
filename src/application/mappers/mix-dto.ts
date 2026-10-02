import type { EvidenceDto } from '@/application/dtos/common'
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
import { Decimal } from '@/domain/value-objects/decimal'
import { toEvidenceDto } from './domain-dto'
import type { MoneyDisplay } from './money-display'

export function toMixTotalsDto(evaluation: MixEvaluation, display: MoneyDisplay): MixTotalsDto {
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
          total: display.cost(period.total),
          cumulative: display.cost(tco.cumulative),
          cumulativeEvidence: toEvidenceDto(tco.evidence),
          options: Object.freeze(
            period.options.map((option) => toOptionPeriodDto(option, display)),
          ),
        })
      }),
    ),
    options: Object.freeze(selectedOptionTotals(result, display)),
    cumulative: display.cost(evaluation.cumulative),
    ...(evaluation.application === undefined
      ? {}
      : {
          processingBranches: evaluation.application.input.demands.map((demand) => {
            const application = evaluation.application!
            const originOf = (id: string) =>
              (Object.hasOwn(application.origins, id) ? application.origins[id] : undefined) ?? id
            const originalWorkloadId = originOf(demand.workloadId)
            const requests = application.input.demands
              .filter(
                (row) =>
                  row.periodId === demand.periodId &&
                  originOf(row.workloadId) === originalWorkloadId,
              )
              .reduce((total, row) => total.plus(row.monthlyRequests ?? Decimal.ZERO), Decimal.ZERO)
            const period = required(
              result.periods.find((row) => row.periodId === demand.periodId),
              `periods.${demand.periodId}`,
            )
            return {
              periodId: demand.periodId,
              workloadId: demand.workloadId,
              originalWorkloadId,
              optionId: required(
                evaluation.application!.input.selection[demand.workloadId],
                `selection.${demand.workloadId}`,
              ),
              monthlyInputTokens: demand.monthly.input.toString(),
              monthlyOutputTokens: demand.monthly.output.toString(),
              monthlyRequests: demand.monthlyRequests?.toString() ?? null,
              requestShare:
                demand.monthlyRequests === undefined || requests.isZero()
                  ? null
                  : demand.monthlyRequests.dividedBy(requests).toString(),
              cost: display.cost(
                period.workloads.find((row) => row.workloadId === demand.workloadId)?.cost ??
                  period.total,
              ),
            }
          }),
        }),
  })
}

/** 선택한 대안마다 모든 기간의 비용을 계산 엔진의 합산 규칙으로 더한다. */
function selectedOptionTotals(result: MixResult, display: MoneyDisplay): MixOptionTotalDto[] {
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
      cumulative: display.cost(sumCosts(periods.map(({ cost }) => cost))),
    })
  })
}

export function toOptionPeriodDto(option: MixOptionPeriod, display: MoneyDisplay): OptionPeriodDto {
  const { selfHostPeriod, seatSubscription } = option
  const dto: OptionPeriodDto = {
    optionId: option.optionId,
    workloadIds: Object.freeze([...option.workloadIds]),
    cost: display.cost(option.cost),
    sharedCost: display.cost(option.sharedCost),
    directCosts: Object.freeze(
      option.directCosts.map(({ workloadId, calculation }) =>
        Object.freeze({
          workloadId,
          cost: display.cost(calculation.cost),
          evidence: toEvidenceDto(calculation.evidence),
        }),
      ),
    ),
    components: componentDtos(option, display),
    allocations: Object.freeze(
      option.allocation.allocations.map((allocation) =>
        Object.freeze({
          workloadId: allocation.key,
          ...(allocation.share === undefined ? {} : { share: allocation.share.toString() }),
          cost: display.cost(allocation.cost),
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

/**
 * 업무 배분 금액의 근거를 계산 순서대로 나열한다. 업무별 직접 비용(API 토큰 비용), GPU 수, 공유 비용의
 * 요소별 금액, 공유 비용의 업무별 배분 순서다. 공유 비용이 없는 대안은 배분 근거가 없다.
 */
export function workloadOptionEvidence(option: MixOptionPeriod, workloadId: string): EvidenceDto[] {
  const direct = option.directCosts
    .filter((cost) => cost.workloadId === workloadId)
    .map(({ calculation }) => toEvidenceDto(calculation.evidence))
  if (option.sharedCost.status === 'not_applicable') {
    return direct
  }
  const { selfHostPeriod } = option
  return [
    ...direct,
    ...(selfHostPeriod === undefined ? [] : [toEvidenceDto(selfHostPeriod.sizing.evidence)]),
    ...COST_COMPONENTS.flatMap((component) => {
      const calculation = option.sharedComponents[component]
      return calculation === undefined ? [] : [toEvidenceDto(calculation.evidence)]
    }),
    toEvidenceDto(option.allocation.evidence),
  ]
}

/** 공유 비용의 요소별 금액이다. 비용 요소 순서를 따른다. */
function componentDtos(
  option: MixOptionPeriod,
  display: MoneyDisplay,
): readonly ComponentCostDto[] {
  return Object.freeze(
    COST_COMPONENTS.flatMap((component) => {
      const calculation = option.sharedComponents[component]
      return calculation === undefined
        ? []
        : [
            Object.freeze({
              component,
              cost: display.cost(calculation.cost),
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
