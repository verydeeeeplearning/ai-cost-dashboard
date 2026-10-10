import 'server-only'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionWorkflowEvaluationDocument } from '@/application/enterprise/dtos/decision-workflow-evaluation'
import { DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-workflow-engine-artifact'
import { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'

/** 지원하는 정확 아티팩트만 실행합니다. 엔진 변경 전 기존 버전을 보관·등록해야 합니다. */
export async function reproduceDecisionWorkflow(
  identity: Pick<
    DecisionWorkflowEvaluationDocument,
    'format' | 'version' | 'engineVersion' | 'engineArtifactHash'
  >,
  input: Parameters<typeof evaluateFixedDecisionWorkflow>[0],
  hasher: Hasher,
) {
  if (
    identity.format !== 'ai-cost-dashboard/decision-workflow-evaluation' ||
    identity.version !== 1 ||
    identity.engineVersion !== 'decision-workflow/1' ||
    identity.engineArtifactHash !== DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH
  )
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  return evaluateFixedDecisionWorkflow(input, hasher)
}
