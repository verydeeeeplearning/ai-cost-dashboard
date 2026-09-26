import type {
  AssumptionDto,
  BudgetVarianceDto,
  DecisionStatementDto,
  DecisionSummaryDto,
  SummaryKpisDto,
  SummaryPeriodDto,
  TippingPointDto,
  UnitCostDto,
} from '@/application/dtos/decision-summary'
import type { BudgetInput, ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import {
  toCostValueDto,
  toEvidenceDto,
  toMoneyDto,
  toRatioDto,
} from '@/application/mappers/domain-dto'
import { toComparabilityDto } from '@/application/mappers/mix-dto'
import { toThresholdResultDto } from '@/application/mappers/search-dto'
import { toThroughputDto } from '@/application/mappers/throughput-dto'
import {
  assessAssumptions,
  outcomeOf,
  throughputAssessmentOf,
  throughputConditions,
  type AssumptionAssessment,
  type AssumptionOutcome,
} from '@/application/scenario/assumption-assessment'
import {
  cheapestApiAt,
  crossoverBasisOf,
  crossoverOptionIssues,
  operatingCostsOf,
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
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import { evaluateDecisionGate, type SubjectCost } from '@/domain/policies/decision-gate'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { compareWithBaseline } from '@/domain/services/baseline-comparison'
import { compareWithBudget } from '@/domain/services/budget-comparison'
import { findThroughputThreshold } from '@/domain/services/crossover'
import {
  composeDecisionStatement,
  DECISION_QUESTION_TYPES,
  type DecisionCondition,
  type DecisionStatement,
} from '@/domain/services/decision-statement'
import { calculateCostPerRequest, calculateMonthlyCostPerUser } from '@/domain/services/unit-cost'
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

function composeSummary({ model, record }: PreparedScenario): DecisionSummaryDto {
  const { selection, baselineSelection } = model.input
  const selected = evaluateMix(model, selection)
  const baseline = evaluateMix(model, baselineSelection)
  const comparison = compareWithBaseline(selected.cumulative, baseline.cumulative)
  const comparability = comparabilityOf(model, [selection, baselineSelection], record.inputHash)
  const assessments = assessAssumptions(model, outcomeOf(model))
  const sensitivity = throughputSensitivityOf(model, assessments)
  const statements = DECISION_QUESTION_TYPES.map((questionType) => {
    const comparesBaseline = questionType !== 'budget'
    const gate = evaluateDecisionGate({
      selectedCosts: [
        ...workloadCosts(model, selected),
        ...(comparesBaseline ? workloadCosts(model, baseline) : []),
      ],
      comparability: comparesBaseline
        ? comparability
        : comparabilityOf(model, [selection], record.inputHash),
      workloadsWithoutQualityCondition: model.workloadsWithoutQualityCondition,
      throughputSensitiveOptions: comparesBaseline
        ? sensitivity.comparisonOptions
        : sensitivity.budgetOptions,
      responseSpeedUnconfirmed: responseSpeedUnconfirmedIn(
        model,
        comparesBaseline ? [selection, baselineSelection] : [selection],
      ),
      seatSubscriptionOptions: optionIdsOfKind(
        model,
        comparesBaseline ? [selection, baselineSelection] : [selection],
        'seat',
      ),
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
    )
  })
  const tippingPoint = tippingPointOf(model)
  return deepFreeze({
    record,
    statements,
    comparability: toComparabilityDto(comparability),
    workloadsWithoutQualityCondition: [...model.workloadsWithoutQualityCondition],
    budget: {
      periods: summaryPeriods(model, selected),
      cumulative: toCostValueDto(selected.cumulative),
    },
    kpis: summaryKpis(model, selected),
    savings: {
      baselineCumulative: toCostValueDto(baseline.cumulative),
      difference: toCostValueDto(comparison.difference),
      changeRate: toRatioDto(comparison.changeRate),
    },
    ...(tippingPoint === undefined ? {} : { tippingPoint }),
    assumptions: assessments.map(toAssumptionDto),
  })
}

/** 기간마다 선택 조합의 금액, 단위 비용, 기간별 예산 대비 차이를 정리한다. */
function summaryPeriods(model: ScenarioModel, selected: MixEvaluation): SummaryPeriodDto[] {
  const { budget } = model.input
  return selected.result.tco.map((period) => {
    const { employees, months } = required(
      model.periods.find(({ periodId }) => periodId === period.periodId),
      `periods.${period.periodId}`,
    )
    const budgetAmount = budget?.mode === 'periods' ? budget.periods[period.periodId] : undefined
    return {
      periodId: period.periodId,
      total: toCostValueDto(period.annual),
      cumulative: toCostValueDto(period.cumulative),
      costPerUserPerMonth: toUnitCostDto(
        calculateMonthlyCostPerUser(period.annual, [{ users: employees, months }]),
      ),
      costPerRequest: toUnitCostDto(
        calculateCostPerRequest(period.annual, requestsIn(model, [period.periodId])),
      ),
      ...(budgetAmount === undefined
        ? {}
        : { budgetVariance: toBudgetVarianceDto(period.annual, moneyOf(model, budgetAmount)) }),
    }
  })
}

/**
 * 전체 기간의 단위 비용과 누적 예산 대비 차이다. 1인당 월 비용은 기간별 직원 수를 기준으로 한다. 같은 직원이
 * 여러 업무를 사용할 수 있으므로 업무별 사용자 수를 더하면 사용자를 중복해서 세기 때문이다.
 */
function summaryKpis(model: ScenarioModel, selected: MixEvaluation): SummaryKpisDto {
  const { budget } = model.input
  const periodIds = model.periods.map(({ periodId }) => periodId)
  return {
    costPerUserPerMonth: toUnitCostDto(
      calculateMonthlyCostPerUser(
        selected.cumulative,
        model.periods.map(({ employees, months }) => ({ users: employees, months })),
      ),
    ),
    costPerRequest: toUnitCostDto(
      calculateCostPerRequest(selected.cumulative, requestsIn(model, periodIds)),
    ),
    ...(budget === undefined
      ? {}
      : {
          budgetVariance: {
            mode: budget.mode,
            ...toBudgetVarianceDto(
              selected.cumulative,
              Money.of(totalBudget(budget), model.release.currency),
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

function toUnitCostDto({ cost, evidence }: CostCalculation): UnitCostDto {
  return { cost: toCostValueDto(cost), evidence: toEvidenceDto(evidence) }
}

function toBudgetVarianceDto(forecast: CostValue, budget: Money): BudgetVarianceDto {
  const comparison = compareWithBudget(forecast, budget)
  return {
    budget: toMoneyDto(budget),
    forecast: toCostValueDto(forecast),
    variance: toCostValueDto(comparison.variance),
    varianceRate: toRatioDto(comparison.varianceRate),
    evidence: toEvidenceDto(comparison.evidence),
  }
}

function workloadCosts(model: ScenarioModel, evaluation: MixEvaluation): SubjectCost[] {
  return model.workloads.map(({ id }) => ({
    subjectId: id,
    cost: workloadCumulative(evaluation.result, id),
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
 * 나머지 질문은 선택 조합과 기준안의 우열이 바뀌면 처리량의 영향을 받는다.
 */
function throughputSensitivityOf(
  model: ScenarioModel,
  assessments: readonly AssumptionAssessment[],
): ThroughputSensitivity {
  const throughput =
    model.throughput.source === 'estimated' ? throughputAssessmentOf(assessments) : undefined
  if (throughput === undefined) {
    return { budgetOptions: [], comparisonOptions: [], conditions: [] }
  }
  const { selection, baselineSelection } = model.input
  const comparisonOptions = throughput.changesDecision
    ? gpuOptionIds(model, [selection, baselineSelection])
    : []
  return {
    budgetOptions: isZeroCost(throughput.swing) ? [] : gpuOptionIds(model, [selection]),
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
        return eligibility.eligible && (eligibility.unconfirmed ?? []).length > 0
      }),
    )
    .map(({ id }) => id)
}

function gpuOptionIds(model: ScenarioModel, selections: readonly Selection[]): string[] {
  return optionIdsOfKind(model, selections, 'gpu')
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
 * 결론이 달라지는 GPU 처리량이다. 선택 조합의 GPU 임대 대안(없으면 기준정보의 전환 지점 기본 대안)과
 * 같은 등급의 API 대안 중 월 비용이 가장 낮은 대안을, 사용량이 있는 마지막 기간의 월 사용량에서 비교한다.
 */
function tippingPointOf(model: ScenarioModel): TippingPointDto | undefined {
  const { release } = model
  const defaults = release.defaults.crossover
  const selfHostOptionId = [
    ...gpuOptionIds(model, [model.input.selection]),
    defaults.selfHostOptionId,
  ].find((optionId) => crossoverOptionIssues(release, optionId).length === 0)
  if (selfHostOptionId === undefined) {
    return undefined
  }
  const basis = crossoverBasisOf(model, selfHostOptionId, operatingCostsOf(defaults.operatingCosts))
  if (basis === undefined) {
    return undefined
  }
  const usage = required(
    basis.usagePresets.findLast(({ monthlyTokens }) => monthlyTokens.isPositive()),
    'usagePresets',
  )
  const api = cheapestApiAt(basis, usage.monthlyTokens)
  return {
    selfHostOptionId: basis.selfHost.id,
    apiOptionId: api.id,
    periodId: usage.periodId,
    monthlyTokens: usage.monthlyTokens.toString(),
    throughput: toThroughputDto(model.throughput),
    operatingCostPerMonth: toCostValueDto(basis.operatingCostPerMonth),
    result: toThresholdResultDto(
      findThroughputThreshold({
        api,
        selfHost: basis.selfHost,
        inputShare: basis.inputShare,
        usageMix: basis.usageMix,
        monthlyTokens: usage.monthlyTokens,
        step: defaults.thresholdStep,
        maxThroughput: defaults.maxThroughput,
      }),
    ),
  }
}

function toStatementDto(statement: DecisionStatement): DecisionStatementDto {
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
            total: toMoneyDto(recommendation.total),
            ...(baseline === undefined
              ? {}
              : {
                  baseline: {
                    difference: toMoneyDto(baseline.difference),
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

function toAssumptionDto(assessment: AssumptionAssessment): AssumptionDto {
  const { range } = assessment
  const outcome = ({ total, preference }: AssumptionOutcome) => ({
    total: toCostValueDto(total),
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
    swing: toCostValueDto(assessment.swing),
    changesDecision: assessment.changesDecision,
  }
}
