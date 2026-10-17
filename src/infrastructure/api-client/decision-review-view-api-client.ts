import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'

export class DecisionReviewViewApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    fingerprint: string,
    signal?: AbortSignal,
    paymentClassificationId?: string,
    contractVersion?: 'token-supply-chain/1',
  ): Promise<DecisionReviewView> {
    if (!['demo', 'customer'].includes(scope.dataMode) || !/^[a-f0-9]{64}$/.test(fingerprint))
      throw new TypeError('고정 평가의 자료 모드와 지문이 필요합니다.')
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: enterpriseId(evaluationRunId),
      fingerprint,
    })
    if (contractVersion) query.set('contractVersion', contractVersion)
    if (paymentClassificationId)
      query.set('paymentClassificationId', enterpriseId(paymentClassificationId))
    return this.api.request(
      `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/views/decision-cases/${enterpriseId(caseId)}/review?${query}`,
      enterpriseCancellation(signal),
    )
  }
}
