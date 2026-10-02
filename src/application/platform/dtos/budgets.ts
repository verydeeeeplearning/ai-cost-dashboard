import type { ResultCostDto } from '@/application/dtos/result-document'
import type { RatioDto } from '@/application/dtos/common'
import type { BaselineSnapshot } from '@/domain/platform/budgets/baseline-snapshot'
import type {
  ComparisonIssue,
  ForecastChangeKind,
} from '@/domain/platform/budgets/forecast-comparison'
import type { ScenarioInputChange } from '@/domain/platform/projects/scenario-input-diff'
import type { ProjectUserRef, RunSummaryDto, SaveResultDto } from './projects'
export type {
  ComparisonIssue,
  ForecastChangeKind,
} from '@/domain/platform/budgets/forecast-comparison'

export interface BaselineDto {
  readonly id: string
  readonly status: 'approved' | 'superseded' | 'withdrawn'
  readonly scenario: { readonly id: string; readonly name: string }
  readonly revision: { readonly id: string; readonly number: number }
  readonly run: { readonly id: string; readonly calculationKey: string }
  readonly snapshot: BaselineSnapshot
  readonly previousBaselineId: string | null
  readonly approvedBy: ProjectUserRef
  readonly approvedAt: string
  readonly approvalReason: string
  readonly supersededBy: string | null
  readonly supersededAt: string | null
  readonly withdrawnBy: ProjectUserRef | null
  readonly withdrawnAt: string | null
  readonly withdrawalReason: string | null
}
export interface BaselineListDto {
  readonly current: BaselineDto | null
  readonly history: readonly BaselineDto[]
}
export interface ApproveBaselineDto {
  readonly baseline: BaselineDto
  readonly superseded: BaselineDto | null
}
export interface ForecastAmountDto {
  readonly baseline: string
  readonly forecast: ResultCostDto
  readonly difference: ResultCostDto
  readonly changeRate: RatioDto
}
interface ForecastBaseDto {
  readonly baseline: BaselineDto
  readonly forecast: RunSummaryDto & {
    readonly revision: { readonly id: string; readonly number: number; readonly createdAt: string }
  }
  readonly kind: ForecastChangeKind
  readonly issues: readonly ComparisonIssue[]
  readonly notes: readonly ComparisonIssue[]
  readonly changedFields: readonly ScenarioInputChange[]
}
export type ForecastComparisonDto = ForecastBaseDto &
  (
    | { readonly comparable: false }
    | {
        readonly comparable: true
        readonly currency: string
        readonly periods: readonly (ForecastAmountDto & {
          readonly periodId: string
          readonly label: string
        })[]
        readonly cumulative: ForecastAmountDto
      }
  )
export type OptimizationExperimentDto = SaveResultDto & {
  readonly experimentId: string
  readonly status: 'calculated' | 'needs_input' | 'failed'
  readonly pendingInputs: readonly { readonly experiment: string; readonly reasonCode: string }[]
}
