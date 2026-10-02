import {
  createGpuOption,
  createSeatOption,
  isHardwareOption,
  readinessOf,
  workloadCurveOf,
  type DeploymentOption,
  type GpuCapacity,
  type GpuThroughput,
  type MeasuredCapacity,
  type RentalPricingCondition,
} from '@/domain/entities/deployment-option'
import { createWorkload, type Workload } from '@/domain/entities/workload'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { requireAtLeast, requireBetween } from '@/domain/shared/input-guards'
import {
  EXPERIMENT_IMPACT_CODES,
  EXPERIMENT_SKIP_REASONS,
  UNCONFIRMED_CONDITION_CODES,
  type EligibilityViolationCode,
  type ExperimentSkipReason,
} from '@/domain/shared/reason-codes'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  compareQualityTiers,
  QUALITY_TIERS,
  type QualityTier,
} from '@/domain/value-objects/quality-tier'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { scaleTokenVolume, tokenVolume } from '@/domain/value-objects/token-volume'
import type { ApiBillingMix } from './api-cost'
import type { MixInput } from './mix'

/** 최적화 실험의 종류다. 여러 실험을 함께 적용할 때는 이 순서로 적용한다. */
export const EXPERIMENT_KINDS = Object.freeze([
  'model_routing',
  'context_reduction',
  'prompt_caching',
  'batch_processing',
  'commitment',
  'gpu_operations',
] as const)
export type ExperimentKind = (typeof EXPERIMENT_KINDS)[number]

/**
 * 업무 요청 중 상위 모델 비중만 현재 선택한 대안으로 처리하고, 나머지 요청은 품질 등급이 낮은 대안으로 처리한다.
 * 복잡하지 않은 요청에만 하위 등급을 사용한다는 전제이므로 요구 품질 등급은 차단 조건으로 사용하지 않고 영향으로
 * 기록한다.
 */
export interface ModelRoutingExperiment {
  readonly kind: 'model_routing'
  readonly workloadIds: readonly string[]
  /** 현재 선택한 대안으로 처리하는 요청 비중이다. 0 이상 1 미만이다. */
  readonly topShare: Decimal
  /** 나머지 요청을 처리하는 대안 ID다. API 대안이나 GPU 대안이어야 한다. */
  readonly routedOptionId: string
}

/** 요청당 입력 토큰을 줄인다. 출력 토큰은 유지한다. */
export interface ContextReductionExperiment {
  readonly kind: 'context_reduction'
  readonly workloadIds: readonly string[]
  /** 입력 토큰 감소율이다. 0보다 크고 1보다 작다. */
  readonly reduction: Decimal
}

/** 입력 토큰의 일부를 프롬프트 캐시에서 읽거나 캐시에 쓴다. */
export interface PromptCachingExperiment {
  readonly kind: 'prompt_caching'
  readonly workloadIds: readonly string[]
  /** 입력 토큰 중 캐시에서 읽는 비중이다. */
  readonly readShare: Decimal
  /** 입력 토큰 중 캐시에 쓰는 비중이다. 읽기 비중과 합이 1 이하다. */
  readonly writeShare: Decimal
}

/** 요청의 일부를 배치로 처리한다. */
export interface BatchProcessingExperiment {
  readonly kind: 'batch_processing'
  readonly workloadIds: readonly string[]
  /** 배치로 처리하는 요청 비중이다. 0보다 크고 1 이하다. */
  readonly share: Decimal
}

/**
 * GPU 임대 대안과 좌석형 대안에 다른 단가 조건을 적용한다. 단가는 기준정보에 있으므로 새 단가 조건으로 만든 대안을
 * 받고, 새 대안의 임대 단가와 좌석 구독 조건만 가져온다. 하드웨어 비교에서 추가한 대안은 입력한 단가 조건 1개의
 * 가격만 있으므로, 바꾸지 않는다.
 */
export interface CommitmentExperiment {
  readonly kind: 'commitment'
  readonly pricingCondition: RentalPricingCondition
  /** 새 단가 조건으로 만든 대안이다. 하드웨어 대안을 제외한 모든 GPU 임대 대안과 좌석형 대안을 포함해야 한다. */
  readonly repricedOptions: readonly DeploymentOption[]
}

