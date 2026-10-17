import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  CreateDecisionFollowupComparison,
  DecisionFollowupComparisonDocument,
} from '@/application/enterprise/dtos/decision-followup-comparison'
import type { EnterpriseWire } from './enterprise-wire'
import { enterpriseServerPath } from './enterprise-wire'
import { enterpriseId } from './enterprise-path'
import { PlatformApiClient } from './platform-api-client'
export type FollowupComparison = EnterpriseWire<DecisionFollowupComparisonDocument>
export type FollowupSelection = Omit<
  CreateDecisionFollowupComparison,
  'organizationId' | 'caseId' | 'logicalCommandId' | 'dataMode'
>
export class EnterpriseFollowupComparisonApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  create(
    scope: EnterpriseScope,
    caseId: string,
    input: FollowupSelection,
    key: string,
    signal?: AbortSignal,
  ): Promise<FollowupComparison> {
    return this.api.request(
      enterpriseServerPath(scope, `decision-cases/${enterpriseId(caseId)}/followup-comparisons`),
      {
        method: 'POST',
        body: { ...input, dataMode: scope.dataMode },
        idempotencyKey: key,
        signal,
      },
    )
  }
  read(
    scope: EnterpriseScope,
    caseId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<{ document: FollowupComparison; currentRestrictions: readonly string[] }> {
    return this.api.request(
      enterpriseServerPath(
        scope,
        `decision-cases/${enterpriseId(caseId)}/followup-comparisons/${enterpriseId(id)}`,
      ) + `?dataMode=${scope.dataMode}`,
      { signal },
    )
  }
}
