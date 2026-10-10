import type { DecisionEvaluationDto } from './decision-evaluation'
import type { DecisionInputManifest } from '@/domain/enterprise/decision-evaluation'
import type { EnterprisePeriod, EnterpriseRecognitionBasis } from '@/domain/enterprise/context'

export interface DecisionWorkflowEvaluationDocument {
  readonly format: 'ai-cost-dashboard/decision-workflow-evaluation'
  readonly version: 1
  readonly engineVersion: 'decision-workflow/1'
  readonly engineArtifactHash: string
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly result: Omit<DecisionEvaluationDto, 'inputManifest'> & {
    readonly fullTcaRanking: readonly (readonly string[])[] | null
    readonly selectionRecommended: false
    readonly inputManifest: {
      readonly engineVersion: 'decision-workflow/1'
      readonly engineArtifactHash: string
      readonly caseInput: DecisionInputManifest
      readonly comparisonScope: {
        readonly period: EnterprisePeriod
        readonly currency: string
        readonly costBasis: EnterpriseRecognitionBasis
        readonly outcomeDefinitionRevisionId: string | null
        readonly requirementRevisionId: string | null
      }
      readonly tcaInputs: readonly {
        readonly alternativeRevisionId: string
        readonly runId: string
        readonly fingerprint: string
        readonly inputHash: string
        readonly resultHash: string
        readonly engineVersion: string
        readonly engineArtifactHash: string | null
        readonly policyVersion: string
        readonly boundaryRevisionId: string
        readonly boundaryHash: string
      }[]
    }
  }
}
