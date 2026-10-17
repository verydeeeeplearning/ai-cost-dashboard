import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionApplicationCoverageDocument } from '@/domain/enterprise/decision-application-coverage'
export interface RecordDecisionApplicationCoverageInput {
  readonly scope: EnterpriseScope
  readonly feedId: string
  readonly caseId: string
}
/** 수량·단위는 서버 feed의 명시 자료이며 요청에서 추정하거나 다시 입력하지 않습니다. */
export type DecisionApplicationCoverageFeedEntry = Omit<
  DecisionApplicationCoverageDocument,
  'id' | 'schemaVersion' | 'policyVersion' | 'payloadHash' | 'createdAt' | 'createdBy'
>
