import { Decimal } from '@/domain/value-objects/decimal'
import type { ActualComponent } from './actual-record'
import { dateOfDayIndex, dayIndexOf } from './billing-values'
import { mappedProjectOf, type ProjectMappingRule } from './project-mapping'

/** 기간 1개의 최대 길이(일)다. 2년을 넘는 기간은 입력 오류로 본다. */
export const MAX_ACTUAL_PERIOD_DAYS = 731

/** 승인 예산의 기간 1개와 실제 달력 날짜 [start, end)의 대응이다. */
export interface ActualPeriod {
  readonly periodId: string
  readonly start: string
  readonly end: string
}

export interface ActualPeriodIssue {
  readonly periodId: string
  readonly code: string
}

/**
 * 기간 대응의 문제다. 승인 예산의 모든 기간을 1번씩 지정해야 하고, 날짜는 실제 YYYY-MM-DD이며, 기간끼리 겹치지 않아야
 * 한다. Y1·Y2 같은 예측 기간을 특정 연도로 임의 해석하지 않으므로, 날짜가 없는 기간은 대응하지 않는다.
 */
export function actualPeriodIssues(
  budgetPeriodIds: readonly string[],
  periods: readonly ActualPeriod[],
): readonly ActualPeriodIssue[] {
  const issues: ActualPeriodIssue[] = []
  const seen = new Set<string>()
  const ranges: { periodId: string; start: number; end: number }[] = []
  for (const period of periods) {
    if (!budgetPeriodIds.includes(period.periodId)) {
      issues.push({ periodId: period.periodId, code: 'PERIOD_UNKNOWN' })
      continue
    }
    if (seen.has(period.periodId)) {
      issues.push({ periodId: period.periodId, code: 'PERIOD_DUPLICATE' })
      continue
    }
    seen.add(period.periodId)
    const start = dayIndexOf(period.start)
    const end = dayIndexOf(period.end)
    if (start === null || end === null || end <= start) {
      issues.push({ periodId: period.periodId, code: 'PERIOD_DATE_INVALID' })
      continue
    }
    if (end - start > MAX_ACTUAL_PERIOD_DAYS) {
      issues.push({ periodId: period.periodId, code: 'PERIOD_TOO_LONG' })
      continue
    }
    if (ranges.some((range) => range.start < end && start < range.end))
      issues.push({ periodId: period.periodId, code: 'PERIOD_OVERLAP' })
    ranges.push({ periodId: period.periodId, start, end })
  }
  for (const periodId of budgetPeriodIds)
    if (!seen.has(periodId)) issues.push({ periodId, code: 'PERIOD_MISSING' })
  return issues
}

/** 확정 실적이 있는 범위다. 자료 키(공급업체·계정)의 현재 포인터 1개에 대응한다. */
export interface ActualCoverage {
  readonly provider: string
  readonly externalAccountId: string
  readonly rangeStart: string
  readonly rangeEnd: string
  readonly importId: string
  readonly completeness: 'complete' | 'partial'
}

/** 현재 배치에 포함한 비용 행을 공급업체·계정·기간·차원·구성 요소·통화별로 합산한 금액이다. */
export interface ActualCostLine {
  readonly provider: string
  readonly externalAccountId: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly externalProjectId: string | null
  readonly workspaceId: string | null
  readonly component: ActualComponent
  readonly currency: string
  readonly amount: string
}

/** 비교할 비용 범위다. coverage가 partial이면 실적이 예산의 일부 항목만 포함하므로 차이를 계산하지 않는다. */
export interface ActualCostScope {
  readonly components: readonly ActualComponent[]
  readonly coverage: 'full' | 'partial'
}

/** 실적 통화를 예산 통화로 바꾸는 고정 환율이다. 1 from = rate to다. */
export interface ActualConversion {
  readonly from: string
  readonly to: string
  readonly rate: string
}

export interface BudgetActualsInput {
  /** 요청일(UTC)이다. 이 날짜 이후의 자료는 아직 들어오지 않은 것으로 본다. */
  readonly today: string
  readonly projectId: string
  readonly budgetCurrency: string
  readonly periods: readonly (ActualPeriod & { readonly label: string; readonly budget: string })[]
  readonly scope: ActualCostScope
  readonly conversion: ActualConversion | null
  readonly rules: readonly ProjectMappingRule[]
  readonly coverage: readonly ActualCoverage[]
  readonly lines: readonly ActualCostLine[]
  /** 사용량 추정 비용(usage_estimate)을 비교하면 true다. 차이는 계산하되 추정 표시를 붙인다. */
  readonly estimated?: boolean
}

export type ActualPeriodStatus = 'complete' | 'partial_data' | 'in_progress' | 'future' | 'no_data'
export type ActualReason =
  | 'NO_MAPPING'
  | 'NO_DATA'
  | 'MISSING_DAYS'
  | 'PARTIAL_IMPORT'
  | 'IN_PROGRESS'
  | 'FUTURE'
  | 'GRAIN_MISMATCH'
  | 'CURRENCY_MISMATCH'
  | 'SCOPE_PARTIAL'
  | 'BUDGET_ZERO'
  | 'ESTIMATED'

