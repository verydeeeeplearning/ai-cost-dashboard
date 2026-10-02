import { isExampleOrganization } from '@/application/scenario/example-organization'
import type {
  AssumptionDto,
  BudgetVarianceDto,
  DecisionStatementDto,
  DecisionSummaryDto,
  HardwareTippingPointDto,
  RecommendedMixDto,
  SummaryKpisDto,
  SummaryPeriodDto,
  TippingPointDto,
  UnitCostDto,
} from '@/application/dtos/decision-summary'
import type { BudgetInput, ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto, toRatioDto } from '@/application/mappers/domain-dto'
import type { MoneyDisplay } from '@/application/mappers/money-display'
import { toComparabilityDto } from '@/application/mappers/mix-dto'
import { toThresholdResultDto } from '@/application/mappers/search-dto'
import { toMeasuredThroughputDto, toThroughputDto } from '@/application/mappers/throughput-dto'
import {
  assessAssumptions,
  outcomeOf,
  throughputAssessmentOf,
  throughputConditions,
  type AssumptionAssessment,
  type AssumptionOutcome,
} from '@/application/scenario/assumption-assessment'
import { baselineIdentityOf } from '@/application/scenario/baseline-identity'
import {
  listSavingsOpportunities,
  searchRecommendedMix,
} from '@/application/scenario/recommended-mix'
import {
  cheapestApiAt,
  crossoverBasisOf,
  crossoverOptionIssues,
  measuredThroughputAt,
  operatingCostsOf,
  type CrossoverBasis,
} from '@/application/scenario/crossover-basis'
import {
  comparabilityOf,
  evaluateMix,
  workloadCumulative,
  type MixEvaluation,
  type Selection,
} from '@/application/scenario/mix-evaluation'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { required } from '@/application/scenario/required'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import {
  isHardwareOption,
  workloadCurveOf,
  type ApiDeploymentOption,
  type DeploymentOption,
} from '@/domain/entities/deployment-option'
import { evaluateDecisionGate, type SubjectCost } from '@/domain/policies/decision-gate'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { compareWithBaseline } from '@/domain/services/baseline-comparison'
import { compareWithBudget } from '@/domain/services/budget-comparison'
import {
  findThroughputThreshold,
  monthlyCostsAt,
  type MonthlyCosts,
} from '@/domain/services/crossover'
import {
  composeDecisionStatement,
  DECISION_QUESTION_TYPES,
  type DecisionCondition,
  type DecisionStatement,
} from '@/domain/services/decision-statement'
import { calculateCostPerRequest, calculateMonthlyCostPerUser } from '@/domain/services/unit-cost'
import { UNCONFIRMED_CONDITION_CODES } from '@/domain/shared/reason-codes'
import type { CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { CostCalculation } from '@/domain/value-objects/evidence'
import { Money } from '@/domain/value-objects/money'

/**
 * 의사결정 요약 화면의 데이터를 만든다. 결정 질문(필요 예산, 배포 방식 선택, 비용 절감 기회)마다
 * 결론 표시 조건을 점검하고, 조건을 충족할 때만 권장 조합을 포함한 결론을 구성한다.
 * 필요 예산은 선택 조합만 확인하고, 나머지 두 질문은 선택 조합과 기준안을 함께 확인한다.
 */
export class ComposeDecisionSummary {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(input: ScenarioInput): Promise<Result<DecisionSummaryDto>> {
    return runUseCase(async () => composeSummary(await prepareScenario(input, this.dependencies)))
  }
}

/** 준비한 시나리오의 의사결정 요약을 만든다. 보고서도 이 함수로 요약을 만든다. */
export function composeSummary({ model, record, display }: PreparedScenario): DecisionSummaryDto {
  const { selection, baselineSelection } = model.input
  const selected = evaluateMix(model, selection, 'selected')
  const baseline = evaluateMix(model, baselineSelection, 'baseline')
  const processingSelection = selected.application?.input.selection ?? selection
  const impacts = selected.application?.scopes.flatMap(({ impacts }) => impacts) ?? []
  const originalWorkloadId = (id: string) =>
    (Object.hasOwn(selected.application?.origins ?? {}, id)
      ? selected.application?.origins[id]
      : undefined) ?? id
  const comparison = compareWithBaseline(selected.cumulative, baseline.cumulative)
  const comparability = comparabilityOf(
    model,
    [processingSelection, baselineSelection],
    record.inputHash,
  )
  const assessments = assessAssumptions(model, outcomeOf(model))
  const sensitivity = throughputSensitivityOf(model, assessments, selected)
  const statements = DECISION_QUESTION_TYPES.map((questionType) => {
    const comparesBaseline = questionType !== 'budget'
    const gate = evaluateDecisionGate({
      selectedCosts: [
        ...workloadCosts(model, selected),
        ...(comparesBaseline ? workloadCosts(model, baseline) : []),
      ],
      comparability: comparesBaseline
        ? comparability
        : comparabilityOf(model, [processingSelection], record.inputHash),
      workloadsWithoutQualityCondition: model.workloadsWithoutQualityCondition,
      throughputSensitiveOptions: comparesBaseline
        ? sensitivity.comparisonOptions
        : sensitivity.budgetOptions,
      approximatedThroughputOptions: approximatedOptionsIn(
        model,
        comparesBaseline ? [processingSelection, baselineSelection] : [processingSelection],
        selected.application?.origins,
      ),
      responseSpeedUnconfirmed: [
        ...responseSpeedUnconfirmedIn(
          model,
          comparesBaseline ? [processingSelection, baselineSelection] : [processingSelection],
        ),
        ...impacts.flatMap((impact) =>
          impact.code === 'RESPONSE_SPEED_UNCONFIRMED'
            ? [originalWorkloadId(impact.workloadId)]
            : [],
        ),
      ],
      qualityTierBelowRequired: impacts.flatMap((impact) =>
        impact.code === 'QUALITY_TIER_BELOW_REQUIRED'
          ? [originalWorkloadId(impact.workloadId)]
          : [],
      ),
      seatSubscriptionOptions: optionIdsOfKind(
        model,
        comparesBaseline ? [selection, baselineSelection] : [selection],
        'seat',
      ),
      unverifiedPriceReleases:
        model.release.verification === 'unverified' ? [model.release.releaseId] : [],
    })
    return toStatementDto(
      composeDecisionStatement({
        questionType,
        gate,
        selection: model.workloads.map(({ id }) => ({
          workloadId: id,
          optionId: required(selection[id], `selection.${id}`),
        })),
        total: selected.cumulative,
        conditions: gate.status === 'conditional' && comparesBaseline ? sensitivity.conditions : [],
        ...(comparesBaseline ? { baseline: comparison } : {}),
      }),
      display,
    )
  })
  const tippingPoint = tippingPointOf(model, display)
  const hardwareTippingPoints = hardwareTippingPointsOf(model, display)
  const recommendedMix = recommendedMixOf(model, selected, display)
  return deepFreeze({
    record,
    exampleOrganization: isExampleOrganization(model.input, model.release),
    statements,
    comparability: toComparabilityDto(comparability),
    workloadsWithoutQualityCondition: [...model.workloadsWithoutQualityCondition],
    budget: {
      periods: summaryPeriods(model, selected, display),
      cumulative: display.cost(selected.cumulative),
    },
    kpis: summaryKpis(model, selected, display),
    savings: {
      baseline: baselineIdentityOf(model),
      baselineCumulative: display.cost(baseline.cumulative),
      difference: display.cost(comparison.difference),
      changeRate: toRatioDto(comparison.changeRate),
    },
    ...(tippingPoint === undefined ? {} : { tippingPoint }),
    ...(hardwareTippingPoints === undefined ? {} : { hardwareTippingPoints }),
    assumptions: assessments.map((assessment) => toAssumptionDto(assessment, display)),
    ...(recommendedMix === undefined ? {} : { recommendedMix }),
    savingsOpportunities: listSavingsOpportunities(model, selected).map((item) => ({
      workloadId: item.workloadId,
      fromOptionId: item.fromOptionId,
      toOptionId: item.toOptionId,
      reduction: display.money(item.reduction),
    })),
  })
}

/** 추천 조합과 선택 조합의 차이다. 산정한 후보 조합이 없으면, 없다. */
function recommendedMixOf(
  model: ScenarioModel,
  selected: MixEvaluation,
  display: MoneyDisplay,
): RecommendedMixDto | undefined {
  const recommendation = searchRecommendedMix(model)
  if (recommendation === undefined) {
    return undefined
  }
  const current = model.input.selection
  return {
    selection: model.workloads.map(({ id }) => ({
      workloadId: id,
      optionId: required(recommendation.selection[id], `recommendation.${id}`),
    })),
    total: display.money(recommendation.total),
    differenceFromSelected: display.cost(
      compareWithBaseline(recommendation.evaluation.cumulative, selected.cumulative).difference,
    ),
    changes: model.workloads.flatMap(({ id }) => {
      const fromOptionId = required(current[id], `selection.${id}`)
      const toOptionId = required(recommendation.selection[id], `recommendation.${id}`)
      return fromOptionId === toOptionId ? [] : [{ workloadId: id, fromOptionId, toOptionId }]
    }),
    method: recommendation.method,
  }
}

/** 기간마다 선택 조합의 금액, 단위 비용, 기간별 예산 대비 차이를 정리한다. */
function summaryPeriods(
  model: ScenarioModel,
  selected: MixEvaluation,
  display: MoneyDisplay,
): SummaryPeriodDto[] {
  const { budget } = model.input
  return selected.result.tco.map((period) => {
    const { employees, months } = required(
      model.periods.find(({ periodId }) => periodId === period.periodId),
      `periods.${period.periodId}`,
    )
    const budgetAmount = budget?.mode === 'periods' ? budget.periods[period.periodId] : undefined
    return {
      periodId: period.periodId,
      total: display.cost(period.annual),
      cumulative: display.cost(period.cumulative),
      costPerUserPerMonth: toUnitCostDto(
        calculateMonthlyCostPerUser(period.annual, [{ users: employees, months }]),
        display,
      ),
      costPerRequest: toUnitCostDto(
        calculateCostPerRequest(period.annual, requestsIn(model, [period.periodId])),
        display,
      ),
      ...(budgetAmount === undefined
        ? {}
        : {
            budgetVariance: toBudgetVarianceDto(
              period.annual,
              moneyOf(model, budgetAmount),
              display,
            ),
          }),
    }
  })
}

/**
 * 전체 기간의 단위 비용과 누적 예산 대비 차이다. 1인당 월 비용은 기간별 직원 수를 기준으로 한다. 같은 직원이
 * 여러 업무를 사용할 수 있으므로 업무별 사용자 수를 더하면 사용자를 중복해서 세기 때문이다.
 */
function summaryKpis(
  model: ScenarioModel,
  selected: MixEvaluation,
  display: MoneyDisplay,
): SummaryKpisDto {
  const { budget } = model.input
  const periodIds = model.periods.map(({ periodId }) => periodId)
  return {
    costPerUserPerMonth: toUnitCostDto(
      calculateMonthlyCostPerUser(
        selected.cumulative,
        model.periods.map(({ employees, months }) => ({ users: employees, months })),
      ),
      display,
    ),
    costPerRequest: toUnitCostDto(
      calculateCostPerRequest(selected.cumulative, requestsIn(model, periodIds)),
      display,
    ),
    ...(budget === undefined
      ? {}
      : {
          budgetVariance: {
            mode: budget.mode,
            ...toBudgetVarianceDto(
              selected.cumulative,
              Money.of(totalBudget(budget), model.release.currency),
              display,
            ),
          },
        }),
  }
}

/** 기간들의 요청 수 합계다. 업무마다 기간 요청 수를 더한다. */
function requestsIn(model: ScenarioModel, periodIds: readonly string[]): Decimal {
  return model.demands
    .filter(({ periodId }) => periodIds.includes(periodId))
    .reduce((sum, { result }) => sum.plus(result.periodRequests), Decimal.ZERO)
}

/** 누적 예산이다. 기간별 예산이면 모든 기간의 합계다. */
function totalBudget(budget: BudgetInput): Decimal {
  return budget.mode === 'total'
    ? Decimal.parse(budget.total)
    : Object.values(budget.periods).reduce(
        (sum, amount) => sum.plus(Decimal.parse(amount)),
        Decimal.ZERO,
      )
}

function moneyOf(model: ScenarioModel, amount: string): Money {
  return Money.of(Decimal.parse(amount), model.release.currency)
}

function toUnitCostDto({ cost, evidence }: CostCalculation, display: MoneyDisplay): UnitCostDto {
  return { cost: display.cost(cost), evidence: toEvidenceDto(evidence) }
}

/**
 * 예산 대비 차이다. 예산 금액도 표시 통화로 환산한다. 예산은 기간별 비용 차트에서 비용과 같은 축에 표시하므로,
 * 입력 통화로 두면 한 차트 안에서 통화가 섞이기 때문이다. 입력 칸은 환산 전 금액을 사용한다.
 */
function toBudgetVarianceDto(
  forecast: CostValue,
  budget: Money,
  display: MoneyDisplay,
): BudgetVarianceDto {
  const comparison = compareWithBudget(forecast, budget)
  return {
    budget: display.money(budget),
    forecast: display.cost(forecast),
    variance: display.cost(comparison.variance),
    varianceRate: toRatioDto(comparison.varianceRate),
    evidence: toEvidenceDto(comparison.evidence),
  }
}

function workloadCosts(model: ScenarioModel, evaluation: MixEvaluation): SubjectCost[] {
  return model.workloads.map(({ id }) => ({
    subjectId: id,
    cost: workloadCumulative(evaluation.result, id, evaluation.application?.origins),
  }))
}

interface ThroughputSensitivity {
  /** 필요 예산이 처리량 가정에 따라 달라지는 선택 조합의 GPU 대안이다. */
  readonly budgetOptions: readonly string[]
  /** 선택 조합과 기준안의 우열이 처리량 가정에 따라 달라지는 GPU 대안이다. */
  readonly comparisonOptions: readonly string[]
  readonly conditions: readonly DecisionCondition[]
}

/**
 * 처리량이 추정값일 때 처리량 가정 범위가 결론에 주는 영향을 정리한다. 필요 예산은 누적 금액의 변화 폭이 0이 아니면,
 * 나머지 질문은 선택 조합과 기준안의 우열이 바뀌면, 처리량의 영향을 받는다. 대상은 공통 처리량을 사용하는 기준정보
 * GPU 대안이다. 하드웨어 대안은 업무별 측정 곡선을 사용하므로, 근사 처리량 사유(approximatedOptionsIn)로 표시한다.
 */
function throughputSensitivityOf(
  model: ScenarioModel,
  assessments: readonly AssumptionAssessment[],
  selected: MixEvaluation,
): ThroughputSensitivity {
  const selection = selected.application?.input.selection ?? model.input.selection
  const selectedIds = new Set(Object.values(selection))
  const options = selected.application?.input.options ?? model.options
  const throughput =
    model.throughput.source === 'estimated' ||
    options.some(
      (option) =>
        selectedIds.has(option.id) &&
        option.kind === 'gpu' &&
        option.capacity.throughput?.source === 'estimated',
    )
      ? throughputAssessmentOf(assessments)
      : undefined
  if (throughput === undefined) {
    return { budgetOptions: [], comparisonOptions: [], conditions: [] }
  }
  const { baselineSelection } = model.input
  const comparisonOptions = throughput.changesDecision
    ? commonThroughputOptionIds(model, [selection, baselineSelection])
    : []
  return {
    budgetOptions: isZeroCost(throughput.swing)
      ? []
      : commonThroughputOptionIds(model, [selection]),
    comparisonOptions,
    conditions: throughput.changesDecision
      ? throughputConditions(model, throughput, comparisonOptions)
      : [],
  }
}

/** 응답 속도 목표가 있지만 선택한 대안의 응답 속도를 확인하지 못한 업무다. 업무 입력 순서를 따른다. */
function responseSpeedUnconfirmedIn(
  model: ScenarioModel,
  selections: readonly Selection[],
): string[] {
  return model.workloads
    .filter((workload) =>
      selections.some((selection) => {
        const option = model.options.find(({ id }) => id === selection[workload.id])
        if (option === undefined) {
          return false
        }
        const eligibility = evaluateEligibility(workload, option)
        return (
          eligibility.eligible &&
          (eligibility.unconfirmed ?? []).some(
            ({ code }) => code === UNCONFIRMED_CONDITION_CODES.responseSpeed,
          )
        )
      }),
    )
    .map(({ id }) => id)
}

function gpuOptionIds(model: ScenarioModel, selections: readonly Selection[]): string[] {
  return optionIdsOfKind(model, selections, 'gpu')
}

/** 선택 조합에 포함된 GPU 대안 중 업무별 측정 곡선이 없어 공통 처리량을 사용하는 대안이다. */
function commonThroughputOptionIds(
  model: ScenarioModel,
  selections: readonly Selection[],
): string[] {
  return gpuOptionIds(model, selections).filter((optionId) => {
    const option = model.options.find(({ id }) => id === optionId)
    return option?.kind === 'gpu' && option.capacity.measured === undefined
  })
}

/**
 * 선택 조합에서 업무 길이와 측정 길이가 다른 곡선으로 GPU 수를 산정하는 하드웨어 대안이다. 대안을 선택한 업무의
 * 곡선만 확인하며, 대안 순서를 따른다.
 */
function approximatedOptionsIn(
  model: ScenarioModel,
  selections: readonly Selection[],
  origins: Readonly<Record<string, string>> = {},
): string[] {
  return model.options
    .filter((option) =>
      selections.some((selection) =>
        Object.entries(selection).some(([id, optionId]) => {
          if (option.kind !== 'gpu' || optionId !== option.id) {
            return false
          }
          const { measured } = option.capacity
          const origin = (Object.hasOwn(origins, id) ? origins[id] : undefined) ?? id
          return measured !== undefined && workloadCurveOf(measured, origin)?.approximated === true
        }),
      ),
    )
    .map(({ id }) => id)
}

/** 선택 조합에 포함된 대안 중 해당 종류의 대안 ID다. 기준정보의 대안 순서를 따른다. */
function optionIdsOfKind(
  model: ScenarioModel,
  selections: readonly Selection[],
  kind: DeploymentOption['kind'],
): string[] {
  const selectedIds = new Set(selections.flatMap((selection) => Object.values(selection)))
  return model.options
    .filter((option) => option.kind === kind && selectedIds.has(option.id))
    .map(({ id }) => id)
}

function isZeroCost(cost: CostValue): boolean {
  return cost.status === 'calculated' && cost.value.isZero()
}

/**
 * 결론이 달라지는 GPU 처리량이다. 선택 조합의 공통 처리량 GPU 임대 대안(없으면, 기준정보의 전환 지점 기본 대안)과
 * 같은 등급의 API 대안 중 월 비용이 가장 낮은 대안을, 사용량이 있는 마지막 기간의 월 사용량에서 비교한다.
 * 하드웨어 대안은 공통 처리량 가정과 관계없이 측정 곡선을 사용하므로, hardwareTippingPointsOf로 따로 계산한다.
 */
function tippingPointOf(model: ScenarioModel, display: MoneyDisplay): TippingPointDto | undefined {
  const defaults = model.release.defaults.crossover
  const selfHostOptionId = [
    ...commonThroughputOptionIds(model, [model.input.selection]),
    defaults.selfHostOptionId,
  ].find((optionId) => crossoverOptionIssues(model, optionId).length === 0)
  if (selfHostOptionId === undefined) {
    return undefined
  }
  const basis = crossoverBasisOf(model, selfHostOptionId, operatingCostsOf(defaults.operatingCosts))
  if (basis === undefined) {
    return undefined
  }
  const point = comparisonPointOf(basis)
  return {
    selfHostOptionId: basis.selfHost.id,
    apiOptionId: point.api.id,
    periodId: point.usage.periodId,
    monthlyTokens: point.usage.monthlyTokens.toString(),
    throughput: toThroughputDto(model.throughput),
    operatingCostPerMonth: display.cost(basis.operatingCostPerMonth),
    result: thresholdOf(model, basis, point, display),
  }
}

/**
 * 하드웨어 대안별 전환 조건이다. 대안마다 전환 지점 분석의 기준(같은 등급의 API 대안, 측정 곡선을 적용한 업무의
 * 사용량)을 만들고, 사용량이 있는 마지막 기간의 월 사용량에서 입력한 가격의 처리량 임계값과 측정 곡선의 월 비용을
 * 계산한다. 같은 등급의 API 대안이 없거나 사용량이 없는 대안은 제외하고, 하드웨어 대안이 없으면, 값이 없다.
 */
function hardwareTippingPointsOf(
  model: ScenarioModel,
  display: MoneyDisplay,
): HardwareTippingPointDto[] | undefined {
  const hardware = model.options.filter(isHardwareOption)
  if (hardware.length === 0) {
    return undefined
  }
  const operatingCosts = operatingCostsOf(model.release.defaults.crossover.operatingCosts)
  return hardware.flatMap((option) => {
    const basis =
      crossoverOptionIssues(model, option.id).length === 0
        ? crossoverBasisOf(model, option.id, operatingCosts)
        : undefined
    if (basis === undefined) {
      return []
    }
    const point = comparisonPointOf(basis)
    const { selfHost, inputShare, usageMix } = basis
    const costs = monthlyCostsAt(
      { api: point.api, selfHost, inputShare, usageMix },
      point.usage.monthlyTokens,
    )
    const measured = measuredThroughputAt(basis)
    return [
      {
        optionId: option.id,
        apiOptionId: point.api.id,
        periodId: point.usage.periodId,
        monthlyTokens: point.usage.monthlyTokens.toString(),
        ...(measured === undefined ? {} : { measured: toMeasuredThroughputDto(measured) }),
        selfHostCost: display.cost(costs.selfHost),
        apiCost: display.cost(costs.api),
        operatingCostPerMonth: display.cost(basis.operatingCostPerMonth),
        status: tippingStatusOf(costs),
        result: thresholdOf(model, basis, point, display),
      },
    ]
  })
}

/** 사용량이 있는 마지막 기간의 월 사용량과 해당 월 사용량에서 월 비용이 가장 낮은 같은 등급의 API 대안이다. */
interface ComparisonPoint {
  readonly usage: CrossoverBasis['usagePresets'][number]
  readonly api: ApiDeploymentOption
}

function comparisonPointOf(basis: CrossoverBasis): ComparisonPoint {
  const usage = required(
    basis.usagePresets.findLast(({ monthlyTokens }) => monthlyTokens.isPositive()),
    'usagePresets',
  )
  return { usage, api: cheapestApiAt(basis, usage.monthlyTokens) }
}

/** 비교 사용량에서 자체 운영 월 비용이 API 월 비용 이하가 되는 최소 GPU당 월 처리량이다. */
function thresholdOf(
  model: ScenarioModel,
  basis: CrossoverBasis,
  { usage, api }: ComparisonPoint,
  display: MoneyDisplay,
): TippingPointDto['result'] {
  const { thresholdStep, maxThroughput } = model.release.defaults.crossover
  return toThresholdResultDto(
    findThroughputThreshold({
      api,
      selfHost: basis.selfHost,
      inputShare: basis.inputShare,
      usageMix: basis.usageMix,
      monthlyTokens: usage.monthlyTokens,
      step: thresholdStep,
      maxThroughput,
    }),
    display,
  )
}

/** 자체 운영 월 비용이 API 월 비용 이하이면, 충족이다. 비용 2개 중 1개라도 산정하지 못했으면, 미확인이다. */
function tippingStatusOf({ selfHost, api }: MonthlyCosts): HardwareTippingPointDto['status'] {
  if (selfHost.status !== 'calculated' || api.status !== 'calculated') {
    return 'unknown'
  }
  return selfHost.value.compare(api.value) <= 0 ? 'met' : 'not_met'
}

function toStatementDto(statement: DecisionStatement, display: MoneyDisplay): DecisionStatementDto {
  const { recommendation } = statement
  const baseline = recommendation?.baseline
  return {
    questionType: statement.questionType,
    status: statement.status,
    ...(recommendation === undefined
      ? {}
      : {
          recommendation: {
            selection: recommendation.selection.map((item) => ({ ...item })),
            total: display.money(recommendation.total),
            ...(baseline === undefined
              ? {}
              : {
                  baseline: {
                    difference: display.money(baseline.difference),
                    ...(baseline.changeRate === undefined
                      ? {}
                      : { changeRate: baseline.changeRate.toString() }),
                  },
                }),
          },
        }),
    conditions: statement.conditions.map((condition) => ({ ...condition })),
    reasons: statement.reasons.map(({ code, subjects }) => ({ code, subjects: [...subjects] })),
  }
}

function toAssumptionDto(assessment: AssumptionAssessment, display: MoneyDisplay): AssumptionDto {
  const { range } = assessment
  const outcome = ({ total, preference }: AssumptionOutcome) => ({
    total: display.cost(total),
    preferred: preference,
  })
  return {
    assumptionId: range.assumptionId,
    label: range.label,
    note: range.note,
    ...(range.sourceRef === undefined ? {} : { sourceRef: range.sourceRef }),
    low: outcome(assessment.low),
    base: outcome(assessment.base),
    high: outcome(assessment.high),
    swing: display.cost(assessment.swing),
    changesDecision: assessment.changesDecision,
  }
}
