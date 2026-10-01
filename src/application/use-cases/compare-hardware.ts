import type {
  ApiBaselineDto,
  HardwareComparisonSettings,
  HardwareComparisonViewDto,
  HardwareWorkloadOptionDto,
} from '@/application/dtos/hardware-comparison-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import {
  normalizedSettings,
  priceRegionOf,
  reject,
  settingIssues,
} from '@/application/hardware/comparison-input'
import { hardwarePlans } from '@/application/hardware/hardware-plans'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import { toHardwareRowDto } from '@/application/mappers/hardware-comparison-dto'
import type { MoneyDisplay } from '@/application/mappers/money-display'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { SelfHostCandidateRepository } from '@/application/ports/self-host-candidate-repository'
import {
  coverageOf,
  findCurves,
  type BenchmarkSnapshot,
  type SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import {
  cheapestByCost,
  operatingCostPerMonthOf,
  operatingCostsOf,
  peerApiOptions,
} from '@/application/scenario/crossover-basis'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import type { Workload } from '@/domain/entities/workload'
import { commonOperatingPoint, type MeasuredRange } from '@/domain/platform/benchmarks/curve-choice'
import { matchScenarioLength } from '@/domain/platform/benchmarks/length-match'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { apiMonthlyCostDetailOf } from '@/domain/services/crossover'
import { compareHardware, type HardwareResult } from '@/domain/services/hardware-comparison'
import { Decimal } from '@/domain/value-objects/decimal'
import { meetsQualityTier } from '@/domain/value-objects/quality-tier'
import { tokenVolume, totalTokens, type TokenVolume } from '@/domain/value-objects/token-volume'

export interface CompareHardwareDependencies extends ScenarioDependencies {
  readonly benchmarks: BenchmarkRepository
  readonly candidates: SelfHostCandidateRepository
  readonly prices: GpuPriceCatalogRepository
}

/**
 * 응답 속도 목표가 없고, 모든 측정 하드웨어의 공통 측정 범위도 없을 때의 운영점(사용자당 초당 토큰)이다. 검토 문서의
 * 예시 운영점이다.
 */
export const DEFAULT_OPERATING_POINT = '30'

interface BenchmarkInputs {
  readonly snapshot: BenchmarkSnapshot
  readonly candidates: readonly SelfHostCandidate[]
  readonly catalog: GpuPriceCatalog
}

/**
 * GPU 하드웨어 비교 화면의 데이터를 만든다. 대상 업무의 길이에 가장 가까운 측정 시나리오와 정밀도로 하드웨어별 곡선을
 * 선택하고, 운영점의 처리량으로 필요 GPU 수와 월 비용을 계산하며, 응답 속도 구간별 최저 비용 하드웨어와 같은 등급의 API
 * 비교 기준을 반환한다. 화면은 운영점을 이동할 때 CompareHardware를 다시 실행한다.
 */
export class CompareHardware {
  constructor(private readonly dependencies: CompareHardwareDependencies) {}

  execute(
    input: ScenarioInput,
    settings: HardwareComparisonSettings = {},
  ): Promise<Result<HardwareComparisonViewDto>> {
    return runUseCase(async () => {
      const { benchmarks, candidates, prices } = this.dependencies
      const [snapshot, candidateList, catalog] = await Promise.all([
        benchmarks.getSnapshot(),
        candidates.listCandidates(),
        prices.getCatalog(),
      ])
      const prepared = await prepareScenario(input, this.dependencies, {
        validate: () => settingIssues(settings),
        extraInput: () => ({
          snapshotId: snapshot.snapshotId,
          contentHash: snapshot.contentHash,
          priceCatalogId: catalog.catalogId,
          settings: normalizedSettings(settings),
        }),
      })
      return comparisonView(prepared, { snapshot, candidates: candidateList, catalog }, settings)
    })
  }
}

/** 마지막 기간에 사용량이 있는 업무다. 업무 순서를 따른다. */
interface WorkloadUsage {
  readonly workload: Workload
  readonly volume: TokenVolume
  readonly total: Decimal
}

function workloadUsages(model: ScenarioModel): WorkloadUsage[] {
  const last = model.periods.at(-1)
  return model.workloads.flatMap((workload) => {
    const demand = model.demands.find(
      ({ workloadId, periodId }) => workloadId === workload.id && periodId === last?.periodId,
    )
    const total = demand === undefined ? Decimal.ZERO : totalTokens(demand.result.monthly)
    return demand !== undefined && total.isPositive()
      ? [{ workload, volume: demand.result.monthly, total }]
      : []
  })
}

function comparisonView(
  prepared: PreparedScenario,
  { snapshot, candidates, catalog }: BenchmarkInputs,
  settings: HardwareComparisonSettings,
): HardwareComparisonViewDto {
  const { release, model, record, display } = prepared
  const usages = workloadUsages(model)
  const usage =
    settings.workloadId === undefined
      ? usages[0]
      : usages.find(({ workload }) => workload.id === settings.workloadId)
  if (usage === undefined) {
    return reject('workloadId', 'NO_USAGE', '마지막 기간에 사용량이 있는 업무가 아니다')
  }
  const { workload } = usage
  const models = candidates.filter(({ benchmarkModelKey }) =>
    snapshot.models.some(({ key }) => key === benchmarkModelKey),
  )
  const candidate =
    settings.modelKey === undefined
      ? (models.find(({ qualityTier }) => meetsQualityTier(qualityTier, workload.requiredTier)) ??
        models[0])
      : models.find(({ benchmarkModelKey }) => benchmarkModelKey === settings.modelKey)
  if (candidate === undefined) {
    return reject('modelKey', 'UNKNOWN_MODEL', '스냅숏에 측정이 있는 후보 모델이 아니다')
  }
  const modelKey = candidate.benchmarkModelKey
  const scenarios = snapshot.scenarios.filter(
    (scenario) =>
      scenario.benchmarkType === 'fixed' &&
      coverageOf(snapshot, modelKey).scenarioIds.includes(scenario.id),
  )
  const pool =
    settings.scenarioId === undefined
      ? scenarios
      : scenarios.filter(({ id }) => id === settings.scenarioId)
  const match = matchScenarioLength(
    {
      inputTokens: workload.demandProfile.inputTokensPerRequest,
      outputTokens: workload.demandProfile.outputTokensPerRequest,
    },
    pool,
  )
  if (match === undefined) {
    return reject(
      settings.scenarioId === undefined ? 'modelKey' : 'scenarioId',
      'NO_FIXED_SCENARIO',
      '모델의 고정 길이 측정 시나리오가 아니다',
    )
  }
  const scenarioCurves = findCurves(snapshot, { model: modelKey, scenarioId: match.scenario.id })
  const precisions = [...new Set(scenarioCurves.map(({ key }) => key.precision))].sort()
  const precision = settings.precision ?? mostMeasuredPrecision(scenarioCurves, precisions)
  if (!precisions.includes(precision)) {
    return reject('precision', 'UNKNOWN_PRECISION', '모델과 시나리오의 측정 정밀도가 아니다')
  }
  const monthlyTokens =
    settings.monthlyTokens === undefined ? usage.total : Decimal.parse(settings.monthlyTokens)
  const operatingCostValue = operatingCostPerMonthOf(
    operatingCostsOf(
      release.defaults.crossover.operatingCosts,
      settings.operatingCostPerMonth === undefined
        ? undefined
        : Decimal.parse(settings.operatingCostPerMonth),
    ),
    release.currency,
  )
  if (operatingCostValue.status !== 'calculated') {
    return reject('operatingCostPerMonth', 'NOT_ESTIMATED', '운영 고정비를 산정하지 못했다')
  }
  const operatingCost = operatingCostValue.value
  const curves = scenarioCurves.filter(({ key }) => key.precision === precision)
  const { operatingPoint, operatingPointSource } = operatingPointOf(settings, workload, curves)
  const priceRegion = priceRegionOf(settings) ?? 'default'
  const plans = hardwarePlans({
    snapshot,
    curves,
    catalog,
    match,
    operatingPoint,
    settings,
    estimate: model.throughput,
  })
  const utilization =
    settings.utilization === undefined
      ? release.gpuSizing.utilization.value
      : Decimal.parse(settings.utilization)
  const headroomFactor =
    settings.headroomFactor === undefined
      ? release.gpuSizing.headroomFactor.value
      : Decimal.parse(settings.headroomFactor)
  const result = compareHardware({
    hardware: plans.map(({ candidate: item }) => item),
    operatingPoint,
    monthlyTokens,
    headroomFactor,
    utilization,
    operatingCostPerMonth: operatingCost.amount,
    currency: release.currency,
  })
  const apiBaseline = apiBaselineOf(
    model,
    workload,
    candidate,
    volumeAt(usage, monthlyTokens),
    display,
  )
  return deepFreeze({
    record,
    source: {
      name: snapshot.source.name,
      snapshotId: snapshot.snapshotId,
      contentHash: snapshot.contentHash,
      apiVersion: snapshot.source.apiVersion,
      retrievedAt: snapshot.source.retrievedAt,
    },
    priceCatalog: { catalogId: catalog.catalogId, sourceNote: catalog.sourceNote },
    priceRegion,
    currency: release.currency,
    models: models.map(modelOption),
    model: modelOption(candidate),
    workloads: usages.map(workloadOption),
    workloadId: workload.id,
    scenarios: scenarios.map(({ id }) => id),
    scenario: {
      id: match.scenario.id,
      isl: match.measured.isl,
      osl: match.measured.osl,
      approximated: match.approximated,
      distance: match.distance,
      workload: match.workload,
      selection: settings.scenarioId === undefined ? 'length_match' : 'input',
    },
    precisions,
    precision,
    operatingPoint: operatingPoint.toString(),
    operatingPointSource,
    monthlyTokens: monthlyTokens.toString(),
    utilization: utilization.toString(),
    headroomFactor: headroomFactor.toString(),
    operatingCostPerMonth: display.money(operatingCost),
    hardware: plans.map((plan, index) =>
      toHardwareRowDto(
        plan,
        result.hardware[index] as HardwareResult,
        display,
        release.currency,
        priceRegion,
      ),
    ),
    envelope: result.envelope.map(({ hardwareId, from, to }) => ({
      hardwareId,
      from: from.toString(),
      to: to.toString(),
    })),
    crossings: result.crossings.map(({ interactivity, from, to }) => ({
      interactivity: interactivity.toString(),
      from,
      to,
    })),
    ...(apiBaseline === undefined ? {} : { apiBaseline }),
  } satisfies HardwareComparisonViewDto)
}

/**
 * 운영점이다. 사용자가 정한 값, 업무의 응답 속도 목표, 모든 측정 하드웨어의 측정 범위에 포함되는 가장 낮은 정수 응답
 * 속도, 기본 운영점의 순서로 정한다. 하드웨어의 측정 범위는 구성별 곡선 범위의 최저값과 최고값이다.
 */
function operatingPointOf(
  settings: HardwareComparisonSettings,
  workload: Workload,
  curves: readonly SnapshotCurve[],
): {
  readonly operatingPoint: Decimal
  readonly operatingPointSource: HardwareComparisonViewDto['operatingPointSource']
} {
  if (settings.operatingPoint !== undefined) {
    return { operatingPoint: Decimal.parse(settings.operatingPoint), operatingPointSource: 'input' }
  }
  if (workload.responseTarget !== undefined) {
    return {
      operatingPoint: workload.responseTarget.interactivity,
      operatingPointSource: 'workload_target',
    }
  }
  const ranges = new Map<string, MeasuredRange>()
  for (const { key, points } of curves) {
    const min = points[0]?.interactivity
    const max = points.at(-1)?.interactivity
    if (min === undefined || max === undefined) {
      continue
    }
    const known = ranges.get(key.hardwareId)
    ranges.set(key.hardwareId, {
      min: known === undefined || min.compare(known.min) < 0 ? min : known.min,
      max: known === undefined || max.compare(known.max) > 0 ? max : known.max,
    })
  }
  const common = commonOperatingPoint([...ranges.values()])
  return common === undefined
    ? { operatingPoint: Decimal.parse(DEFAULT_OPERATING_POINT), operatingPointSource: 'default' }
    : { operatingPoint: common, operatingPointSource: 'common_range' }
}

/** 측정 하드웨어가 가장 많은 정밀도다. 수가 같으면, 사전 순서가 앞선 정밀도다. */
function mostMeasuredPrecision(
  curves: readonly SnapshotCurve[],
  precisions: readonly string[],
): string {
  let best: { precision: string; count: number } | undefined
  for (const precision of precisions) {
    const count = new Set(
      curves.filter(({ key }) => key.precision === precision).map(({ key }) => key.hardwareId),
    ).size
    if (best === undefined || count > best.count) {
      best = { precision, count }
    }
  }
  return best?.precision ?? ''
}

function modelOption(candidate: SelfHostCandidate) {
  return {
    key: candidate.benchmarkModelKey,
    name: candidate.benchmarkModelName,
    qualityTier: candidate.qualityTier,
  }
}

function workloadOption({ workload, total }: WorkloadUsage): HardwareWorkloadOptionDto {
  return {
    id: workload.id,
    name: workload.name,
    monthlyTokens: total.toString(),
    ...(workload.responseTarget === undefined
      ? {}
      : { responseTarget: workload.responseTarget.interactivity.toString() }),
  }
}

/**
 * 월 사용량의 입력·출력 토큰이다. 사용량을 바꾸지 않았으면, 업무의 수요를 그대로 사용하고, 바꿨으면, 업무의 입력·출력
 * 비율로 나눈다.
 */
function volumeAt(usage: WorkloadUsage, monthlyTokens: Decimal): TokenVolume {
  if (monthlyTokens.compare(usage.total) === 0) {
    return usage.volume
  }
  const input = monthlyTokens.times(usage.volume.input).dividedBy(usage.total)
  return tokenVolume(input, monthlyTokens.minus(input))
}

/** 후보 모델과 같은 등급이고, 대상 업무의 조건을 충족하는 API 대안 중 월 비용이 가장 낮은 대안이다. */
function apiBaselineOf(
  model: ScenarioModel,
  workload: Workload,
  candidate: SelfHostCandidate,
  volume: TokenVolume,
  display: MoneyDisplay,
): ApiBaselineDto | undefined {
  const { inputTokensPerRequest, outputTokensPerRequest } = workload.demandProfile
  const usage = {
    key: workload.id,
    volume,
    inputTokensPerRequest,
    requests: totalTokens(volume).dividedBy(inputTokensPerRequest.plus(outputTokensPerRequest)),
  }
  const details = peerApiOptions(model.options, candidate.qualityTier)
    .filter((api) => evaluateEligibility(workload, api).eligible)
    .map((api) => ({ api, detail: apiMonthlyCostDetailOf(api, [usage]) }))
  const best = cheapestByCost(details, ({ detail }) => detail.cost)
  if (best === undefined) {
    return undefined
  }
  return {
    optionId: best.api.id,
    name: best.api.name,
    qualityTier: best.api.qualityTier,
    cost: display.cost(best.detail.cost),
    evidence: best.detail.evidence.map(toEvidenceDto),
  }
}
