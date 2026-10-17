import type { DecisionRecord } from '@/domain/enterprise/decision-case'
import type { StoredDecisionEvaluation } from '../ports/enterprise-evaluation-repository'
import type { DecisionCaseViewDto } from './decisions'

export type DecisionRecordDto = DecisionRecord
export type DecisionEvaluationViewDto = StoredDecisionEvaluation
export interface DecisionCaseListDto {
  readonly items: readonly DecisionCaseViewDto[]
  readonly nextCursor: string | null
}
export interface DecisionFreezeInputDto {
  readonly expectedCaseRevisionId: string
  readonly previewFingerprint: string
}
export interface DecisionRecordInputDto {
  readonly expectedCaseRevisionId: string
  readonly evaluationRunId: string
  readonly expectedCurrentDecisionRecordId: string | null
  readonly selectionType: 'select' | 'defer' | 'reject'
  readonly selectedAlternativeRevisionId: string | null
  readonly reason: string
  readonly conditions: readonly string[]
}