/** GPU 대안의 가동률과 여유율을 바꾼다. 하나 이상을 지정한다. */
export interface GpuOperationsExperiment {
  readonly kind: 'gpu_operations'
  /**
   * 목표 가동률과 기준 가동률이다. GPU당 처리량은 가동률을 반영한 값이므로 목표 가동률 ÷ 기준 가동률의 비율로
   * 처리량 곡선을 포함한 처리량을 바꾼다. 원본 위치는 GPU 수의 근거에 환산 과정과 함께 기록한다.
   */
  readonly utilization?: {
    readonly target: Decimal
    readonly base: Decimal
    readonly targetSourceRef?: string
    readonly baseSourceRef?: string
  }
  /** 여유율이다. 1 이상이다. */
  readonly headroomFactor?: Decimal
  /** 여유율의 원본 위치다. 바꾼 여유율에 기록한다. */
  readonly headroomFactorSourceRef?: string
}

export type Experiment =
  | ModelRoutingExperiment
  | ContextReductionExperiment
  | PromptCachingExperiment
  | BatchProcessingExperiment
  | CommitmentExperiment
  | GpuOperationsExperiment

/**
 * 적용 가능 여부를 판단할 실험이다. 실험 값은 판단에 사용하지 않으므로 종류만 지정한다. 모델 구성 실험은 하위 대안이
 * 필요하며, 하위 대안을 정하지 않았으면 좌석형 대안의 업무만 적용하지 않는다.
 */
export type ApplicabilityTarget =
  | { readonly kind: Exclude<ExperimentKind, 'model_routing'> }
  | { readonly kind: 'model_routing'; readonly routedOptionId?: string }

/** 실험을 업무에 적용하지 않은 사유다. */
export interface SkipDetail {
  readonly reason: ExperimentSkipReason
  /** 하위 대안이 충족하지 않는 업무 조건이다. 모델 구성 실험에만 있다. */
  readonly violations?: readonly EligibilityViolationCode[]
}

export interface SkippedWorkload extends SkipDetail {
  readonly workloadId: string
}

/** 업무 하나에 실험을 적용할 수 있는지다. 적용할 수 없으면 사유가 있다. */
export interface WorkloadApplicability {
  readonly workloadId: string
  /** 원래 요청에 적용할 수 없는 사유다. */
  readonly skip?: SkipDetail
  /** 원래 요청에는 적용할 수 없지만 모델 구성 실험으로 나눈 요청에는 적용할 수 있으면 true다. */
  readonly routedOnly?: true
}

/** 실험이 비용 외에 영향을 주는 조건이다. 실험 결과와 함께 확인해야 한다. */
export type ExperimentImpact =
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.qualityTierBelowRequired
      readonly workloadId: string
      /** 요구 품질 등급보다 낮은 대안으로 처리하는 요청 비중이다. */
      readonly share: Decimal
      readonly required: QualityTier
      readonly offered: QualityTier
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.responseSpeedUnconfirmed
      readonly workloadId: string
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.commitmentMonths
      readonly optionId: string
      readonly months: Decimal
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.utilizationIncreased
      readonly from: Decimal
      readonly to: Decimal
    }
  | {
      readonly code: typeof EXPERIMENT_IMPACT_CODES.headroomReduced
      readonly optionId: string
      readonly from: Decimal
      readonly to: Decimal
    }

/** 실험 하나의 적용 범위다. 업무 ID는 모델 구성 실험으로 나눈 업무의 ID를 포함한다. */
export interface ExperimentScope {
  readonly kind: ExperimentKind
  /** 실험을 적용한 업무다. 업무 순서를 따른다. */
  readonly applied: readonly string[]
  /** 실험 범위에 포함했지만 적용하지 않은 업무와 사유다. */
  readonly skipped: readonly SkippedWorkload[]
  readonly impacts: readonly ExperimentImpact[]
}

export interface ExperimentApplication {
  /** 실험을 적용한 계산 입력의 복사본이다. 기준 입력은 바꾸지 않는다. */
  readonly input: MixInput
  /** 모델 구성 실험으로 나눈 업무 ID별 원래 업무 ID다. */
  readonly origins: Readonly<Record<string, string>>
  /** 실험별 적용 범위다. 적용 순서를 따른다. */
  readonly scopes: readonly ExperimentScope[]
}

const LOWEST_TIER = QUALITY_TIERS[0]
const NO_DISCOUNT: ApiBillingMix = Object.freeze({
  cacheReadShare: Decimal.ZERO,
  cacheWriteShare: Decimal.ZERO,
  batchShare: Decimal.ZERO,
})

interface ExperimentState {
  readonly input: MixInput
  readonly origins: Readonly<Record<string, string>>
}

interface ExperimentStep {
  readonly state: ExperimentState
  readonly scope: ExperimentScope
}

type SkipRule = (workload: Workload, option: DeploymentOption) => SkipDetail | undefined

