import type { MoneyDto } from '@/application/dtos/common'
import { MODEL_WEIGHTS, type CatalogModelDto } from '@/application/dtos/model-catalog'
import type {
  ApplicableOptionDto,
  ModelPerformanceMissingDto,
  ModelPerformancePointDto,
  ModelPerformanceSettings,
  ModelPerformanceViewDto,
  ModelPerformanceWorkloadDto,
  TierInversionDto,
} from '@/application/dtos/model-performance-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, type Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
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
import { evaluateEligibility } from '@/domain/policies/eligibility'
import {
  blendedPricePerMillion,
  paretoFrontier,
  qualityPerCost,
  requestCost,
  type RequestShape,
} from '@/domain/services/model-performance'
import { Decimal } from '@/domain/value-objects/decimal'
import { compareQualityTiers, meetsQualityTier } from '@/domain/value-objects/quality-tier'
import { ListModelCatalog } from './list-model-catalog'

export interface CompareModelPerformanceDependencies extends ScenarioDependencies {
  readonly catalogs: ModelCatalogRepository
  readonly performance: ModelPerformanceRepository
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
    return runUseCase(async () => {
      const metric = settings.metric ?? 'eci'
      if (!MODEL_PERFORMANCE_METRIC_IDS.includes(metric)) {
        throw settingsError('metric', `모델 성능 지표가 아니다: ${String(metric)}`)
      }
      const { weights } = settings
      if (weights !== undefined && !MODEL_WEIGHTS.includes(weights)) {
        throw settingsError('weights', `가중치 공개 조건이 아니다: ${String(weights)}`)
      }
      const [{ model: scenario, release }, catalog, snapshot] = await Promise.all([
        prepareScenario(input, this.dependencies),
        this.catalog(input.releaseId),
        this.dependencies.performance.getSnapshot(),
      ])
      const workload =
        settings.workloadId === undefined
          ? scenario.workloads[0]
          : scenario.workloads.find(({ id }) => id === settings.workloadId)
      if (workload === undefined) {
        throw settingsError('workloadId', `시나리오에 없는 업무다: ${settings.workloadId ?? ''}`)
      }
      const selectedOptionId = input.selection[workload.id]
      const shape = shapeOf(workload)
      const scored: ScoredModel[] = []
      const missing: ModelPerformanceMissingDto[] = []
      for (const model of catalog.filter(
        (item) => weights === undefined || item.weights === weights,
      )) {
        const result = scoreModel(model, snapshot, metric, shape, {
          workload,
          options: scenario.options,
          selectedOptionId,
        })
        if ('reason' in result) {
          missing.push(result)
        } else {
          scored.push(result)
        }
      }
      const meets = (item: ScoredModel) =>
        meetsQualityTier(item.model.qualityTier, workload.requiredTier)
      const frontier = frontierOf(scored)
      const eligibleFrontier = frontierOf(scored.filter(meets))
      const ordered = scored.toSorted(
        (left, right) =>
          right.score.value.compare(left.score.value) ||
          (left.blended ?? Decimal.ZERO).compare(right.blended ?? Decimal.ZERO),
      )
      return deepFreeze({
        source: { ...snapshot.source, snapshotId: snapshot.snapshotId },
        price: {
          releaseId: release.releaseId,
          title: release.title,
          priceAsOf: release.priceAsOf,
          currency: release.currency,
        },
        workloads: scenario.workloads.map(workloadDtoOf),
        workloadId: workload.id,
        metrics: snapshot.metrics,
        metric,
        ...(weights === undefined ? {} : { weights }),
        ...(selectedOptionId === undefined ? {} : { selectedOptionId }),
        points: ordered.map((item) => ({
          ...item.point,
          onFrontier: frontier.has(item.model.id),
          meetsRequiredTier: meets(item),
          onEligibleFrontier: eligibleFrontier.has(item.model.id),
        })),
        missing,
        tierInversions: tierInversionsOf(ordered),
      })
    })
  }

  private async catalog(releaseId: string): Promise<readonly CatalogModelDto[]> {
    const result = await new ListModelCatalog(this.dependencies).execute({ releaseId })
    if (!result.ok) {
      throw new ApplicationError(result.error.code, result.error.message, result.error.issues)
    }
    return result.value.models
  }
}

interface ScoreContext {
  readonly workload: Workload
  readonly options: readonly DeploymentOption[]
  readonly selectedOptionId: string | undefined
}

function scoreModel(
  model: CatalogModelDto,
  snapshot: ModelPerformanceSnapshot,
  metric: ModelPerformanceMetricId,
  shape: RequestShape,
  context: ScoreContext,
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
  const price = model.listPrice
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
      selected: context.selectedOptionId !== undefined && optionIds.has(context.selectedOptionId),
      applicableOptions: applicableOptionsOf(optionIds, context),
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

/** 업무 조건을 충족하는 API 대안 중 모델을 사용하는 대안이다. 시나리오의 대안 순서다. */
function applicableOptionsOf(
  optionIds: ReadonlySet<string>,
  { workload, options }: ScoreContext,
): ApplicableOptionDto[] {
  return options
    .filter(
      (option) =>
        option.kind === 'api' &&
        optionIds.has(option.id) &&
        evaluateEligibility(workload, option).eligible,
    )
    .map(({ id, name }) => ({ optionId: id, name }))
}

/**
 * 낮은 등급 모델의 지수가 높은 등급 모델보다 높은 쌍이다. 두 모델에 신뢰 구간이 있으면, 낮은 등급 모델의 하한이
 * 높은 등급 모델의 상한보다 높은 쌍만 포함한다. 결과는 지수 순서(낮은 등급 모델 기준)다.
 */
function tierInversionsOf(ordered: readonly ScoredModel[]): TierInversionDto[] {
  const inversions: TierInversionDto[] = []
  for (const lower of ordered) {
    for (const higher of ordered) {
      if (compareQualityTiers(lower.model.qualityTier, higher.model.qualityTier) >= 0) continue
      const lowerBound = lower.score.low ?? lower.score.value
      const upperBound = higher.score.high ?? higher.score.value
      if (lowerBound.compare(upperBound) > 0) {
        inversions.push({ lowerTier: tierModelOf(lower), higherTier: tierModelOf(higher) })
      }
    }
  }
  return inversions
}

function tierModelOf({ model }: ScoredModel) {
  return { modelId: model.id, name: model.name, qualityTier: model.qualityTier }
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
