import type { BudgetBaseline } from '@/domain/platform/budgets/budget-baseline'
import type { SnapshotInput } from '@/domain/platform/budgets/baseline-snapshot'
import type {
  ForecastInput,
  BaselineComparisonInput,
} from '@/domain/platform/budgets/forecast-comparison'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'

export const snapshotInput: SnapshotInput = {
  status: 'completed',
  completeness: 'complete',
  calculationKey: 'run-one',
  engineVersion: 'engine-one',
  catalogReleaseId: 'release-one',
  resultHash: 'hash-one',
  calculationCurrency: 'USD',
  periods: [{ periodId: 'Y1', label: '1년차', amount: '100' }],
  cumulative: '100',
  display: {
    currency: 'KRW',
    exchangeRate: '1400',
    exchangeRateAsOf: '2026-09-28',
    userInput: true,
    periods: [{ periodId: 'Y1', amount: '140000' }],
    cumulative: '140000',
  },
}
export const budgetBasis: ComparisonBasis = {
  assumptionHash: 'assumptions-one',
  calculationCurrency: 'USD',
  displayCurrency: 'KRW',
  workloadSetId: 'company',
  periods: [{ periodId: 'Y1', label: '1년차', months: 12 }],
  workloadIds: ['chat'],
  pricingCondition: 'on_demand',
  selection: { chat: 'api' },
  costScope: { chat: { token: 'calculated', software: 'excluded' } },
}
export function budgetBaseline(snapshot: BudgetBaseline['snapshot']): BudgetBaseline {
  return {
    id: 'baseline-one',
    projectId: 'project-one',
    scenarioId: 'scenario-one',
    revisionId: 'revision-one',
    runId: 'run-one',
    status: 'approved',
    snapshot,
    previousBaselineId: null,
    approvedBy: 'approver',
    approvedAt: new Date('2026-09-28T00:00:00Z'),
    approvalReason: '도입 예산 승인',
    supersededBy: null,
    supersededAt: null,
    withdrawnBy: null,
    withdrawnAt: null,
    withdrawalReason: null,
  }
}
export function comparisonInputs(snapshot: BudgetBaseline['snapshot']): {
  baseline: BaselineComparisonInput
  forecast: ForecastInput
} {
  return {
    baseline: { snapshot, basis: budgetBasis, status: 'completed', completeness: 'complete' },
    forecast: {
      status: 'completed',
      completeness: 'complete',
      basis: budgetBasis,
      engineVersion: 'engine-one',
      catalogReleaseId: 'release-one',
      periods: [{ periodId: 'Y1', amount: '110' }],
      cumulative: '110',
    },
  }
}
