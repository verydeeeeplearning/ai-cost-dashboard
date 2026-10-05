import type { CostValueDto, MoneyDto, RatioDto } from '@/application/dtos/common'
import type { ReportDto, ResultCurrencyDto } from '@/application/dtos/report'
import { EXPERIMENT_SETTING_KEYS, type ExperimentKind } from '@/application/dtos/scenario-input'
import { COPY, PRICING_CONDITION_LABELS } from '@/presentation/copy'
import { assumptionDecisionOf } from './assumption-decision'
import {
  changeRateText,
  costStatusLabel,
  formatMoney,
  formatMoneyFull,
  groupDigits,
  periodSpanLabel,
  reasonText,
  savingsText,
} from './format'
import { statementContextOf, statementText, type StatementText } from './statement-text'
import {
  summaryEvidence,
  type KpiEvidenceTarget,
  type SummaryEvidenceTarget,
  type SummaryLabels,
} from './summary-evidence'
import { tippingPointText } from './tipping-text'
import { cellEvidence, type TotalsEvidenceView } from './totals-evidence'
import { assumptionRangeOf } from './assumption-range'

// 인쇄용 보고서의 표시 데이터다. 보고서는 문서로 읽으므로 금액을 줄이지 않고 전체 금액으로 표기한다.

/**
 * 결론과 핵심 지표를 만드는 데 필요한 보고서 자료다. 요약 화면의 발표 보기도 같은 자료(요약과 시나리오 개요)로 임원 요약을
 * 만든다.
 */
export type ReportSource = Pick<ReportDto, 'summary' | 'overview' | 'decisionEvidence'> & {
  /** 결론 문장의 주어다. 요약 화면의 발표 보기가 추천 조합 기준으로 표시하면 '추천 조합'을 지정한다. */
  readonly subject?: string
}

/** 이름과 값의 쌍이다. 계산 기준과 핵심 지표 목록에 사용한다. */
export interface ReportItem {
  readonly label: string
  readonly value: string
  /** 값이 긴 항목이다. 핵심 지표 목록에서 한 행 전체를 사용한다. */
  readonly wide?: boolean
  /** 금액의 근거 보기 대상과 버튼 이름이다. 화면에서만 사용하고 인쇄하지 않는다. */
  readonly evidence?: { readonly target: KpiEvidenceTarget; readonly label: string }
}

/** 보고서 화면의 근거 보기 대상이다. 요약 화면의 대상과 업무 행이다. */
export type ReportEvidenceTarget = SummaryEvidenceTarget | { readonly workloadId: string }

export interface ReportEvidenceLabels extends SummaryLabels {
  readonly workload: (workloadId: string) => string
}

/**
 * 보고서 금액의 근거다. 지표와 기간별 비용은 같은 계산 결과로 만든 요약 화면의 근거와 같고, 업무 행은 선택한 대안에서
 * 그 업무에 배분한 기간별 금액의 근거다.
 */
export function reportEvidence(
  report: ReportDto,
  target: ReportEvidenceTarget,
  labels: ReportEvidenceLabels,
): TotalsEvidenceView {
  if (typeof target === 'object' && 'workloadId' in target) {
    const selected = report.mix.cells.find(
      (cell) => cell.workloadId === target.workloadId && cell.selected,
    )
    return cellEvidence(report.mix, target.workloadId, selected?.optionId ?? '', labels)
  }
  return summaryEvidence(report.summary, report.mix, target, labels)
}

/** 금액 표기 방식이다. full은 전체 금액, compact는 요약 화면과 같은 세 자리 유효숫자다. */
export type ReportMoneyStyle = 'full' | 'compact'

const moneyText = (money: MoneyDto, style: ReportMoneyStyle) =>
  style === 'compact' ? formatMoney(money) : formatMoneyFull(money)

/**
 * 보고서의 금액 문자열이다. 산정하지 못한 금액은 금액 대신 상태와 사유를 표기하고, 미산정 합계 중 확인된 부분합은
 * 합계와 구분해 표기한다. 핵심 지표는 compact로 줄여 표기하고, 기간별·업무별 표와 가정 표는 전체 금액으로 표기한다.
 */
