import type { BudgetBaseline } from '@/domain/platform/budgets/budget-baseline'

export interface StoredBudgetBaseline extends BudgetBaseline {
  readonly organizationId: string
  readonly requestId: string
}
export interface BudgetBaselineRepository {
  insert(baseline: StoredBudgetBaseline): Promise<void>
  updateTransition(baseline: StoredBudgetBaseline): Promise<boolean>
  findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredBudgetBaseline | null>
  findCurrent(organizationId: string, projectId: string): Promise<StoredBudgetBaseline | null>
  listByProject(
    organizationId: string,
    projectId: string,
    limit?: number,
  ): Promise<readonly StoredBudgetBaseline[]>
}
