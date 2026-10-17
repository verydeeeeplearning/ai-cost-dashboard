import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  CreateDecisionExecutionInput,
  DecisionExecutionView,
} from '@/application/enterprise/dtos/decision-execution-plan'
import { PlatformApiClient } from './platform-api-client'
import { enterprisePath, enterpriseId, enterpriseCancellation } from './enterprise-path'

export class DecisionExecutionApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  list(
    scope: EnterpriseScope,
    caseId: string,
    signal?: AbortSignal,
  ): Promise<{ readonly items: readonly DecisionExecutionView[] }> {
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${enterpriseId(caseId)}/execution-plans?dataMode=${scope.dataMode}`,
      enterpriseCancellation(signal),
    )
  }
  create(
    scope: EnterpriseScope,
    caseId: string,
    input: Omit<CreateDecisionExecutionInput, 'scope' | 'caseId'>,
    key: string,
    signal?: AbortSignal,
  ): Promise<DecisionExecutionView> {
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${enterpriseId(caseId)}/execution-plans`,
      {
        method: 'POST',
        body: { ...input, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...enterpriseCancellation(signal),
      },
    )
  }
}
