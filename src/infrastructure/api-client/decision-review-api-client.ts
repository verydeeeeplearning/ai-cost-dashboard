import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  CreateDecisionReviewInput,
  TransitionDecisionReviewInput,
  AssignDecisionReviewInput,
  DecisionReviewRequestList,
  DecisionReviewRequestView,
} from '@/application/enterprise/dtos/decision-review-request'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId, enterpriseCancellation } from './enterprise-path'
const base = (scope: EnterpriseScope, caseId: string) => {
  if (!['demo', 'customer'].includes(scope.dataMode))
    throw new TypeError('자료 모드를 선택해야 합니다.')
  return `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/decision-cases/${enterpriseId(caseId)}/review-requests`
}
export class DecisionReviewApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  list(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    signal?: AbortSignal,
    contractVersion?: 'token-supply-chain/1',
  ): Promise<DecisionReviewRequestList> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: enterpriseId(evaluationRunId),
    })
    if (contractVersion) query.set('contractVersion', contractVersion)
    return this.api.request(`${base(scope, caseId)}?${query}`, enterpriseCancellation(signal))
  }
  read(
    scope: EnterpriseScope,
    caseId: string,
    requestId: string,
    signal?: AbortSignal,
    contractVersion?: 'token-supply-chain/1',
  ): Promise<DecisionReviewRequestView> {
    return this.api.request(
      `${base(scope, caseId)}/${enterpriseId(requestId)}?dataMode=${scope.dataMode}${contractVersion ? '&contractVersion=' + encodeURIComponent(contractVersion) : ''}`,
      enterpriseCancellation(signal),
    )
  }
  create(
    input: CreateDecisionReviewInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<DecisionReviewRequestView> {
    const { scope, caseId, ...body } = input
    return this.api.request(base(scope, caseId), {
      method: 'POST',
      body: { ...body, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...enterpriseCancellation(signal),
    })
  }
  transition(
    input: TransitionDecisionReviewInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<DecisionReviewRequestView> {
    const { scope, caseId, requestId, ...body } = input
    return this.api.request(`${base(scope, caseId)}/${enterpriseId(requestId)}/transitions`, {
      method: 'POST',
      body: { ...body, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...enterpriseCancellation(signal),
    })
  }
  assign(
    input: AssignDecisionReviewInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<DecisionReviewRequestView> {
    const { scope, caseId, requestId, ...body } = input
    return this.api.request(`${base(scope, caseId)}/${enterpriseId(requestId)}/assignments`, {
      method: 'POST',
      body: { ...body, dataMode: scope.dataMode },
      idempotencyKey: key,
      ...enterpriseCancellation(signal),
    })
  }
}
