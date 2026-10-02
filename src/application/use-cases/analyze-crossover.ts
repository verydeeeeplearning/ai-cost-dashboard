import type { CrossoverSettings, CrossoverViewDto } from '@/application/dtos/crossover-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError, type FieldIssue, type Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import {
  toCrossoverResultDto,
  toThresholdResultDto,
  toUsageRankingDto,
} from '@/application/mappers/search-dto'
import { toMeasuredThroughputDto, toThroughputDto } from '@/application/mappers/throughput-dto'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import {
  cheapestApiAt,
  CROSSOVER_OPTION_PATH,
  crossoverBasisOf,
  crossoverOptionIssues,
  logSpacedTokens,
  measuredThroughputAt,
  operatingCostsOf,
  type CrossoverBasis,
} from '@/application/scenario/crossover-basis'
import {
  normalizeDecimal,
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { buildScenarioModel } from '@/application/scenario/scenario-model'
import { decimalIssues, issue, MIN_THROUGHPUT } from '@/application/scenario/scenario-validation'
import {
  apiMonthlyCostDetailAt,
  compareMonthlyCosts,
  findCrossover,
  findThroughputThreshold,
  monthlyCostsAt,
  selfHostMonthlyCostAt,
  selfHostMonthlyCostDetailAt,
  type MonthlyCostDetail,
} from '@/domain/services/crossover'
import { Decimal } from '@/domain/value-objects/decimal'

/**
 * 사용량별 전환 지점 화면의 데이터를 만든다. 자체 운영 대안과 같은 등급의 API 대안의 월 비용 곡선,
 * 전환 지점, 선택한 사용량의 처리량 임계값을 계산 엔진으로 계산한다.
 */
export class AnalyzeCrossover {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(
    input: ScenarioInput,
    settings: CrossoverSettings = {},
  ): Promise<Result<CrossoverViewDto>> {
    return runUseCase(async () => {
      const prepared = await prepareScenario(input, this.dependencies, {
        validate: () => settingsIssues(settings),
        validateModel: (model) =>
          crossoverOptionIssues(
            model,
            settings.selfHostOptionId ?? model.release.defaults.crossover.selfHostOptionId,
            settings.apiOptionId,
          ),
        extraInput: (release) => normalizedSettings(settings, release),
      })
      return crossoverView(prepared, settings)
    })
  }
}

/** 조작 값의 형식을 검사한다. 자체 운영 대안은 하드웨어 대안의 품질 등급이 필요하므로, 계산 모델로 검사한다. */
function settingsIssues(settings: CrossoverSettings): FieldIssue[] {
  const decimal = (
    text: string | undefined,
    field: keyof CrossoverSettings,
    range: Parameters<typeof decimalIssues>[2],
  ) => (text === undefined ? [] : decimalIssues(text, `crossover.${field}`, range))
  return [
    ...decimal(settings.tokensPerGpuPerMonth, 'tokensPerGpuPerMonth', { min: MIN_THROUGHPUT }),
    ...decimal(settings.operatingCostPerMonth, 'operatingCostPerMonth', { min: Decimal.ZERO }),
    ...decimal(settings.monthlyTokens, 'monthlyTokens', { positive: true }),
  ]
}

/**
 * 입력 해시에 넣을 조작 값이다. 값을 비웠거나 기본 대안을 지정한 조작 값은 계산을 바꾸지 않으므로 제외한다.
 * 조작 값이 모두 기본값이면 null이므로 다른 화면과 같은 계산 실행 ID를 사용한다.
 */
function normalizedSettings(settings: CrossoverSettings, release: ScopedRelease) {
  const decimal = (text: string | undefined) => (text === undefined ? null : normalizeDecimal(text))
  const { selfHostOptionId } = settings
  const normalized = {
    ...(settings.apiOptionId === undefined ? {} : { apiOptionId: settings.apiOptionId }),
    ...(settings.workloadId === undefined ? {} : { workloadId: settings.workloadId }),
    selfHostOptionId:
      selfHostOptionId === undefined ||
      selfHostOptionId === release.defaults.crossover.selfHostOptionId
        ? null
        : selfHostOptionId,
    tokensPerGpuPerMonth: decimal(settings.tokensPerGpuPerMonth),
    operatingCostPerMonth: decimal(settings.operatingCostPerMonth),
    monthlyTokens: decimal(settings.monthlyTokens),
  }
  return Object.values(normalized).every((value) => value === null) ? null : normalized
}

function crossoverView(
  { release, model: scenarioModel, record, display }: PreparedScenario,
  settings: CrossoverSettings,
): CrossoverViewDto {
  const defaults = release.defaults.crossover
  const model =
    settings.tokensPerGpuPerMonth === undefined
      ? scenarioModel
      : buildScenarioModel(
          scenarioModel.input,
          release,
          { throughput: Decimal.parse(settings.tokensPerGpuPerMonth) },
          scenarioModel.hardware,
        )
  const basis = crossoverBasisOf(
    model,
    settings.selfHostOptionId ?? defaults.selfHostOptionId,
    operatingCostsOf(
      defaults.operatingCosts,
      settings.operatingCostPerMonth === undefined
        ? undefined
        : Decimal.parse(settings.operatingCostPerMonth),
    ),
    settings,
  )
  if (basis === undefined) {
    throw new ApplicationError(
      'INVALID_SCENARIO',
      '자체 운영 대안을 사용할 수 있는 업무의 사용량이 없다.',
      [issue(CROSSOVER_OPTION_PATH, 'NO_USAGE', '대안을 사용할 수 있는 업무의 사용량이 없다')],
    )
  }
  const monthlyTokens =
    settings.monthlyTokens === undefined
      ? defaultUsage(basis, defaults.minMonthlyTokens)
      : Decimal.parse(settings.monthlyTokens)
  const { selfHost, apiOptions, inputShare, usageMix } = basis
  const apiCostAt = (api: CrossoverBasis['apiOptions'][number], tokens: Decimal) =>
    monthlyCostsAt({ api, selfHost, inputShare, usageMix }, tokens).api
  const chartTokens = logSpacedTokens(
    defaults.minMonthlyTokens,
    defaults.maxMonthlyTokens,
    defaults.chartPoints,
  )
  const thresholdApi = cheapestApiAt(basis, monthlyTokens)
  const measured = measuredThroughputAt(basis)
  const atUsage: { readonly optionId: string; readonly detail: MonthlyCostDetail }[] = [
    ...apiOptions.map((api) => ({
      optionId: api.id,
      detail: apiMonthlyCostDetailAt(api, inputShare, monthlyTokens, usageMix),
    })),
    {
      optionId: selfHost.id,
      detail: selfHostMonthlyCostDetailAt(selfHost, monthlyTokens, usageMix),
    },
  ]
  return deepFreeze({
    record,
    tier: selfHost.qualityTier,
    selfHostOptionId: selfHost.id,
    selfHostCandidates: model.options
      .filter(({ id }) => crossoverOptionIssues(model, id).length === 0)
      .map(({ id }) => id),
    apiOptionIds: apiOptions.map(({ id }) => id),
    workloadIds: [...basis.workloadIds],
    responseTargets: usageMix.flatMap(({ key, responseTarget }) =>
      responseTarget === undefined
        ? []
        : [{ workloadId: key, interactivity: responseTarget.interactivity.toString() }],
    ),
    usagePresets: basis.usagePresets.map((preset) => ({
      periodId: preset.periodId,
      label: preset.label,
      monthlyTokens: preset.monthlyTokens.toString(),
    })),
    monthlyTokens: monthlyTokens.toString(),
    inputShare: inputShare.toString(),
    range: {
      minMonthlyTokens: defaults.minMonthlyTokens.toString(),
      maxMonthlyTokens: defaults.maxMonthlyTokens.toString(),
    },
    throughput: toThroughputDto(model.throughput),
    ...(measured === undefined ? {} : { measured: toMeasuredThroughputDto(measured) }),
    operatingCostPerMonth: display.cost(basis.operatingCostPerMonth),
    series: [
      ...apiOptions.map((api) => ({
        optionId: api.id,
        kind: 'api' as const,
        points: chartTokens.map((tokens) => ({
          monthlyTokens: tokens.toString(),
          cost: display.cost(apiCostAt(api, tokens)),
        })),
      })),
      {
        optionId: selfHost.id,
        kind: 'gpu' as const,
        points: chartTokens.map((tokens) => ({
          monthlyTokens: tokens.toString(),
          cost: display.cost(selfHostMonthlyCostAt(selfHost, tokens, usageMix)),
        })),
      },
    ],
    costsAtUsage: atUsage.map(({ optionId, detail }) => ({
      optionId,
      cost: display.cost(detail.cost),
      ...(detail.sizing?.status === 'calculated'
        ? { provisionedGpus: detail.sizing.provisionedGpus.toString() }
        : {}),
      evidence: detail.evidence.map(toEvidenceDto),
    })),
    ranking: toUsageRankingDto(
      compareMonthlyCosts(
        atUsage.map(({ optionId, detail }) => ({ key: optionId, cost: detail.cost })),
      ),
      display,
    ),
    crossovers: apiOptions.map((api) => ({
      apiOptionId: api.id,
      result: toCrossoverResultDto(
        findCrossover({
          api,
          selfHost,
          inputShare,
          usageMix,
          minMonthlyTokens: defaults.minMonthlyTokens,
          maxMonthlyTokens: defaults.maxMonthlyTokens,
        }),
        display,
      ),
    })),
    threshold: {
      apiOptionId: thresholdApi.id,
      result: toThresholdResultDto(
        findThroughputThreshold({
          api: thresholdApi,
          selfHost,
          inputShare,
          usageMix,
          monthlyTokens,
          step: defaults.thresholdStep,
          maxThroughput: defaults.maxThroughput,
        }),
        display,
      ),
    },
  })
}

/** 기본 사용량은 마지막 기간의 사용량이다. 마지막 기간의 사용량이 0이면 사용량 범위의 최솟값이다. */
function defaultUsage(basis: CrossoverBasis, minimum: Decimal): Decimal {
  const last = basis.usagePresets.at(-1)?.monthlyTokens ?? Decimal.ZERO
  return last.isPositive() ? last : minimum
}
