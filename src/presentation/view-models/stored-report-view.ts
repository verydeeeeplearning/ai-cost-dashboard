import type { CostValueDto, MoneyDto } from '@/application/dtos/common'
import type {
  ResultCostDto,
  ResultDocumentDto,
  ResultMoneyDto,
} from '@/application/dtos/result-document'
import {
  BRIEF_CONDITION_LIMIT,
  briefConfirmItems,
  PRIMARY_QUESTION,
  type ReportBriefView,
  type ReportItem,
  type ReportStatement,
} from './report-view'
import type { DecisionStatementDto } from '@/application/dtos/decision-summary'
import type { RatioDto } from '@/application/dtos/common'
import { COPY } from '@/presentation/copy'
import { baselineName } from './baseline-name'
import { statementText, type StatementContext } from './statement-text'
import {
  formatMoneyFull,
  costStatusLabel,
  reasonText,
  periodSpanLabel,
  savingsText,
} from './format'
import { assumptionDecisionOf } from './assumption-decision'
import { adoptedImprovementLines } from './adopted-improvements'

/** 저장 문서의 표시 금액을 2A의 공통 금액 표시 형식으로 옮긴다. */
export function storedCostOf(cost: ResultCostDto): CostValueDto {
  if (cost.status === 'calculated' && cost.amount !== null && cost.currency !== null)
    return {
      status: 'calculated',
      value: {
        amount: cost.amount,
        currency: cost.currency,
        ...(cost.original === null ? {} : { original: cost.original }),
      },
    }
  if (cost.status === 'not_applicable')
    return { status: 'not_applicable', reasonCode: cost.reasonCode ?? 'NOT_APPLICABLE' }
  return {
    status: 'unknown',
    reasonCode: cost.reasonCode ?? 'MISSING_RESULT',
    missingFields: cost.missingFields,
    ...(cost.knownPartial === null ? {} : { knownPartial: storedMoneyOf(cost.knownPartial) }),
  }
}
export function storedCostText(cost: ResultCostDto): string {
  const value = storedCostOf(cost)
  return value.status === 'calculated'
    ? formatMoneyFull(value.value)
    : `${costStatusLabel(value.status)}: ${reasonText(value)}`
}

/** 저장한 기준안 대비 차이의 표시 문구다. 산정한 차이는 부호 대신 절감·증가 문구로 표시한다. */
function storedSavingsText(cost: ResultCostDto): string {
  const value = storedCostOf(cost)
  return value.status === 'calculated' ? savingsText(value.value) : storedCostText(cost)
}

/** 보고서의 표시 데이터는 저장 문서에서만 만들며, 계산 유스케이스를 호출하지 않는다. */
export function storedReportView(document: ResultDocumentDto): {
  readonly basis: readonly ReportItem[]
  readonly kpis: readonly ReportItem[]
} {
  return {
    basis: [
      { label: '업무 묶음', value: document.workloadSet.name },
      {
        label: '기준정보',
        value: `${document.record.releaseTitle} (${document.record.releaseId})`,
      },
      { label: '가격 기준', value: document.record.priceAsOf },
      {
        label: '기준정보 검증',
        value: document.record.verification === 'verified' ? '검증됨' : '검증 전',
      },
      { label: '계산 엔진 버전', value: document.record.engineVersion },
      { label: '계산 통화', value: document.currency.calculation },
      { label: '표시 통화', value: document.currency.display },
    ],
    kpis: [
      { label: '선택 조합 누적 비용', value: storedCostText(document.selected.cumulative) },
      { label: '기준안 누적 비용', value: storedCostText(document.baseline.cumulative) },
      { label: '기준안 대비 차이', value: storedCostText(document.comparison.difference) },
      { label: '사용자·월당 비용', value: storedCostText(document.unitCosts.costPerUserPerMonth) },
      { label: '요청당 비용', value: storedCostText(document.unitCosts.costPerRequest) },
    ],
  }
}