/**
 * 실험을 적용한 계산 입력의 복사본을 만든다. 실험 목록의 순서와 관계없이 EXPERIMENT_KINDS 순서로 적용하므로
 * 모델 구성 실험으로 나눈 요청에도 다른 실험을 적용한다. 같은 종류의 실험은 한 번만 지정할 수 있다.
 */
export function applyExperiments(
  input: MixInput,
  experiments: readonly Experiment[],
): ExperimentApplication {
  validateExperiments(input, experiments)
  const ordered = EXPERIMENT_KINDS.flatMap((kind) =>
    experiments.filter((experiment) => experiment.kind === kind),
  )
  const result = ordered.reduce<{ state: ExperimentState; scopes: ExperimentScope[] }>(
    ({ state, scopes }, experiment) => {
      const step = applyExperiment(state, experiment)
      return { state: step.state, scopes: [...scopes, step.scope] }
    },
    { state: { input, origins: {} }, scopes: [] },
  )
  const application: ExperimentApplication = {
    input: result.state.input,
    origins: Object.freeze({ ...result.state.origins }),
    scopes: Object.freeze(result.scopes),
  }
  return Object.freeze(application)
}

/**
 * 실험 범위와 관계없이 업무마다 실험을 적용할 수 있는지 판단한다. 업무 입력 순서를 따른다. 화면이 적용할 수 없는
 * 업무와 사유를 실험 설정 전에 표시하는 데 사용한다. 모델 구성 실험은 다른 실험보다 먼저 적용하고, 나눈 요청에도 다른
 * 실험을 적용한다. 따라서 routing을 지정하면 나눈 요청에만 적용할 수 있는 업무를 routedOnly로 표시한다.
 */
export function experimentApplicability(
  input: MixInput,
  target: ApplicabilityTarget,
  routing?: ModelRoutingExperiment,
): readonly WorkloadApplicability[] {
  const skipOf = skipRuleOf(input, target)
  const routedOnly =
    routing === undefined || target.kind === 'model_routing'
      ? new Set<string>()
      : routedApplicableOrigins(input, target, routing)
  return Object.freeze(
    input.workloads.map((workload) => {
      const skip = skipOf(workload, selectedOptionOf(input, workload.id))
      return Object.freeze({
        workloadId: workload.id,
        ...(skip === undefined ? {} : { skip }),
        ...(skip !== undefined && routedOnly.has(workload.id) ? { routedOnly: true as const } : {}),
      })
    }),
  )
}

/** 모델 구성 실험으로 나눈 요청에 대상 실험을 적용할 수 있는 원래 업무다. */
function routedApplicableOrigins(
  input: MixInput,
  target: ApplicabilityTarget,
  routing: ModelRoutingExperiment,
): ReadonlySet<string> {
  const { state } = applyModelRouting({ input, origins: {} }, routing)
  const skipOf = skipRuleOf(state.input, target)
  return new Set(
    Object.entries(state.origins).flatMap(([routedId, origin]) => {
      const workload = state.input.workloads.find(({ id }) => id === routedId)
      return workload !== undefined &&
        skipOf(workload, selectedOptionOf(state.input, routedId)) === undefined
        ? [origin]
        : []
    }),
  )
}

function validateExperiments(input: MixInput, experiments: readonly Experiment[]): void {
  const kinds = experiments.map(({ kind }) => kind)
  const duplicate = kinds.find((kind, index) => kinds.indexOf(kind) !== index)
  if (duplicate !== undefined) {
    throw new InvalidInputError('experiments', `같은 종류의 실험을 두 번 지정했다: '${duplicate}'`)
  }
  const workloadIds = new Set(input.workloads.map(({ id }) => id))
  for (const experiment of experiments) {
    const unknown =
      'workloadIds' in experiment
        ? experiment.workloadIds.find((id) => !workloadIds.has(id))
        : undefined
    if (unknown !== undefined) {
      throw new InvalidInputError(
        'workloadIds',
        `정의되지 않은 업무를 실험 범위에 지정했다: '${unknown}'`,
      )
    }
  }
}

function applyExperiment(state: ExperimentState, experiment: Experiment): ExperimentStep {
  switch (experiment.kind) {
    case 'model_routing':
      return applyModelRouting(state, experiment)
    case 'context_reduction':
      return applyContextReduction(state, experiment)
    case 'prompt_caching':
      return applyPromptCaching(state, experiment)
    case 'batch_processing':
      return applyBatchProcessing(state, experiment)
    case 'commitment':
      return applyCommitment(state, experiment)
    case 'gpu_operations':
      return applyGpuOperations(state, experiment)
  }
}

