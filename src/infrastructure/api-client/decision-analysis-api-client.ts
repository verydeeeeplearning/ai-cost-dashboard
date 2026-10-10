import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionAnalysisStatus } from '@/application/enterprise/dtos/decision-analysis-status'
import type { EnqueueDecisionAnalysisJobInput } from '@/application/enterprise/ports/decision-analysis-executor'
import { PlatformApiClient } from './platform-api-client'
import {
  enterpriseId as id,
  enterprisePath,
  enterpriseCancellation as cancellation,
} from './enterprise-path'

export class DecisionAnalysisApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  status(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    signal?: AbortSignal,
  ): Promise<DecisionAnalysisStatus> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: id(evaluationRunId),
    })
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/analysis-jobs?${query}`,
      cancellation(signal),
    )
  }
  enqueue(
    input: EnqueueDecisionAnalysisJobInput,
    signal?: AbortSignal,
  ): Promise<DecisionAnalysisJobView> {
    const { scope, caseId, commandId, ...body } = input
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/analysis-jobs`,
      {
        method: 'POST',
        body: { ...body, dataMode: scope.dataMode },
        idempotencyKey: commandId,
        ...cancellation(signal),
      },
    )
  }
  read(
    scope: EnterpriseScope,
    jobId: string,
    signal?: AbortSignal,
  ): Promise<DecisionAnalysisJobView> {
    return this.api.request(
      `${enterprisePath(scope, 'analysis-jobs')}/${id(jobId)}?dataMode=${scope.dataMode}`,
      cancellation(signal),
    )
  }
  run(
    scope: EnterpriseScope,
    jobId: string,
    signal?: AbortSignal,
  ): Promise<DecisionAnalysisJobView> {
    return this.api.request(`${enterprisePath(scope, 'analysis-jobs')}/${id(jobId)}/run`, {
      method: 'POST',
      body: { dataMode: scope.dataMode },
      ...cancellation(signal),
    })
  }
  cancel(
    scope: EnterpriseScope,
    jobId: string,
    signal?: AbortSignal,
  ): Promise<DecisionAnalysisJobView> {
    return this.api.request(`${enterprisePath(scope, 'analysis-jobs')}/${id(jobId)}/cancel`, {
      method: 'POST',
      body: { dataMode: scope.dataMode },
      ...cancellation(signal),
    })
  }
}
