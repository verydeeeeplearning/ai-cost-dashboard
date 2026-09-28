import type {
  ApiDeploymentOption,
  DeploymentOption,
  GpuDeploymentOption,
  SeatDeploymentOption,
} from '@/domain/entities/deployment-option'
import type { Workload } from '@/domain/entities/workload'
import { InvalidInputError, InvalidSelectionError } from '@/domain/errors/domain-error'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { requireNonNegative, requirePositive } from '@/domain/shared/input-guards'
import { SELECTION_ERROR_REASONS } from '@/domain/shared/reason-codes'
import { sumCosts, type CostValue } from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { CostCalculation } from '@/domain/value-objects/evidence'
import type { ResponseTarget } from '@/domain/value-objects/response-target'
import {
  scaleTokenVolume,
  totalTokens,
  type TokenVolume,
} from '@/domain/value-objects/token-volume'
import { calculateApiOptionCost, type ApiBillingMix } from './api-cost'
import { calculateRecurringComponents, type ComponentCosts } from './recurring-cost'
import { calculateSeatCost, type SeatCost } from './seat-cost'
import { calculateSelfHostCost, type SelfHostPeriodCost } from './self-host-cost'
import {
  allocateSharedCost,
  type AllocationBasis,
  type AllocationWeight,
  type SharedCostAllocation,
} from './shared-infrastructure'
import { accumulateTco, type TcoPeriod } from './tco'

export interface MixPeriod {
  readonly periodId: string
  readonly months: Decimal
  /** 기간 직원 수다. 좌석형 대안의 좌석 수 상한이다. */
  readonly employees: Decimal
}

/** 업무의 기간별 월 평균 토큰 수요와 사용자 수다. */
export interface WorkloadMonthlyDemand {
  readonly workloadId: string
  readonly periodId: string
  readonly monthly: TokenVolume
  /** 업무 사용자 수다. 좌석형 대안의 좌석 수와 비용 배분에 사용한다. */
  readonly users: Decimal
  readonly monthlyRequests?: Decimal
}

export interface MixInput {
  readonly workloads: readonly Workload[]
  /** 비교할 배포 방식이다. 결과의 대안 순서는 이 목록의 순서를 따른다. */
  readonly options: readonly DeploymentOption[]
  readonly periods: readonly MixPeriod[]
  readonly demands: readonly WorkloadMonthlyDemand[]
  /** 업무 ID별로 선택한 배포 방식 ID다. 업무마다 정확히 1개를 선택한다. */
  readonly selection: Readonly<Record<string, string>>
  /**
   * 업무 ID별 API 과금 구성(캐시 읽기·쓰기 비중, 배치 비중)이다. API 대안을 선택한 업무의 토큰 비용에 적용한다.
   * 지정하지 않은 업무는 캐시와 배치 할인 없이 계산한다.
   */
  readonly apiBilling?: Readonly<Record<string, ApiBillingMix>>
}

export interface WorkloadDirectCost {
  readonly workloadId: string
  readonly calculation: CostCalculation
}

/** 선택한 배포 방식의 기간 비용이다. */
export interface MixOptionPeriod {
  readonly optionId: string
  /** 이 배포 방식을 선택한 업무다. 업무 입력 순서를 따른다. */
  readonly workloadIds: readonly string[]
  /** 업무별로 산정하는 비용이다. API 대안의 토큰 비용이며, GPU 대안과 좌석형 대안은 비어 있다. */
  readonly directCosts: readonly WorkloadDirectCost[]
  /** 대안 단위로 한 번 계산하는 공유 비용의 요소별 계산이다. */
  readonly sharedComponents: ComponentCosts
  /** 공유 비용 합계다. 공유 비용 요소가 없으면 적용 불가다. */
  readonly sharedCost: CostValue
  /** GPU 대안의 기간 계산 결과다. GPU 수는 이 대안을 선택한 업무의 토큰 합으로 계산한다. */
  readonly selfHostPeriod?: SelfHostPeriodCost
  /** 좌석형 대안의 기간 계산 결과다. 좌석 수는 이 대안을 선택한 업무의 사용자 수 합으로 계산한다. */
  readonly seatSubscription?: SeatCost
  /**
   * 공유 비용을 업무별로 배분한 결과다. 좌석형 대안은 사용자 수 비중으로, 그 밖의 대안은 월 토큰 비중으로
   * 배분한다. 다만 배분 기준 값의 합계가 0이면, 대안을 선택한 업무가 하나일 때는 총액 전체를, 여럿일 때는 업무 수로
   * 똑같이 나눈 금액을 배분한다. 배분액은 업무 금액을 계산할 때 사용하고, 대안 합계 계산에는 사용하지 않는다.
   */
  readonly allocation: SharedCostAllocation
  /** 대안 비용 = 업무별 직접 비용 합계 + 공유 비용이다. */
  readonly cost: CostValue
}

