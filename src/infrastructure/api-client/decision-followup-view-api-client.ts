import type {
  ReadDecisionFollowupInput,
  DecisionFollowupView,
} from '@/application/enterprise/dtos/decision-followup'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseId, enterpriseCancellation } from './enterprise-path'

export class DecisionFollowupViewApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(input: ReadDecisionFollowupInput, signal?: AbortSignal): Promise<DecisionFollowupView> {
    if (!['demo', 'customer'].includes(input.scope.dataMode))
      throw new TypeError('자료 모드가 필요합니다.')
    const query = new URLSearchParams({
      dataMode: input.scope.dataMode,
      decisionRecordId: enterpriseId(input.decisionRecordId),
    })
    if (input.comparisonId) query.set('comparisonId', enterpriseId(input.comparisonId))
    if ('contractVersion' in input) {
      if (
        input.contractVersion !== 'token-supply-chain/1' ||
        !/^[a-f0-9]{64}$/.test(input.supplyChainFingerprint)
      )
        throw new TypeError('고정 공급망 계약과 fingerprint가 필요합니다.')
      query.set('contractVersion', input.contractVersion)
      query.set('supplyChainEvaluationId', enterpriseId(input.supplyChainEvaluationId))
      query.set('supplyChainFingerprint', input.supplyChainFingerprint)
      query.set('alternativeRevisionId', enterpriseId(input.alternativeRevisionId))
      if (input.observationEvidenceRevisionId)
        query.set(
          'observationEvidenceRevisionId',
          enterpriseId(input.observationEvidenceRevisionId),
        )
    }
    return this.api.request(
      `/api/organizations/${enterpriseId(input.scope.organizationId)}/enterprise/views/decision-cases/${enterpriseId(input.caseId)}/follow-up?${query}`,
      enterpriseCancellation(signal),
    )
  }
}