/** 실험 종류별로 업무에 적용하지 않는 조건이다. 모델 구성 실험은 하위 대안을 검사한 뒤 조건을 만든다. */
function skipRuleOf(input: MixInput, target: ApplicabilityTarget): SkipRule {
  switch (target.kind) {
    case 'model_routing':
      return target.routedOptionId === undefined
        ? (_workload, option) => (option.kind === 'seat' ? skip('seatOption') : undefined)
        : routingSkipRule(routedOptionOf(input, target.routedOptionId))
    case 'context_reduction':
      return (_workload, option) => (option.kind === 'seat' ? skip('seatOption') : undefined)
    case 'prompt_caching':
      return (_workload, option) => {
        if (option.kind !== 'api') {
          return skip(option.kind === 'seat' ? 'seatOption' : 'gpuOption')
        }
        return option.pricing.cache === undefined && option.priceSelection === undefined
          ? skip('noCachePricing')
          : undefined
      }
    case 'batch_processing':
      return (workload, option) => {
        if (workload.usageMode === 'interactive') {
          return skip('interactiveWorkload')
        }
        if (workload.responseTarget !== undefined) {
          return skip('responseTarget')
        }
        if (option.kind !== 'api') {
          return skip(option.kind === 'seat' ? 'seatOption' : 'gpuOption')
        }
        return option.pricing.batch === undefined && option.priceSelection === undefined
          ? skip('noBatchPricing')
          : undefined
      }
    case 'commitment':
      return (_workload, option) => {
        if (option.kind === 'api') {
          return skip('apiOption')
        }
        if (isHardwareOption(option)) {
          return skip('hardwareOption')
        }
        return option.kind === 'gpu' && option.acquisition.kind === 'purchase'
          ? skip('purchaseOption')
          : undefined
      }
    case 'gpu_operations':
      return (_workload, option) => {
        if (option.kind === 'gpu') {
          return undefined
        }
        return skip(option.kind === 'api' ? 'apiOption' : 'seatOption')
      }
  }
}

/**
 * 좌석형 대안의 업무는 요청을 나눠도 좌석 비용이 줄지 않으므로 적용하지 않는다. 또한 하위 대안은 현재 대안과
 * 달라야 하고 품질 등급이 더 낮아야 하며, 품질 등급을 제외한 업무 조건을 충족해야 한다.
 */
function routingSkipRule(routed: DeploymentOption): SkipRule {
  return (workload, option) => {
    if (option.kind === 'seat') {
      return skip('seatOption')
    }
    if (option.id === routed.id) {
      return skip('sameOption')
    }
    if (compareQualityTiers(routed.qualityTier, option.qualityTier) >= 0) {
      return skip('notLowerTier')
    }
    const eligibility = evaluateEligibility({ ...workload, requiredTier: LOWEST_TIER }, routed)
    return eligibility.eligible
      ? undefined
      : Object.freeze({
          reason: EXPERIMENT_SKIP_REASONS.routedOptionIneligible,
          violations: Object.freeze(eligibility.violations.map(({ code }) => code)),
        })
  }
}

function applyModelRouting(
  state: ExperimentState,
  experiment: ModelRoutingExperiment,
): ExperimentStep {
  const { topShare } = experiment
  requireBetween(topShare, Decimal.ZERO, Decimal.ONE, 'topShare')
  if (topShare.equals(Decimal.ONE)) {
    throw new InvalidInputError('topShare', '상위 모델 비중은 1보다 작아야 한다.')
  }
  const routed = routedOptionOf(state.input, experiment.routedOptionId)
  const { applied, skipped } = partition(state, experiment.workloadIds, routingSkipRule(routed))
  const routedShare = Decimal.ONE.minus(topShare)
  const usedIds = new Set(state.input.workloads.map(({ id }) => id))
  const pairs = applied.map((workload) => {
    const routedId = uniqueId(`${workload.id}-routed`, usedIds)
    usedIds.add(routedId)
    return { workload, routedId }
  })
  const splits = new Map(pairs.map(({ workload, routedId }) => [workload.id, routedId]))
  const { input } = state
  const next: MixInput = {
    ...input,
    options:
      routed.kind !== 'gpu' || routed.capacity.measured === undefined
        ? input.options
        : input.options.map((option) => {
            if (option.id !== routed.id) return option
            const measured = routed.capacity.measured!
            const aliases = pairs.flatMap(({ workload, routedId }) => {
              const curve = workloadCurveOf(measured, workload.id)
              return curve === undefined ? [] : [[routedId, curve] as const]
            })
            return createGpuOption({
              ...routed,
              capacity: {
                ...routed.capacity,
                measured: {
                  ...measured,
                  workloads: { ...measured.workloads, ...Object.fromEntries(aliases) },
                },
              },
            })
          }),
    workloads: Object.freeze(
      input.workloads.flatMap((workload) => {
        const routedId = splits.get(workload.id)
        return routedId === undefined
          ? [workload]
          : [workload, routedWorkload(workload, routedId, routed.qualityTier)]
      }),
    ),
    demands: Object.freeze(
      input.demands.flatMap((demand) => {
        const routedId = splits.get(demand.workloadId)
        if (routedId === undefined) return [demand]
        const topRequests = demand.monthlyRequests?.times(topShare)
        return [
          {
            ...demand,
            monthly: scaleTokenVolume(demand.monthly, topShare),
            ...(topRequests === undefined ? {} : { monthlyRequests: topRequests }),
          },
          {
            ...demand,
            workloadId: routedId,
            monthly: scaleTokenVolume(demand.monthly, routedShare),
            ...(topRequests === undefined
              ? {}
              : { monthlyRequests: demand.monthlyRequests!.minus(topRequests) }),
          },
        ]
      }),
    ),
    selection: Object.freeze({
      ...input.selection,
      ...Object.fromEntries([...splits.values()].map((routedId) => [routedId, routed.id])),
    }),
  }
  const impacts = pairs.flatMap(({ workload, routedId }) =>
    routingImpacts(workload, routed, routedShare, routedId),
  )
  return step(
    {
      input: next,
      origins: {
        ...state.origins,
        ...Object.fromEntries([...splits].map(([workloadId, routedId]) => [routedId, workloadId])),
      },
    },
    'model_routing',
    applied,
    skipped,
    impacts,
  )
}