/** 업무별 금액이다. 직접 비용과 공유 비용 배분액의 합이다. */
export interface MixWorkloadCost {
  readonly workloadId: string
  readonly optionId: string
  readonly cost: CostValue
}

export interface MixPeriodResult {
  readonly periodId: string
  readonly options: readonly MixOptionPeriod[]
  /** 업무 입력 순서를 따른다. */
  readonly workloads: readonly MixWorkloadCost[]
  /** 선택한 조합의 합계다. 선택하지 않은 대안은 포함하지 않는다. */
  readonly total: CostValue
}

export interface MixResult {
  readonly periods: readonly MixPeriodResult[]
  /** 기간별 합계의 누적 TCO다. */
  readonly tco: readonly TcoPeriod[]
}

interface SelectedOption {
  readonly option: DeploymentOption
  readonly workloadIds: readonly string[]
}

type DemandLookup = (workloadId: string, periodId: string) => WorkloadMonthlyDemand

type ResponseTargetLookup = (workloadId: string) => ResponseTarget | undefined

type BillingLookup = (workloadId: string) => ApiBillingMix | undefined

interface OptionPeriodEntry {
  readonly periodId: string
  readonly result: MixOptionPeriod
}

/**
 * 업무별로 선택한 배포 방식의 조합 비용을 계산한다. 합계는 선택한 조합만 더한다.
 * 공유 비용(자체 운영 비용, API 고정비, 좌석 비용)은 배포 방식마다 한 번 계산하고, 업무별 금액은 토큰 비중이나
 * 사용자 수 비중으로 배분한다. 배분 기준 값의 합계가 0이면, 단독 업무 규칙이나 균등 배분 규칙으로 배분한다
 * (allocateSharedCost). 자체 운영 GPU 수는 해당 배포 방식을 선택한 업무의 토큰 합으로, 좌석 수는 사용자 수
 * 합으로 계산한다.
 */
export function buildDeploymentMix(input: MixInput): MixResult {
  validatePeriods(input.periods)
  const selected = selectOptions(input)
  const demandOf = demandLookup(input)
  const billingOf = billingLookup(input)
  const targetOf: ResponseTargetLookup = (workloadId) =>
    input.workloads.find(({ id }) => id === workloadId)?.responseTarget
  const optionPeriods = selected.flatMap(({ option, workloadIds }) => {
    switch (option.kind) {
      case 'api':
        return apiOptionPeriods(
          option,
          workloadIds,
          input.periods,
          demandOf,
          billingOf,
          input.workloads,
        )
      case 'gpu':
        return gpuOptionPeriods(option, workloadIds, input.periods, demandOf, targetOf)
      case 'seat':
        return seatOptionPeriods(option, workloadIds, input.periods, demandOf)
    }
  })
  const periods = input.periods.map(({ periodId }) =>
    periodResult(
      periodId,
      optionPeriods.filter((entry) => entry.periodId === periodId).map(({ result }) => result),
      input.workloads,
    ),
  )
  const result: MixResult = {
    periods: Object.freeze(periods),
    tco: accumulateTco(periods.map(({ periodId, total }) => ({ periodId, cost: total }))),
  }
  return Object.freeze(result)
}

function validatePeriods(periods: readonly MixPeriod[]): void {
  requireUniqueIds(
    periods.map(({ periodId }) => periodId),
    'periods',
  )
  for (const period of periods) {
    requirePositive(period.months, 'months')
    requireNonNegative(period.employees, 'employees')
  }
}

