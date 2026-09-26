import type { CostValueDto, PeriodDto } from '@/application/dtos/common'
import type {
  DecisionConditionDto,
  DecisionReasonDto,
  DecisionStatementDto,
  DecisionSummaryDto,
} from '@/application/dtos/decision-summary'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { COPY } from '@/presentation/copy'
import {
  costStatusLabel,
  formatMoney,
  formatPercent,
  formatTokens,
  periodRangeLabel,
} from './format'

/** 결론 문장을 만드는 데 필요한 이름과 금액이다. */
export interface StatementContext {
  readonly periods: readonly PeriodDto[]
  readonly workloadName: (workloadId: string) => string
  readonly optionName: (optionId: string) => string
  readonly budget: DecisionSummaryDto['budget']
  readonly savings: DecisionSummaryDto['savings']
}

/** 화면에 표시할 결론이다. 문장은 구조화된 결론 항목과 규칙 템플릿으로 만들고 LLM을 사용하지 않는다. */
export interface StatementText {
  readonly status: string
  readonly headline: string
  /** 업무별 선택이다. 결론을 표시할 때만 있다. */
  readonly selection: readonly string[]
  readonly conditions: readonly string[]
  readonly reasons: readonly string[]
}

export function statementContextOf(
  summary: DecisionSummaryDto,
  overview: ScenarioOverviewDto,
): StatementContext {
  return {
    periods: overview.periods,
    workloadName: (workloadId) =>
      overview.workloads.find((item) => item.workloadId === workloadId)?.name ?? workloadId,
    optionName: (optionId) =>
      overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
    budget: summary.budget,
    savings: summary.savings,
  }
}

export function statementText(
  statement: DecisionStatementDto,
  context: StatementContext,
): StatementText {
  const range = periodRangeLabel(context.periods)
  const { recommendation } = statement
  return {
    status: COPY.statement.status[statement.status] ?? statement.status,
    headline:
      recommendation === undefined
        ? comparisonHeadline(statement, context, range)
        : recommendationHeadline(statement.questionType, recommendation, range),
    selection:
      recommendation === undefined
        ? []
        : recommendation.selection.map(({ workloadId, optionId }) =>
            COPY.statement.selectionItem(
              context.workloadName(workloadId),
              context.optionName(optionId),
            ),
          ),
    conditions: statement.conditions.map((condition) => conditionText(condition, context)),
    reasons: statement.reasons.map((reason) => reasonText(reason, context)),
  }
}

function recommendationHeadline(
  questionType: DecisionStatementDto['questionType'],
  recommendation: NonNullable<DecisionStatementDto['recommendation']>,
  range: string,
): string {
  const total = formatMoney(recommendation.total)
  const { baseline } = recommendation
  if (questionType === 'budget') {
    return COPY.statement.budget(range, total)
  }
  if (baseline === undefined) {
    return questionType === 'savings'
      ? COPY.statement.savingsUnknown(range)
      : COPY.statement.mix(range, total)
  }
  const amount = Number(baseline.difference.amount)
  const difference = formatMoney({
    ...baseline.difference,
    amount: baseline.difference.amount.replace(/^-/, ''),
  })
  const rate =
    baseline.changeRate === undefined ? '' : formatPercent(baseline.changeRate.replace(/^-/, ''))
  if (questionType === 'deployment_mix') {
    return COPY.statement.mixWithBaseline(
      range,
      total,
      difference,
      rate,
      amount < 0 ? COPY.statement.lower : COPY.statement.higher,
    )
  }
  if (amount === 0) {
    return COPY.statement.savingsSame(range)
  }
  return amount < 0
    ? COPY.statement.savingsLower(range, difference, rate)
    : COPY.statement.savingsHigher(range, difference, rate)
}

/** 결론을 표시하지 않을 때의 비교 결과 문장이다. 미산정 금액은 금액 대신 상태로 표시한다. */
function comparisonHeadline(
  statement: DecisionStatementDto,
  context: StatementContext,
  range: string,
): string {
  const selected = costText(context.budget.cumulative)
  if (statement.questionType === 'budget') {
    return COPY.statement.comparisonBudget(range, selected)
  }
  return COPY.statement.comparisonBaseline(
    selected,
    costText(context.savings.baselineCumulative),
    range,
  )
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated' ? formatMoney(cost.value) : costStatusLabel(cost.status)
}

function conditionText(condition: DecisionConditionDto, context: StatementContext): string {
  const templates: Readonly<Record<string, (value: string, subject: string) => string>> =
    COPY.statement.conditions
  const template = templates[condition.code]
  const subject = context.optionName(condition.subjectId)
  return template === undefined
    ? `${condition.code}: ${condition.value}(${subject})`
    : template(formatTokens(condition.value), subject)
}

function reasonText(reason: DecisionReasonDto, context: StatementContext): string {
  const { reasons, comparabilityIssues } = COPY.statement
  const join = (names: readonly string[]) => names.join(', ')
  switch (reason.code) {
    case 'INCOMPLETE_COST':
      return reasons.INCOMPLETE_COST(join(reason.subjects.map(context.workloadName)))
    case 'QUALITY_CONDITION_MISSING':
      return reasons.QUALITY_CONDITION_MISSING(join(reason.subjects.map(context.workloadName)))
    case 'ESTIMATED_THROUGHPUT':
      return reasons.ESTIMATED_THROUGHPUT(join(reason.subjects.map(context.optionName)))
    case 'RESPONSE_SPEED_UNCONFIRMED':
      return reasons.RESPONSE_SPEED_UNCONFIRMED(join(reason.subjects.map(context.workloadName)))
    case 'SEAT_USAGE_LIMIT':
      return reasons.SEAT_USAGE_LIMIT(join(reason.subjects.map(context.optionName)))
    case 'NOT_COMPARABLE':
      return reasons.NOT_COMPARABLE(
        join(reason.subjects.map((code) => comparabilityIssues[code] ?? code)),
      )
    default:
      return `${reason.code}: ${join(reason.subjects)}`
  }
}
