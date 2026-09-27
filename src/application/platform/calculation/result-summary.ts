import type { ResultCostDto, ResultDocumentDto } from '@/application/dtos/result-document'

export interface ResultSummary {
  readonly calculationCurrency: string
  readonly displayCurrency: string
  readonly cumulative: ResultCostDto
  readonly periods: readonly {
    readonly periodId: string
    readonly label: string
    readonly total: ResultCostDto
  }[]
}

/** 목록과 승인 예산이 읽는 선택 조합의 기간·누적 합계다. */
export function resultSummaryOf(document: ResultDocumentDto): ResultSummary {
  const labels = new Map(document.periods.map((period) => [period.periodId, period.label]))
  return {
    calculationCurrency: document.currency.calculation,
    displayCurrency: document.currency.display,
    cumulative: document.selected.cumulative,
    periods: document.selected.periods.map((period) => ({
      periodId: period.periodId,
      label: labels.get(period.periodId) ?? period.periodId,
      total: period.total,
    })),
  }
}
