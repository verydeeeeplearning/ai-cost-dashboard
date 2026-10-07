import type {
  DecisionAlternativeResult,
  DecisionEvaluationResult,
} from '@/domain/enterprise/decision-evaluation'
import type { EnterpriseRecognitionBasis } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto } from './context'

export interface EvaluateDecisionInput {
  readonly caseRevision: import('@/domain/enterprise/decision-case').DecisionCaseRevision
  readonly alternatives: readonly import('@/domain/enterprise/alternative').AlternativeRevision[]
}

export type DecisionAlternativeResultDto = Omit<
  DecisionAlternativeResult,
  'costs' | 'totalCost' | 'unitCost' | 'humanMinutes' | 'knownPartialHumanMinutes'
> & {
  readonly costs: Readonly<Record<EnterpriseRecognitionBasis, EnterpriseCostValueDto>>
  readonly totalCost: EnterpriseCostValueDto
  readonly unitCost: EnterpriseCostValueDto
  readonly humanMinutes: string | null
  readonly knownPartialHumanMinutes: string
}

export type DecisionEvaluationDto = Omit<DecisionEvaluationResult, 'alternativeResults'> & {
  readonly alternativeResults: readonly DecisionAlternativeResultDto[]
}

export interface DecisionEvaluationDocument {
  readonly format: 'ai-cost-dashboard/decision-evaluation'
  readonly version: 1
  readonly engineVersion: 'enterprise-decision-1.0.0'
  readonly fingerprint: string
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly result: DecisionEvaluationDto
}