export function reportCostText(cost: CostValueDto, style: ReportMoneyStyle = 'full'): string {
  if (cost.status === 'calculated') {
    return moneyText(cost.value, style)
  }
  const text = `${costStatusLabel(cost.status)}(${reasonText(cost)})`
  return cost.status === 'unknown' && cost.knownPartial !== undefined
    ? `${text} · ${COPY.knownPartial(moneyText(cost.knownPartial, style))}`
    : text
}

/** 차이 금액 문자열이다. 증가는 + 부호를 붙이고, 산정하지 못한 차이는 상태와 사유를 표기한다. */
export function reportDeltaText(cost: CostValueDto, style: ReportMoneyStyle = 'full'): string {
  const text = reportCostText(cost, style)
  return cost.status === 'calculated' && Number(cost.value.amount) > 0 ? `+${text}` : text
}

/** 계산 기준이다. 업무 묶음, 기간, 기준정보 버전, 가격 기준, 검증 상태, 단가 조건, 표시 통화, 계산 실행 기록이다. */
export function reportBasis(report: ReportDto): readonly ReportItem[] {
  const { record, overview, currency } = report
  const copy = COPY.reportPage.basis
  return [
    { label: copy.workloadSet, value: overview.workloadSet.name },
    {
      label: copy.periods,
      value: overview.periods
        .map(({ label, months, employees }) =>
          copy.period(label, groupDigits(months), groupDigits(employees)),
        )
        .join(', '),
    },
    { label: copy.release, value: copy.releaseValue(record.releaseTitle, record.releaseId) },
    { label: copy.priceAsOf, value: record.priceAsOf },
    {
      label: copy.verification,
      value: record.verification === 'verified' ? COPY.record.verified : COPY.record.unverified,
    },
    {
      label: copy.pricingCondition,
      value: PRICING_CONDITION_LABELS[overview.pricingCondition] ?? overview.pricingCondition,
    },
    { label: copy.currency, value: currencyText(currency) },
    { label: copy.runId, value: record.runId },
    { label: copy.engineVersion, value: record.engineVersion },
  ]
}

/** 표시 통화와 적용 환율이다. 환율은 반올림하지 않고 기준정보나 입력의 자릿수로 표기한다. */
function currencyText(currency: ResultCurrencyDto): string {
  const copy = COPY.reportPage.currency
  const { exchangeRate } = currency
  if (exchangeRate === undefined) {
    return copy.source(currency.display)
  }
  const rateOf = (value: string) =>
    copy.rate(currency.calculation, groupDigits(value), currency.display)
  const { reference, selected } = exchangeRate
  if (selected !== undefined)
    return copy.selected(
      currency.display,
      rateOf(exchangeRate.value),
      copy.provider[selected.provider as keyof typeof copy.provider] ?? selected.provider,
      selected.asOf,
      selected.revisionId,
      rateOf(reference.value),
      reference.asOf,
      reference.sourceRef,
    )
  return exchangeRate.userInput
    ? copy.user(
        currency.display,
        rateOf(exchangeRate.value),
        rateOf(reference.value),
        reference.asOf,
        reference.sourceRef,
      )
    : copy.reference(
        currency.display,
        rateOf(exchangeRate.value),
        reference.asOf,
        reference.sourceRef,
      )
}