/** 나눈 요청을 처리하는 업무다. 하위 대안을 선택할 수 있도록 요구 품질 등급을 하위 대안의 등급 이하로 낮춘다. */
function routedWorkload(workload: Workload, id: string, offered: QualityTier): Workload {
  const requiredTier =
    compareQualityTiers(offered, workload.requiredTier) < 0 ? offered : workload.requiredTier
  return createWorkload({ ...workload, id, requiredTier })
}

function routingImpacts(
  workload: Workload,
  routed: DeploymentOption,
  routedShare: Decimal,
  routedId: string,
): ExperimentImpact[] {
  const eligibility = evaluateEligibility(
    routedWorkload(workload, routedId, routed.qualityTier),
    routed,
  )
  const unconfirmed = eligibility.eligible ? (eligibility.unconfirmed ?? []) : []
  return [
    ...(compareQualityTiers(routed.qualityTier, workload.requiredTier) < 0
      ? [
          {
            code: EXPERIMENT_IMPACT_CODES.qualityTierBelowRequired,
            workloadId: workload.id,
            share: routedShare,
            required: workload.requiredTier,
            offered: routed.qualityTier,
          },
        ]
      : []),
    ...(unconfirmed.some(({ code }) => code === UNCONFIRMED_CONDITION_CODES.responseSpeed)
      ? [{ code: EXPERIMENT_IMPACT_CODES.responseSpeedUnconfirmed, workloadId: workload.id }]
      : []),
  ]
}

function applyContextReduction(
  state: ExperimentState,
  experiment: ContextReductionExperiment,
): ExperimentStep {
  const { reduction } = experiment
  requireBetween(reduction, Decimal.ZERO, Decimal.ONE, 'reduction')
  if (reduction.isZero() || reduction.equals(Decimal.ONE)) {
    throw new InvalidInputError('reduction', '입력 토큰 감소율은 0보다 크고 1보다 작아야 한다.')
  }
  const { applied, skipped } = partition(
    state,
    experiment.workloadIds,
    skipRuleOf(state.input, experiment),
  )
  const appliedIds = new Set(applied.map(({ id }) => id))
  const kept = Decimal.ONE.minus(reduction)
  const input: MixInput = {
    ...state.input,
    workloads: Object.freeze(
      state.input.workloads.map((workload) =>
        appliedIds.has(workload.id)
          ? createWorkload({
              ...workload,
              demandProfile: {
                ...workload.demandProfile,
                inputTokensPerRequest: workload.demandProfile.inputTokensPerRequest.times(kept),
              },
            })
          : workload,
      ),
    ),
    demands: Object.freeze(
      state.input.demands.map((demand) =>
        appliedIds.has(demand.workloadId)
          ? {
              ...demand,
              monthly: tokenVolume(demand.monthly.input.times(kept), demand.monthly.output),
            }
          : demand,
      ),
    ),
  }
  return step({ ...state, input }, 'context_reduction', applied, skipped)
}