/** 결론 문장은 2A와 같은 문구 규칙을 사용한다. */
export function storedStatements(document: ResultDocumentDto): readonly ReportStatement[] {
  const names = [...document.selected.options, ...document.baseline.options]
  const ratio: RatioDto =
    document.comparison.changeRate.status === 'calculated' &&
    document.comparison.changeRate.value !== null
      ? { status: 'calculated', value: document.comparison.changeRate.value }
      : {
          status:
            document.comparison.changeRate.status === 'not_applicable'
              ? 'not_applicable'
              : 'unknown',
          reasonCode: document.comparison.changeRate.reasonCode ?? 'MISSING_RESULT',
        }
  const context: StatementContext = {
    periods: document.periods,
    workloadName: (id) => document.workloads.find((item) => item.workloadId === id)?.name ?? id,
    optionName: (id) => names.find((item) => item.optionId === id)?.name ?? id,
    budget: { periods: [], cumulative: storedCostOf(document.selected.cumulative) },
    savings: {
      baselineCumulative: storedCostOf(document.baseline.cumulative),
      difference: storedCostOf(document.comparison.difference),
      changeRate: ratio,
    },
    // 저장 결과 문서에는 기준안의 이름 종류가 없으므로, 일반 이름을 사용한다.
    baselineName: baselineName(undefined, (id) => id),
  }
  return document.decisions.map((decision) => {
    const recommendation = decision.recommendation
    const statement: DecisionStatementDto = {
      questionType: decision.questionType,
      status: decision.status,
      reasons: decision.reasons,
      conditions: decision.conditions,
      ...(recommendation === null
        ? {}
        : {
            recommendation: {
              selection: recommendation.selection,
              total: storedMoneyOf(recommendation.total),
              ...(recommendation.baseline === null
                ? {}
                : {
                    baseline: {
                      difference: storedMoneyOf(recommendation.baseline.difference),
                      ...(recommendation.baseline.changeRate === null
                        ? {}
                        : { changeRate: recommendation.baseline.changeRate }),
                    },
                  }),
            },
          }),
    }
    return {
      questionType: decision.questionType,
      question: COPY.summaryPage.questions[decision.questionType] ?? '검토 질문',
      status: decision.status,
      text: statementText(statement, context),
    }
  })
}

export function storedMoneyOf(money: ResultMoneyDto): MoneyDto {
  return {
    amount: money.amount,
    currency: money.currency,
    ...(money.original === null ? {} : { original: money.original }),
  }
}

/** 임원 요약도 같은 저장 문서의 금액과 당시 판단만 표시한다. */
export function storedReportBrief(document: ResultDocumentDto): ReportBriefView {
  const conclusion = storedStatements(document).find((row) => row.questionType === PRIMARY_QUESTION)
  const copy = COPY.reportPage.brief
  const names = [...document.selected.options, ...document.baseline.options]
  const uncertain = document.assumptions.filter((row) => assumptionDecisionOf(row) !== 'keeps')
  return {
    subtitle: COPY.reportPage.subtitle(
      document.workloadSet.name,
      periodSpanLabel(document.periods),
    ),
    conclusion,
    budget: { label: '선택 조합 누적 비용', value: storedCostText(document.selected.cumulative) },
    savings: {
      label: '기준안 대비 차이',
      value: storedSavingsText(document.comparison.difference),
    },
    reasons: conclusion?.text.reasons ?? [],
    conditions: [
      ...new Set([
        ...(conclusion?.text.conditions ?? []),
        ...document.assumptions
          .filter((row) => row.changesDecision)
          .map((row) => copy.assumptionChanges(row.label)),
      ]),
    ].slice(0, BRIEF_CONDITION_LIMIT),
    toConfirm: briefConfirmItems(
      document.record.verification,
      [
        ...storedStatements(document).flatMap(({ text }) => [...text.reasons, ...text.conditions]),
        ...(document.selected.cumulative.status === 'calculated'
          ? []
          : [
              copy.unknownConfirmation('선택안 비용', storedCostText(document.selected.cumulative)),
            ]),
        ...(document.baseline.cumulative.status === 'calculated'
          ? []
          : [
              copy.unknownConfirmation('기준안 비용', storedCostText(document.baseline.cumulative)),
            ]),
      ],
      uncertain.map((row) =>
        copy.confirmItem(
          row.label,
          COPY.assumptions.decisions[assumptionDecisionOf(row)],
          storedCostText(row.swing),
        ),
      ),
    ),
    priceAsOf: document.record.priceAsOf,
    priceStatus:
      document.record.verification === 'verified' ? COPY.record.verified : COPY.record.unverified,
    runId: document.record.runId,
    ...(document.version !== 2 || document.decisionEvidence.adoptedImprovements === null
      ? {}
      : {
          adoptedImprovements: adoptedImprovementLines(
            document.decisionEvidence.adoptedImprovements,
            (id) => document.workloads.find((row) => row.workloadId === id)?.name ?? id,
            (id) => names.find((row) => row.optionId === id)?.name ?? id,
          ),
        }),
  }
}