/** 핵심 지표다. 선택 조합과 기준안의 누적 비용, 기준안 대비 차이, 단위 비용, 예산 대비 차이다. */
export function reportKpis(report: ReportSource): readonly ReportItem[] {
  const { summary, overview } = report
  const copy = COPY.reportPage.kpis
  const span = periodSpanLabel(overview.periods)
  const variance = summary.kpis.budgetVariance
  const totals = COPY.totalsEvidence
  const { baselineName } = statementContextOf(summary, overview)
  return [
    {
      label: copy.selected(span, report.subject),
      value: reportCostText(summary.budget.cumulative, 'compact'),
      evidence: { target: 'selected', label: totals.selectedButton(report.subject) },
    },
    {
      label: copy.baseline(baselineName, span),
      value: reportCostText(summary.savings.baselineCumulative, 'compact'),
      evidence: { target: 'baseline', label: totals.baselineButton },
    },
    {
      label: copy.difference(baselineName),
      value: differenceText(summary.savings.difference, summary.savings.changeRate),
      wide: true,
      evidence: { target: 'difference', label: totals.differenceButton },
    },
    {
      label: copy.perUser,
      value: reportCostText(summary.kpis.costPerUserPerMonth.cost),
      evidence: { target: 'perUser', label: COPY.kpi.perUserButton },
    },
    {
      label: copy.perRequest,
      value: reportCostText(summary.kpis.costPerRequest.cost),
      evidence: { target: 'perRequest', label: COPY.kpi.perRequestButton },
    },
    ...(variance === undefined
      ? []
      : [
          {
            label: copy.budget,
            // 차이를 산정하지 못하면 전망도 같은 사유로 산정하지 못했으므로, 사유를 반복하지 않고 예산 금액만 덧붙인다.
            value:
              variance.variance.status === 'calculated'
                ? copy.budgetValue(
                    reportDeltaText(variance.variance, 'compact'),
                    formatMoney(variance.budget),
                    reportCostText(variance.forecast, 'compact'),
                  )
                : copy.budgetUnknownValue(
                    reportDeltaText(variance.variance, 'compact'),
                    formatMoney(variance.budget),
                  ),
            wide: true,
            evidence: { target: 'budget', label: COPY.kpi.budgetButton } as const,
          },
        ]),
  ]
}

/** 기준안 대비 차이와 증감률이다. 차이를 산정하지 못하면 증감률도 같은 사유이므로 차이의 상태와 사유만 표기한다. */
function differenceText(difference: CostValueDto, changeRate: RatioDto): string {
  return difference.status === 'calculated'
    ? COPY.reportPage.kpis.differenceValue(
        reportDeltaText(difference, 'compact'),
        changeRateText(changeRate),
      )
    : reportDeltaText(difference, 'compact')
}

/** 기간 하나의 비용이다. 예산과 예산 대비 차이는 기간별 예산을 입력했을 때만 있다. */
export interface ReportPeriodRow {
  readonly periodId: string
  readonly label: string
  readonly total: string
  readonly cumulative: string
  readonly baseline: string
  readonly perUser: string
  readonly perRequest: string
  readonly budget: string | undefined
  readonly variance: string | undefined
}

export function reportPeriodRows(report: ReportDto): readonly ReportPeriodRow[] {
  const { summary, mix, overview } = report
  return summary.budget.periods.map((period) => {
    const baseline = mix.baseline.periods.find(({ periodId }) => periodId === period.periodId)
    const { budgetVariance } = period
    return {
      periodId: period.periodId,
      label:
        overview.periods.find(({ periodId }) => periodId === period.periodId)?.label ??
        period.periodId,
      total: reportCostText(period.total),
      cumulative: reportCostText(period.cumulative),
      baseline: baseline === undefined ? '' : reportCostText(baseline.total),
      perUser: reportCostText(period.costPerUserPerMonth.cost),
      perRequest: reportCostText(period.costPerRequest.cost),
      budget: budgetVariance === undefined ? undefined : formatMoneyFull(budgetVariance.budget),
      variance: budgetVariance === undefined ? undefined : reportDeltaText(budgetVariance.variance),
    }
  })
}

/** 업무 하나의 선택 대안, 기준안 대안, 선택 대안에서 업무에 배분한 기간별 금액과 누적 금액이다. */
export interface ReportWorkloadRow {
  readonly workloadId: string
  readonly name: string
  readonly option: string
  readonly baselineOption: string
  /** 보고서 기간 순서의 금액이다. */
  readonly periods: readonly string[]
  readonly cumulative: string
  /** 업무 금액의 근거 보기 버튼 이름이다. 조합 표의 칸과 같은 이름이다. */
  readonly evidenceLabel: string
}

