import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionFollowupComparisonInput,
  evaluateDecisionFollowupComparison,
} from '@/domain/enterprise/decision-followup-comparison'
import type { DecisionFollowupSample, DecisionFollowupSamplePin } from './decision-followup-sample'
import type { EnterpriseDataReference } from '../access'

export interface CreateDecisionFollowupComparison extends EnterpriseScope {
  readonly redeploymentPlanRevisionId?: string | null
  readonly caseId: string
  readonly decisionRecordId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly executionPlanRevisionId: string
  readonly executionObservationRevisionId: string
  readonly applicationCoverageRevisionId: string | null
  readonly adjustedPlanLedgerRevisionId: string | null
  readonly actualCostLedgerRevisionId: string | null
  readonly adjustedOutcomeDatasetRevisionId: string | null
  readonly actualOutcomeDatasetRevisionId: string | null
  readonly adjustedLaborDatasetRevisionId: string | null
  readonly actualLaborDatasetRevisionId: string | null
  readonly parentComparisonId: string | null
  readonly producerEventKey: string
  readonly logicalCommandId: string
}
export interface DecisionFollowupHydratedInputs {
  readonly input: DecisionFollowupComparisonInput
  readonly sourcePins: readonly DecisionFollowupSamplePin[]
  readonly metricSources: {
    readonly cost: {
      readonly pins: readonly DecisionFollowupSamplePin[]
      readonly observedAt: string | null
    }
    readonly outcome: {
      readonly pins: readonly DecisionFollowupSamplePin[]
      readonly observedAt: string | null
    }
    readonly labor: {
      readonly pins: readonly DecisionFollowupSamplePin[]
      readonly observedAt: string | null
    }
  }
  readonly dataReferences: readonly EnterpriseDataReference[]
}
export interface DecisionFollowupComparisonDocument extends EnterpriseScope {
  readonly id: string
  readonly schemaVersion: 1
  readonly policyVersion: 'decision-followup-comparison/1'
  readonly caseId: string
  readonly caseRevisionId: string
  readonly decisionRecordId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly parentComparisonId: string | null
  readonly selection: CreateDecisionFollowupComparison
  readonly sourcePins: readonly DecisionFollowupSamplePin[]
  readonly commandHash: string
  readonly inputManifestHash: string
  readonly payloadHash: string
  readonly createdAt: string
  readonly createdBy: string
  readonly syntheticDependency: boolean
  readonly result: ReturnType<typeof evaluateDecisionFollowupComparison>
  readonly samples: readonly Omit<DecisionFollowupSample, 'sourceComparisonHash'>[]
}