/** 업무마다 선택한 배포 방식을 검증하고, 선택된 배포 방식을 입력 순서대로 반환한다. */
function selectOptions(input: MixInput): SelectedOption[] {
  requireUniqueIds(
    input.workloads.map(({ id }) => id),
    'workloads',
  )
  requireUniqueIds(
    input.options.map(({ id }) => id),
    'options',
  )
  const selectedOptionIds = new Map(
    input.workloads.map((workload) => [workload.id, selectedOptionOf(workload, input)]),
  )
  const unknownWorkloadId = Object.keys(input.selection).find((id) => !selectedOptionIds.has(id))
  if (unknownWorkloadId !== undefined) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.unknownWorkload,
      unknownWorkloadId,
      `정의되지 않은 업무의 선택이다: '${unknownWorkloadId}'`,
    )
  }
  return input.options.flatMap((option) => {
    const workloadIds = input.workloads
      .filter((workload) => selectedOptionIds.get(workload.id) === option.id)
      .map(({ id }) => id)
    return workloadIds.length === 0 ? [] : [{ option, workloadIds: Object.freeze(workloadIds) }]
  })
}

function selectedOptionOf(workload: Workload, input: MixInput): string {
  // 업무 ID가 'constructor' 같은 이름이어도 프로토타입 속성을 선택으로 읽지 않는다.
  const optionId = Object.hasOwn(input.selection, workload.id)
    ? input.selection[workload.id]
    : undefined
  if (optionId === undefined) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.missingSelection,
      workload.id,
      `업무의 배포 방식을 선택하지 않았다: '${workload.id}'`,
    )
  }
  const option = input.options.find(({ id }) => id === optionId)
  if (option === undefined) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.unknownOption,
      workload.id,
      `정의되지 않은 배포 방식을 선택했다: '${optionId}'`,
    )
  }
  const eligibility = evaluateEligibility(workload, option)
  if (!eligibility.eligible) {
    throw new InvalidSelectionError(
      SELECTION_ERROR_REASONS.ineligibleOption,
      workload.id,
      `업무 조건을 충족하지 않는 배포 방식을 선택했다: '${optionId}'`,
      eligibility.violations,
    )
  }
  return optionId
}

/** 업무와 기간의 월 수요 조회 함수를 만든다. 계산 전에 모든 업무와 기간의 수요가 있는지 확인한다. */
function demandLookup(input: MixInput): DemandLookup {
  const keyOf = (workloadId: string, periodId: string) => JSON.stringify([workloadId, periodId])
  const workloadIds = new Set(input.workloads.map(({ id }) => id))
  const periodIds = new Set(input.periods.map(({ periodId }) => periodId))
  const volumes = new Map<string, WorkloadMonthlyDemand>()
  for (const demand of input.demands) {
    const { workloadId, periodId } = demand
    if (!workloadIds.has(workloadId) || !periodIds.has(periodId)) {
      throw new InvalidInputError(
        'demands',
        `정의되지 않은 업무나 기간의 수요다: '${workloadId}', '${periodId}'`,
      )
    }
    const key = keyOf(workloadId, periodId)
    if (volumes.has(key)) {
      throw new InvalidInputError(
        'demands',
        `같은 업무와 기간의 수요를 두 번 지정할 수 없다: '${workloadId}', '${periodId}'`,
      )
    }
    requireNonNegative(demand.users, 'users')
    volumes.set(key, demand)
  }
  const demandOf: DemandLookup = (workloadId, periodId) => {
    const volume = volumes.get(keyOf(workloadId, periodId))
    if (volume === undefined) {
      throw new InvalidInputError(
        'demands',
        `업무와 기간의 수요가 없다: '${workloadId}', '${periodId}'`,
      )
    }
    return volume
  }
  for (const workload of input.workloads) {
    for (const period of input.periods) {
      demandOf(workload.id, period.periodId)
    }
  }
  return demandOf
}

