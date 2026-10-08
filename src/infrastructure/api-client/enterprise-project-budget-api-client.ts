import type { BaselineListDto, ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import type { ApproveBaselineRequest } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { enterpriseId } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'
/** 기존 프로젝트 BudgetBaseline의 실제 계약을 소비한다. 투자 승인과 예약은 별도다. */
export class EnterpriseProjectBudgetApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  list(projectId: string, signal?: AbortSignal): Promise<BaselineListDto> {
    return this.api.request(`/api/projects/${enterpriseId(projectId)}/budget-baselines`, { signal })
  }
  approve(
    projectId: string,
    request: ApproveBaselineRequest,
    key: string,
    signal?: AbortSignal,
  ): Promise<ApproveBaselineDto> {
    return this.api.request(`/api/projects/${enterpriseId(projectId)}/budget-baselines`, {
      method: 'POST',
      body: request,
      idempotencyKey: key,
      signal,
    })
  }
}
