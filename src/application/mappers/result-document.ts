import type { CostValueDto, MoneyDto, RatioDto } from '@/application/dtos/common'
import type {
  AssumptionDto,
  AssumptionOutcomeDto,
  BudgetVarianceDto,
  DecisionStatementDto,
  DecisionSummaryDto,
  TippingPointDto,
} from '@/application/dtos/decision-summary'
import type { ComparabilityIssueDto, MixTotalsDto, MixViewDto } from '@/application/dtos/mix-view'
import type { ReportDto } from '@/application/dtos/report'
import {
  RESULT_DOCUMENT_FORMAT,
  RESULT_DOCUMENT_VERSION,
  DECISION_RESULT_DOCUMENT_VERSION,
  type ResultDecisionEvidenceDto,
  type ResultAmountDto,
  type ResultAssumptionDto,
  type ResultBudgetDto,
  type ResultBudgetVarianceDto,
  type ResultComparabilityIssueDto,
  type ResultCostDto,
  type ResultDecisionDto,
  type ResultDocumentDto,
  type ResultMixTotalsDto,
  type ResultMoneyDto,
  type ResultRatioDto,
  type ResultTippingPointDto,
  type ResultWorkloadDto,
} from '@/application/dtos/result-document'
import {
  DECISION_SCENARIO_SCHEMA_VERSION,
  scenarioSchemaVersionOf,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import type { PreparedScenario } from '@/application/scenario/prepare-scenario'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import type { WorkloadOverviewDto } from '@/application/dtos/scenario-overview'
import { required } from '@/application/scenario/required'
import { deepFreeze } from './deep-freeze'
import { compareText } from './canonical-json'

/**
 * 보고서 읽기 모델을 JSON 결과 문서로 옮긴다. 금액은 보고서와 같은 표시 통화이며, 산정하지 못한 금액은 null과
 * 사유 코드로 기록한다. 시나리오 입력은 복사해 기록하므로, 호출한 쪽의 입력 객체를 동결하지 않는다.
 */
export function toResultDocument(report: ReportDto, scenario: ScenarioInput): ResultDocumentDto {
  const { record, currency, overview, summary, mix } = report
  const optionNameOf = (optionId: string) =>
    required(
      overview.options.find((option) => option.optionId === optionId),
      `options.${optionId}`,
    ).name
  const document = {
    format: RESULT_DOCUMENT_FORMAT,
    version: RESULT_DOCUMENT_VERSION,
    record: {
      runId: record.runId,
      inputHash: record.inputHash,
      engineVersion: record.engineVersion,
      releaseId: record.releaseId,
      releaseTitle: record.releaseTitle,
      priceAsOf: record.priceAsOf,
      verification: record.verification,
    },
    currency: {
      calculation: currency.calculation,
      display: currency.display,
      exchangeRate: currency.exchangeRate ?? null,
    },
    scenario: JSON.parse(
      JSON.stringify(
        scenarioSchemaVersionOf(scenario) === DECISION_SCENARIO_SCHEMA_VERSION
          ? normalizeStoredScenarioInput(scenario)
          : scenario,
      ),
    ) as ScenarioInput,
    workloadSet: { id: overview.workloadSet.id, name: overview.workloadSet.name },
    periods: overview.periods.map(({ periodId, label, months, employees }) => ({
      periodId,
      label,
      months,
      employees,
    })),
    workloads: overview.workloads.map((workload) => workloadOf(workload, mix, optionNameOf)),
    selected: totalsOf(mix.selected, optionNameOf),
    baseline: totalsOf(mix.baseline, optionNameOf),
    comparison: {
      difference: costOf(mix.difference),
      changeRate: ratioOf(mix.changeRate),
      comparable: mix.comparability.comparable,
      issues: mix.comparability.issues.map(issueOf),
    },
    decisions: summary.statements.map(decisionOf),
    unitCosts: {
      costPerUserPerMonth: costOf(summary.kpis.costPerUserPerMonth.cost),
      costPerRequest: costOf(summary.kpis.costPerRequest.cost),
      periods: summary.budget.periods.map((period) => ({
        periodId: period.periodId,
        costPerUserPerMonth: costOf(period.costPerUserPerMonth.cost),
        costPerRequest: costOf(period.costPerRequest.cost),
      })),
    },
    budget: budgetOf(summary),
    assumptions: summary.assumptions.map(assumptionOf),
    tippingPoint: summary.tippingPoint === undefined ? null : tippingPointOf(summary.tippingPoint),
    ...(report.hardware === undefined ? {} : { hardware: report.hardware }),
    knownIssues: overview.knownIssues.map(({ id, title, detail, refs }) => ({
      id,
      title,
      detail,
      refs: [...refs],
    })),
  } as const
  return deepFreeze(
    scenarioSchemaVersionOf(scenario) === DECISION_SCENARIO_SCHEMA_VERSION
      ? {
          ...document,
          version: DECISION_RESULT_DOCUMENT_VERSION,
          decisionEvidence: required(report.decisionEvidence, 'decisionEvidence'),
        }
      : { ...document, version: RESULT_DOCUMENT_VERSION },
  )
}

/** 표시된 조합의 실제 비용 근거를 옮긴다. 가격을 다시 조회하거나 재평가하지 않는다. */
export function toResultDecisionEvidence(
  prepared: PreparedScenario,
  report: ReportDto,
): ResultDecisionEvidenceDto {
  const options = new Map(prepared.model.options.map((row) => [row.id, row]))
  const sources = new Map(prepared.release.options.map((row) => [row.id, row]))
  const selections = [
    ['selected', report.mix.selected],
    ['baseline', report.mix.baseline],
  ] as const
  return {
    apiOptions: (prepared.model.input.apiOptions ?? [])
      .toSorted((left, right) => compareText(left.id, right.id))
      .map((row) => ({
        optionId: row.id,
        modelId: row.modelId,
        sourceOptionId: row.sourceOptionId,
        modelRevisionId:
          prepared.release.modelRevisions?.find((item) => item.modelId === row.modelId)
            ?.modelRevisionId ?? null,
      })),
    priceApplications: selections.flatMap(([selection, mix]) =>
      mix.periods.flatMap((period) =>
        period.options.flatMap((item) => {
          const option = options.get(item.optionId)
          if (option?.kind !== 'api') return []
          const sourceOptionId = option.sourceOptionId ?? option.id
          const source = sources.get(sourceOptionId)
          return item.directCosts.map((direct) => {
            const priceIds = new Set(
              direct.evidence.inputs
                .filter((row) => row.name === 'priceRevisionId')
                .map((row) => row.value),
            )
            return {
              selection,
              periodId: period.periodId,
              workloadId: direct.workloadId,
              optionId: option.id,
              sourceOptionId,
              resolvedPrices:
                option.priceSelection?.revisions.filter((row) => priceIds.has(row.id)) ?? [],
              staticPriceReferences:
                source?.kind === 'api' ? (source.priceReferences ?? null) : null,
              evidence: direct.evidence,
              costStatus: direct.cost.status,
            }
          })
        }),
      ),
    ),
    processingBranches: selections.flatMap(([selection, mix]) =>
      mix.processingBranches === undefined
        ? mix.periods.flatMap((period) =>
            period.options.flatMap((item) =>
              item.workloadIds.map((workloadId) => {
                const demand = required(
                  prepared.model.demands.find(
                    (row) => row.workloadId === workloadId && row.periodId === period.periodId,
                  ),
                  `demands.${workloadId}.${period.periodId}`,
                )
                const option = options.get(item.optionId)
                const source = sources.get(
                  option?.kind === 'api' ? (option.sourceOptionId ?? option.id) : item.optionId,
                )
                return {
                  selection,
                  periodId: period.periodId,
                  workloadId,
                  optionId: item.optionId,
                  modelId:
                    option?.kind === 'api'
                      ? (option.modelId ??
                        option.priceSelection?.query.modelId ??
                        (source?.kind === 'api' ? (source.priceReferences?.modelId ?? null) : null))
                      : null,
                  monthlyInputTokens: demand.result.monthly.input.toString(),
                  monthlyOutputTokens: demand.result.monthly.output.toString(),
                }
              }),
            ),
          )
        : mix.processingBranches.map((branch) => {
            const option = options.get(branch.optionId)
            const source = sources.get(
              option?.kind === 'api' ? (option.sourceOptionId ?? option.id) : branch.optionId,
            )
            return {
              ...branch,
              cost: costOf(branch.cost),
              selection,
              modelId:
                option?.kind === 'api'
                  ? (option.modelId ??
                    option.priceSelection?.query.modelId ??
                    (source?.kind === 'api' ? (source.priceReferences?.modelId ?? null) : null))
                  : null,
            }
          }),
    ),
    adoptedImprovements:
      normalizeStoredScenarioInput(prepared.model.input).adoptedImprovements ?? null,
    modelPerformance: prepared.modelPerformance ?? [],
  }
}

/** 선택 칸과 기준안 칸은 입력 검사에서 업무 조건을 충족한 칸이므로 항상 금액이 있다. */
function workloadOf(
  workload: WorkloadOverviewDto,
  mix: MixViewDto,
  optionNameOf: (optionId: string) => string,
): ResultWorkloadDto {
  const cells = mix.cells.filter((cell) => cell.workloadId === workload.workloadId)
  const selected = required(
    cells.find((cell) => cell.selected),
    `selection.${workload.workloadId}`,
  )
  const baseline = required(
    cells.find((cell) => cell.baseline),
    `baselineSelection.${workload.workloadId}`,
  )
  return {
    workloadId: workload.workloadId,
    name: workload.name,
    optionId: selected.optionId,
    optionName:
      new Set(
        mix.selected.processingBranches
          ?.filter((branch) => branch.originalWorkloadId === workload.workloadId)
          .map((branch) => branch.optionId),
      ).size > 1
        ? '여러 처리 경로'
        : optionNameOf(selected.optionId),
    baselineOptionId: baseline.optionId,
    baselineOptionName: optionNameOf(baseline.optionId),
    periods: required(selected.periods, `cells.${workload.workloadId}.periods`).map(
      ({ periodId, cost }) => ({ periodId, cost: costOf(cost) }),
    ),
    cumulative: costOf(required(selected.cumulative, `cells.${workload.workloadId}.cumulative`)),
  }
}

function totalsOf(
  totals: MixTotalsDto,
  optionNameOf: (optionId: string) => string,
): ResultMixTotalsDto {
  return {
    periods: totals.periods.map(({ periodId, total, cumulative }) => ({
      periodId,
      total: costOf(total),
      cumulative: costOf(cumulative),
    })),
    options: totals.options.map(({ optionId, workloadIds, cumulative }) => ({
      optionId,
      name: optionNameOf(optionId),
      workloadIds: [...workloadIds],
      cumulative: costOf(cumulative),
    })),
    cumulative: costOf(totals.cumulative),
  }
}

function issueOf(issue: ComparabilityIssueDto): ResultComparabilityIssueDto {
  return {
    code: issue.code,
    optionId: issue.optionId ?? null,
    missingComponents: [...(issue.missingComponents ?? [])],
    entries: (issue.entries ?? []).map(({ optionId, value }) => ({ optionId, value })),
  }
}

function decisionOf(statement: DecisionStatementDto): ResultDecisionDto {
  const { recommendation } = statement
  const baseline = recommendation?.baseline
  return {
    questionType: statement.questionType,
    status: statement.status,
    recommendation:
      recommendation === undefined
        ? null
        : {
            selection: recommendation.selection.map(({ workloadId, optionId }) => ({
              workloadId,
              optionId,
            })),
            total: moneyOf(recommendation.total),
            baseline:
              baseline === undefined
                ? null
                : {
                    difference: moneyOf(baseline.difference),
                    changeRate: baseline.changeRate ?? null,
                  },
          },
    conditions: statement.conditions.map(({ code, subjectId, value }) => ({
      code,
      subjectId,
      value,
    })),
    reasons: statement.reasons.map(({ code, subjects }) => ({ code, subjects: [...subjects] })),
  }
}

/** 누적 예산 대비 차이와, 기간별 예산을 입력했을 때의 기간별 차이다. 예산을 입력하지 않았으면 null이다. */
function budgetOf(summary: DecisionSummaryDto): ResultBudgetDto | null {
  const variance = summary.kpis.budgetVariance
  if (variance === undefined) {
    return null
  }
  return {
    mode: variance.mode,
    ...varianceOf(variance),
    periods: summary.budget.periods.flatMap(({ periodId, budgetVariance }) =>
      budgetVariance === undefined ? [] : [{ periodId, ...varianceOf(budgetVariance) }],
    ),
  }
}

function varianceOf(variance: BudgetVarianceDto): ResultBudgetVarianceDto {
  return {
    budget: moneyOf(variance.budget),
    forecast: costOf(variance.forecast),
    variance: costOf(variance.variance),
    varianceRate: ratioOf(variance.varianceRate),
  }
}

function assumptionOf(assumption: AssumptionDto): ResultAssumptionDto {
  const outcomeOf = ({ total, preferred }: AssumptionOutcomeDto) => ({
    total: costOf(total),
    preferred,
  })
  return {
    assumptionId: assumption.assumptionId,
    label: assumption.label,
    note: assumption.note,
    sourceRef: assumption.sourceRef ?? null,
    low: outcomeOf(assumption.low),
    base: outcomeOf(assumption.base),
    high: outcomeOf(assumption.high),
    swing: costOf(assumption.swing),
    changesDecision: assumption.changesDecision,
  }
}

function tippingPointOf(point: TippingPointDto): ResultTippingPointDto {
  const { throughput } = point
  return {
    selfHostOptionId: point.selfHostOptionId,
    apiOptionId: point.apiOptionId,
    periodId: point.periodId,
    monthlyTokens: point.monthlyTokens,
    throughput: {
      tokensPerGpuPerMonth: throughput.tokensPerGpuPerMonth,
      source: throughput.source,
      sourceRef: throughput.sourceRef ?? null,
      measuredAt: throughput.measuredAt ?? null,
    },
    operatingCostPerMonth: costOf(point.operatingCostPerMonth),
    result: searchResultOf(point.result),
  }
}

/** 처리량 임계값의 탐색 결과다. 찾지 못했으면, 금액을 null로 두고, 사유 코드를 기록한다. */
export function searchResultOf(result: TippingPointDto['result']): ResultTippingPointDto['result'] {
  return result.status === 'found'
    ? {
        status: result.status,
        tokensPerGpuPerMonth: result.tokensPerGpuPerMonth,
        selfHostCost: moneyOf(result.selfHostCost),
        apiCost: moneyOf(result.apiCost),
        reasonCode: null,
        missingFields: [],
      }
    : {
        status: result.status,
        tokensPerGpuPerMonth: null,
        selfHostCost: null,
        apiCost: null,
        reasonCode: result.reasonCode,
        missingFields: result.status === 'unknown' ? [...result.missingFields] : [],
      }
}

/**
 * 비용 값을 문서 형식으로 옮긴다. 산정하지 못한 금액은 0으로 채우지 않고 null로 두며, 확인된 부분합은 합계 전체가
 * 아니므로 amount가 아니라 knownPartial에 기록한다.
 */
export function costOf(cost: CostValueDto): ResultCostDto {
  switch (cost.status) {
    case 'calculated':
      return {
        status: cost.status,
        amount: cost.value.amount,
        currency: cost.value.currency,
        original: amountOf(cost.value.original),
        reasonCode: null,
        missingFields: [],
        knownPartial: null,
      }
    case 'unknown':
      return {
        status: cost.status,
        amount: null,
        currency: null,
        original: null,
        reasonCode: cost.reasonCode,
        missingFields: [...cost.missingFields],
        knownPartial: cost.knownPartial === undefined ? null : moneyOf(cost.knownPartial),
      }
    case 'not_applicable':
      return {
        status: cost.status,
        amount: null,
        currency: null,
        original: null,
        reasonCode: cost.reasonCode,
        missingFields: [],
        knownPartial: null,
      }
  }
}

export function moneyOf(money: MoneyDto): ResultMoneyDto {
  return {
    amount: money.amount,
    currency: money.currency,
    original: amountOf(money.original),
  }
}

function amountOf(money: MoneyDto | undefined): ResultAmountDto | null {
  return money === undefined ? null : { amount: money.amount, currency: money.currency }
}

function ratioOf(ratio: RatioDto): ResultRatioDto {
  return ratio.status === 'calculated'
    ? { status: ratio.status, value: ratio.value, reasonCode: null }
    : { status: ratio.status, value: null, reasonCode: ratio.reasonCode }
}
