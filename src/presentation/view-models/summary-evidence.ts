import type { DecisionSummaryDto, UnitCostDto } from '@/application/dtos/decision-summary'
import type { MixViewDto } from '@/application/dtos/mix-view'
import { COPY } from '@/presentation/copy'
import {
  periodEvidence,
  totalsEvidence,
  type TotalsEvidenceView,
  type TotalsLabels,
  type TotalsTarget,
} from './totals-evidence'

// 요약 화면의 근거 보기 내용이다. 유스케이스가 계산한 금액과 근거를 그대로 모으고, 화면에서 다시 계산하지 않는다.

/** 핵심 지표의 근거 보기 대상이다. */
export type KpiEvidenceTarget = TotalsTarget | 'perUser' | 'perRequest' | 'budget'

/** 요약 화면의 근거 보기 대상이다. 기간 대상은 기간별 비용 차트의 막대다. */
export type SummaryEvidenceTarget = KpiEvidenceTarget | { readonly periodId: string }

export interface SummaryLabels extends TotalsLabels {
  /** 누적 표기가 없는 기간 범위다. 예를 들어 '1년차~3년차'다. */
  readonly span: string
}

export function summaryEvidence(
  summary: DecisionSummaryDto,
  mix: MixViewDto,
  target: SummaryEvidenceTarget,
  labels: SummaryLabels,
): TotalsEvidenceView {
  if (typeof target === 'object') {
    return periodEvidence(mix, target.periodId, labels)
  }
  const { kpis, budget } = summary
  switch (target) {
    case 'perUser':
      return unitCostView(
        COPY.kpi.perUserTitle,
        kpis.costPerUserPerMonth,
        budget.periods.map((period) => [period.periodId, period.costPerUserPerMonth] as const),
        labels,
      )
    case 'perRequest':
      return unitCostView(
        COPY.kpi.perRequestTitle,
        kpis.costPerRequest,
        budget.periods.map((period) => [period.periodId, period.costPerRequest] as const),
        labels,
      )
    case 'budget':
      return budgetView(summary, labels)
    default:
      return totalsEvidence(mix, target, labels)
  }
}

/** 단위 비용의 근거다. 전체 기간 평균을 먼저 두고 기간별 단위 비용을 이어서 나열한다. */
function unitCostView(
  title: string,
  overall: UnitCostDto,
  periods: readonly (readonly [string, UnitCostDto])[],
  labels: SummaryLabels,
): TotalsEvidenceView {
  return {
    title,
    sections: [
      { heading: COPY.kpi.average(labels.span), cost: overall.cost, evidence: [overall.evidence] },
      ...periods.map(([periodId, unit]) => ({
        heading: labels.period(periodId),
        cost: unit.cost,
        evidence: [unit.evidence],
      })),
    ],
  }
}

/** 예산 대비 차이의 근거다. 누적 비교를 먼저 두고, 기간별 예산이면 기간별 비교를 이어서 나열한다. */
function budgetView(summary: DecisionSummaryDto, labels: SummaryLabels): TotalsEvidenceView {
  const overall = summary.kpis.budgetVariance
  return {
    title: COPY.kpi.budgetTitle,
    sections: [
      ...(overall === undefined
        ? []
        : [
            {
              heading: COPY.kpi.cumulative(labels.span),
              cost: overall.variance,
              evidence: [overall.evidence],
            },
          ]),
      ...summary.budget.periods.flatMap((period) =>
        period.budgetVariance === undefined
          ? []
          : [
              {
                heading: labels.period(period.periodId),
                cost: period.budgetVariance.variance,
                evidence: [period.budgetVariance.evidence],
              },
            ],
      ),
    ],
  }
}
