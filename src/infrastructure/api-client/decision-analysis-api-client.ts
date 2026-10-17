import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionAnalysisStatus } from '@/application/enterprise/dtos/decision-analysis-status'
import type { DecisionLaborOptions } from '@/application/enterprise/dtos/decision-labor-options'
import type {
  DecisionAxisSelection,
  DecisionSensitivityAxesView,
} from '@/application/enterprise/dtos/decision-sensitivity-axes'
import type { FixDecisionAnalysisModelInput } from '@/domain/enterprise/decision-analysis-model'
import type { EnqueueDecisionAnalysisJobInput } from '@/application/enterprise/ports/decision-analysis-executor'
import { PlatformApiClient } from './platform-api-client'
import {
  enterpriseId as id,
  enterprisePath,
  enterpriseCancellation as cancellation,
} from './enterprise-path'

export class DecisionAnalysisApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  sensitivityAxes(
    input: Omit<DecisionAxisSelection, 'caseRevisionId' | 'modelSourceManifestHash'>,
    signal?: AbortSignal,
  ): Promise<DecisionSensitivityAxesView> {
    const query = new URLSearchParams({
      dataMode: input.dataMode,
      evaluationRunId: id(input.evaluationRunId),
      evaluationFingerprint: input.evaluationFingerprint,
    })
    return this.api.request(
      `${enterprisePath(input, 'decision-cases')}/${id(input.caseId)}/sensitivity-axes?${query}`,
      cancellation(signal),
    )
  }
  prepareSensitivityAxes(
    input: DecisionAxisSelection,
    key: string,
    signal?: AbortSignal,
  ): Promise<DecisionSensitivityAxesView> {
    if (input.dataMode !== 'demo')
      throw new TypeError('합성 시연에서만 회사 변화 가정을 준비할 수 있습니다.')
    return this.api.request(
      `${enterprisePath(input, 'decision-cases')}/${id(input.caseId)}/sensitivity-axes`,
      {
        method: 'POST',
        idempotencyKey: key,
        ...cancellation(signal),
        body: {
          dataMode: input.dataMode,
          evaluationRunId: id(input.evaluationRunId),
          evaluationFingerprint: input.evaluationFingerprint,
          caseRevisionId: id(input.caseRevisionId),
          modelSourceManifestHash: input.modelSourceManifestHash,
        },
      },
    )
  }
  laborOptions(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    signal?: AbortSignal,
  ): Promise<DecisionLaborOptions> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: id(evaluationRunId),
    })
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/analysis-models?${query}`,
      cancellation(signal),
    )
  }
  prepareLaborRoles(
    input: EnterpriseScope & {
      caseId: string
      evaluationRunId: string
      evaluationFingerprint: string
    },
    key: string,
    signal?: AbortSignal,
  ): Promise<{ prepared: readonly unknown[]; unavailable: number; syntheticDependency: true }> {
    return this.api.request(
      `${enterprisePath(input, 'decision-cases')}/${id(input.caseId)}/evaluations/${id(input.evaluationRunId)}/labor-role-bindings/from-profile`,
      {
        method: 'POST',
        body: { dataMode: input.dataMode, evaluationFingerprint: input.evaluationFingerprint },
        idempotencyKey: key,
        ...cancellation(signal),
      },
    )
  }
  fixModel(
    input: FixDecisionAnalysisModelInput,
    key: string,
    signal?: AbortSignal,
  ): Promise<{ id: string; sourceManifestHash: string; evaluationRunId: string }> {
    const { scope, caseId, ...selection } = input
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/analysis-models`,
      {
        method: 'POST',
        body: { ...selection, dataMode: scope.dataMode },
        idempotencyKey: key,
        ...cancellation(signal),
      },
    )
  }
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
