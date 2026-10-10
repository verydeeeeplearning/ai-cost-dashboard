import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionWorkflowIdentity,
  DecisionWorkflowKind,
  DecisionWorkflowRevision,
} from '@/domain/enterprise/decision-workflow'

export interface DecisionWorkflowReader {
  getById(scope: EnterpriseScope, id: string): Promise<DecisionWorkflowIdentity | null>
  findByNaturalKey(
    scope: EnterpriseScope,
    kind: DecisionWorkflowKind,
    naturalKey: string,
  ): Promise<DecisionWorkflowIdentity | null>
  getRevision(scope: EnterpriseScope, revisionId: string): Promise<DecisionWorkflowRevision | null>
  list(
    scope: EnterpriseScope,
    query: {
      readonly kind: DecisionWorkflowKind
      readonly limit: number
      readonly cursor?: { readonly updatedAt: string; readonly id: string }
    },
  ): Promise<readonly DecisionWorkflowIdentity[]>
}

/** 업무 전이는 각 자료군의 도메인·use-case가 검사합니다. 저장은 감사·멱등과 같은 UoW를 사용합니다. */
export interface DecisionWorkflowRepository extends DecisionWorkflowReader {
  insert(identity: DecisionWorkflowIdentity): Promise<void>
  appendRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: DecisionWorkflowRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
}
