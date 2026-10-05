import type { CostValueDto, PeriodDto } from '@/application/dtos/common'
import type {
  DecisionConditionDto,
  DecisionReasonDto,
  DecisionStatementDto,
  DecisionSummaryDto,
} from '@/application/dtos/decision-summary'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import { COPY } from '@/presentation/copy'
import { baselineName } from './baseline-name'
import {
  costStatusLabel,
  formatMagnitude,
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
  readonly savings: Pick<
    DecisionSummaryDto['savings'],
    'baselineCumulative' | 'difference' | 'changeRate'
  >
  /** 기준안의 표시 이름이다. 예를 들어 'Closed API 전면 사용'이다. */
  readonly baselineName: string
  /** 결론 문장의 주어다. 지정하지 않으면 '업무별로 선택한 배포 방식 조합'이다. */
  readonly subject?: string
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
  const optionName = (optionId: string) =>
    overview.options.find((item) => item.optionId === optionId)?.name ?? optionId
  return {
    periods: overview.periods,
    workloadName: (workloadId) =>
      overview.workloads.find((item) => item.workloadId === workloadId)?.name ?? workloadId,
    optionName,
    budget: summary.budget,
    savings: summary.savings,
    baselineName: baselineName(summary.savings.baseline, optionName),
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
        : recommendationHeadline(statement.questionType, recommendation, range, context),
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
  context: StatementContext,
): string {
  const total = formatMoney(recommendation.total)
  const { baseline } = recommendation
  if (questionType === 'budget') {
    return COPY.statement.budget(range, total)
  }
  if (baseline === undefined) {
    return questionType === 'savings'
      ? COPY.statement.savingsUnknown(range)
      : COPY.statement.mix(range, total, context.subject)
  }
  const amount = Number(baseline.difference.amount)
  const difference = formatMagnitude(baseline.difference)
  const rate =
    baseline.changeRate === undefined ? '' : formatPercent(baseline.changeRate.replace(/^-/, ''))
  if (questionType === 'deployment_mix') {
    return COPY.statement.mixWithBaseline(
      range,
      total,
      context.baselineName,
      difference,
      rate,
      amount < 0 ? COPY.statement.lower : COPY.statement.higher,
      context.subject,
    )
  }
  if (amount === 0) {
    return COPY.statement.savingsSame(range)
  }
  return amount < 0
    ? COPY.statement.savingsLower(range, context.baselineName, difference, rate)
    : COPY.statement.savingsHigher(range, context.baselineName, difference, rate)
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

/** 사유 문장이다. 사유 대상은 사유 코드에 따라 업무 ID, 대안 ID, 비교 조건 문제 코드, 릴리스 ID 중 하나다. */
function reasonText(reason: DecisionReasonDto, context: StatementContext): string {
  const { reasons, comparabilityIssues } = COPY.statement
  const names = (name: (subject: string) => string) => reason.subjects.map(name).join(', ')
  switch (reason.code) {
    case 'INCOMPLETE_COST':
    case 'QUALITY_CONDITION_MISSING':
    case 'RESPONSE_SPEED_UNCONFIRMED':
      return reasons[reason.code](names(context.workloadName))
    case 'ESTIMATED_THROUGHPUT':
    case 'THROUGHPUT_APPROXIMATED':
    case 'SEAT_USAGE_LIMIT':
      return reasons[reason.code](names(context.optionName))
    case 'NOT_COMPARABLE':
      return reasons.NOT_COMPARABLE(names((code) => comparabilityIssues[code] ?? code))
    case 'PRICE_UNVERIFIED':
      return reasons.PRICE_UNVERIFIED()
    default:
      return `${reason.code}: ${reason.subjects.join(', ')}`
  }
}
