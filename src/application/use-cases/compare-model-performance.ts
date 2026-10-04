import type { MoneyDto } from '@/application/dtos/common'
import {
  MODEL_WEIGHTS,
  type CatalogModelDto,
  type ModelCatalogDto,
} from '@/application/dtos/model-catalog'
import type {
  ApplicableOptionDto,
  ApiApplicationDto,
  ApiApplicationRouteDto,
  ApiApplicationReason,
  ModelPerformanceMissingDto,
  ModelPerformanceCandidateDto,
  ModelPerformancePointDto,
  ModelPerformanceSettings,
  ModelPerformanceViewDto,
  ModelPerformanceWorkloadDto,
  SelfHostPerformanceDto,
  TierInversionDto,
} from '@/application/dtos/model-performance-view'
import type { ScenarioInput, VendorPriceSelectionInput } from '@/application/dtos/scenario-input'
import {
  prepareDecisionDraft,
  type CandidateDemandInput,
  type DecisionDraft,
} from '@/application/scenario/decision-draft'
import { validateCandidateDemand } from '@/application/scenario/scenario-validation'
import {
  vendorPriceSelectionIssues,
  withVendorPrice,
} from '@/application/scenario/vendor-price-selection'
import { buildScenarioDemand, candidateApiOptions } from '@/application/scenario/scenario-model'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { ApplicationError, type FieldIssue, type Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import {
  MODEL_PERFORMANCE_METRIC_IDS,
  performanceOf,
  type ModelPerformanceMetricId,
  type ModelPerformanceScore,
  type ModelPerformanceSnapshot,
} from '@/application/reference-data/model-performance-snapshot'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import type { Workload } from '@/domain/entities/workload'
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import { apiPriceQuery } from '@/domain/services/api-cost'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import {
  blendedPricePerMillion,
  paretoFrontier,
  qualityPerCost,
  requestCost,
  type RequestShape,
} from '@/domain/services/model-performance'
import { Decimal } from '@/domain/value-objects/decimal'
import { TOKENS_PER_MILLION } from '@/domain/value-objects/units'
import { compareQualityTiers, meetsQualityTier } from '@/domain/value-objects/quality-tier'
import { CompareHardware } from './compare-hardware'
import { ListModelCatalog } from './list-model-catalog'

export interface CompareModelPerformanceDependencies extends ScenarioDependencies {
  readonly catalogs: ModelCatalogRepository
  readonly performance: ModelPerformanceRepository
  /** 연결하면, 공개 벤치마크 측정이 있는 모델의 자체 운영 지표를 함께 계산한다. */
  readonly prices?: GpuPriceCatalogRepository
}

/** 계산 중인 모델 점이다. 파레토 선과 등급 역전을 계산한 뒤 DTO로 바꾼다. */
interface ScoredModel {
  readonly model: CatalogModelDto
  readonly score: ModelPerformanceScore
  readonly blended: Decimal | undefined
  readonly point: Omit<
    ModelPerformancePointDto,
    'onFrontier' | 'meetsRequiredTier' | 'onEligibleFrontier'
  >
}

/**
 * 모델 성능과 비용을 비교한다(N-11). 선택한 업무의 요청당 입력 토큰과 출력 토큰으로 모델별 혼합 단가와 요청 1건
 * 비용을 계산하고, 선택한 지표로 품질 대비 비용, 파레토 선, 등급 역전을 계산한다. 가격은 기준정보 모델 목록의 대표
 * 단가를 사용하고, 성능은 모델 성능 스냅숏에서 읽는다. 성능 자료, 지표, 단가가 없는 모델은 사유와 함께 따로 반환한다.
 */
export class CompareModelPerformance {
  constructor(private readonly dependencies: CompareModelPerformanceDependencies) {}

  execute(
    input: ScenarioInput,
    settings: ModelPerformanceSettings = {},
  ): Promise<Result<ModelPerformanceViewDto>> {
    return runUseCase(() => this.compare({ kind: 'scenario', input }, settings))
  }

  executeCandidates(
    input: CandidateDemandInput,
    settings: ModelPerformanceSettings = {},
  ): Promise<Result<ModelPerformanceViewDto>> {
    return runUseCase(() => this.compare({ kind: 'candidate', input }, settings))
  }

  executeDraft(
    draft: DecisionDraft,
    settings: ModelPerformanceSettings = {},
  ): Promise<Result<ModelPerformanceViewDto>> {
    return runUseCase(async () => {
      const original = await this.dependencies.referenceData.getRelease(draft.releaseId)
      const release =
        draft.workloadSetId === null ? undefined : scopeRelease(original, draft.workloadSetId)
      if (draft.workloadSetId !== null && release === undefined)
        throw settingsError('workloadSetId', '기준자료에 없는 견적 방식이다.')
      if (
        release !== undefined &&
        settings.workloadId !== undefined &&
        !release.workloads.some((row) => row.id === settings.workloadId)
      )
        throw settingsError('workloadId', '기준자료에 없는 업무다.')
      const prepared =
        release === undefined
          ? null
          : prepareDecisionDraft(
              draft,
              release,
              settings.workloadId ?? draft.workloads[0]?.workloadId,
            )
      const workloads = draft.workloads.map((row) => ({
        id: row.workloadId,
        name:
          release?.workloads.find((template) => template.id === row.workloadId)?.name ??
          row.workloadId,
        requiredTier: row.requiredTier,
        inputTokens: row.demand?.inputTokensPerRequest ?? '',
        outputTokens: row.demand?.outputTokensPerRequest ?? '',
        multiplier: row.demand?.multiplier ?? '',
      }))
      if (prepared?.status === 'demand-ready' || prepared?.status === 'ready')
        return deepFreeze({
          ...(await this.compare(
            {
              kind: 'candidate',
              input: prepared.candidateInput,
              selectedOptionId:
                draft.selection[settings.workloadId ?? draft.workloads[0]?.workloadId ?? ''],
            },
            settings,
          )),
          workloads,
        })
      return this.browse(draft, settings, prepared?.issues ?? [], workloads)
    })
  }

  private async browse(
    draft: DecisionDraft,
    settings: ModelPerformanceSettings,
    inputIssues: readonly FieldIssue[],
    workloads: readonly ModelPerformanceWorkloadDto[],
  ): Promise<ModelPerformanceViewDto> {
    validateSettings(settings)
    const [catalog, snapshot] = await Promise.all([
      this.catalog(settings.explorationReleaseId ?? draft.releaseId),
      this.dependencies.performance.getSnapshot(settings.snapshotId),
    ])
    const metric = metricOfSnapshot(settings, snapshot)
    const models = catalog.models.filter(
      (row) => settings.weights === undefined || row.weights === settings.weights,
    )
    const candidates = models.map((row) => candidateOf(row, snapshot, metric))
    return deepFreeze({
      costBasis: 'model_listing',
      estimateReleaseId: draft.releaseId,
      ...(catalog.schemaVersion === undefined
        ? {}
        : { catalogSchemaVersion: catalog.schemaVersion }),
      totalModels: catalog.totalModels,
      candidates,
      inputIssues,
      source: {
        ...snapshot.source,
        snapshotId: snapshot.snapshotId,
        ...(snapshot.contentHash === undefined ? {} : { snapshotHash: snapshot.contentHash }),
      },
      price: catalogPrice(catalog),
      workloads,
      workloadId: settings.workloadId ?? draft.workloads[0]?.workloadId ?? null,
      metrics: snapshot.metrics,
      metric,
      ...(settings.weights === undefined ? {} : { weights: settings.weights }),
      points: [],
      tierInversions: [],
      missing: candidates
        .filter((row) => row.reasons.length > 0)
        .map((row) => ({ modelId: row.id, name: row.name, reason: row.reasons[0]! })),
    })
  }

  private async demand(input: CandidateDemandInput, settings: ModelPerformanceSettings) {
    const whole = scopeRelease(
      await this.dependencies.referenceData.getRelease(input.releaseId),
      input.workloadSetId,
    )
    if (whole === undefined) throw settingsError('workloadSetId', '기준자료에 없는 견적 방식이다.')
    const id = settings.workloadId ?? input.workloads[0]?.workloadId
    const release = { ...whole, workloads: whole.workloads.filter((row) => row.id === id) }
    if (release.workloads.length === 0) throw settingsError('workloadId', '기준자료에 없는 업무다.')
    const target = { ...input, workloads: input.workloads.filter((row) => row.workloadId === id) }
    const issues = [
      ...validateCandidateDemand(target, release),
      ...vendorPriceSelectionIssues(input, release),
    ]
    if (issues.length > 0)
      throw new ApplicationError(
        'INVALID_SCENARIO',
        '후보 비교에 필요한 업무 수요를 확인한다.',
        issues,
      )
    const demand = buildScenarioDemand(target, release)
    return {
      release,
      model: {
        ...demand,
        options: candidateApiOptions(release, input.references?.vendorPriceSelections, input),
      },
    }
  }

  private async compare(
    request:
      | { kind: 'scenario'; input: ScenarioInput }
      | { kind: 'candidate'; input: CandidateDemandInput; selectedOptionId?: string },
    settings: ModelPerformanceSettings,
  ): Promise<ModelPerformanceViewDto> {
    const { input } = request
    validateSettings(settings)
    const { weights } = settings
    const [{ model: scenario, release }, catalog, snapshot] = await Promise.all([
      request.kind === 'scenario'
        ? prepareScenario(request.input, this.dependencies)
        : this.demand(request.input, settings),
      this.catalog(settings.explorationReleaseId ?? input.releaseId),
      this.dependencies.performance.getSnapshot(settings.snapshotId),
    ])
    const metric = metricOfSnapshot(settings, snapshot)
    const workload =
      settings.workloadId === undefined
        ? scenario.workloads[0]
        : scenario.workloads.find(({ id }) => id === settings.workloadId)
    if (workload === undefined) {
      throw settingsError('workloadId', `시나리오에 없는 업무다: ${settings.workloadId ?? ''}`)
    }
    const selectedOptionId =
      request.kind === 'scenario' ? request.input.selection[workload.id] : request.selectedOptionId
    const shape = shapeOf(workload)
    const sameRelease = catalog.release.releaseId === input.releaseId
    const selectedBinding = input.apiOptions?.find((row) => row.id === selectedOptionId)
    const selectedModel = catalog.models.find((row) => row.id === selectedBinding?.modelId)
    const explored = sameRelease
      ? release
      : scopeRelease(
          await this.dependencies.referenceData.getRelease(catalog.release.releaseId),
          input.workloadSetId,
        )
    const visible = catalog.models.filter(
      (item) => weights === undefined || item.weights === weights,
    )
    const context: ScoreContext = {
      workload,
      options: sameRelease
        ? scenario.options
        : explored === undefined
          ? []
          : candidateApiOptions(explored),
      selectedOptionId,
      vendorSelections: sameRelease ? (input.references?.vendorPriceSelections ?? []) : [],
      modern: catalog.schemaVersion === 3,
      modelOwners: new Map(
        explored?.options.flatMap((row) =>
          row.kind === 'api' && row.priceReferences !== undefined
            ? [[row.id, row.priceReferences.modelId] as const]
            : [],
        ),
      ),
    }
    const candidates = visible.map((model) => candidateOf(model, snapshot, metric, context))
    const scored: ScoredModel[] = []
    const missing: ModelPerformanceMissingDto[] = []
    for (const [index, model] of visible.entries()) {
      const result = scoreModel(
        model,
        snapshot,
        metric,
        shape,
        context,
        candidates[index]!.applicableOptions ?? [],
      )
      if ('reason' in result) {
        missing.push(result)
      } else {
        scored.push(result)
      }
    }
    const selfHost =
      request.kind === 'scenario' && sameRelease
        ? await this.selfHostOf(request.input, workload.id, scored)
        : new Map<string, SelfHostPerformanceDto>()
    const requiredTier =
      request.input.workloads.find((row) => row.workloadId === workload.id)?.requiredTier ?? null
    const meets = (item: ScoredModel) =>
      requiredTier !== null &&
      item.model.qualityTier !== null &&
      meetsQualityTier(item.model.qualityTier, requiredTier)
    const frontier = frontierOf(scored)
    const eligibleFrontier = frontierOf(scored.filter(meets))
    const ordered = scored.toSorted(
      (left, right) =>
        right.score.value.compare(left.score.value) ||
        (left.blended ?? Decimal.ZERO).compare(right.blended ?? Decimal.ZERO),
    )
    return deepFreeze({
      ...(request.kind === 'candidate' ? { costBasis: 'workload_reference' as const } : {}),
      estimateReleaseId: input.releaseId,
      ...(catalog.schemaVersion === undefined
        ? {}
        : { catalogSchemaVersion: catalog.schemaVersion }),
      totalModels: catalog.totalModels,
      candidates,
      ...(selectedOptionId === undefined
        ? {}
        : {
            currentSelection: {
              optionId: selectedOptionId,
              name:
                scenario.options.find((row) => row.id === selectedOptionId)?.name ??
                release.options.find((row) => row.id === selectedOptionId)?.name ??
                selectedOptionId,
              model:
                selectedModel?.name ??
                selectedBinding?.modelId ??
                release.options.find((row) => row.id === selectedOptionId)?.model ??
                '현재 대안',
              inCandidates: visible.some(
                (row) =>
                  row.id === selectedBinding?.modelId ||
                  row.options.some((option) => option.id === selectedOptionId),
              ),
            },
          }),
      source: {
        ...snapshot.source,
        snapshotId: snapshot.snapshotId,
        ...(snapshot.contentHash === undefined ? {} : { snapshotHash: snapshot.contentHash }),
      },
      price: catalogPrice(catalog),
      workloads: scenario.workloads.map((row) => ({
        ...workloadDtoOf(row),
        requiredTier:
          request.input.workloads.find((entry) => entry.workloadId === row.id)?.requiredTier ??
          null,
      })),
      workloadId: workload.id,
      metrics: snapshot.metrics,
      metric,
      ...(weights === undefined ? {} : { weights }),
      ...(selectedOptionId === undefined ? {} : { selectedOptionId }),
      ...(scenario.options.some((row) => row.kind === 'api' && row.id === selectedOptionId)
        ? { selectedApiOptionId: selectedOptionId }
        : {}),
      points: ordered.map((item) => ({
        ...item.point,
        ...(request.kind === 'candidate'
          ? {
              periodCosts: scenario.demands
                .filter((row) => row.workloadId === workload.id)
                .map((row) => {
                  const unit = requestCost(
                    { ...shape, multiplier: Decimal.ONE },
                    {
                      inputPerMillion: Decimal.parse(item.point.price.inputPerMillion.amount),
                      outputPerMillion: Decimal.parse(item.point.price.outputPerMillion.amount),
                    },
                  )
                  const currency = item.point.price.inputPerMillion.currency
                  return {
                    periodId: row.periodId,
                    monthlyCost: {
                      amount: unit.times(row.result.monthlyRequests).toString(),
                      currency,
                    },
                    periodCost: {
                      amount: unit.times(row.result.periodRequests).toString(),
                      currency,
                    },
                  }
                }),
            }
          : {}),
        onFrontier: frontier.has(item.model.id),
        meetsRequiredTier: meets(item),
        onEligibleFrontier: eligibleFrontier.has(item.model.id),
        ...(selfHost.has(item.model.id) ? { selfHost: selfHost.get(item.model.id) } : {}),
      })),
      missing,
      tierInversions: tierInversionsOf(ordered),
    })
  }

  /**
   * 공개 가중치 모델이면서 자체 운영 후보로 공개 벤치마크 측정이 있는 모델의 자체 운영 지표다. 하드웨어 비교 유스케이스를
   * 같은 업무로 실행하고, 운영점에서 월 비용을 산정한 측정 하드웨어 중 가장 낮은 월 비용을 사용한다. 비교할 수 없는
   * 모델(측정 없음, 가격 없음)은 결과에 넣지 않는다.
   */
  private async selfHostOf(
    input: ScenarioInput,
    workloadId: string,
    scored: readonly ScoredModel[],
  ): Promise<ReadonlyMap<string, SelfHostPerformanceDto>> {
    const { prices, benchmarks, candidates } = this.dependencies
    const result = new Map<string, SelfHostPerformanceDto>()
    if (prices === undefined || benchmarks === undefined || candidates === undefined) {
      return result
    }
    const compare = new CompareHardware({ ...this.dependencies, prices, benchmarks, candidates })
    for (const { model, score } of scored) {
      if (model.weights !== 'open' || model.benchmark === undefined) continue
      const compared = await compare.execute(input, {
        workloadId,
        modelKey: model.benchmark.modelKey,
      })
      if (!compared.ok) continue
      const view = compared.value
      const cheapest = view.hardware
        .flatMap((row) =>
          row.measurement === 'curve' &&
          row.operating.status === 'calculated' &&
          row.operating.monthlyTotal !== undefined
            ? [{ name: row.name, total: row.operating.monthlyTotal }]
            : [],
        )
        .toSorted((left, right) =>
          Decimal.parse(left.total.amount).compare(Decimal.parse(right.total.amount)),
        )
        .at(0)
      const tokens = Decimal.parse(view.monthlyTokens)
      if (cheapest === undefined || tokens.isZero()) continue
      const perMillion = Decimal.parse(cheapest.total.amount)
        .times(TOKENS_PER_MILLION)
        .dividedBy(tokens)
      const ratio = qualityPerCost(score.value, perMillion)
      result.set(model.id, {
        hardwareName: cheapest.name,
        operatingPoint: view.operatingPoint,
        costPerMillion: { amount: perMillion.toString(), currency: cheapest.total.currency },
        ...(ratio === undefined ? {} : { qualityPerCost: ratio.toString() }),
        snapshotId: view.source.snapshotId,
      })
    }
    return result
  }

  private async catalog(releaseId: string): Promise<ModelCatalogDto> {
    const result = await new ListModelCatalog(this.dependencies).execute({ releaseId })
    if (!result.ok) {
      throw new ApplicationError(result.error.code, result.error.message, result.error.issues)
    }
    return result.value
  }
}

interface ScoreContext {
  readonly workload: Workload
  readonly options: readonly DeploymentOption[]
  readonly selectedOptionId: string | undefined
  /** 시나리오의 공급업체 가격 선택이다(2D 7-5). */
  readonly vendorSelections: readonly VendorPriceSelectionInput[]
  readonly modern: boolean
  readonly modelOwners: ReadonlyMap<string, string>
}

/** 모델 점이 사용하는 100만 토큰당 입력·출력 단가와 근거다. */
interface ModelPrice {
  readonly inputPerMillion: MoneyDto
  readonly outputPerMillion: MoneyDto
  readonly sourceRef?: string
}

function validateSettings(settings: ModelPerformanceSettings): void {
  if (settings.metric !== undefined && !MODEL_PERFORMANCE_METRIC_IDS.includes(settings.metric))
    throw settingsError('metric', `모델 성능 지표가 아니다: ${String(settings.metric)}`)
  if (settings.weights !== undefined && !MODEL_WEIGHTS.includes(settings.weights))
    throw settingsError('weights', `가중치 공개 조건이 아니다: ${String(settings.weights)}`)
}

function catalogPrice({ release }: ModelCatalogDto): ModelPerformanceViewDto['price'] {
  return {
    releaseId: release.releaseId,
    title: release.title,
    priceAsOf: release.priceAsOf,
    currency: release.currency,
  }
}

function metricOfSnapshot(
  settings: ModelPerformanceSettings,
  snapshot: ModelPerformanceSnapshot,
): ModelPerformanceMetricId {
  const metric =
    settings.metric ??
    snapshot.metrics.find((row) => row.id === 'eci')?.id ??
    snapshot.metrics[0]?.id
  if (metric === undefined || !snapshot.metrics.some((row) => row.id === metric))
    throw settingsError('metric', '선택한 출처가 제공하는 지표가 아니다.')
  return metric
}

function candidateOf(
  model: CatalogModelDto,
  snapshot: ModelPerformanceSnapshot,
  metric: ModelPerformanceMetricId,
  context?: ScoreContext,
): ModelPerformanceCandidateDto {
  const performance = performanceOf(snapshot, { kind: 'catalog', catalogModelId: model.id })
  const excluded = snapshot.excluded.find(
    (row) => row.subject.kind === 'catalog' && row.subject.catalogModelId === model.id,
  )
  const score = performance?.scores.find((row) => row.metric === metric)
  const price = context === undefined ? model.listPrice : modelPriceOf(model, context)
  const reasons: ModelPerformanceMissingDto['reason'][] = []
  if (performance === undefined) reasons.push(excluded?.reason ?? 'not_mapped')
  else if (score === undefined) reasons.push('metric_missing')
  if (price === undefined) reasons.push('price_missing')
  return {
    id: model.id,
    ...(model.observedPrices === undefined ? {} : { observedPrices: model.observedPrices }),
    ...(performance?.modelRevisionId === undefined
      ? {}
      : { modelRevisionId: performance.modelRevisionId }),
    name: model.name,
    company: model.company,
    weights: model.weights,
    qualityTier: model.qualityTier,
    aliases: model.aliases,
    ...(model.externalIds === undefined ? {} : { externalIds: model.externalIds }),
    ...(model.benchmark === undefined ? {} : { benchmarkModelKey: model.benchmark.modelKey }),
    reasons,
    ...(context === undefined
      ? {}
      : {
          ...applicationOf(model, context),
        }),
    ...(score === undefined
      ? {}
      : {
          score: {
            value: score.value.toString(),
            ...(score.low === undefined || score.high === undefined
              ? {}
              : { low: score.low.toString(), high: score.high.toString() }),
          },
        }),
    ...(price === undefined
      ? {}
      : {
          price: {
            inputPerMillion: price.inputPerMillion,
            outputPerMillion: price.outputPerMillion,
            ...(price.sourceRef === undefined ? {} : { sourceRef: price.sourceRef }),
          },
        }),
  }
}

/**
 * 시나리오가 공급업체 가격을 선택한 이 모델의 API 대안이 있으면, 계산 모델과 같은 조회 조건으로 해석한 USD 단가를
 * 반환한다(2D 7-5). 선택이 없으면 대표 단가를 사용하고, 선택한 가격을 해석하지 못하면 누락으로 남긴다.
 */
function modelPriceOf(model: CatalogModelDto, context: ScoreContext): ModelPrice | undefined {
  const modelOptionIds = new Set(model.options.map(({ id }) => id))
  const ordered = context.options.toSorted(
    (a, b) => Number(b.id === context.selectedOptionId) - Number(a.id === context.selectedOptionId),
  )
  for (const option of ordered) {
    if (
      option.kind !== 'api' ||
      (!modelOptionIds.has(option.id) && option.modelId !== model.id) ||
      (option.priceSelection !== undefined && option.priceSelection.query.modelId !== model.id) ||
      (!context.vendorSelections.some(({ optionId }) => optionId === option.id) &&
        !(option.modelId === model.id && option.id === context.selectedOptionId))
    )
      continue
    if (option.priceSelection === undefined)
      return option.pricing.inputPerMillion === undefined ||
        option.pricing.outputPerMillion === undefined
        ? undefined
        : {
            inputPerMillion: {
              amount: option.pricing.inputPerMillion.toString(),
              currency: option.currency,
            },
            outputPerMillion: {
              amount: option.pricing.outputPerMillion.toString(),
              currency: option.currency,
            },
          }
    const { revisions } = option.priceSelection
    const query = apiPriceQuery(
      option.priceSelection,
      false,
      context.workload.demandProfile.inputTokensPerRequest,
    )
    const input = resolvePrice({ ...query, dimension: 'input_token' }, revisions)
    const output = resolvePrice({ ...query, dimension: 'output_token' }, revisions)
    if (input.status !== 'resolved' || output.status !== 'resolved') return undefined
    return {
      inputPerMillion: { amount: input.rateUsd.toString(), currency: 'USD' },
      outputPerMillion: { amount: output.rateUsd.toString(), currency: 'USD' },
      sourceRef: input.price.id,
    }
  }
  return model.listPrice
}

function scoreModel(
  model: CatalogModelDto,
  snapshot: ModelPerformanceSnapshot,
  metric: ModelPerformanceMetricId,
  shape: RequestShape,
  context: ScoreContext,
  applicableOptions: readonly ApplicableOptionDto[],
): ScoredModel | ModelPerformanceMissingDto {
  const subject = { kind: 'catalog', catalogModelId: model.id } as const
  const performance = performanceOf(snapshot, subject)
  if (performance === undefined) {
    const excluded = snapshot.excluded.find(
      (item) => item.subject.kind === 'catalog' && item.subject.catalogModelId === model.id,
    )
    return {
      modelId: model.id,
      name: model.name,
      reason: excluded?.reason ?? 'not_mapped',
      ...(excluded?.note === undefined ? {} : { note: excluded.note }),
    }
  }
  const score = performance.scores.find((item) => item.metric === metric)
  if (score === undefined) {
    return { modelId: model.id, name: model.name, reason: 'metric_missing' }
  }
  const price = modelPriceOf(model, context)
  if (price === undefined) {
    return { modelId: model.id, name: model.name, reason: 'price_missing' }
  }
  const rates = {
    inputPerMillion: Decimal.parse(price.inputPerMillion.amount),
    outputPerMillion: Decimal.parse(price.outputPerMillion.amount),
  }
  const currency = price.inputPerMillion.currency
  const money = (amount: Decimal): MoneyDto => ({ amount: amount.toString(), currency })
  const blended = blendedPricePerMillion(shape, rates)
  const ratio = qualityPerCost(score.value, blended)
  const optionIds = new Set(model.options.map(({ id }) => id))
  return {
    model,
    score,
    blended,
    point: {
      modelId: model.id,
      ...(performance.modelRevisionId === undefined
        ? {}
        : { modelRevisionId: performance.modelRevisionId }),
      name: model.name,
      company: model.company,
      weights: model.weights,
      qualityTier: model.qualityTier,
      sourceModel: performance.sourceModel,
      score: {
        value: score.value.toString(),
        ...(score.low === undefined || score.high === undefined
          ? {}
          : { low: score.low.toString(), high: score.high.toString() }),
      },
      price: {
        inputPerMillion: price.inputPerMillion,
        outputPerMillion: price.outputPerMillion,
        ...(price.sourceRef === undefined ? {} : { sourceRef: price.sourceRef }),
      },
      ...(blended === undefined ? {} : { blendedPricePerMillion: money(blended) }),
      requestCost: money(requestCost(shape, rates)),
      ...(ratio === undefined ? {} : { qualityPerCost: ratio.toString() }),
      selected:
        context.selectedOptionId !== undefined &&
        (optionIds.has(context.selectedOptionId) ||
          context.options.some(
            (option) =>
              option.kind === 'api' &&
              option.id === context.selectedOptionId &&
              option.modelId === model.id,
          )),
      applicableOptions,
    },
  }
}

/** 혼합 단가가 있는 모델로 계산한 파레토 선의 모델 ID다. */
function frontierOf(scored: readonly ScoredModel[]): ReadonlySet<string> {
  return new Set(
    paretoFrontier(
      scored.flatMap((item) =>
        item.blended === undefined
          ? []
          : [{ id: item.model.id, price: item.blended, score: item.score.value }],
      ),
    ).map(({ id }) => id),
  )
}

/** 선택 목록과 설명을 같은 업무 조건·가격 판정에서 생성한다. */
function applicationOf(
  model: CatalogModelDto,
  context: ScoreContext,
): { applicableOptions: ApplicableOptionDto[]; application: ApiApplicationDto } {
  const choices = new Map<string, ApplicableOptionDto>()
  const routes: ApiApplicationRouteDto[] = []
  const modelOptionIds = new Set(model.options.map(({ id }) => id))
  for (const option of context.options) {
    if (option.kind !== 'api') continue
    const sourceOptionId = option.sourceOptionId ?? option.id
    const owner =
      option.modelId ??
      option.priceSelection?.query.modelId ??
      context.modelOwners.get(sourceOptionId)
    if (context.modern ? owner !== model.id : !modelOptionIds.has(option.id)) continue
    const eligibility = evaluateEligibility(context.workload, option)
    const name = option.name
    if (!eligibility.eligible) {
      routes.push({
        optionId: sourceOptionId,
        name,
        status: 'blocked',
        reasons: eligibility.violations.map(({ code }) => code),
      })
      continue
    }
    const unconfirmed = eligibility.unconfirmed?.map(({ code }) => code) ?? []
    // 구형 목록은 기존의 업무 적격성만 사용하고 가격 판정을 추가하지 않는다.
    if (!context.modern || option.priceSelection === undefined) {
      const priceMissing =
        context.modern &&
        (option.pricing.inputPerMillion === undefined ||
          option.pricing.outputPerMillion === undefined)
      routes.push({
        optionId: sourceOptionId,
        name,
        status: priceMissing ? 'evidence_needed' : 'applicable',
        reasons: priceMissing ? ['PRICE_MISSING'] : unconfirmed,
      })
      if (!priceMissing)
        choices.set(context.modern ? sourceOptionId : option.id, {
          optionId: context.modern ? sourceOptionId : option.id,
          name,
          ...(context.modern
            ? {
                modelId: model.id,
                price: {
                  inputPerMillion: {
                    amount: option.pricing.inputPerMillion!.toString(),
                    currency: option.currency,
                  },
                  outputPerMillion: {
                    amount: option.pricing.outputPerMillion!.toString(),
                    currency: option.currency,
                  },
                },
              }
            : {}),
        })
      continue
    }
    const inputs = option.priceSelection.revisions.filter(
      ({ dimension }) => dimension === 'input_token',
    )
    if (inputs.length === 0)
      routes.push({
        optionId: sourceOptionId,
        name,
        status: 'evidence_needed',
        reasons: ['PRICE_MISSING'],
      })
    for (const revision of inputs) {
      const selected = withVendorPrice(option.priceSelection, option.id, [
        { optionId: option.id, priceRevisionId: revision.id },
      ])
      const query = apiPriceQuery(
        selected,
        false,
        context.workload.demandProfile.inputTokensPerRequest,
      )
      const input = resolvePrice({ ...query, dimension: 'input_token' }, selected.revisions)
      const output = resolvePrice({ ...query, dimension: 'output_token' }, selected.revisions)
      const routeName = `${revision.provider} · ${revision.channel}${revision.region === null ? '' : ` · ${revision.region}`}`
      const reasons: ApiApplicationReason[] = []
      if (input.status !== 'resolved') reasons.push(input.code)
      else if (input.price.id !== revision.id) reasons.push('PRICE_SELECTION_MISMATCH')
      if (output.status !== 'resolved') reasons.push(output.code)
      routes.push({
        optionId: sourceOptionId,
        priceRevisionId: revision.id,
        name: routeName,
        status: reasons.length > 0 ? 'evidence_needed' : 'applicable',
        reasons: reasons.length > 0 ? [...new Set(reasons)] : unconfirmed,
      })
      if (
        input.status !== 'resolved' ||
        output.status !== 'resolved' ||
        input.price.id !== revision.id
      )
        continue
      choices.set(`${sourceOptionId}:${revision.id}`, {
        optionId: sourceOptionId,
        modelId: model.id,
        priceRevisionId: revision.id,
        name: routeName,
        price: {
          inputPerMillion: { amount: input.rateUsd.toString(), currency: 'USD' },
          outputPerMillion: { amount: output.rateUsd.toString(), currency: 'USD' },
          sourceRef: revision.id,
        },
      })
    }
  }
  // 원본 공급 대안과 이미 선택한 구체 대안이 같은 판정을 반환하면 설명은 1번만 표시한다.
  const routesByMeaning = new Map<string, ApiApplicationRouteDto>()
  for (const route of routes) {
    const key = JSON.stringify([
      route.optionId,
      route.priceRevisionId ?? null,
      route.status,
      [...new Set(route.reasons)].sort(),
    ])
    if (!routesByMeaning.has(key)) routesByMeaning.set(key, route)
  }
  const uniqueRoutes = [...routesByMeaning.values()]
  const reasons: ApiApplicationReason[] = [
    ...(model.qualityTier === null ? ['QUALITY_TIER_UNCLASSIFIED' as const] : []),
    ...(routes.length === 0 ? ['API_SUPPLY_MISSING' as const] : []),
  ]
  const applicableOptions = model.qualityTier === null ? [] : [...choices.values()]
  return {
    applicableOptions,
    application: {
      status:
        applicableOptions.length > 0
          ? 'applicable'
          : reasons.length > 0 || routes.some(({ status }) => status === 'evidence_needed')
            ? 'evidence_needed'
            : 'blocked',
      reasons,
      routes:
        model.qualityTier === null
          ? uniqueRoutes.map((route) => ({
              ...route,
              status: route.status === 'applicable' ? ('evidence_needed' as const) : route.status,
              reasons: [...route.reasons, 'QUALITY_TIER_UNCLASSIFIED' as const],
            }))
          : uniqueRoutes,
    },
  }
}

/**
 * 낮은 등급 모델의 지수가 높은 등급 모델보다 높은 쌍이다. 두 모델에 신뢰 구간이 있으면, 낮은 등급 모델의 하한이
 * 높은 등급 모델의 상한보다 높은 쌍만 포함한다. 결과는 지수 순서(낮은 등급 모델 기준)다.
 */
function tierInversionsOf(ordered: readonly ScoredModel[]): TierInversionDto[] {
  const inversions: TierInversionDto[] = []
  for (const lower of ordered) {
    for (const higher of ordered) {
      if (lower.model.qualityTier === null || higher.model.qualityTier === null) continue
      if (compareQualityTiers(lower.model.qualityTier, higher.model.qualityTier) >= 0) continue
      const lowerBound = lower.score.low ?? lower.score.value
      const upperBound = higher.score.high ?? higher.score.value
      if (lowerBound.compare(upperBound) > 0) {
        inversions.push({
          lowerTier: {
            modelId: lower.model.id,
            name: lower.model.name,
            qualityTier: lower.model.qualityTier,
          },
          higherTier: {
            modelId: higher.model.id,
            name: higher.model.name,
            qualityTier: higher.model.qualityTier,
          },
        })
      }
    }
  }
  return inversions
}

function shapeOf(workload: Workload): RequestShape {
  const { inputTokensPerRequest, outputTokensPerRequest, multiplier } = workload.demandProfile
  return { inputTokens: inputTokensPerRequest, outputTokens: outputTokensPerRequest, multiplier }
}

function workloadDtoOf(workload: Workload): ModelPerformanceWorkloadDto {
  const shape = shapeOf(workload)
  return {
    id: workload.id,
    name: workload.name,
    requiredTier: workload.requiredTier,
    inputTokens: shape.inputTokens.toString(),
    outputTokens: shape.outputTokens.toString(),
    multiplier: shape.multiplier.toString(),
  }
}

function settingsError(field: string, message: string): ApplicationError {
  return new ApplicationError('INVALID_SCENARIO', message, [
    { path: `settings.${field}`, code: 'INVALID_SETTING', message },
  ])
}