export function reportWorkloadRows(report: ReportDto): readonly ReportWorkloadRow[] {
  const { overview, mix } = report
  const optionName = (optionId: string | undefined) =>
    overview.options.find((option) => option.optionId === optionId)?.name ?? optionId ?? ''
  return overview.workloads.map((workload) => {
    const cells = mix.cells.filter((cell) => cell.workloadId === workload.workloadId)
    const selected = cells.find((cell) => cell.selected)
    const baseline = cells.find((cell) => cell.baseline)
    return {
      workloadId: workload.workloadId,
      name: workload.name,
      option:
        new Set(
          mix.selected.processingBranches
            ?.filter((branch) => branch.originalWorkloadId === workload.workloadId)
            .map((branch) => branch.optionId),
        ).size > 1
          ? '여러 처리 경로'
          : optionName(selected?.optionId),
      baselineOption: optionName(baseline?.optionId),
      periods: overview.periods.map(({ periodId }) => {
        const cost = selected?.periods?.find((period) => period.periodId === periodId)?.cost
        return cost === undefined ? '' : reportCostText(cost)
      }),
      cumulative: selected?.cumulative === undefined ? '' : reportCostText(selected.cumulative),
      evidenceLabel: COPY.matrix.evidenceLabel(workload.name, optionName(selected?.optionId)),
    }
  })
}

/** 결정 질문 하나의 결론이다. 문장은 요약 화면과 같은 규칙 템플릿으로 만든다. */
export interface ReportStatement {
  readonly questionType: string
  readonly question: string
  readonly status: string
  readonly text: StatementText
}

/** 보고서 결론 절에서 주 결론으로 표시하는 질문이다. 요약 화면의 결론과 같은 질문이다. */
export const PRIMARY_QUESTION = 'deployment_mix'

/**
 * 보고서 결론 절의 구성이다. 주 결론은 배포 방식 선택 1개다. 관련 결론 목록에는 필요 예산의 결론 문장과, 추천 조합이
 * 선택 조합보다 낮을 때의 추가 절감 기회를 표시한다. 비용 절감 기회 질문의 결론은 주 결론과 같은 기준안 대비 수치를
 * 반복하므로 표시하지 않는다.
 */
export function reportConclusions(report: ReportSource): {
  readonly primary: ReportStatement | undefined
  readonly related: readonly { readonly questionType: string; readonly text: string }[]
} {
  const copy = COPY.reportPage
  const statements = reportStatements(report)
  const budget = statements.find(({ questionType }) => questionType === 'budget')
  const difference = report.summary.recommendedMix?.differenceFromSelected
  const saving =
    difference?.status === 'calculated' && Number(difference.value.amount) < 0
      ? copy.recommendedSaving(
          periodSpanLabel(report.overview.periods),
          formatMoney({ ...difference.value, amount: difference.value.amount.replace(/^-/, '') }),
        )
      : undefined
  return {
    primary: statements.find(({ questionType }) => questionType === PRIMARY_QUESTION),
    related: [
      ...(budget === undefined
        ? []
        : [
            {
              questionType: budget.questionType,
              text: copy.relatedConclusion(budget.question, budget.text.headline),
            },
          ]),
      ...(saving === undefined
        ? []
        : [
            {
              questionType: 'recommended_mix',
              text: copy.relatedConclusion(copy.recommendedSavingLabel, saving),
            },
          ]),
    ],
  }
}

export function reportStatements(report: ReportSource): readonly ReportStatement[] {
  const context = {
    ...statementContextOf(report.summary, report.overview),
    ...(report.subject === undefined ? {} : { subject: report.subject }),
  }
  return report.summary.statements.map((statement) => ({
    questionType: statement.questionType,
    question: COPY.summaryPage.questions[statement.questionType] ?? statement.questionType,
    status: statement.status,
    text: statementText(statement, context),
  }))
}

