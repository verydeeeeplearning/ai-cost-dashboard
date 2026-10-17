import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { DecisionPortfolioView } from './decision-portfolio'
import type { EnterpriseCostAmountDto, EnterpriseCostValueDto } from './context'

export type InvestmentBudgetBasis = 'cash' | 'period_cost' | 'commitment'
export interface InvestmentCommandAction {
  readonly allowed: boolean
  readonly reasonCode: string | null
}
export interface InvestmentBudgetTarget extends InvestmentCommandAction {
  readonly projectId: string
  readonly projectName: string
  readonly baselineId: string
  readonly periodMappingRevisionId: string | null
  readonly amount: EnterpriseCostAmountDto | null
  readonly period: EnterprisePeriod | null
  readonly budgetBasis: InvestmentBudgetBasis | null
}
export interface InvestmentCommandOptions extends EnterpriseScope {
  readonly portfolio: DecisionPortfolioView
  readonly actions: Readonly<
    Record<'select' | 'approve' | 'reserve' | 'link' | 'release', InvestmentCommandAction>
  >
  readonly approvalBases: readonly (InvestmentCommandAction & {
    readonly basis: InvestmentBudgetBasis
    readonly cost: EnterpriseCostValueDto
  })[]
  readonly budgetTargets: readonly InvestmentBudgetTarget[]
}
