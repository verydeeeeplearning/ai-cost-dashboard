import {
  createGpuOption,
  type ApiDeploymentOption,
  type GpuDeploymentOption,
} from '@/domain/entities/deployment-option'
import { InvalidArgumentError, InvalidInputError } from '@/domain/errors/domain-error'
import type { WorkloadDemandProfile } from '@/domain/entities/workload'
import {
  requireAtLeast,
  requireBetween,
  requireIdentifier,
  requireNonNegative,
  requirePositive,
} from '@/domain/shared/input-guards'
import { firstIntegerWhere } from '@/domain/shared/integer-search'
import { mergeMissingReasons, type MissingReason } from '@/domain/shared/missing-reasons'
import { SEARCH_REASON_CODES, type SearchReasonCode } from '@/domain/shared/reason-codes'
import { COST_COMPONENTS } from '@/domain/value-objects/cost-boundary'
import {
  rankByCost,
  type CostEntry,
  type CostRanking,
  type CostValue,
  type UnknownCost,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { Evidence } from '@/domain/value-objects/evidence'
import type { Money } from '@/domain/value-objects/money'
import type { ResponseTarget } from '@/domain/value-objects/response-target'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { splitTokenVolume } from '@/domain/value-objects/token-volume'
import { calculateApiOptionCost, type ApiOptionCost, type ApiUsage } from './api-cost'
import type { GpuLoad, GpuSizing } from './gpu-sizing'
import type { ComponentCosts } from './recurring-cost'
import { calculateSelfHostCost, type SelfHostPeriodCost } from './self-host-cost'

/** 월 사용량을 구성하는 업무 하나의 비중과 응답 속도 목표다. */
export interface UsageComponent {
  /** 업무를 구분하는 키다. GPU 수 산정 근거의 입력 이름에 붙인다. */
  readonly key: string
  /** 월 사용량을 나누는 비중이다. 예를 들어 기준 기간의 업무별 월 토큰이다. */
  readonly weight: Decimal
  readonly responseTarget?: ResponseTarget
  /** API 가격 조건과 입력·출력 비중은 해당 업무의 요청당 토큰으로 판단한다. */
  readonly demandProfile?: Pick<
    WorkloadDemandProfile,
    'inputTokensPerRequest' | 'outputTokensPerRequest'
  >
}

/** 월 비용을 비교하는 API 대안과 자체 운영 대안이다. */
export interface MonthlyCostModel {
  readonly api: ApiDeploymentOption
  /** GPU 임대 대안이다. 구매 대안은 구매한 기간에 비용이 몰리므로 월 비용 비교를 지원하지 않는다. */
  readonly selfHost: GpuDeploymentOption
  /** 전체 토큰 중 입력 토큰의 비중이다. 0 이상 1 이하다. */
  readonly inputShare: Decimal
  /**
   * 월 사용량의 업무 구성이다. 업무별 응답 속도 목표를 GPU 수 산정에 반영할 때 사용한다.
   * 없으면 월 사용량 전체에 대안의 기본 처리량을 적용한다.
   */
  readonly usageMix?: readonly UsageComponent[]
}

export interface CrossoverInput extends MonthlyCostModel {
  readonly minMonthlyTokens: Decimal
  readonly maxMonthlyTokens: Decimal
}

export interface ThroughputThresholdInput extends MonthlyCostModel {
  readonly monthlyTokens: Decimal
  /** 탐색 단위다. 처리량 임계값은 이 값의 배수에서 찾는다. */
  readonly step: Decimal
  readonly maxThroughput: Decimal
}

export interface MonthlyCosts {
  readonly api: CostValue
  readonly selfHost: CostValue
}

export interface SearchNotFound {
  readonly status: 'not_found'
  readonly reasonCode: SearchReasonCode
}

export interface SearchUnknown {
  readonly status: 'unknown'
  readonly reasonCode: string
  readonly missingFields: readonly string[]
}

export interface CrossoverFound {
  readonly status: 'found'
  readonly monthlyTokens: Decimal
  readonly selfHostCost: Money
  readonly apiCost: Money
}

export interface ThroughputThresholdFound {
  readonly status: 'found'
  readonly tokensPerGpuPerMonth: Decimal
  readonly selfHostCost: Money
  readonly apiCost: Money
}

export type CrossoverResult = CrossoverFound | SearchNotFound | SearchUnknown

export type ThroughputThresholdResult = ThroughputThresholdFound | SearchNotFound | SearchUnknown

/** 한 달 비용과 그 근거다. 근거는 계산 순서대로 나열한다. */
export interface MonthlyCostDetail {
  readonly cost: CostValue
  readonly evidence: readonly Evidence[]
  /** GPU 대안이면 이 사용량의 GPU 수 산정이다. */
  readonly sizing?: GpuSizing
}

export interface MonthlyCostComparison<K> {
  readonly ranking: CostRanking<K>
  /** 가장 낮은 비용과 두 번째로 낮은 비용의 차이다. 산정한 비용이 2개 미만이면 없다. */
  readonly gapToRunnerUp?: Money
}

const ONE_MONTH = Decimal.ONE
const MONTHLY_PERIOD_ID = 'month'
const MONTHLY_USAGE_KEY = 'monthly-usage'

/**
 * 월 토큰 사용량에서 두 배포 방식의 1개월 비용을 계산 엔진으로 구한다.
 * API 비용은 토큰 비용과 고정비의 합이고, 자체 운영 비용은 GPU 수 올림과 고정비를 포함한다.
 */
export function monthlyCostsAt(model: MonthlyCostModel, monthlyTokens: Decimal): MonthlyCosts {
  validateModel(model)
  requireNonNegative(monthlyTokens, 'monthlyTokens')
  const costs: MonthlyCosts = {
    api: apiMonthlyCost(model, monthlyTokens),
    selfHost: selfHostMonthlyCost(model.selfHost, monthlyTokens, model.usageMix),
  }
  return Object.freeze(costs)
}

/** API 대안의 1개월 비용과 근거다. 토큰 비용 근거 다음에 고정비 요소의 근거를 둔다. */
export function apiMonthlyCostDetailAt(
  api: ApiDeploymentOption,
  inputShare: Decimal,
  monthlyTokens: Decimal,
  usageMix?: readonly UsageComponent[],
): MonthlyCostDetail {
  requireBetween(inputShare, Decimal.ZERO, Decimal.ONE, 'inputShare')
  requireNonNegative(monthlyTokens, 'monthlyTokens')
  validateUsageMix(usageMix)
  return apiDetailOf(apiMonthlyResult(api, inputShare, monthlyTokens, usageMix))
}

/**
 * 사용량 목록으로 API 대안의 1개월 비용과 근거를 계산한다. 업무의 입력·출력 토큰량을 그대로 사용하므로, 월 토큰을
 * 입력 비중으로 나눌 때의 반올림이 없다.
 */
export function apiMonthlyCostDetailOf(
  api: ApiDeploymentOption,
  usages: readonly ApiUsage[],
): MonthlyCostDetail {
  return apiDetailOf(calculateApiOptionCost(api, usages, ONE_MONTH))
}

function apiDetailOf(result: ApiOptionCost): MonthlyCostDetail {
  const detail: MonthlyCostDetail = {
    cost: result.total,
    evidence: Object.freeze([
      ...result.usageCosts.map(({ calculation }) => calculation.evidence),
      ...componentEvidence(result.fixedComponents),
    ]),
  }
  return Object.freeze(detail)
}

/** GPU 임대 대안의 1개월 비용과 근거다. GPU 수 산정, 비용 요소 순서로 근거를 둔다. */
export function selfHostMonthlyCostDetailAt(
  option: GpuDeploymentOption,
  monthlyTokens: Decimal,
  usageMix?: readonly UsageComponent[],
): MonthlyCostDetail {
  requireRental(option)
  requireNonNegative(monthlyTokens, 'monthlyTokens')
  validateUsageMix(usageMix)
  const period = selfHostMonthlyPeriod(option, monthlyTokens, usageMix)
  const detail: MonthlyCostDetail = {
    cost: period.total,
    sizing: period.sizing,
    evidence: Object.freeze([period.sizing.evidence, ...componentEvidence(period.components)]),
  }
  return Object.freeze(detail)
}

/** 월 비용을 낮은 순으로 정렬하고, 가장 낮은 비용과 두 번째로 낮은 비용의 차이를 구한다. 미산정 비용은 순위에서 제외한다. */
export function compareMonthlyCosts<K>(entries: readonly CostEntry<K>[]): MonthlyCostComparison<K> {
  const ranking = rankByCost(entries)
  const [lowest, runnerUp] = ranking.ranked
  const comparison: MonthlyCostComparison<K> = {
    ranking,
    ...(lowest === undefined || runnerUp === undefined
      ? {}
      : { gapToRunnerUp: runnerUp.amount.minus(lowest.amount) }),
  }
  return Object.freeze(comparison)
}

/**
 * 사용량 범위에서 자체 운영 월 비용이 API 월 비용 이하가 되는 최소 월 토큰 수를 1토큰 단위로 찾는다.
 * 자체 운영 비용은 GPU 수가 늘 때만 증가하고, API 비용은 사용량에 따라 증가한다. 따라서 어떤 사용량에서
 * 자체 운영 비용이 더 높으면, API 비용이 그 자체 운영 비용에 처음 도달하는 사용량까지는 전환 지점이 없다.
 * 탐색은 그 사용량으로 건너뛰며 반복하고, 모든 비용은 계산 엔진으로 확인한다.
 */
export function findCrossover(input: CrossoverInput): CrossoverResult {
  validateModel(input)
  requirePositive(input.minMonthlyTokens, 'minMonthlyTokens')
  requireAtLeast(input.maxMonthlyTokens, input.minMonthlyTokens, 'maxMonthlyTokens')
  const first = input.minMonthlyTokens.ceil()
  const last = input.maxMonthlyTokens.floor()
  if (first.compare(last) > 0) {
    return notFound(SEARCH_REASON_CODES.noCrossoverInRange)
  }
  const missing = missingReasonOf(monthlyCostsAt(input, first))
  if (missing !== undefined) {
    return unknownResult(missing)
  }
  let tokens: Decimal | undefined = first
  while (tokens !== undefined) {
    const selfHostCost = amountOf(selfHostMonthlyCost(input.selfHost, tokens, input.usageMix))
    const apiCost = amountOf(apiMonthlyCost(input, tokens))
    if (selfHostCost.compare(apiCost) <= 0) {
      const found: CrossoverFound = {
        status: 'found',
        monthlyTokens: tokens,
        selfHostCost,
        apiCost,
      }
      return Object.freeze(found)
    }
    tokens = firstIntegerWhere(
      tokens.plus(Decimal.ONE),
      last,
      (candidate) => amountOf(apiMonthlyCost(input, candidate)).compare(selfHostCost) >= 0,
    )
  }
  return notFound(SEARCH_REASON_CODES.noCrossoverInRange)
}

/**
 * 주어진 월 사용량에서 자체 운영 월 비용이 API 월 비용 이하가 되는 최소 GPU당 월 처리량을 찾는다.
 * 처리량이 높을수록 GPU 수가 줄어 자체 운영 비용이 감소하므로, 탐색 단위의 배수에서 이진 탐색한다.
 * 대안에 처리량 입력이 없어도 탐색할 수 있다.
 */
export function findThroughputThreshold(
  input: ThroughputThresholdInput,
): ThroughputThresholdResult {
  validateModel(input)
  requirePositive(input.monthlyTokens, 'monthlyTokens')
  requirePositive(input.step, 'step')
  requireAtLeast(input.maxThroughput, input.step, 'maxThroughput')
  const selfHostAt = (tokensPerGpuPerMonth: Decimal) =>
    selfHostMonthlyCost(
      withThroughput(input.selfHost, tokensPerGpuPerMonth),
      input.monthlyTokens,
      input.usageMix,
    )
  // 탐색 중에는 처리량만 바뀌므로, 처리량 하나로 계산한 비용이 미산정이면 모든 처리량에서 미산정이다.
  const missing = missingReasonOf({
    api: apiMonthlyCost(input, input.monthlyTokens),
    selfHost: selfHostAt(input.step),
  })
  if (missing !== undefined) {
    return unknownResult(missing)
  }
  const apiCost = amountOf(apiMonthlyCost(input, input.monthlyTokens))
  const selfHostCostAt = (tokensPerGpuPerMonth: Decimal) =>
    amountOf(selfHostAt(tokensPerGpuPerMonth))
  const stepCount = firstIntegerWhere(
    Decimal.ONE,
    stepCountWithin(input.maxThroughput, input.step),
    (count) => selfHostCostAt(count.times(input.step)).compare(apiCost) <= 0,
  )
  if (stepCount === undefined) {
    return notFound(thresholdNotFoundReason(input, apiCost, selfHostCostAt))
  }
  const tokensPerGpuPerMonth = stepCount.times(input.step)
  const found: ThroughputThresholdFound = {
    status: 'found',
    tokensPerGpuPerMonth,
    selfHostCost: selfHostCostAt(tokensPerGpuPerMonth),
    apiCost,
  }
  return Object.freeze(found)
}

/**
 * 임계값을 찾지 못한 사유를 정한다. 고정비만으로 API 비용 이상이면 FIXED_COST_EXCEEDS다.
 * 처리량이 월 토큰 × 여유율 이상이면 GPU 1개로 수요를 처리하므로, 이때의 비용이 처리량을 높여 얻을 수 있는
 * 최소 비용이다. 이 최소 비용도 API 비용보다 크면 MIN_CAPACITY_COST_EXCEEDS이고, 아니면 범위 밖에 임계값이 있다.
 */
function thresholdNotFoundReason(
  input: ThroughputThresholdInput,
  apiCost: Money,
  selfHostCostAt: (tokensPerGpuPerMonth: Decimal) => Money,
): SearchReasonCode {
  const fixedCost = amountOf(selfHostMonthlyCost(input.selfHost, Decimal.ZERO, input.usageMix))
  if (fixedCost.compare(apiCost) >= 0) {
    return SEARCH_REASON_CODES.fixedCostExceeds
  }
  const minimumCost = selfHostCostAt(
    input.monthlyTokens.times(input.selfHost.capacity.headroomFactor),
  )
  return minimumCost.compare(apiCost) > 0
    ? SEARCH_REASON_CODES.minCapacityCostExceeds
    : SEARCH_REASON_CODES.notFoundInRange
}

/** 최대 처리량 이하인 탐색 단위 배수의 개수다. 나눗셈 몫의 반올림으로 최대 처리량을 넘지 않게 보정한다. */
function stepCountWithin(maxThroughput: Decimal, step: Decimal): Decimal {
  const count = maxThroughput.dividedBy(step).floor()
  return count.times(step).compare(maxThroughput) > 0 ? count.minus(Decimal.ONE) : count
}

function validateModel(model: MonthlyCostModel): void {
  requireBetween(model.inputShare, Decimal.ZERO, Decimal.ONE, 'inputShare')
  validateUsageMix(model.usageMix)
  if (model.api.currency !== model.selfHost.currency) {
    throw new InvalidInputError(
      'currency',
      `통화가 다른 대안은 환산 없이 비교할 수 없다: ${model.api.currency}, ${model.selfHost.currency}`,
    )
  }
  requireRental(model.selfHost)
}

/** 사용량 구성의 비중은 0 이상이고 합계가 0보다 커야 하며, 키가 겹치지 않아야 한다. */
function validateUsageMix(usageMix: readonly UsageComponent[] | undefined): void {
  if (usageMix === undefined) {
    return
  }
  const keys = new Set<string>()
  for (const { key, weight, demandProfile } of usageMix) {
    requireIdentifier(key, 'usageMix')
    requireNonNegative(weight, 'usageMix')
    if (demandProfile !== undefined) {
      requireNonNegative(demandProfile.inputTokensPerRequest, 'inputTokensPerRequest')
      requireNonNegative(demandProfile.outputTokensPerRequest, 'outputTokensPerRequest')
    }
    if (keys.has(key)) {
      throw new InvalidInputError('usageMix', `같은 키의 업무가 두 번 있다: '${key}'`)
    }
    keys.add(key)
  }
  requirePositive(totalWeightOf(usageMix), 'usageMix')
}

function totalWeightOf(usageMix: readonly UsageComponent[]): Decimal {
  return usageMix.reduce((sum, { weight }) => sum.plus(weight), Decimal.ZERO)
}

/**
 * 월 사용량을 사용량 구성의 비중으로 나눈 부하다. 응답 속도 목표가 없으면 나누어도 GPU 수가 같으므로 월 사용량
 * 전체를 부하 1개로 둔다. 다만 업무별 측정 곡선이 있는 대안은 업무마다 처리량이 다르므로, 항상 나눈다(forceSplit).
 * 비중으로 나눈 값의 반올림 오차는 비중이 있는 마지막 업무에 더해, 부하의 합계가 월 사용량과 같게 한다.
 */
function loadsOf(
  monthlyTokens: Decimal,
  usageMix: readonly UsageComponent[] | undefined,
  forceSplit = false,
): GpuLoad[] {
  if (
    usageMix === undefined ||
    (!forceSplit && usageMix.every(({ responseTarget }) => responseTarget === undefined))
  ) {
    return [{ key: MONTHLY_USAGE_KEY, monthlyTokens }]
  }
  const totalWeight = totalWeightOf(usageMix)
  const lastWeighted = usageMix.findLastIndex(({ weight }) => weight.isPositive())
  let assigned = Decimal.ZERO
  return usageMix.map(({ key, weight, responseTarget }, index) => {
    const share =
      index === lastWeighted
        ? maxOf(monthlyTokens.minus(assigned), Decimal.ZERO)
        : monthlyTokens.times(weight).dividedBy(totalWeight)
    assigned = assigned.plus(share)
    return {
      key,
      monthlyTokens: share,
      ...(responseTarget === undefined ? {} : { responseTarget }),
    }
  })
}

function maxOf(left: Decimal, right: Decimal): Decimal {
  return left.compare(right) >= 0 ? left : right
}

function requireRental(option: GpuDeploymentOption): void {
  if (option.acquisition.kind !== 'rental') {
    throw new InvalidInputError(
      'acquisition',
      'GPU 구매 대안은 구매한 기간에 비용이 몰리므로 월 비용 전환 지점 분석을 지원하지 않는다.',
    )
  }
}

function apiMonthlyCost(model: MonthlyCostModel, monthlyTokens: Decimal): CostValue {
  return apiMonthlyResult(model.api, model.inputShare, monthlyTokens, model.usageMix).total
}

function apiMonthlyResult(
  api: ApiDeploymentOption,
  inputShare: Decimal,
  monthlyTokens: Decimal,
  usageMix?: readonly UsageComponent[],
): ApiOptionCost {
  if (api.priceSelection !== undefined && usageMix !== undefined) {
    const usages = loadsOf(monthlyTokens, usageMix, true).map((load, index) => {
      const profile = usageMix[index]!.demandProfile
      const tokensPerRequest = profile?.inputTokensPerRequest.plus(profile.outputTokensPerRequest)
      const share = tokensPerRequest?.isPositive()
        ? profile!.inputTokensPerRequest.dividedBy(tokensPerRequest)
        : inputShare
      return {
        key: load.key,
        volume: splitTokenVolume(load.monthlyTokens, share),
        ...(profile === undefined ? {} : { inputTokensPerRequest: profile.inputTokensPerRequest }),
        ...(tokensPerRequest?.isPositive()
          ? { requests: load.monthlyTokens.dividedBy(tokensPerRequest) }
          : {}),
      }
    })
    return calculateApiOptionCost(api, usages, ONE_MONTH)
  }
  const usage = { key: MONTHLY_USAGE_KEY, volume: splitTokenVolume(monthlyTokens, inputShare) }
  return calculateApiOptionCost(api, [usage], ONE_MONTH)
}

/** GPU 임대 대안의 1개월 비용을 계산 엔진으로 구한다. 월 사용량이 0이면 고정비만 남는다. */
export function selfHostMonthlyCostAt(
  option: GpuDeploymentOption,
  monthlyTokens: Decimal,
  usageMix?: readonly UsageComponent[],
): CostValue {
  requireRental(option)
  requireNonNegative(monthlyTokens, 'monthlyTokens')
  validateUsageMix(usageMix)
  return selfHostMonthlyCost(option, monthlyTokens, usageMix)
}

function selfHostMonthlyCost(
  option: GpuDeploymentOption,
  monthlyTokens: Decimal,
  usageMix: readonly UsageComponent[] | undefined,
): CostValue {
  return selfHostMonthlyPeriod(option, monthlyTokens, usageMix).total
}

/** 계산 기간이 1개월 하나이므로 그 기간의 비용이 월 비용이다. */
function selfHostMonthlyPeriod(
  option: GpuDeploymentOption,
  monthlyTokens: Decimal,
  usageMix: readonly UsageComponent[] | undefined,
): SelfHostPeriodCost {
  const [period] = calculateSelfHostCost(option, [
    {
      periodId: MONTHLY_PERIOD_ID,
      months: ONE_MONTH,
      loads: loadsOf(monthlyTokens, usageMix, option.capacity.measured !== undefined),
    },
  ]).periods
  if (period === undefined) {
    throw new InvalidArgumentError('1개월 비용 계산 결과가 없다.')
  }
  return period
}

function componentEvidence(components: ComponentCosts): Evidence[] {
  return COST_COMPONENTS.flatMap((component) => {
    const calculation = components[component]
    return calculation === undefined ? [] : [calculation.evidence]
  })
}

/**
 * 임계값 탐색에서 가정한 처리량은 측정값이 아니므로 추정값으로 표시한다. 처리량 곡선이 있으면 곡선의 모든
 * 측정점에 같은 배수(탐색 처리량 ÷ 기본 처리량)를 적용한다. 따라서 응답 속도 목표가 있는 업무도 탐색 처리량에
 * 비례한 처리량으로 계산하고, 임계값은 현재 기본 처리량과 비교할 수 있다. 업무별 측정 곡선이 있는 대안은 곡선 대신
 * 모든 업무에 탐색 처리량을 적용하므로, 임계값은 업무별 처리량의 토큰 가중 조화 평균(Σ 월 토큰 ÷ Σ(업무 월 토큰 ÷
 * 업무 처리량))과 비교할 수 있다.
 */
function withThroughput(
  option: GpuDeploymentOption,
  tokensPerGpuPerMonth: Decimal,
): GpuDeploymentOption {
  // 업무별 측정 곡선이 있는 대안은 공통 처리량이 없으므로, 곡선을 제거하고, 탐색 처리량만 적용한다.
  const { measured, ...capacity } = option.capacity
  const current = measured === undefined ? capacity.throughput : undefined
  const curve =
    current?.curve === undefined
      ? undefined
      : createThroughputCurve(
          current.curve.points.map((point) => ({
            interactivity: point.interactivity,
            throughput: point.throughput
              .times(tokensPerGpuPerMonth)
              .dividedBy(current.tokensPerGpuPerMonth),
          })),
        )
  return createGpuOption({
    ...option,
    capacity: {
      ...capacity,
      throughput: {
        tokensPerGpuPerMonth,
        source: 'estimated',
        ...(curve === undefined ? {} : { curve }),
      },
    },
  })
}

function missingReasonOf(costs: MonthlyCosts): MissingReason | undefined {
  const unknowns = [costs.api, costs.selfHost].filter(
    (cost): cost is UnknownCost => cost.status === 'unknown',
  )
  return unknowns.length === 0 ? undefined : mergeMissingReasons(unknowns)
}

/** 탐색 전에 미산정 여부를 확인하므로 탐색 중의 비용은 모두 산정 값이다. */
function amountOf(cost: CostValue): Money {
  if (cost.status !== 'calculated') {
    throw new InvalidArgumentError(`탐색 중에 산정하지 못한 비용이 있다: ${cost.reasonCode}`)
  }
  return cost.value
}

function unknownResult(reason: MissingReason): SearchUnknown {
  const result: SearchUnknown = {
    status: 'unknown',
    reasonCode: reason.reasonCode,
    missingFields: Object.freeze([...reason.missingFields]),
  }
  return Object.freeze(result)
}

function notFound(reasonCode: SearchReasonCode): SearchNotFound {
  return Object.freeze({ status: 'not_found', reasonCode })
}
