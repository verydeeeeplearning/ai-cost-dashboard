import 'server-only'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionWorkflowEvaluationDocument } from '@/application/enterprise/dtos/decision-workflow-evaluation'
import { DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-workflow-engine-artifact'
import { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import { evaluateArchivedDecisionWorkflow } from './archives/decision-workflow-f22c.mjs'
import { evaluateArchivedDecisionWorkflow as evaluate5c73a4Workflow } from './archives/decision-workflow-5c73a4.mjs'
import { evaluateArchivedDecisionWorkflow as evaluate6a1082Workflow } from './archives/decision-workflow-6a1082.mjs'

const archivedF22cHash = 'f22c72c21c7a7b1e5ef1d14667b62f1af87a1b820cd348722a869b8a4f24d2d6'
const archived5c73a4Hash = '5c73a454f797f0a1b54e2d8bc78356c9451179cbe5e9bb220dbf16134b88cf6a'
const archived6a1082Hash = '6a10824356da286de8c2510b692ae36fc8f939e65b8ac4c8be55a35e1e8fdf87'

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
    (identity.engineArtifactHash !== DECISION_WORKFLOW_ENGINE_ARTIFACT_HASH &&
      identity.engineArtifactHash !== archivedF22cHash &&
      identity.engineArtifactHash !== archived5c73a4Hash &&
      identity.engineArtifactHash !== archived6a1082Hash)
  )
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (identity.engineArtifactHash === archived5c73a4Hash)
    return evaluate5c73a4Workflow(input, hasher)
  if (identity.engineArtifactHash === archived6a1082Hash)
    return evaluate6a1082Workflow(input, hasher)
  return identity.engineArtifactHash === archivedF22cHash
    ? evaluateArchivedDecisionWorkflow(input, hasher)
    : evaluateFixedDecisionWorkflow(input, hasher)
}