function applyPromptCaching(
  state: ExperimentState,
  experiment: PromptCachingExperiment,
): ExperimentStep {
  const { readShare, writeShare } = experiment
  requireBetween(readShare, Decimal.ZERO, Decimal.ONE, 'readShare')
  requireBetween(writeShare, Decimal.ZERO, Decimal.ONE, 'writeShare')
  if (readShare.plus(writeShare).compare(Decimal.ONE) > 0) {
    throw new InvalidInputError(
      'cacheShares',
      `캐시 읽기 비중과 쓰기 비중의 합은 1 이하여야 한다: ${readShare}, ${writeShare}`,
    )
  }
  const { applied, skipped } = partition(
    state,
    experiment.workloadIds,
    skipRuleOf(state.input, experiment),
  )
  return step(
    withBilling(state, applied, (billing) => ({
      ...billing,
      cacheReadShare: readShare,
      cacheWriteShare: writeShare,
    })),
    'prompt_caching',
    applied,
    skipped,
  )
}

function applyBatchProcessing(
  state: ExperimentState,
  experiment: BatchProcessingExperiment,
): ExperimentStep {
  const { share } = experiment
  requireBetween(share, Decimal.ZERO, Decimal.ONE, 'share')
  if (share.isZero()) {
    throw new InvalidInputError('share', '배치 비중은 0보다 커야 한다.')
  }
  const { applied, skipped } = partition(
    state,
    experiment.workloadIds,
    skipRuleOf(state.input, experiment),
  )
  return step(
    withBilling(state, applied, (billing) => ({ ...billing, batchShare: share })),
    'batch_processing',
    applied,
    skipped,
  )
}

/** 적용한 업무의 API 과금 구성을 바꾼다. 다른 실험이 기록한 값은 update가 유지한다. */
function withBilling(
  state: ExperimentState,
  applied: readonly Workload[],
  update: (billing: ApiBillingMix) => ApiBillingMix,
): ExperimentState {
  const billing = state.input.apiBilling ?? {}
  return {
    ...state,
    input: {
      ...state.input,
      apiBilling: Object.freeze({
        ...billing,
        ...Object.fromEntries(
          applied.map(({ id }) => [
            id,
            Object.freeze(
              update((Object.hasOwn(billing, id) ? billing[id] : undefined) ?? NO_DISCOUNT),
            ),
          ]),
        ),
      }),
    },
  }
}

function applyCommitment(state: ExperimentState, experiment: CommitmentExperiment): ExperimentStep {
  const repriced = new Map(experiment.repricedOptions.map((option) => [option.id, option]))
  const options = state.input.options.map((option) => {
    const next = repriced.get(option.id)
    if (
      option.kind === 'gpu' &&
      option.acquisition.kind === 'rental' &&
      !isHardwareOption(option)
    ) {
      if (next?.kind !== 'gpu' || next.acquisition.kind !== 'rental') {
        throw missingRepriced(option.id)
      }
      return createGpuOption({ ...option, acquisition: next.acquisition })
    }
    if (option.kind === 'seat') {
      if (next?.kind !== 'seat') {
        throw missingRepriced(option.id)
      }
      return createSeatOption({ ...option, subscription: next.subscription })
    }
    return option
  })
  const next: MixInput = { ...state.input, options: Object.freeze(options) }
  const { applied, skipped } = partition(state, undefined, skipRuleOf(next, experiment))
  const impacts = selectedOptions(next, applied).map((option) => {
    const commitment = readinessOf(option).commitmentMonths
    return {
      code: EXPERIMENT_IMPACT_CODES.commitmentMonths,
      optionId: option.id,
      months: commitment.status === 'known' ? commitment.value : Decimal.ZERO,
    }
  })
  return step({ ...state, input: next }, 'commitment', applied, skipped, impacts)
}

function missingRepriced(optionId: string): InvalidInputError {
  return new InvalidInputError(
    'repricedOptions',
    `새 단가 조건으로 만든 대안에 같은 종류의 대안이 없다: '${optionId}'`,
  )
}

