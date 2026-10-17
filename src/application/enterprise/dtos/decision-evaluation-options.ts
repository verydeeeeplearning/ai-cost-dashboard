import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'

export type DecisionEvaluationOptionFormat =
  | 'ai-cost-dashboard/decision-evaluation'
  | 'ai-cost-dashboard/decision-workflow-evaluation'
  | 'ai-cost-dashboard/token-supply-chain-evaluation'

export interface DecisionEvaluationOptionsQuery {
  readonly caseRevisionId?: string
  readonly limit?: number
  readonly cursor?: string
}

/** 후보 참조는 내부 조회용이며 사용자에게 원문을 노출하지 않습니다. */
export interface DecisionEvaluationOptionCandidate extends EnterpriseScope {
  readonly id: string
  readonly caseRevisionId: string
  readonly createdAt: string
  readonly format: string
  readonly version: number
}

export interface DecisionEvaluationOption {
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly format: DecisionEvaluationOptionFormat
  readonly version: 1
  readonly engineVersion: string
  readonly createdAt: string
  readonly caseRevisionId: string
  readonly caseName: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly alternatives: readonly {
    readonly alternativeRevisionId: string
    readonly alternativeName: string
    readonly period: EnterprisePeriod
  }[]
  readonly sourceState: 'readable'
}

export interface DecisionEvaluationOptionsDto extends EnterpriseScope {
  readonly caseId: string
  readonly items: readonly DecisionEvaluationOption[]
  readonly nextCursor: string | null
}
