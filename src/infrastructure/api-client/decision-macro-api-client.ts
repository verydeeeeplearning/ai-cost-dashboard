import type {
  DecisionMacroInvestmentSelection,
  DecisionMacroInvestmentPreviewDto,
} from '@/application/enterprise/dtos/decision-macro-investment'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'

export class DecisionMacroApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  prepareCompany(
    input: DecisionMacroInvestmentSelection,
    key: string,
    signal: AbortSignal,
  ): Promise<DecisionMacroInvestmentPreviewDto> {
    if (input.dataMode !== 'demo')
      throw new TypeError('합성 시연에서만 회사 투자 가정을 준비할 수 있습니다.')
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/decision-cases/${enterpriseId(input.caseId)}/evaluations/${enterpriseId(input.evaluationRunId)}/macro-investment/from-company-profile`,
      {
        method: 'POST',
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
        body: {
          dataMode: input.dataMode,
          evaluationFingerprint: input.evaluationFingerprint,
          alternativeRevisionId: enterpriseId(input.alternativeRevisionId),
        },
      },
    )
  }
  preview(
    input: DecisionMacroInvestmentSelection,
    signal: AbortSignal,
    policyId?: string,
  ): Promise<DecisionMacroInvestmentPreviewDto> {
    const query = new URLSearchParams({
      dataMode: input.dataMode,
      evaluationRunId: enterpriseId(input.evaluationRunId),
      fingerprint: input.evaluationFingerprint,
      alternativeRevisionId: enterpriseId(input.alternativeRevisionId),
    })
    if (policyId) query.set('policyId', enterpriseId(policyId))
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/views/decision-cases/${enterpriseId(input.caseId)}/macro-investment?${query}`,
      enterpriseCancellation(signal),
    )
  }
}
