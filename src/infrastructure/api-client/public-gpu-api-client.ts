import type {
  PublicGpuSelection,
  PublicGpuPreviewDto,
  PublicGpuFromProfileInput,
  PublicGpuConsumptionDto,
} from '@/application/enterprise/dtos/public-gpu-profile'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'
import type { PrepareSyntheticCloudGpuAlternative } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-alternative'

export class PublicGpuApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  prepareCloudAlternative(
    input: Omit<PublicGpuSelection, 'alternativeRevisionId'>,
    key: string,
    signal: AbortSignal,
  ): ReturnType<PrepareSyntheticCloudGpuAlternative['execute']> {
    if (input.dataMode !== 'demo')
      throw new TypeError('합성 시연에서만 회사 대안을 준비할 수 있습니다.')
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/decision-cases/${enterpriseId(input.caseId)}/evaluations/${enterpriseId(input.evaluationRunId)}/public-gpu/prepare-cloud-alternative`,
      {
        method: 'POST',
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
        body: { dataMode: input.dataMode, evaluationFingerprint: input.evaluationFingerprint },
      },
    )
  }
  preview(input: PublicGpuSelection, signal: AbortSignal): Promise<PublicGpuPreviewDto> {
    const query = new URLSearchParams({
      dataMode: input.dataMode,
      evaluationRunId: enterpriseId(input.evaluationRunId),
      fingerprint: input.evaluationFingerprint,
      alternativeRevisionId: enterpriseId(input.alternativeRevisionId),
    })
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/views/decision-cases/${enterpriseId(input.caseId)}/public-gpu?${query}`,
      enterpriseCancellation(signal),
    )
  }
  fromProfile(
    input: PublicGpuFromProfileInput,
    key: string,
    signal: AbortSignal,
  ): Promise<PublicGpuConsumptionDto> {
    if (input.dataMode !== 'demo')
      throw new TypeError('합성 시연에서만 GPU 가정을 평가할 수 있습니다.')
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/decision-cases/${enterpriseId(input.caseId)}/evaluations/${enterpriseId(input.evaluationRunId)}/public-gpu/from-profile`,
      {
        method: 'POST',
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
        body: {
          dataMode: input.dataMode,
          evaluationFingerprint: input.evaluationFingerprint,
          alternativeRevisionId: enterpriseId(input.alternativeRevisionId),
          profileCandidateId: input.profileCandidateId,
        },
      },
    )
  }
}
