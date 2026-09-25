import {
  createGpuOption,
  type ApiDeploymentOption,
  type GpuDeploymentOption,
} from '@/domain/entities/deployment-option'
import { InvalidArgumentError, InvalidInputError } from '@/domain/errors/domain-error'
import {
  requireAtLeast,
  requireBetween,
  requireNonNegative,
  requirePositive,
} from '@/domain/shared/input-guards'
import { firstIntegerWhere } from '@/domain/shared/integer-search'
import { mergeMissingReasons, type MissingReason } from '@/domain/shared/missing-reasons'
import { SEARCH_REASON_CODES, type SearchReasonCode } from '@/domain/shared/reason-codes'
import { sumCosts, type CostValue, type UnknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { Money } from '@/domain/value-objects/money'
import { splitTokenVolume } from '@/domain/value-objects/token-volume'
import { calculateApiOptionCost } from './api-cost'
import { calculateSelfHostCost } from './self-host-cost'

/** 월 비용을 비교하는 API 대안과 자체 운영 대안이다. */
export interface MonthlyCostModel {
  readonly api: ApiDeploymentOption
  /** GPU 임대 대안이다. 구매 대안은 구매한 기간에 비용이 몰리므로 월 비용 비교를 지원하지 않는다. */
  readonly selfHost: GpuDeploymentOption
  /** 전체 토큰 중 입력 토큰의 비중이다. 0 이상 1 이하다. */
  readonly inputShare: Decimal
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
    selfHost: selfHostMonthlyCost(model.selfHost, monthlyTokens),
  }
  return Object.freeze(costs)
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
    const selfHostCost = amountOf(selfHostMonthlyCost(input.selfHost, tokens))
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
    selfHostMonthlyCost(withThroughput(input.selfHost, tokensPerGpuPerMonth), input.monthlyTokens)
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
  const fixedCost = amountOf(selfHostMonthlyCost(input.selfHost, Decimal.ZERO))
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
  if (model.api.currency !== model.selfHost.currency) {
    throw new InvalidInputError(
      'currency',
      `통화가 다른 대안은 환산 없이 비교할 수 없다: ${model.api.currency}, ${model.selfHost.currency}`,
    )
  }
  requireRental(model.selfHost)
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
  const usage = {
    key: MONTHLY_USAGE_KEY,
    volume: splitTokenVolume(monthlyTokens, model.inputShare),
  }
  return calculateApiOptionCost(model.api, [usage], ONE_MONTH).total
}

/** GPU 임대 대안의 1개월 비용을 계산 엔진으로 구한다. 월 사용량이 0이면 고정비만 남는다. */
export function selfHostMonthlyCostAt(
  option: GpuDeploymentOption,
  monthlyTokens: Decimal,
): CostValue {
  requireRental(option)
  requireNonNegative(monthlyTokens, 'monthlyTokens')
  return selfHostMonthlyCost(option, monthlyTokens)
}

function selfHostMonthlyCost(option: GpuDeploymentOption, monthlyTokens: Decimal): CostValue {
  const result = calculateSelfHostCost(option, [
    { periodId: MONTHLY_PERIOD_ID, months: ONE_MONTH, monthlyTokens },
  ])
  // 계산 기간이 1개월 하나이므로 기간 합계가 월 비용이다.
  return sumCosts(result.periods.map(({ total }) => total))
}

/** 임계값 탐색에서 가정한 처리량은 측정값이 아니므로 추정값으로 표시한다. */
function withThroughput(
  option: GpuDeploymentOption,
  tokensPerGpuPerMonth: Decimal,
): GpuDeploymentOption {
  return createGpuOption({
    ...option,
    capacity: { ...option.capacity, throughput: { tokensPerGpuPerMonth, source: 'estimated' } },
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