function applyGpuOperations(
  state: ExperimentState,
  experiment: GpuOperationsExperiment,
): ExperimentStep {
  const { utilization, headroomFactor } = experiment
  if (utilization === undefined && headroomFactor === undefined) {
    throw new InvalidInputError('gpuOperations', '가동률이나 여유율 중 하나 이상을 지정해야 한다.')
  }
  if (utilization !== undefined) {
    requireUtilization(utilization.target)
    requireUtilization(utilization.base)
  }
  if (headroomFactor !== undefined) {
    requireAtLeast(headroomFactor, Decimal.ONE, 'headroomFactor')
  }
  const options = state.input.options.map((option) =>
    option.kind === 'gpu'
      ? createGpuOption({ ...option, capacity: operatedCapacity(option.capacity, experiment) })
      : option,
  )
  const next: MixInput = { ...state.input, options: Object.freeze(options) }
  const { applied, skipped } = partition(state, undefined, skipRuleOf(next, experiment))
  // 영향은 GPU 대안을 선택한 업무가 있을 때만 기록한다. 적용한 업무가 없으면 바뀌는 대기 시간도 없다.
  const impacts: ExperimentImpact[] = [
    ...(applied.length > 0 &&
    utilization !== undefined &&
    utilization.target.compare(utilization.base) > 0
      ? [
          {
            code: EXPERIMENT_IMPACT_CODES.utilizationIncreased,
            from: utilization.base,
            to: utilization.target,
          },
        ]
      : []),
    ...(headroomFactor === undefined
      ? []
      : selectedOptions(state.input, applied).flatMap((option) =>
          option.kind === 'gpu' && headroomFactor.compare(option.capacity.headroomFactor) < 0
            ? [
                {
                  code: EXPERIMENT_IMPACT_CODES.headroomReduced,
                  optionId: option.id,
                  from: option.capacity.headroomFactor,
                  to: headroomFactor,
                },
              ]
            : [],
        )),
  ]
  return step({ ...state, input: next }, 'gpu_operations', applied, skipped, impacts)
}

function requireUtilization(value: Decimal): void {
  requireBetween(value, Decimal.ZERO, Decimal.ONE, 'utilization')
  if (value.isZero()) {
    throw new InvalidInputError('utilization', '가동률은 0보다 커야 한다.')
  }
}

/**
 * GPU 운영 조건을 적용한 용량이다. 여유율을 바꾸면 기준정보의 원본 위치 대신 실험의 출처를 기록하고, 가동률을 바꾸면
 * 처리량을 환산한다. 업무별 측정 곡선은 월 처리량으로 바꿀 때 곱하는 가동률만 바꾼다.
 */
function operatedCapacity(capacity: GpuCapacity, experiment: GpuOperationsExperiment): GpuCapacity {
  const { utilization, headroomFactor } = experiment
  const { throughput, measured, headroomFactorSourceRef, ...fixed } = capacity
  const sourceRef =
    headroomFactor === undefined ? headroomFactorSourceRef : experiment.headroomFactorSourceRef
  return {
    ...fixed,
    headroomFactor: headroomFactor ?? capacity.headroomFactor,
    ...(sourceRef === undefined ? {} : { headroomFactorSourceRef: sourceRef }),
    ...(throughput === undefined
      ? {}
      : {
          throughput:
            utilization === undefined ? throughput : scaledThroughput(throughput, utilization),
        }),
    ...(measured === undefined
      ? {}
      : {
          measured:
            utilization === undefined ? measured : operatedMeasurement(measured, utilization),
        }),
  }
}

/**
 * 업무별 측정 곡선은 측정값 그대로 두고, 곡선의 초당 토큰을 월 처리량으로 바꿀 때 곱하는 가동률을 목표 가동률로
 * 바꾼다. 가동률의 원본 위치는 실험의 출처다. 목표 가동률이 기준 가동률과 같으면, 바꾸지 않는다.
 */
function operatedMeasurement(
  measured: MeasuredCapacity,
  utilization: NonNullable<GpuOperationsExperiment['utilization']>,
): MeasuredCapacity {
  if (utilization.target.equals(measured.utilization)) {
    return measured
  }
  return {
    workloads: measured.workloads,
    utilization: utilization.target,
    ...(utilization.targetSourceRef === undefined
      ? {}
      : { utilizationSourceRef: utilization.targetSourceRef }),
  }
}

/**
 * 처리량을 목표 가동률 ÷ 기준 가동률의 비율로 바꾼다. 가정으로 바꾼 처리량이므로 측정값이어도 추정값으로 표시한다.
 * 환산한 처리량은 원본 값이 아니므로 원본 위치를 삭제하고, 환산 전 처리량과 곡선, 두 가동률을 원본 위치와 함께
 * 기록한다. 목표 가동률이 기준 가동률과 같으면 처리량을 바꾸지 않는다.
 */