/** 확인이 필요한 가정 하나의 누적 비용 범위다. 행 순서는 유스케이스가 정한 변화 폭 순서를 따른다. */
export interface ReportAssumptionRow {
  readonly assumptionId: string
  readonly label: string
  readonly note: string
  readonly sourceRef: string | undefined
  readonly low: string
  readonly base: string
  readonly high: string
  readonly swing: string
  readonly decision: string
}

export function reportAssumptionRows(report: ReportDto): readonly ReportAssumptionRow[] {
  return report.summary.assumptions.map((assumption) => ({
    assumptionId: assumption.assumptionId,
    label: assumption.label,
    note: assumption.note,
    sourceRef: assumption.sourceRef,
    low: reportCostText(assumption.low.total),
    base: reportCostText(assumption.base.total),
    high: reportCostText(assumption.high.total),
    swing: reportCostText(assumption.swing),
    decision: COPY.assumptions.decisions[assumptionDecisionOf(assumption)],
  }))
}

/** 임원 요약에 표시하는 결론이 달라지는 조건의 최대 개수다. */
export const BRIEF_CONDITION_LIMIT = 4
/** 임원 요약에 표시하는 확정에 필요한 항목의 최대 개수다. */
export const BRIEF_CONFIRM_LIMIT = 5

/** 가격·입력·조건·성능·민감도의 확인 사항을 합치며 1쪽 밖의 항목도 안내한다. */
export function briefConfirmItems(
  verification: 'verified' | 'unverified',
  checks: readonly string[],
  assumptions: readonly string[],
): readonly string[] {
  const copy = COPY.reportPage.brief
  const items = [
    ...new Set([
      ...(verification === 'verified' ? [] : [copy.priceConfirmation]),
      ...checks,
      ...assumptions,
    ]),
  ]
  return items.length <= BRIEF_CONFIRM_LIMIT
    ? items
    : [
        ...items.slice(0, BRIEF_CONFIRM_LIMIT - 1),
        copy.moreConfirm(items.length - BRIEF_CONFIRM_LIMIT + 1),
      ]
}

/**
 * 임원 요약 1쪽과 요약 화면의 발표 보기가 표시하는 내용이다. 결론 문장과 금액은 보고서와 같은 읽기 모델에서 만든다.
 */
export interface ReportBriefView {
  readonly subtitle: string
  readonly conclusion: ReportStatement | undefined
  /** 선택 조합의 누적 비용이다. */
  readonly budget: ReportItem
  /** 기준안 대비 차이다. */
  readonly savings: ReportItem
  /** 결론이 조건부이거나 비교만 가능한 사유다. */
  readonly reasons: readonly string[]
  /** 결론이 달라지는 조건이다. 전환 기준, 결론의 조건, 결론을 바꾸는 가정의 순서로 최대 4개다. */
  readonly conditions: readonly string[]
  /** 입력·가격·성능·미산정·민감도의 확인 항목이다. 한도를 넘으면 마지막 항목에서 전체 근거를 안내한다. */
  readonly toConfirm: readonly string[]
  readonly priceAsOf: string
  /** 가격 검증 상태의 표시 문구다. 예를 들어 '검증 전'이다. */
  readonly priceStatus?: string
  /** 예시 조직 조건으로 계산한 요약이면, true다. */
  readonly example?: boolean
  /** 필요 예산의 가정 범위다. 예를 들어 '가정 범위 $764K~$8.16M'이다. 발표 보기에서 필요 예산 아래에 표시한다. */
  readonly range?: string
  readonly runId: string
  readonly adoptedImprovements?: readonly string[]
}

/**
 * 기준안 대비 차이다. 큰 글자로 표시하는 값에는 금액만 두고, 증감률은 설명에 둔다. 차이를 산정하지 못하면 상태와 사유를
 * 값으로 표시한다.
 */
