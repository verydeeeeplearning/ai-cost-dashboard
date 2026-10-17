import type { DecisionReadiness } from '@/domain/enterprise/decision-readiness'
import type { WorkloadResultBinding } from '@/domain/enterprise/workload-result-binding'
import type { PublicEvidenceTransfer } from '@/domain/enterprise/public-evidence-selection'
import type { EnterpriseProvenance } from '@/domain/enterprise/revision'
import type { AppliedEffectRef } from '@/domain/enterprise/operating-model'
import type { EnterpriseCostValueDto } from './context'
import type {
  DecisionCase,
  DecisionCaseRevision,
  DecisionConstraint,
  DecisionTarget,
} from '@/domain/enterprise/decision-case'
import type {
  AlternativeRevision,
  FixedEvaluationRunRef,
  OutcomeDenominator,
} from '@/domain/enterprise/alternative'
import type {
  EnterpriseEvidenceRef,
  EnterprisePeriod,
  EnterpriseRecognitionBasis,
} from '@/domain/enterprise/context'
import type { DecisionEvaluationDocument } from './decision-evaluation'

export type DecisionTargetInputDto =
  | Omit<Extract<DecisionTarget, { readonly type: 'service' }>, 'organizationId' | 'dataMode'>
  | Omit<Extract<DecisionTarget, { readonly type: 'resource' }>, 'organizationId' | 'dataMode'>
  | Omit<Extract<DecisionTarget, { readonly type: 'contract' }>, 'organizationId' | 'dataMode'>
  | Omit<Extract<DecisionTarget, { readonly type: 'portfolio' }>, 'organizationId' | 'dataMode'>

export interface DecisionCostLineInputDto {
  readonly economicEventKey: string
  readonly sourceLineKey: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
  readonly period: EnterprisePeriod
  readonly inclusion: 'included' | 'excluded' | 'unknown'
  readonly exclusionReason: string | null
  readonly includedInEconomicEventKey: string | null
  readonly cost: EnterpriseCostValueDto
}
export interface DecisionComponentInputDto {
  readonly target: DecisionTargetInputDto | null
  readonly execution: FixedEvaluationRunRef | null
  readonly period: EnterprisePeriod
  readonly humanMinutes: string | null
  readonly costLines: readonly DecisionCostLineInputDto[]
}
export type DecisionOutcomeInputDto =
  | Omit<Extract<OutcomeDenominator, { readonly status: 'calculated' }>, 'confidence'>
  | Exclude<OutcomeDenominator, { readonly status: 'calculated' }>

export interface DecisionCandidateInputDto {
  /** N02 내부에서만 채우며 구형 HTTP의 자유 입력으로 받지 않습니다. */
  readonly publicEvidenceTransfer?: PublicEvidenceTransfer
  readonly serverResolvedOrigin?: {
    readonly syntheticDependency: boolean
    readonly outcomeConfidence: 'assumed' | 'observed' | null
    readonly costLineProvenances: readonly (readonly EnterpriseProvenance[])[]
    readonly economicEventIds: readonly (readonly string[])[]
    readonly appliedEffectRefs: readonly (readonly AppliedEffectRef[])[]
  }
  /** 명시 N02 계약의 서버 resolver가 검증한 내부 참조입니다. 구형 HTTP는 받지 않습니다. */
  readonly workloadResultBindings?: readonly WorkloadResultBinding[]
  readonly key: string
  readonly alternativeId?: string
  readonly name: string
  readonly changeType: AlternativeRevision['changeType']
  readonly period: EnterprisePeriod
  readonly costCoverage: AlternativeRevision['costCoverage']
  readonly missingCostFields: readonly string[]
  readonly qualityRatio: string | null
  readonly responseTime?: AlternativeRevision['responseTime']
  readonly outcome: DecisionOutcomeInputDto
  readonly components: readonly DecisionComponentInputDto[]
  readonly assumptions: AlternativeRevision['assumptions']
  readonly evidence: readonly EnterpriseEvidenceRef[]
}

export interface DecisionCaseFieldsDto {
  readonly name: string
  readonly purpose: string
  readonly decisionType: DecisionCaseRevision['decisionType']
  readonly ownerRole: string
  readonly targets: readonly DecisionTargetInputDto[]
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly costBasis: DecisionCaseRevision['costBasis']
  readonly outcomeDefinitionRevisionId: string | null
  readonly requirementRevisionId: string | null
  readonly costBoundaryRevisionId: string | null
  readonly deadline: string | null
  readonly reviewPolicyRevisionId: string | null
  readonly constraints: readonly DecisionConstraint[]
  readonly baselineKey: string | null
  readonly candidates: readonly DecisionCandidateInputDto[]
}

export type AlternativeRevisionDto = Omit<AlternativeRevision, 'components'> & {
  readonly components: readonly (Omit<AlternativeRevision['components'][number], 'costLines'> & {
    readonly costLines: readonly (Omit<
      AlternativeRevision['components'][number]['costLines'][number],
      'cost'
    > & { readonly cost: EnterpriseCostValueDto })[]
  })[]
}
export interface DecisionCaseViewDto {
  readonly decisionCase: DecisionCase
  readonly revision: DecisionCaseRevision
  readonly alternatives: readonly AlternativeRevisionDto[]
  readonly currentDecisionRecordId: string | null
  /** 기준안 준비 상태이며, 전체 평가·권한 충족을 뜻하지 않는다. */
  readonly readiness?: DecisionReadiness
}
export interface DecisionPreviewDto {
  readonly caseRevisionId: string
  readonly previewFingerprint: string
  readonly document: DecisionEvaluationDocument
}