function scaledThroughput(
  throughput: GpuThroughput,
  utilization: NonNullable<GpuOperationsExperiment['utilization']>,
): GpuThroughput {
  if (utilization.target.equals(utilization.base)) {
    return throughput
  }
  const scale = (value: Decimal) => value.times(utilization.target).dividedBy(utilization.base)
  const { sourceRef, curve, ...rest } = throughput
  return {
    ...rest,
    tokensPerGpuPerMonth: scale(throughput.tokensPerGpuPerMonth),
    source: 'estimated',
    scaling: {
      baseTokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
      ...(sourceRef === undefined ? {} : { baseSourceRef: sourceRef }),
      ...(curve === undefined ? {} : { baseCurve: curve }),
      baseUtilization: utilization.base,
      ...(utilization.baseSourceRef === undefined
        ? {}
        : { baseUtilizationSourceRef: utilization.baseSourceRef }),
      targetUtilization: utilization.target,
      ...(utilization.targetSourceRef === undefined
        ? {}
        : { targetSourceRef: utilization.targetSourceRef }),
    },
    ...(curve === undefined
      ? {}
      : {
          curve: createThroughputCurve(
            curve.points.map(({ interactivity, throughput: value }) => ({
              interactivity,
              throughput: scale(value),
            })),
          ),
        }),
  }
}

/**
 * 실험 범위의 업무를 적용할 업무와 적용하지 않을 업무로 나눈다. 범위(workloadIds)가 없으면 모든 업무가 범위다.
 * 모델 구성 실험으로 나눈 업무는 원래 업무가 범위에 있으면 범위에 포함한다.
 */
function partition(
  state: ExperimentState,
  workloadIds: readonly string[] | undefined,
  skipOf: SkipRule,
): { readonly applied: Workload[]; readonly skipped: SkippedWorkload[] } {
  const { input, origins } = state
  const originOf = (id: string) => (Object.hasOwn(origins, id) ? origins[id] : undefined) ?? id
  const inScope = input.workloads.filter(
    ({ id }) => workloadIds === undefined || workloadIds.includes(originOf(id)),
  )
  const evaluated = inScope.map((workload) => ({
    workload,
    skip: skipOf(workload, selectedOptionOf(input, workload.id)),
  }))
  return {
    applied: evaluated.flatMap(({ workload, skip }) => (skip === undefined ? [workload] : [])),
    skipped: evaluated.flatMap(({ workload, skip }) =>
      skip === undefined ? [] : [Object.freeze({ workloadId: workload.id, ...skip })],
    ),
  }
}

function step(
  state: ExperimentState,
  kind: ExperimentKind,
  applied: readonly Workload[],
  skipped: readonly SkippedWorkload[],
  impacts: readonly ExperimentImpact[] = [],
): ExperimentStep {
  const scope: ExperimentScope = {
    kind,
    applied: Object.freeze(applied.map(({ id }) => id)),
    skipped: Object.freeze([...skipped]),
    impacts: Object.freeze(impacts.map((impact) => Object.freeze(impact))),
  }
  return { state, scope: Object.freeze(scope) }
}

function skip(reason: keyof typeof EXPERIMENT_SKIP_REASONS): SkipDetail {
  return Object.freeze({ reason: EXPERIMENT_SKIP_REASONS[reason] })
}

/** 업무가 선택한 대안이다. 계산 입력의 선택은 buildDeploymentMix와 같은 규칙으로 정의되어 있어야 한다. */
function selectedOptionOf(input: MixInput, workloadId: string): DeploymentOption {
  const optionId = Object.hasOwn(input.selection, workloadId)
    ? input.selection[workloadId]
    : undefined
  const option = input.options.find(({ id }) => id === optionId)
  if (option === undefined) {
    throw new InvalidInputError('selection', `업무가 선택한 대안이 없다: '${workloadId}'`)
  }
  return option
}

/** 적용한 업무가 선택한 대안이다. 대안 입력 순서를 따르며, 같은 대안은 한 번만 포함한다. */
function selectedOptions(input: MixInput, applied: readonly Workload[]): DeploymentOption[] {
  const optionIds = new Set(applied.map(({ id }) => selectedOptionOf(input, id).id))
  return input.options.filter(({ id }) => optionIds.has(id))
}

function routedOptionOf(input: MixInput, optionId: string): DeploymentOption {
  const option = input.options.find(({ id }) => id === optionId)
  if (option === undefined) {
    throw new InvalidInputError('routedOptionId', `정의되지 않은 대안이다: '${optionId}'`)
  }
  if (option.kind === 'seat') {
    throw new InvalidInputError(
      'routedOptionId',
      `좌석형 대안은 요청 단위로 나눠 처리할 수 없다: '${optionId}'`,
    )
  }
  return option
}

/** 사용하지 않은 ID를 만든다. 예를 들어 'coding-routed'가 있으면 'coding-routed-2'다. */
function uniqueId(base: string, usedIds: ReadonlySet<string>): string {
  if (!usedIds.has(base)) {
    return base
  }
  let suffix = 2
  while (usedIds.has(`${base}-${suffix}`)) {
    suffix += 1
  }
  return `${base}-${suffix}`
}
