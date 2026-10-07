import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCase, DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'

export interface DecisionCaseRepository {
  insert(decisionCase: DecisionCase): Promise<void>
  list(
    scope: EnterpriseScope,
    input: {
      readonly limit: number
      readonly after?: { readonly updatedAt: string; readonly id: string }
    },
  ): Promise<readonly DecisionCase[]>
  getById(scope: EnterpriseScope, caseId: string): Promise<DecisionCase | null>
  getRevision(scope: EnterpriseScope, revisionId: string): Promise<DecisionCaseRevision | null>
  listRevisions(
    scope: EnterpriseScope,
    caseId: string,
    limit: number,
  ): Promise<readonly DecisionCaseRevision[]>
  /** 기대 head와 generation이 다르면 개정과 head를 모두 보존하고 false를 반환한다. */
  saveRevision(
    scope: EnterpriseScope,
    input: {
      readonly caseId: string
      readonly revision: DecisionCaseRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  saveAlternative(scope: EnterpriseScope, revision: AlternativeRevision): Promise<void>
  getAlternativeRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<AlternativeRevision | null>
  listAlternativeRevisions(
    scope: EnterpriseScope,
    caseRevisionId: string,
  ): Promise<readonly AlternativeRevision[]>
}