/** 업무 ID별 API 과금 구성의 조회 함수를 만든다. 계산 전에 정의되지 않은 업무의 과금 구성을 거부한다. */
function billingLookup(input: MixInput): BillingLookup {
  const billing = input.apiBilling ?? {}
  const unknownWorkloadId = Object.keys(billing).find(
    (workloadId) => !input.workloads.some(({ id }) => id === workloadId),
  )
  if (unknownWorkloadId !== undefined) {
    throw new InvalidInputError(
      'apiBilling',
      `정의되지 않은 업무의 과금 구성이다: '${unknownWorkloadId}'`,
    )
  }
  return (workloadId) => (Object.hasOwn(billing, workloadId) ? billing[workloadId] : undefined)
}

/** API 대안은 업무별 토큰 비용을 직접 산정하고, 고정비는 대안 단위로 한 번 계산한다. */
function apiOptionPeriods(
  option: ApiDeploymentOption,
  workloadIds: readonly string[],
  periods: readonly MixPeriod[],
  demandOf: DemandLookup,
  billingOf: BillingLookup,
  workloads: readonly Workload[],
): OptionPeriodEntry[] {
  return periods.map(({ periodId, months }) => {
    const optionCost = calculateApiOptionCost(
      option,
      workloadIds.map((workloadId) => {
        const billing = billingOf(workloadId)
        return {
          key: workloadId,
          volume: scaleTokenVolume(demandOf(workloadId, periodId).monthly, months),
          ...(option.priceSelection === undefined
            ? {}
            : {
                inputTokensPerRequest: workloads.find(({ id }) => id === workloadId)!.demandProfile
                  .inputTokensPerRequest,
                ...(demandOf(workloadId, periodId).monthlyRequests === undefined
                  ? {}
                  : { requests: demandOf(workloadId, periodId).monthlyRequests!.times(months) }),
              }),
          ...(billing === undefined ? {} : { billing }),
        }
      }),
      months,
    )
    return {
      periodId,
      result: optionPeriod({
        optionId: option.id,
        workloadIds,
        directCosts: optionCost.usageCosts.map(({ key, calculation }) =>
          Object.freeze({ workloadId: key, calculation }),
        ),
        sharedComponents: optionCost.fixedComponents,
        sharedCost: optionCost.fixedCost,
        cost: optionCost.total,
        weights: allocationWeights(workloadIds, periodId, demandOf),
      }),
    }
  })
}

/**
 * GPU 대안은 선택한 업무의 토큰과 응답 속도 목표로 GPU 수를 계산하고, 기간 비용 전체를 공유 비용으로 배분한다.
 */
function gpuOptionPeriods(
  option: GpuDeploymentOption,
  workloadIds: readonly string[],
  periods: readonly MixPeriod[],
  demandOf: DemandLookup,
  targetOf: ResponseTargetLookup,
): OptionPeriodEntry[] {
  const selfHost = calculateSelfHostCost(
    option,
    periods.map(({ periodId, months }) => ({
      periodId,
      months,
      loads: workloadIds.map((workloadId) => {
        const responseTarget = targetOf(workloadId)
        return {
          key: workloadId,
          monthlyTokens: totalTokens(demandOf(workloadId, periodId).monthly),
          ...(responseTarget === undefined ? {} : { responseTarget }),
        }
      }),
    })),
  )
  return selfHost.periods.map((selfHostPeriod) => ({
    periodId: selfHostPeriod.periodId,
    result: optionPeriod({
      optionId: option.id,
      workloadIds,
      directCosts: [],
      sharedComponents: selfHostPeriod.components,
      sharedCost: selfHostPeriod.total,
      cost: selfHostPeriod.total,
      selfHostPeriod,
      weights: allocationWeights(workloadIds, selfHostPeriod.periodId, demandOf),
    }),
  }))
}

/**
 * 좌석형 대안은 선택한 업무의 사용자 수 합으로 좌석 수를 계산하고, 좌석 비용과 반복 비용을 공유 비용으로 한 번
 * 계산한다. 업무별 금액은 사용자 수 비중으로 배분하고, 사용자 수의 합계가 0이면, 단독 업무 규칙이나 균등 배분
 * 규칙으로 배분한다.
 */
