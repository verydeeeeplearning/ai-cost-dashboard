import type {
  ApiBaselineDto,
  AppliedGpuPriceDto,
  CurveConfigDto,
  GpuPriceEntryDto,
  HardwareComparisonSettings,
  HardwareComparisonViewDto,
  HardwareCurveDto,
  HardwareOperatingDto,
  HardwareRowDto,
  HardwareSettings,
  HardwareWorkloadOptionDto,
} from '@/application/dtos/hardware-comparison-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { FieldIssue, Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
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
import { operatingCostPerMonthOf, operatingCostsOf } from '@/application/scenario/crossover-basis'
import {
  normalizeDecimal,
  prepareScenario,
  rejectIssues,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import { decimalIssues, issue } from '@/application/scenario/scenario-validation'
import type { ApiDeploymentOption } from '@/domain/entities/deployment-option'
import type { Workload } from '@/domain/entities/workload'
import {
  chooseCurveAt,
  commonOperatingPoint,
  type MeasuredRange,
} from '@/domain/platform/benchmarks/curve-choice'
import {
  matchScenarioLength,
  type ScenarioLengthMatch,
} from '@/domain/platform/benchmarks/length-match'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { apiMonthlyCostDetailOf } from '@/domain/services/crossover'
import {
  selectHardwarePrice,
  type GpuPriceEntry,
  type HardwarePriceSelection,
} from '@/domain/services/gpu-price-selection'
import {
  compareHardware,
  type HardwareCandidate,
  type HardwareResult,
  type OperatingValue,
} from '@/domain/services/hardware-comparison'
import { rankByCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { GpuHardware } from '@/domain/value-objects/gpu-hardware'
import { Money } from '@/domain/value-objects/money'
import { meetsQualityTier } from '@/domain/value-objects/quality-tier'
import {
  createThroughputCurve,
  type ThroughputCurve,
} from '@/domain/value-objects/throughput-curve'
import { tokenVolume, totalTokens, type TokenVolume } from '@/domain/value-objects/token-volume'

export interface CompareHardwareDependencies extends ScenarioDependencies {
  readonly benchmarks: BenchmarkRepository
  readonly candidates: SelfHostCandidateRepository
  readonly prices: GpuPriceCatalogRepository
}

/**
 * 응답 속도 목표가 없고 모든 측정 하드웨어의 공통 측정 범위도 없을 때의 운영점(사용자당 초당 토큰)이다. 검토 문서의
 * 예시 운영점이다.
 */
export const DEFAULT_OPERATING_POINT = '30'

const PATH = 'hardwareComparison'

/**
 * 워크북 A100 대안의 하드웨어다. 공개 벤치마크에 A100 측정이 없으므로, 기준정보·시나리오의 추정 월 처리량으로 비교하고
 * 그래프에는 곡선을 표시하지 않는다.
 */
const ESTIMATE_HARDWARE: GpuHardware = Object.freeze({
  id: 'a100',
  vendor: 'nvidia',
  name: 'A100',
  memoryGb: Decimal.fromInteger(80),
  rentalUnits: Object.freeze([Decimal.ONE, Decimal.fromInteger(8)]),
})

interface BenchmarkInputs {
  readonly snapshot: BenchmarkSnapshot
  readonly candidates: readonly SelfHostCandidate[]
  readonly catalog: GpuPriceCatalog
}

/**
 * GPU 하드웨어 비교 화면의 데이터를 만든다. 대상 업무의 길이에 가장 가까운 측정 시나리오와 정밀도로 하드웨어별 곡선을
 * 고르고, 운영점의 처리량으로 필요 GPU 수와 월 비용을 계산하며, 응답 속도 구간별 최저 비용 하드웨어와 같은 등급의 API
 * 비교 기준을 반환한다. 화면은 운영점을 옮길 때 이 유스케이스를 다시 실행한다.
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

function settingIssues(settings: HardwareComparisonSettings): FieldIssue[] {
  const decimal = (
    text: string | undefined,
    path: string,
    range: Parameters<typeof decimalIssues>[2],
  ) => (text === undefined ? [] : decimalIssues(text, `${PATH}.${path}`, range))
  return [
    ...decimal(settings.operatingPoint, 'operatingPoint', { positive: true }),
    ...decimal(settings.monthlyTokens, 'monthlyTokens', { positive: true }),
    ...decimal(settings.utilization, 'utilization', { positive: true, max: Decimal.ONE }),
    ...decimal(settings.headroomFactor, 'headroomFactor', { min: Decimal.ONE }),
    ...decimal(settings.operatingCostPerMonth, 'operatingCostPerMonth', { min: Decimal.ZERO }),
    ...Object.entries(settings.hardware ?? {}).flatMap(([hardwareId, item]) => [
      ...decimal(item.orgQuote, `hardware.${hardwareId}.orgQuote`, { positive: true }),
      ...decimal(item.gpusPerUnit, `hardware.${hardwareId}.gpusPerUnit`, { positive: true }),
    ]),
  ]
}

/** 입력 해시에 넣을 조작 값이다. 숫자는 정규 형태로 바꾼다. */
function normalizedSettings(settings: HardwareComparisonSettings) {
  const decimal = (text: string | undefined) =>
    text === undefined ? undefined : normalizeDecimal(text)
  return {
    ...settings,
    operatingPoint: decimal(settings.operatingPoint),
    monthlyTokens: decimal(settings.monthlyTokens),
    utilization: decimal(settings.utilization),
    headroomFactor: decimal(settings.headroomFactor),
    operatingCostPerMonth: decimal(settings.operatingCostPerMonth),
    hardware: Object.fromEntries(
      Object.entries(settings.hardware ?? {}).map(([hardwareId, item]) => [
        hardwareId,
        { ...item, orgQuote: decimal(item.orgQuote), gpusPerUnit: decimal(item.gpusPerUnit) },
      ]),
    ),
  }
}

function reject(path: string, code: string, message: string): never {
  rejectIssues([issue(`${PATH}.${path}`, code, message)])
  throw new Error('unreachable')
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
      rowOf(plan, result.hardware[index] as HardwareResult, display, release.currency),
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

/** 측정 하드웨어가 가장 많은 정밀도다. 수가 같으면 사전 순서가 앞선 정밀도다. */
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

interface CurveOption {
  readonly id: string
  readonly date: string
  readonly curve: ThroughputCurve
  readonly source: SnapshotCurve
}

/** 하드웨어 1종의 비교 입력과 화면 표시에 필요한 선택 결과다. */
interface HardwarePlan {
  readonly hardware: GpuHardware
  readonly candidate: HardwareCandidate
  readonly options: readonly CurveOption[]
  readonly chosen?: CurveOption
  readonly curveSelection?: 'best_at_operating_point' | 'input'
  readonly entries: readonly GpuPriceEntry[]
  readonly selection?: HardwarePriceSelection
  readonly estimateSource?: string
}

interface PlanInputs {
  readonly snapshot: BenchmarkSnapshot
  readonly curves: readonly SnapshotCurve[]
  readonly catalog: GpuPriceCatalog
  readonly match: ScenarioLengthMatch
  readonly operatingPoint: Decimal
  readonly settings: HardwareComparisonSettings
  readonly estimate: ScenarioModel['throughput']
}

function hardwarePlans(inputs: PlanInputs): HardwarePlan[] {
  const { snapshot, curves, catalog, match, operatingPoint, settings, estimate } = inputs
  const measured = snapshot.hardware.filter(({ id }) =>
    curves.some(({ key }) => key.hardwareId === id),
  )
  const known = new Set([...measured.map(({ id }) => id), ESTIMATE_HARDWARE.id])
  for (const hardwareId of Object.keys(settings.hardware ?? {})) {
    if (!known.has(hardwareId)) {
      reject(`hardware.${hardwareId}`, 'UNKNOWN_HARDWARE', '비교 대상 하드웨어가 아니다')
    }
  }
  const settingOf = (hardwareId: string): HardwareSettings =>
    (Object.hasOwn(settings.hardware ?? {}, hardwareId)
      ? settings.hardware?.[hardwareId]
      : undefined) ?? {}
  const pricingOf = (hardware: GpuHardware) => {
    const setting = settingOf(hardware.id)
    const entries = catalog.entries.filter(({ hardwareId }) => hardwareId === hardware.id)
    const selection = priceSelectionOf(hardware.id, setting, entries)
    const gpusPerUnit = rentalUnitOf(hardware, setting, selection, entries)
    return { setting, entries, selection, gpusPerUnit }
  }
  const measuredPlans = measured.map((hardware): HardwarePlan => {
    const { setting, entries, selection, gpusPerUnit } = pricingOf(hardware)
    const options = curves
      .filter(({ key }) => key.hardwareId === hardware.id)
      .map((source) => ({
        id: source.id,
        date: source.key.date,
        curve: createThroughputCurve(
          source.points.map(({ interactivity, throughput }) => ({ interactivity, throughput })),
        ),
        source,
      }))
    const chosen =
      setting.curveId === undefined
        ? chooseCurveAt(options, operatingPoint)
        : options.find(({ id }) => id === setting.curveId)
    if (chosen === undefined) {
      return reject(
        `hardware.${hardware.id}.curveId`,
        'UNKNOWN_CURVE',
        '하드웨어의 같은 조건 곡선이 아니다',
      )
    }
    return {
      hardware,
      candidate: {
        hardwareId: hardware.id,
        gpusPerUnit,
        ...(selection === undefined ? {} : { price: selection.price }),
        measurement: { kind: 'curve', curve: chosen.curve, approximated: match.approximated },
      },
      options,
      chosen,
      curveSelection: setting.curveId === undefined ? 'best_at_operating_point' : 'input',
      entries,
      ...(selection === undefined ? {} : { selection }),
    }
  })
  const { entries, selection, gpusPerUnit } = pricingOf(ESTIMATE_HARDWARE)
  const estimatePlan: HardwarePlan = {
    hardware: ESTIMATE_HARDWARE,
    candidate: {
      hardwareId: ESTIMATE_HARDWARE.id,
      gpusPerUnit,
      ...(selection === undefined ? {} : { price: selection.price }),
      measurement: { kind: 'estimate', tokensPerGpuPerMonth: estimate.tokensPerGpuPerMonth },
    },
    options: [],
    entries,
    ...(selection === undefined ? {} : { selection }),
    estimateSource: estimate.source,
  }
  return [...measuredPlans, estimatePlan]
}

function priceSelectionOf(
  hardwareId: string,
  setting: HardwareSettings,
  entries: readonly GpuPriceEntry[],
): HardwarePriceSelection | undefined {
  if (setting.entryId !== undefined && !entries.some(({ id }) => id === setting.entryId)) {
    reject(
      `hardware.${hardwareId}.entryId`,
      'UNKNOWN_PRICE_ENTRY',
      '하드웨어의 가격 목록 항목이 아니다',
    )
  }
  return selectHardwarePrice(entries, {
    hardwareId,
    ...(setting.orgQuote === undefined
      ? {}
      : { orgQuote: { hourlyPerGpu: Decimal.parse(setting.orgQuote) } }),
    ...(setting.entryId === undefined ? {} : { entryId: setting.entryId }),
    allowReference: setting.useReference === true,
  })
}

/**
 * 임대 단위다. 사용자가 고른 단위는 하드웨어의 임대 단위 중 하나여야 한다. 가격 목록 항목의 가격이면 항목의 GPU 수
 * 이상인 가장 작은 임대 단위이고, 조직 견적이면 가장 작은 임대 단위다.
 */
function rentalUnitOf(
  hardware: GpuHardware,
  setting: HardwareSettings,
  selection: HardwarePriceSelection | undefined,
  entries: readonly GpuPriceEntry[],
): Decimal {
  const units = hardware.rentalUnits.toSorted((left, right) => left.compare(right))
  if (setting.gpusPerUnit !== undefined) {
    const unit = Decimal.parse(setting.gpusPerUnit)
    if (!units.some((item) => item.compare(unit) === 0)) {
      reject(
        `hardware.${hardware.id}.gpusPerUnit`,
        'UNSUPPORTED_RENTAL_UNIT',
        '하드웨어의 임대 단위가 아니다',
      )
    }
    return unit
  }
  const entry = entries.find(({ id }) => id === selection?.entryId)
  const smallest = units[0] ?? Decimal.ONE
  if (entry === undefined) {
    return smallest
  }
  return units.find((unit) => unit.compare(entry.gpusPerUnit) >= 0) ?? entry.gpusPerUnit
}

function rowOf(
  plan: HardwarePlan,
  result: HardwareResult,
  display: MoneyDisplay,
  currency: string,
): HardwareRowDto {
  const { hardware, candidate, chosen, selection, entries } = plan
  const entry = entries.find(({ id }) => id === selection?.entryId)
  return {
    hardwareId: hardware.id,
    name: hardware.name,
    vendor: hardware.vendor,
    memoryGb: hardware.memoryGb.toString(),
    rentalUnits: hardware.rentalUnits.map((unit) => unit.toString()),
    gpusPerUnit: candidate.gpusPerUnit.toString(),
    measurement: candidate.measurement.kind,
    ...(candidate.measurement.kind === 'estimate'
      ? {
          estimate: {
            tokensPerGpuPerMonth: candidate.measurement.tokensPerGpuPerMonth.toString(),
            source: plan.estimateSource ?? 'estimated',
          },
        }
      : {}),
    ...(chosen === undefined || result.series === undefined
      ? {}
      : { curve: curveOf(chosen.source, result.series) }),
    curveOptions: plan.options.map(({ source }) => configOf(source)),
    ...(plan.curveSelection === undefined ? {} : { curveSelection: plan.curveSelection }),
    approximated: result.approximated,
    ...(selection === undefined ? {} : { price: appliedPriceOf(selection, entry) }),
    priceEntries: entries.map(priceEntryOf),
    referenceAvailable: entries.some(({ source }) => source === 'reference_estimate'),
    operating: operatingOf(result.operating, display, currency),
  }
}

function configOf(source: SnapshotCurve): CurveConfigDto {
  const first = source.points[0]
  const last = source.points.at(-1)
  return {
    id: source.id,
    framework: source.key.framework,
    specDecoding: source.key.specDecoding,
    disaggregated: source.key.disaggregated,
    date: source.key.date,
    range: {
      min: first?.interactivity.toString() ?? '',
      max: last?.interactivity.toString() ?? '',
    },
  }
}

function curveOf(
  source: SnapshotCurve,
  series: NonNullable<HardwareResult['series']>,
): HardwareCurveDto {
  return {
    ...configOf(source),
    ...(source.image === undefined ? {} : { image: source.image }),
    ...(source.runUrl === undefined ? {} : { runUrl: source.runUrl }),
    points: source.points.map((point, index) => {
      const metric = series.points[index]
      return {
        interactivity: point.interactivity.toString(),
        throughputPerGpu: point.throughput.toString(),
        ...(metric?.costPerMillion === undefined
          ? {}
          : { costPerMillion: metric.costPerMillion.toString() }),
        ...(metric?.tokensPerDollar === undefined
          ? {}
          : { tokensPerDollar: metric.tokensPerDollar.toString() }),
        concurrency: point.concurrency,
        ...(point.runUrl === undefined ? {} : { runUrl: point.runUrl }),
      }
    }),
    dominatedCount: source.dominatedCount,
    reducedCount: source.reducedCount,
    evidence: toEvidenceDto(series.evidence),
  }
}

function priceEntryOf(entry: GpuPriceEntry): GpuPriceEntryDto {
  return {
    id: entry.id,
    provider: entry.provider,
    product: entry.product,
    ...(entry.pricingCondition === undefined ? {} : { pricingCondition: entry.pricingCondition }),
    hourlyPerGpu: entry.hourlyPerGpu.toString(),
    gpusPerUnit: entry.gpusPerUnit.toString(),
    source: entry.source,
    sourceRef: entry.sourceRef,
    asOf: entry.asOf,
    ...(entry.note === undefined ? {} : { note: entry.note }),
  }
}

function appliedPriceOf(
  selection: HardwarePriceSelection,
  entry: GpuPriceEntry | undefined,
): AppliedGpuPriceDto {
  return {
    rule: selection.rule,
    source: selection.price.source,
    hourlyPerGpu: selection.price.hourlyPerGpu.toString(),
    ...(entry === undefined ? {} : { entry: priceEntryOf(entry) }),
  }
}

function operatingOf(
  value: OperatingValue,
  display: MoneyDisplay,
  currency: string,
): HardwareOperatingDto {
  if (value.status === 'out_of_range') {
    return {
      status: 'out_of_range',
      range: { min: value.range.min.toString(), max: value.range.max.toString() },
    }
  }
  return {
    status: value.status,
    ...(value.throughputPerGpu === undefined
      ? {}
      : { throughputPerGpu: value.throughputPerGpu.toString() }),
    interpolated: value.interpolated,
    monthlyThroughputPerGpu: value.monthlyThroughputPerGpu.toString(),
    requiredGpus: value.requiredGpus.toString(),
    provisionedGpus: value.provisionedGpus.toString(),
    ...(value.status === 'calculated'
      ? {
          monthlyGpuCost: display.money(Money.of(value.monthlyGpuCost, currency)),
          monthlyTotal: display.money(Money.of(value.monthlyTotal, currency)),
        }
      : {}),
    evidence: value.evidence.map(toEvidenceDto),
  }
}

/**
 * 월 사용량의 입력·출력 토큰이다. 사용량을 바꾸지 않았으면 업무의 수요를 그대로 사용하고, 바꿨으면 업무의 입력·출력
 * 비율로 나눈다.
 */
function volumeAt(usage: WorkloadUsage, monthlyTokens: Decimal): TokenVolume {
  if (monthlyTokens.compare(usage.total) === 0) {
    return usage.volume
  }
  const input = monthlyTokens.times(usage.volume.input).dividedBy(usage.total)
  return tokenVolume(input, monthlyTokens.minus(input))
}

/** 후보 모델과 같은 등급이고 대상 업무의 조건을 충족하는 API 대안 중 월 비용이 가장 낮은 대안이다. */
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
  const apis = model.options.filter(
    (option): option is ApiDeploymentOption =>
      option.kind === 'api' &&
      option.qualityTier === candidate.qualityTier &&
      evaluateEligibility(workload, option).eligible,
  )
  const details = apis.map((api) => ({
    api,
    detail: apiMonthlyCostDetailOf(api, [usage]),
  }))
  const best =
    rankByCost(details.map((item) => ({ key: item, cost: item.detail.cost }))).ranked[0]?.key ??
    details[0]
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