export interface PeriodActuals {
  readonly periodId: string
  readonly label: string
  readonly start: string
  readonly end: string
  readonly status: ActualPeriodStatus
  readonly budget: string
  /** 원통화별 실적이다. 자료가 없으면 빈 배열이다. */
  readonly actuals: readonly { readonly currency: string; readonly amount: string }[]
  /** 예산 통화의 실적이다. 자료가 없거나 환산할 수 없으면 null이다. */
  readonly converted: string | null
  /** 실적 - 예산이다. 같은 범위·기간·통화로 비교할 수 있을 때만 계산한다. */
  readonly difference: string | null
  /** 차이 / 예산이다. 예산이 0이면 null이다. */
  readonly changeRate: string | null
  /** 매핑한 계정의 자료가 없는 날의 수다. */
  readonly missingDays: number
  readonly reasons: readonly ActualReason[]
}

export interface BudgetActualsResult {
  readonly periods: readonly PeriodActuals[]
  readonly total: {
    readonly budget: string
    readonly converted: string | null
    readonly difference: string | null
    readonly changeRate: string | null
    readonly reasons: readonly ActualReason[]
  }
  /** 비교 기간 안에서 어느 프로젝트에도 배분하지 않은 금액이다. */
  readonly unallocated: readonly { readonly currency: string; readonly amount: string }[]
  readonly importIds: readonly string[]
  readonly originalCurrencies: readonly string[]
  readonly completeness: 'complete' | 'partial' | 'none'
}

const sumByCurrency = (lines: readonly ActualCostLine[]) => {
  const totals = new Map<string, Decimal>()
  for (const line of lines)
    totals.set(
      line.currency,
      (totals.get(line.currency) ?? Decimal.ZERO).plus(Decimal.parse(line.amount)),
    )
  return [...totals.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => ({ currency, amount: amount.toString() }))
}

/** 원통화 금액을 예산 통화로 바꾼다. 고정 환율이 없는 통화가 있으면 null이다. */
function convert(
  actuals: readonly { readonly currency: string; readonly amount: string }[],
  budgetCurrency: string,
  conversion: ActualConversion | null,
): Decimal | null {
  let total = Decimal.ZERO
  for (const { currency, amount } of actuals) {
    if (currency === budgetCurrency) total = total.plus(Decimal.parse(amount))
    else if (conversion?.from === currency && conversion.to === budgetCurrency)
      total = total.plus(Decimal.parse(amount).times(Decimal.parse(conversion.rate)))
    else return null
  }
  return total
}

/**
 * 프로젝트의 승인 예산과 확정 실적을 기간별로 비교한다(UC41). 먼저 매핑으로 프로젝트에 배분한 행 중 선택한 구성 요소만
 * 기간 안에 온전히 들어가는 것을 합산한다. 다음으로 매핑이 유효한 계정·날짜마다 현재 포인터가 있는지 확인해, 빠진 날과
 * 부분 배치를 구분한다. 진행 중이거나 자료가 빠진 기간은 들어온 금액만 표시하고 0원으로 채우거나 남은 기간을 예측하지
 * 않는다. 마지막으로 완료한 기간이 같은 범위·통화일 때만 차이를 계산하며, 예산이 0이면 증감률을 적용하지 않는다.
 */