function seatOptionPeriods(
  option: SeatDeploymentOption,
  workloadIds: readonly string[],
  periods: readonly MixPeriod[],
  demandOf: DemandLookup,
): OptionPeriodEntry[] {
  return periods.map(({ periodId, months, employees }) => {
    const weights = userWeights(workloadIds, periodId, demandOf)
    const seatSubscription = calculateSeatCost(
      option,
      weights.map(({ key, weight }) => ({ key, users: weight })),
      employees,
      months,
    )
    const sharedComponents: ComponentCosts = {
      compute: seatSubscription.calculation,
      ...calculateRecurringComponents(option.recurringCosts, months, option.currency),
    }
    const sharedCost = sumCosts(
      Object.values(sharedComponents).map((calculation) => calculation.cost),
    )
    return {
      periodId,
      result: optionPeriod({
        optionId: option.id,
        workloadIds,
        directCosts: [],
        sharedComponents,
        sharedCost,
        cost: sharedCost,
        seatSubscription,
        weights,
        basis: 'user_share',
      }),
    }
  })
}

function allocationWeights(
  workloadIds: readonly string[],
  periodId: string,
  demandOf: DemandLookup,
): AllocationWeight[] {
  return workloadIds.map((workloadId) => ({
    key: workloadId,
    weight: totalTokens(demandOf(workloadId, periodId).monthly),
  }))
}

function userWeights(
  workloadIds: readonly string[],
  periodId: string,
  demandOf: DemandLookup,
): AllocationWeight[] {
  return workloadIds.map((workloadId) => ({
    key: workloadId,
    weight: demandOf(workloadId, periodId).users,
  }))
}

interface OptionPeriodParts {
  readonly optionId: string
  readonly workloadIds: readonly string[]
  readonly directCosts: readonly WorkloadDirectCost[]
  readonly sharedComponents: ComponentCosts
  readonly sharedCost: CostValue
  /** 계산 엔진이 산정한 대안 비용이다. */
  readonly cost: CostValue
  readonly selfHostPeriod?: SelfHostPeriodCost
  readonly seatSubscription?: SeatCost
  /** 업무별 배분 기준 값이다. 공유 비용의 배분 비중으로 사용한다. */
  readonly weights: readonly AllocationWeight[]
  /** 배분 기준이다. 지정하지 않으면 월 토큰 비중이다. */
  readonly basis?: AllocationBasis
}

function optionPeriod(parts: OptionPeriodParts): MixOptionPeriod {
  const { selfHostPeriod, seatSubscription } = parts
  const result: MixOptionPeriod = {
    optionId: parts.optionId,
    workloadIds: parts.workloadIds,
    directCosts: Object.freeze([...parts.directCosts]),
    sharedComponents: Object.freeze({ ...parts.sharedComponents }),
    sharedCost: parts.sharedCost,
    ...(selfHostPeriod === undefined ? {} : { selfHostPeriod }),
    ...(seatSubscription === undefined ? {} : { seatSubscription }),
    allocation: allocateSharedCost(parts.sharedCost, parts.weights, parts.basis),
    cost: parts.cost,
  }
  return Object.freeze(result)
}

function periodResult(
  periodId: string,
  options: readonly MixOptionPeriod[],
  workloads: readonly Workload[],
): MixPeriodResult {
  const workloadCosts = options.flatMap((option) =>
    // 업무 금액은 업무별 직접 비용과 공유 비용 배분액의 합이다. 공유 비용이 없는 대안(고정비가 없는 API 대안)의
    // 배분액은 적용 불가이므로, 합계에서 제외된다.
    option.allocation.allocations.map((allocated) =>
      Object.freeze({
        workloadId: allocated.key,
        optionId: option.optionId,
        cost: sumCosts([
          ...option.directCosts
            .filter(({ workloadId }) => workloadId === allocated.key)
            .map(({ calculation }) => calculation.cost),
          allocated.cost,
        ]),
      }),
    ),
  )
  const result: MixPeriodResult = {
    periodId,
    options: Object.freeze([...options]),
    workloads: Object.freeze(
      workloads.flatMap(({ id }) => workloadCosts.filter(({ workloadId }) => workloadId === id)),
    ),
    total: sumCosts(options.map(({ cost }) => cost)),
  }
  return Object.freeze(result)
}

function requireUniqueIds(ids: readonly string[], field: string): void {
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index)
  if (duplicate !== undefined) {
    throw new InvalidInputError(field, `${field}에 같은 ID가 두 번 있다: '${duplicate}'`)
  }
}
