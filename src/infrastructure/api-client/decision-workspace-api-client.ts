import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionModelCostPreview } from '@/application/enterprise/dtos/decision-model-cost-preview'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '@/application/enterprise/dtos/decision-workspace'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { PlatformApiClient } from './platform-api-client'
import {
  enterpriseId as id,
  enterprisePath,
  enterpriseCancellation as cancellation,
} from './enterprise-path'

export class DecisionWorkspaceApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  readSupplyChain(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    signal?: AbortSignal,
  ): Promise<StoredSupplyChainEvaluation> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: id(evaluationRunId),
      contractVersion: 'token-supply-chain/1',
    })
    return this.api.request(
      `${enterprisePath(scope, 'views/decision-cases')}/${id(caseId)}?${query}`,
      cancellation(signal),
    )
  }
  modelCosts(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    signal?: AbortSignal,
  ): Promise<DecisionModelCostPreview> {
    const query = new URLSearchParams({
      dataMode: scope.dataMode,
      evaluationRunId: id(evaluationRunId),
    })
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/model-costs?${query}`,
      cancellation(signal),
    )
  }
  applyModelCosts(
    scope: EnterpriseScope,
    caseId: string,
    evaluationRunId: string,
    model: NonNullable<DecisionModelCostPreview['model']>,
    key: string,
    signal?: AbortSignal,
  ): Promise<StoredDecisionWorkflowEvaluation> {
    return this.api.request(
      `${enterprisePath(scope, 'decision-cases')}/${id(caseId)}/evaluations/workflow/model-costs`,
      {
        method: 'POST',
        idempotencyKey: key,
        ...cancellation(signal),
        body: {
          dataMode: scope.dataMode,
          evaluationRunId: id(evaluationRunId),
          expectedCaseRevisionId: id(model.caseRevisionId),
          modelSourceManifestHash: model.sourceManifestHash,
          expectedProjectionHash: model.projectionHash,
        },
      },
    )
  }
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
