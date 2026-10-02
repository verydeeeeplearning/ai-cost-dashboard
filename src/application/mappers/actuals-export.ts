import type { ActualsSummaryDto } from '@/application/platform/dtos/actuals'
import type { ExportTable } from '@/application/ports/result-exporter'
import {
  ACTUAL_COMPONENTS,
  ACTUAL_COST_KINDS,
  type ActualComponent,
  type ActualCostKind,
} from '@/domain/platform/billing/actual-record'
import type {
  ActualPeriodStatus,
  ActualReason,
  BudgetActualsResult,
} from '@/domain/platform/billing/budget-actuals'

/** 화면의 선택지 순서다. 비용 구성 요소와 비용 종류는 도메인 정의의 순서를 따른다. */
export const ACTUAL_COMPONENT_ORDER: readonly ActualComponent[] = ACTUAL_COMPONENTS
export const ACTUAL_COST_KIND_ORDER: readonly ActualCostKind[] = ACTUAL_COST_KINDS

/** 기간 상태의 표시 이름이다. 화면과 내려받기 파일이 같은 이름을 사용한다. */
export const ACTUAL_STATUS_LABELS: Readonly<Record<ActualPeriodStatus, string>> = {
  complete: '완료',
  partial_data: '일부 자료',
  in_progress: '기간 중',
  future: '시작 전',
  no_data: '자료 없음',
}

/** 비교 사유의 표시 이름이다. */
export const ACTUAL_REASON_LABELS: Readonly<Record<ActualReason, string>> = {
  NO_MAPPING: '프로젝트 매핑 없음',
  NO_DATA: '확정 실적 없음',
  MISSING_DAYS: '자료가 없는 날',
  PARTIAL_IMPORT: '부분 확정 자료',
  IN_PROGRESS: '기간 중 실적',
  FUTURE: '시작 전 기간',
  GRAIN_MISMATCH: '기간 경계를 넘는 월 자료',
  CURRENCY_MISMATCH: '환산 환율 없음',
  SCOPE_PARTIAL: '예산의 일부 비용 범위',
  BUDGET_ZERO: '예산 0(증감률 적용 불가)',
  ESTIMATED: '사용량 추정 비용',
}

export const ACTUAL_COMPLETENESS_LABELS: Readonly<
  Record<BudgetActualsResult['completeness'], string>
> = {
  complete: '완전한 자료',
  partial: '일부 자료',
  none: '자료 없음',
}

export const ACTUAL_COST_KIND_LABELS: Readonly<Record<ActualCostKind, string>> = {
  reported_cost: '공급업체 보고 비용',
  invoiced_cost: '청구서 비용',
  usage_estimate: '사용량 추정 비용',
}

export const ACTUAL_COMPONENT_LABELS: Readonly<Record<ActualComponent, string>> = {
  charge: '사용 요금',
  tax: '세금',
  credit: '크레딧',
  refund: '환불',
}

export const ACTUAL_COVERAGE_LABELS = {
  full: '예산 전체와 같은 범위',
  partial: '예산의 일부 항목',
} as const

export const ACTUAL_BUDGET_AMOUNT_LABELS = {
  calculation: '계산 통화 금액',
  display: '표시 통화 금액',
} as const

const COLUMNS = [
  '기간 ID',
  '기간',
  '시작일',
  '종료일(제외)',
  '상태',
  '사유',
  '예산 통화',
  '예산',
  '원통화 실적',
  '환산 실적',
  '차이',
  '증감률',
  '빠진 날',
  '비용 종류',
  '비용 범위',
  '예산 금액 기준',
  '고정 환율',
  '자료 ID',
  '완전성',
  '기준일',
  '자료 지문',
] as const

const moneyList = (items: readonly { readonly currency: string; readonly amount: string }[]) =>
  items.map(({ currency, amount }) => `${currency} ${amount}`).join('; ')
const reasonList = (reasons: readonly ActualReason[]) =>
  reasons.map((reason) => ACTUAL_REASON_LABELS[reason]).join('; ')