export function compareBudgetActuals(input: BudgetActualsInput): BudgetActualsResult {
  const inScope = input.lines.filter((line) => input.scope.components.includes(line.component))
  const owned = inScope.filter((line) => mappedProjectOf(line, input.rules) === input.projectId)
  const today = dayIndexOf(input.today)!
  const accounts = [
    ...new Map(
      input.rules
        .filter((rule) => rule.projectId === input.projectId)
        .map((rule) => [`${rule.provider}|${rule.externalAccountId}`, rule] as const),
    ).values(),
  ]
  const importIds = new Set<string>()

  const periods = input.periods.map((period): PeriodActuals => {
    const start = dayIndexOf(period.start)!
    const end = dayIndexOf(period.end)!
    const reasons: ActualReason[] = []
    // 매핑이 유효한 계정·날짜마다 자료가 있는지 확인한다. 요청일 이후의 날은 확인하지 않는다.
    let required = 0
    let covered = 0
    let missingDays = 0
    let partial = false
    for (let day = start; day < Math.min(end, today); day++) {
      const date = dateOfDayIndex(day)
      let missing = false
      for (const account of accounts) {
        const active = input.rules.some(
          (rule) =>
            rule.projectId === input.projectId &&
            rule.provider === account.provider &&
            rule.externalAccountId === account.externalAccountId &&
            rule.validFrom <= date &&
            (rule.validUntil === null || date < rule.validUntil),
        )
        if (!active) continue
        required++
        const head = input.coverage.find(
          (item) =>
            item.provider === account.provider &&
            item.externalAccountId === account.externalAccountId &&
            item.rangeStart <= date &&
            date < item.rangeEnd,
        )
        if (head === undefined) missing = true
        else {
          covered++
          importIds.add(head.importId)
          if (head.completeness === 'partial') partial = true
        }
      }
      if (missing) missingDays++
    }
    const contained = owned.filter(
      (line) => period.start <= line.periodStart && line.periodEnd <= period.end,
    )
    const crossing = owned.some(
      (line) =>
        line.periodStart < period.end &&
        period.start < line.periodEnd &&
        !(period.start <= line.periodStart && line.periodEnd <= period.end),
    )
    const actuals = sumByCurrency(contained)

    let status: ActualPeriodStatus
    if (start >= today) status = 'future'
    else if (required === 0 || (covered === 0 && end <= today)) status = 'no_data'
    else if (end > today) status = 'in_progress'
    else if (missingDays > 0 || partial) status = 'partial_data'
    else status = 'complete'

    if (status === 'future') reasons.push('FUTURE')
    else if (required === 0) reasons.push('NO_MAPPING')
    else if (status === 'no_data') reasons.push('NO_DATA')
    else {
      if (missingDays > 0) reasons.push('MISSING_DAYS')
      if (partial) reasons.push('PARTIAL_IMPORT')
      if (status === 'in_progress') reasons.push('IN_PROGRESS')
    }
    if (crossing) reasons.push('GRAIN_MISMATCH')

    // 확정 자료가 있는 날이 하나도 없으면, 진행 중인 기간이어도 0원이 아닌 자료 없음이다.
    const hasData = status !== 'future' && status !== 'no_data' && covered > 0
    const converted =
      hasData && !crossing ? convert(actuals, input.budgetCurrency, input.conversion) : null
    if (hasData && !crossing && converted === null) reasons.push('CURRENCY_MISMATCH')
    if (status === 'complete' && input.scope.coverage === 'partial') reasons.push('SCOPE_PARTIAL')
    const budget = Decimal.parse(period.budget)
    const comparable = status === 'complete' && reasons.length === 0 && converted !== null
    const difference = comparable ? converted.minus(budget) : null
    // 아래 두 사유는 안내이며, 차이 계산 여부를 바꾸지 않는다.
    if (difference !== null && budget.isZero()) reasons.push('BUDGET_ZERO')
    if (hasData && input.estimated === true) reasons.push('ESTIMATED')
    return {
      periodId: period.periodId,
      label: period.label,
      start: period.start,
      end: period.end,
      status,
      budget: budget.toString(),
      actuals: hasData ? actuals : [],
      converted: converted?.toString() ?? null,
      difference: difference?.toString() ?? null,
      changeRate:
        difference === null || budget.isZero() ? null : difference.dividedBy(budget).toString(),
      missingDays,
      reasons,
    }
  })

  const budget = periods.reduce(
    (total, period) => total.plus(Decimal.parse(period.budget)),
    Decimal.ZERO,
  )
  const convertedPeriods = periods.filter((period) => period.converted !== null)
  const converted =
    convertedPeriods.length === 0
      ? null
      : convertedPeriods.reduce(
          (total, period) => total.plus(Decimal.parse(period.converted!)),
          Decimal.ZERO,
        )
  const comparable = periods.every((period) => period.difference !== null)
  const difference = comparable && converted !== null ? converted.minus(budget) : null
  const reasons: ActualReason[] = [
    ...new Set(
      periods.flatMap((period) => period.reasons.filter((reason) => reason !== 'BUDGET_ZERO')),
    ),
  ]
  if (difference !== null && budget.isZero()) reasons.push('BUDGET_ZERO')
  const first = input.periods.map(({ start }) => start).sort()[0] ?? ''
  const last =
    input.periods
      .map(({ end }) => end)
      .sort()
      .at(-1) ?? ''
  const unallocated = sumByCurrency(
    inScope.filter(
      (line) =>
        line.periodStart < last &&
        first < line.periodEnd &&
        mappedProjectOf(line, input.rules) === null,
    ),
  )
  const statuses = new Set(periods.map(({ status }) => status))
  return {
    periods,
    total: {
      budget: budget.toString(),
      converted: converted?.toString() ?? null,
      difference: difference?.toString() ?? null,
      changeRate:
        difference === null || budget.isZero() ? null : difference.dividedBy(budget).toString(),
      reasons,
    },
    unallocated,
    importIds: [...importIds].sort(),
    originalCurrencies: [...new Set(owned.map(({ currency }) => currency))].sort(),
    completeness:
      statuses.size === 1 && statuses.has('complete')
        ? 'complete'
        : [...statuses].every((status) => status === 'future' || status === 'no_data')
          ? 'none'
          : 'partial',
  }
}
