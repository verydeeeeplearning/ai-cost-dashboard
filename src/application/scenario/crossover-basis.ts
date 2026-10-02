import type { FieldIssue } from '@/application/errors'
import type { RecurringCostTemplate } from '@/application/reference-data/reference-release'
import {
  createGpuOption,
  workloadCurveOf,
  type ApiDeploymentOption,
  type DeploymentOption,
  type GpuDeploymentOption,
  type RecurringCost,
} from '@/domain/entities/deployment-option'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { monthlyCostsAt, type UsageComponent } from '@/domain/services/crossover'
import { measuredThroughputOf } from '@/domain/services/gpu-sizing'
import { calculateRecurringComponents } from '@/domain/services/recurring-cost'
import { rankByCost, sumCosts, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { QualityTier } from '@/domain/value-objects/quality-tier'
import { sumTokenVolumes, totalTokens } from '@/domain/value-objects/token-volume'
import { required } from './required'
import type { ScenarioModel } from './scenario-model'
import { issue } from './scenario-validation'

export interface UsagePreset {
  readonly periodId: string
  readonly label: string
  /** 자체 운영 대안의 조건을 충족하는 업무의 월 토큰 합계다. */
  readonly monthlyTokens: Decimal
}

/** 월 비용을 비교하는 자체 운영 대안, API 대안, 사용량 기준이다. */
export interface CrossoverBasis {
  /** 운영 고정비를 반복 비용에 포함한 GPU 임대 대안이다. */
  readonly selfHost: GpuDeploymentOption
  /** 자체 운영 대안과 품질 등급이 같은 API 대안이다. 기준정보 순서를 따른다. */
  readonly apiOptions: readonly ApiDeploymentOption[]
  readonly workloadIds: readonly string[]
  readonly usagePresets: readonly UsagePreset[]
  /** 입력 토큰 비중이다. 사용량이 있는 마지막 기간의 수요로 정한다. */
  readonly inputShare: Decimal
  /**
   * 사용량의 업무 구성이다. 비중은 입력 토큰 비중과 같은 기간의 업무별 월 토큰이다. 업무별 응답 속도 목표를
   * GPU 수 산정에 반영하는 데 사용한다.
   */
  readonly usageMix: readonly UsageComponent[]
  /** 운영 고정비의 1개월 금액이다. 계산 엔진의 반복 비용 계산으로 구한다. */
  readonly operatingCostPerMonth: CostValue
}

/** 하드웨어 대안의 사용량 구성에서 측정 곡선의 GPU당 월 처리량과 근사 여부다. */
export interface MeasuredThroughput {
  /** 업무별 처리량의 토큰 가중 조화 평균이다. 조화 평균 처리량을 모든 업무에 적용하면, GPU 수가 같다. */
  readonly tokensPerGpuPerMonth: Decimal
  /** 사용량이 있는 업무 중 업무 길이와 측정 길이가 다른 곡선을 사용한 업무가 있으면, true다. */
  readonly approximated: boolean
}

export const CROSSOVER_OPTION_PATH = 'crossover.selfHostOptionId'

/**
 * 전환 지점을 분석할 수 있는 대안인지 검사한다. 계산 모델의 GPU 임대 대안(하드웨어 대안 포함)이고, 같은 등급의 API
 * 대안이 있어야 한다. 하드웨어 대안의 품질 등급은 후보 모델로 정하므로, 계산 모델로 검사한다.
 */
export function crossoverOptionIssues(
  model: ScenarioModel,
  optionId: string,
  apiOptionId?: string,
): FieldIssue[] {
  const option = model.options.find(({ id }) => id === optionId)
  if (option?.kind !== 'gpu' || option.acquisition.kind !== 'rental') {
    return [issue(CROSSOVER_OPTION_PATH, 'UNSUPPORTED_OPTION', 'GPU 임대 대안만 분석할 수 있다')]
  }
  return peerApiOptions(model.options, option.qualityTier).some(
    (api) => apiOptionId === undefined || api.id === apiOptionId,
  )
    ? []
    : [issue(CROSSOVER_OPTION_PATH, 'NO_API_OPTION', '같은 품질 등급의 API 대안이 없다')]
}

/**
 * 전환 지점 분석의 기준을 만든다. 사용량은 자체 운영 대안과 같은 등급의 API 대안의 조건을 모두 충족하는
 * 업무의 수요 합계다. 자체 운영과 API 중 1개만 사용할 수 있는 업무는 전환 판단의 대상이 아니기 때문이다. 하드웨어
 * 대안은 측정 곡선을 적용한 업무의 조건만 충족하므로, 사용량도 측정 곡선을 적용한 업무만 포함한다.
 * 조건을 충족하는 업무의 사용량이 모든 기간에 0이면 입력 토큰 비중을 정할 수 없으므로 값이 없다.
 */
export function crossoverBasisOf(
  model: ScenarioModel,
  selfHostOptionId: string,
  operatingCosts: readonly RecurringCost[],
  context: { readonly apiOptionId?: string; readonly workloadId?: string } = {},
): CrossoverBasis | undefined {
  const rental = required(
    model.options.find((option): option is GpuDeploymentOption =>
      isRentalWithId(option, selfHostOptionId),
    ),
    `options.${selfHostOptionId}`,
  )
  const selfHost = withOperatingCosts(rental, operatingCosts)
  const apiOptions = peerApiOptions(model.options, selfHost.qualityTier).filter(
    (api) => context.apiOptionId === undefined || api.id === context.apiOptionId,
  )
  // 자체 운영과 API 중 하나를 고를 수 있는 업무만 사용량에 포함한다.
  const workloadIds = model.workloads
    .filter(
      (workload) =>
        (context.workloadId === undefined || workload.id === context.workloadId) &&
        evaluateEligibility(workload, selfHost).eligible &&
        apiOptions.some((api) => evaluateEligibility(workload, api).eligible),
    )
    .map(({ id }) => id)
  const volumes = model.periods.map((period) => ({
    period,
    volume: sumTokenVolumes(
      model.demands
        .filter(
          (demand) =>
            demand.periodId === period.periodId && workloadIds.includes(demand.workloadId),
        )
        .map(({ result }) => result.monthly),
    ),
  }))
  const shareSource = volumes.findLast(({ volume }) => totalTokens(volume).isPositive())
  if (shareSource === undefined) {
    return undefined
  }
  const usageMix = model.workloads
    .filter(({ id }) => workloadIds.includes(id))
    .map(({ id, responseTarget, demandProfile }) => {
      const demand = model.demands.find(
        ({ workloadId, periodId }) => workloadId === id && periodId === shareSource.period.periodId,
      )
      return Object.freeze({
        key: id,
        weight: demand === undefined ? Decimal.ZERO : totalTokens(demand.result.monthly),
        demandProfile: Object.freeze({
          inputTokensPerRequest: demandProfile.inputTokensPerRequest,
          outputTokensPerRequest: demandProfile.outputTokensPerRequest,
        }),
        ...(responseTarget === undefined ? {} : { responseTarget }),
      })
    })
  const basis: CrossoverBasis = {
    selfHost,
    apiOptions: Object.freeze(apiOptions),
    workloadIds: Object.freeze(workloadIds),
    usagePresets: Object.freeze(
      volumes.map(({ period, volume }) =>
        Object.freeze({
          periodId: period.periodId,
          label: period.label,
          monthlyTokens: totalTokens(volume),
        }),
      ),
    ),
    inputShare: shareSource.volume.input.dividedBy(totalTokens(shareSource.volume)),
    usageMix: Object.freeze(usageMix),
    operatingCostPerMonth: operatingCostPerMonthOf(operatingCosts, selfHost.currency),
  }
  return Object.freeze(basis)
}

/**
 * 하드웨어 대안의 측정 곡선으로 사용량 구성 전체를 처리하는 GPU당 월 처리량과 근사 여부다. 처리량 임계값과 비교하는
 * 현재 처리량이다. 공통 처리량 대안이거나, 사용량이 있는 업무의 처리량을 산정할 수 없으면, 값이 없다.
 */
export function measuredThroughputAt(basis: CrossoverBasis): MeasuredThroughput | undefined {
  const { measured } = basis.selfHost.capacity
  if (measured === undefined) {
    return undefined
  }
  const tokensPerGpuPerMonth = measuredThroughputOf(
    measured,
    basis.usageMix.map(({ key, weight, responseTarget }) => ({
      key,
      monthlyTokens: weight,
      ...(responseTarget === undefined ? {} : { responseTarget }),
    })),
  )
  if (tokensPerGpuPerMonth === undefined) {
    return undefined
  }
  const approximated = basis.usageMix.some(
    ({ key, weight }) =>
      weight.isPositive() && workloadCurveOf(measured, key)?.approximated === true,
  )
  return Object.freeze({ tokensPerGpuPerMonth, approximated })
}

function isRentalWithId(option: DeploymentOption, optionId: string): boolean {
  return option.id === optionId && option.kind === 'gpu' && option.acquisition.kind === 'rental'
}

/**
 * 운영 고정비를 자체 운영 대안의 반복 비용에 더한다. 대안에 같은 비용 요소가 있으면 운영 고정비로 바꾸고,
 * 가격 포함 요소였던 비용 요소는 산정 요소로 바뀐다.
 */
function withOperatingCosts(
  option: GpuDeploymentOption,
  operatingCosts: readonly RecurringCost[],
): GpuDeploymentOption {
  const components = new Set<string>(operatingCosts.map(({ component }) => component))
  return createGpuOption({
    ...option,
    recurringCosts: [
      ...option.recurringCosts.filter(({ component }) => !components.has(component)),
      ...operatingCosts,
    ],
    bundledComponents: option.bundledComponents.filter((component) => !components.has(component)),
  })
}

/**
 * 운영 고정비를 계산 형식으로 바꾼다. 사용자가 월 금액을 입력하면 기준정보의 운영 고정비 대신 인력비 하나로
 * 계산한다. 기준정보의 운영 고정비는 인력비와 소프트웨어 비용으로 나뉘지만, 화면은 월 합계 하나만 조작하기 때문이다.
 */
export function operatingCostsOf(
  defaults: readonly RecurringCostTemplate[],
  monthlyOverride?: Decimal,
): RecurringCost[] {
  if (monthlyOverride !== undefined) {
    return [{ component: 'personnel', basis: 'per_month', amount: monthlyOverride }]
  }
  return defaults.map(({ component, basis, amount, sourceRef }) => ({
    component,
    basis,
    amount,
    sourceRef,
  }))
}

/** 운영 고정비의 1개월 금액이다. 계산 엔진의 반복 비용 계산으로 구한다. */
export function operatingCostPerMonthOf(
  operatingCosts: readonly RecurringCost[],
  currency: string,
): CostValue {
  return sumCosts(
    Object.values(calculateRecurringComponents(operatingCosts, Decimal.ONE, currency)).map(
      ({ cost }) => cost,
    ),
  )
}

/** 품질 등급이 같은 API 대안이다. 기준정보 순서를 따른다. */
export function peerApiOptions(
  options: readonly DeploymentOption[],
  tier: QualityTier,
): ApiDeploymentOption[] {
  return options.filter(
    (option): option is ApiDeploymentOption => option.kind === 'api' && option.qualityTier === tier,
  )
}

/** 계산 엔진의 비용이 가장 낮은 항목이다. 모든 비용이 미산정이면, 첫 항목이고, 항목이 없으면, 결과가 없다. */
export function cheapestByCost<T>(
  items: readonly T[],
  costOf: (item: T) => CostValue,
): T | undefined {
  return rankByCost(items.map((key) => ({ key, cost: costOf(key) }))).ranked[0]?.key ?? items[0]
}

/** 월 사용량에서 계산 엔진의 월 비용이 가장 낮은 API 대안이다. 모든 비용이 미산정이면 첫 대안이다. */
export function cheapestApiAt(basis: CrossoverBasis, monthlyTokens: Decimal): ApiDeploymentOption {
  const cheapest = cheapestByCost(
    basis.apiOptions,
    (api) =>
      monthlyCostsAt(
        { api, selfHost: basis.selfHost, inputShare: basis.inputShare, usageMix: basis.usageMix },
        monthlyTokens,
      ).api,
  )
  return required(cheapest, 'apiOptions')
}

/**
 * 차트 사용량을 로그 간격으로 정한다. 표본 위치만 부동소수점으로 정하고 정수로 반올림하며,
 * 금액은 표본 위치마다 계산 엔진으로 계산한다. 첫 표본과 마지막 표본은 범위의 양 끝이다.
 */
export function logSpacedTokens(min: Decimal, max: Decimal, count: number): Decimal[] {
  const low = Math.log10(Number(min.toString()))
  const high = Math.log10(Number(max.toString()))
  const inner = Array.from({ length: Math.max(count - 2, 0) }, (_, index) =>
    Decimal.parse(
      BigInt(Math.round(10 ** (low + ((high - low) * (index + 1)) / (count - 1)))).toString(),
    ),
  )
  const unique = new Map([min, ...inner, max].map((tokens) => [tokens.toString(), tokens] as const))
  return [...unique.values()].toSorted((left, right) => left.compare(right))
}