/** 비용 구성 요소와 범위 표시다. 예를 들어 '사용 요금, 크레딧 · 예산 전체와 같은 범위'다. */
export function actualScopeText(summary: Pick<ActualsSummaryDto, 'costScope'>): string {
  const components = summary.costScope.components
    .map((component) => ACTUAL_COMPONENT_LABELS[component])
    .join(', ')
  return `${components} · ${ACTUAL_COVERAGE_LABELS[summary.costScope.coverage]}`
}

/** 고정 환율 표시다. 환율이 없으면 빈 문자열이다. */
export function actualRateText(summary: Pick<ActualsSummaryDto, 'conversionPolicy'>): string {
  const rate = summary.conversionPolicy.rate
  return rate === null ? '' : `1 ${rate.from} = ${rate.rate} ${rate.to} (${rate.asOf})`
}

/**
 * 예산 대비 실적을 내려받기 표로 바꾼다(2C 7-9). 화면과 같은 DTO를 사용하고, 행마다 비용 종류·범위·환율·자료 ID·완전성·
 * 기준일을 함께 기록한다. 자료가 없거나 비교할 수 없는 금액은 0이 아닌 빈 칸이다. 수식 보호는 CSV 어댑터가 적용한다.
 */
export function actualsExportTable(summary: ActualsSummaryDto): ExportTable {
  const common = {
    budgetCurrency: summary.budgetCurrency,
    costKind: ACTUAL_COST_KIND_LABELS[summary.costKind],
    scope: actualScopeText(summary),
    amounts: ACTUAL_BUDGET_AMOUNT_LABELS[summary.conversionPolicy.budgetAmounts],
    rate: actualRateText(summary),
    importIds: summary.importIds.join('; '),
    completeness: ACTUAL_COMPLETENESS_LABELS[summary.completeness],
    asOf: summary.asOf,
  }
  const row = (cells: {
    periodId: string
    label: string
    start: string
    end: string
    status: string
    reasons: string
    budget: string
    actuals: string
    converted: string | null
    difference: string | null
    changeRate: string | null
    missingDays: string
  }): readonly string[] => [
    cells.periodId,
    cells.label,
    cells.start,
    cells.end,
    cells.status,
    cells.reasons,
    common.budgetCurrency,
    cells.budget,
    cells.actuals,
    cells.converted ?? '',
    cells.difference ?? '',
    cells.changeRate ?? '',
    cells.missingDays,
    common.costKind,
    common.scope,
    common.amounts,
    common.rate,
    common.importIds,
    common.completeness,
    common.asOf,
    summary.dataFingerprint,
  ]
  const first = summary.periods[0]?.start ?? ''
  const last = summary.periods.at(-1)?.end ?? ''
  return {
    columns: COLUMNS,
    rows: [
      ...summary.periods.map((period) =>
        row({
          periodId: period.periodId,
          label: period.label,
          start: period.start,
          end: period.end,
          status: ACTUAL_STATUS_LABELS[period.status],
          reasons: reasonList(period.reasons),
          budget: period.budget,
          actuals: moneyList(period.actuals),
          converted: period.converted,
          difference: period.difference,
          changeRate: period.changeRate,
          missingDays: String(period.missingDays),
        }),
      ),
      row({
        periodId: '',
        label: '합계',
        start: first,
        end: last,
        status: '',
        reasons: reasonList(summary.total.reasons),
        budget: summary.total.budget,
        actuals: '',
        converted: summary.total.converted,
        difference: summary.total.difference,
        changeRate: summary.total.changeRate,
        missingDays: '',
      }),
      row({
        periodId: '',
        label: '미배분',
        start: first,
        end: last,
        status: '',
        reasons: '',
        budget: '',
        actuals: moneyList(summary.unallocated),
        converted: null,
        difference: null,
        changeRate: null,
        missingDays: '',
      }),
    ],
  }
}
