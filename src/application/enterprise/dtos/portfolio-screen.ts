import type { EnterpriseCostAmountDto } from './context'

export type DemoPortfolioCode = 'A' | 'B' | 'C' | 'S'
export interface PortfolioScreenSummaryDto {
  readonly codes: readonly DemoPortfolioCode[]
  readonly cash: EnterpriseCostAmountDto
  readonly humanHours: string
  readonly budgetStatus: 'feasible' | 'violated' | 'unknown'
  readonly qualityStatus: 'feasible' | 'violated' | 'unknown'
  readonly approvalStatus: 'not_granted'
  readonly missingDependencyCodes: readonly DemoPortfolioCode[]
  readonly sourceEconomicEventIds: readonly string[]
  readonly sharedSourceCount: number
  readonly budgetExceeded: boolean
  readonly budgetDifference: EnterpriseCostAmountDto
  readonly budgetUsagePercent: string
  readonly budgetBarFillPercent: string
  readonly budgetBarLimitPercent: string
  readonly humanUsagePercent: string
  readonly humanBarFillPercent: string
}
export interface PortfolioScreenDto {
  readonly dataMode: 'demo'
  readonly status: 'ready'
  readonly title: string
  readonly periodLabel: string
  readonly budgetLimit: EnterpriseCostAmountDto
  readonly humanHoursLimit: string
  readonly rows: readonly {
    readonly code: DemoPortfolioCode
    readonly name: string
    readonly description: string
    readonly cash: EnterpriseCostAmountDto
    readonly humanHours: string
    readonly selected: boolean
    readonly dependencyCodes: readonly DemoPortfolioCode[]
    readonly evidenceCount: number
  }[]
  readonly current: PortfolioScreenSummaryDto
  readonly comparison: PortfolioScreenSummaryDto
  readonly evidence: readonly {
    readonly code: DemoPortfolioCode
    readonly name: string
    readonly type: string
    readonly date: string
    readonly detail: string
    readonly state: 'confirmed' | 'missing'
  }[]
  readonly actions: {
    readonly save: { readonly available: false; readonly reason: string }
    readonly freeze: { readonly available: false; readonly reason: string }
  }
}
