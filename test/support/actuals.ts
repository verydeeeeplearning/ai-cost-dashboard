import type { ActualPeriodMappingDto, ActualsSummaryDto } from '@/application/platform/dtos/actuals'
import type { PeriodActuals } from '@/domain/platform/billing/budget-actuals'

export const ACTUALS_PROJECT_ID = '00000000-0000-4000-8000-000000000401'
export const ACTUALS_BASELINE_ID = '00000000-0000-4000-8000-000000000801'
export const ACTUALS_MAPPING_ID = '00000000-0000-4000-8000-00000000a001'
export const ACTUALS_IMPORT_ID = '00000000-0000-4000-8000-00000000b001'

/** 기간별 실적이다. 기본값은 예산 100 USD, 실적 80 USD의 완료 기간이다. */
export function periodActuals(overrides: Partial<PeriodActuals> = {}): PeriodActuals {
  return {
    periodId: 'Y1',
    label: '1년차',
    start: '2026-07-01',
    end: '2026-08-01',
    status: 'complete',
    budget: '100',
    actuals: [{ currency: 'USD', amount: '80' }],
    converted: '80',
    difference: '-20',
    changeRate: '-0.2',
    missingDays: 0,
    reasons: [],
    ...overrides,
  }
}

/** 예산 대비 실적 응답이다. 기본값은 완료 기간 1개와 미배분 5 USD다. */
export function actualsSummary(overrides: Partial<ActualsSummaryDto> = {}): ActualsSummaryDto {
  return {
    projectId: ACTUALS_PROJECT_ID,
    baselineId: ACTUALS_BASELINE_ID,
    periodMappingId: ACTUALS_MAPPING_ID,
    costKind: 'reported_cost',
    budgetCurrency: 'USD',
    costScope: { components: ['charge', 'credit'], coverage: 'full' },
    conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    asOf: '2026-10-01',
    dataFingerprint: 'a'.repeat(64),
    periods: [periodActuals()],
    total: { budget: '100', converted: '80', difference: '-20', changeRate: '-0.2', reasons: [] },
    unallocated: [{ currency: 'USD', amount: '5' }],
    importIds: [ACTUALS_IMPORT_ID],
    originalCurrencies: ['USD'],
    completeness: 'complete',
    ...overrides,
  }
}

export function periodMapping(
  overrides: Partial<ActualPeriodMappingDto> = {},
): ActualPeriodMappingDto {
  return {
    id: ACTUALS_MAPPING_ID,
    projectId: ACTUALS_PROJECT_ID,
    baselineId: ACTUALS_BASELINE_ID,
    periods: [{ periodId: 'Y1', start: '2026-07-01', end: '2026-08-01' }],
    costScope: { components: ['charge', 'credit'], coverage: 'full' },
    conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    budgetCurrency: 'USD',
    contentHash: 'a'.repeat(64),
    createdBy: '00000000-0000-4000-8000-000000000101',
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  }
}
