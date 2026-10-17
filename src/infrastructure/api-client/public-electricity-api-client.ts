import type { PublicElectricityCaseSelection } from '@/application/enterprise/dtos/public-electricity-profile'
import type { PublicElectricityCosts } from '@/application/enterprise/use-cases/public-electricity-costs'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'

export type PublicElectricityPreview = Awaited<ReturnType<PublicElectricityCosts['preview']>>
export type PublicElectricitySaved = Awaited<ReturnType<PublicElectricityCosts['execute']>>
export class PublicElectricityApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  preview(
    input: PublicElectricityCaseSelection,
    signal: AbortSignal,
  ): Promise<PublicElectricityPreview> {
    const query = new URLSearchParams({
      dataMode: input.dataMode,
      evaluationRunId: enterpriseId(input.evaluationRunId),
      fingerprint: input.evaluationFingerprint,
      alternativeRevisionId: enterpriseId(input.alternativeRevisionId),
    })
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/views/decision-cases/${enterpriseId(input.caseId)}/public-electricity?${query}`,
      enterpriseCancellation(signal),
    )
  }
  fromProfile(
    input: PublicElectricityCaseSelection,
    key: string,
    signal: AbortSignal,
  ): Promise<PublicElectricitySaved> {
    if (input.dataMode !== 'demo')
      throw new TypeError('합성 시연에서만 전력 가정을 평가할 수 있습니다.')
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/decision-cases/${enterpriseId(input.caseId)}/evaluations/${enterpriseId(input.evaluationRunId)}/public-electricity/from-profile`,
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
}
