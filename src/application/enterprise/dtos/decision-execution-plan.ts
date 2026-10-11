import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionRecord, DecisionTarget } from '@/domain/enterprise/decision-case'
import type {
  DecisionExecutionPlanRevision,
  DecisionExecutionObservation,
  DecisionExecutionState,
} from '@/domain/enterprise/decision-execution-plan'
export interface CreateDecisionExecutionInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly decisionRecordId: string
  readonly evaluationFingerprint: string
  readonly fields: Omit<DecisionExecutionPlanRevision['fields'], 'state' | 'observationRevisionIds'>
}
export interface DecisionExecutionRef {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly planId: string
}
export interface TransitionDecisionExecutionInput extends DecisionExecutionRef {
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
  readonly state: DecisionExecutionState
}
export interface RecordDecisionExecutionInput extends Omit<
  TransitionDecisionExecutionInput,
  'state'
> {
  readonly observation: Pick<
    DecisionExecutionObservation,
    'occurredAt' | 'outcome' | 'description' | 'correctsObservationRevisionId'
  >
}
export interface DecisionExecutionView {
  readonly planId: string
  readonly revisionId: string
  readonly generation: number
  readonly caseId: string
  readonly selection: DecisionRecord
  readonly target: DecisionTarget
  readonly fields: DecisionExecutionPlanRevision['fields']
  readonly observations: readonly DecisionExecutionObservation[]
  readonly syntheticDependency: boolean
  readonly completedMeans: 'observation_finished_not_benefit_achieved'
}