function savingsItem({ summary }: ReportSource, label: string): ReportItem {
  const { difference, changeRate } = summary.savings
  const value =
    difference.status === 'calculated'
      ? savingsText(difference.value)
      : reportDeltaText(difference, 'compact')
  return difference.status === 'calculated'
    ? { label: `${label} · ${changeRateText(changeRate)}`, value }
    : { label, value }
}

/** 필요 예산의 가정 범위 문구다. 범위를 산정하지 못하면 반환하지 않는다. */
function rangeOf(assumptions: ReportSource['summary']['assumptions']): {
  readonly range?: string
} {
  const range = assumptionRangeOf(assumptions)
  return range === undefined
    ? {}
    : { range: COPY.kpi.assumptionRange(formatMoney(range.low), formatMoney(range.high)) }
}

export function reportBrief(report: ReportSource): ReportBriefView {
  const { summary, overview } = report
  const copy = COPY.reportPage.brief
  const kpis = reportKpis(report)
  const itemOf = (target: KpiEvidenceTarget): ReportItem => {
    const item = kpis.find((kpi) => kpi.evidence?.target === target)
    return { label: item?.label ?? '', value: item?.value ?? '' }
  }
  const conclusion = reportConclusions(report).primary
  const { optionName } = statementContextOf(summary, overview)
  const periodLabel = (periodId: string) =>
    overview.periods.find((period) => period.periodId === periodId)?.label ?? periodId
  const tipping =
    summary.tippingPoint === undefined
      ? undefined
      : tippingPointText(summary.tippingPoint, optionName, periodLabel)
  const uncertain = summary.assumptions.filter(
    (assumption) => assumptionDecisionOf(assumption) !== 'keeps',
  )
  const changing = summary.assumptions.filter((assumption) => assumption.changesDecision)
  // 전환 기준의 요약(headline)은 값만 있으므로, 조건과 결과를 함께 설명하는 첫 문장을 사용한다.
  const conditions = [
    ...(tipping === undefined ? [] : [tipping.details[0] ?? tipping.headline]),
    ...(conclusion?.text.conditions ?? []),
    ...changing.map((assumption) => copy.assumptionChanges(assumption.label)),
  ]
  return {
    subtitle: COPY.reportPage.subtitle(
      overview.workloadSet.name,
      periodSpanLabel(overview.periods),
    ),
    conclusion,
    budget: itemOf('selected'),
    savings: savingsItem(report, itemOf('difference').label),
    reasons: conclusion?.text.reasons ?? [],
    conditions: [...new Set(conditions)].slice(0, BRIEF_CONDITION_LIMIT),
    toConfirm: briefConfirmItems(
      summary.record.verification,
      [
        ...reportStatements(report).flatMap(({ text }) => [...text.reasons, ...text.conditions]),
        ...(summary.budget.cumulative.status === 'calculated'
          ? []
          : [copy.unknownConfirmation('선택안 비용', reportCostText(summary.budget.cumulative))]),
        ...(summary.savings.baselineCumulative.status === 'calculated'
          ? []
          : [
              copy.unknownConfirmation(
                '기준안 비용',
                reportCostText(summary.savings.baselineCumulative),
              ),
            ]),
      ],
      uncertain.map((assumption) =>
        copy.confirmItem(
          assumption.label,
          COPY.assumptions.decisions[assumptionDecisionOf(assumption)],
          reportCostText(assumption.swing, 'compact'),
        ),
      ),
    ),
    priceAsOf: summary.record.priceAsOf,
    priceStatus:
      summary.record.verification === 'verified' ? COPY.record.verified : COPY.record.unverified,
    example: summary.exampleOrganization,
    ...rangeOf(summary.assumptions),
    runId: summary.record.runId,
    ...(report.decisionEvidence?.adoptedImprovements == null
      ? {}
      : {
          adoptedImprovements: Object.entries(EXPERIMENT_SETTING_KEYS)
            .filter(([, key]) => report.decisionEvidence!.adoptedImprovements?.[key]?.enabled)
            .map(([kind]) => COPY.experiments.names[kind as ExperimentKind] ?? '개선 규칙'),
        }),
  }
}
