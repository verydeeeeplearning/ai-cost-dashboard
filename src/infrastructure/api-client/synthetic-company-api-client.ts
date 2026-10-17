import type {
  SyncSyntheticCompanyInput,
  SyncSyntheticCompanyResult,
} from '@/application/enterprise/dtos/synthetic-company-sync'
import { PlatformApiClient } from './platform-api-client'
import { enterpriseCancellation, enterpriseId } from './enterprise-path'

export class SyntheticCompanyApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  sync(
    input: SyncSyntheticCompanyInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<SyncSyntheticCompanyResult> {
    if (input.dataMode !== 'demo') throw new TypeError('합성 시연에서만 갱신할 수 있습니다.')
    return this.api.request(
      `/api/organizations/${enterpriseId(input.organizationId)}/enterprise/synthetic-company-settings/sync`,
      {
        method: 'POST',
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
        body: {
          dataMode: input.dataMode,
          caseId: enterpriseId(input.caseId),
          decisionRecordId: enterpriseId(input.decisionRecordId),
          evaluationRunId: enterpriseId(input.evaluationRunId),
          evaluationFingerprint: input.evaluationFingerprint,
          alternativeRevisionId: enterpriseId(input.alternativeRevisionId),
          profileKey: input.profileKey,
        },
      },
    )
  }
}
