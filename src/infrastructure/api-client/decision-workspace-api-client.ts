import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '@/application/enterprise/dtos/decision-workspace'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import { PlatformApiClient } from './platform-api-client'
import {
  enterpriseId as id,
  enterprisePath,
  enterpriseCancellation as cancellation,
} from './enterprise-path'

export class DecisionWorkspaceApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    signal?: AbortSignal,
  ): Promise<DecisionWorkspaceDto> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: id(evaluationRunId),
    })
    return this.api.request(
      `${enterprisePath(scope, 'views/decision-cases')}/${id(caseId)}?${query}`,
      cancellation(signal),
    )
  }
  detail(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    graphId: 'G03' | 'G04',
    pointId: string,
    signal?: AbortSignal,
  ): Promise<DecisionWorkspaceGraphDetailDto> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: id(evaluationRunId),
      pointId: id(pointId),
    })
    return this.api.request(
      `${enterprisePath(scope, 'views/decision-cases')}/${id(caseId)}/graphs/${graphId}/details?${query}`,
      cancellation(signal),
    )
  }
  evaluate(
    scope: EnterpriseScope,
    caseId: string,
    expectedCaseRevisionId: string,
    key: string,
    signal?: AbortSignal,
  ): Promise<StoredDecisionWorkflowEvaluation> {
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/evaluations/workflow/automatic`,
      {
        method: 'POST',
        body: { dataMode: scope.dataMode, expectedCaseRevisionId: id(expectedCaseRevisionId) },
        idempotencyKey: key,
        ...cancellation(signal),
      },
    )
  }
}
