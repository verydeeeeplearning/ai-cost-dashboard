import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ReviewCondition } from '@/domain/enterprise/review-condition'
import type {
  DecisionWorkSignalOccurrence,
  DecisionWorkSignalPolicy,
  reduceDecisionWorkSignalOccurrence,
} from '@/domain/enterprise/decision-work-signal'
import type { DecisionFollowupSample } from './decision-followup-sample'

export interface DecisionMonitorSpecification extends EnterpriseScope {
  readonly id: string
  readonly serviceId: string
  readonly targetRevisionId: string
  readonly conditionRevisionId: string
  readonly conditionPayloadHash: string
  readonly causeType: 'cost_change' | 'quality_change'
  readonly condition: Extract<ReviewCondition, { kind: 'metric' }>
  readonly majorCondition: Extract<ReviewCondition, { kind: 'metric' }> | null
  readonly policy: DecisionWorkSignalPolicy
  readonly cohort: Pick<
    DecisionFollowupSample['cohort'],
    'populationId' | 'cohortId' | 'definitionRevisionIds' | 'basis'
  >
}
export interface DecisionMonitorSavedState {
  readonly revisionId: string
  readonly generation: number
  readonly occurrence: DecisionWorkSignalOccurrence
}
type Reduction = ReturnType<typeof reduceDecisionWorkSignalOccurrence>
export interface DecisionMonitorCapture {
  readonly monitor: DecisionMonitorSpecification
  readonly sample: DecisionFollowupSample
  readonly expectedRevisionId: string | null
  readonly expectedGeneration: number
  readonly occurrence: DecisionWorkSignalOccurrence
  readonly transition: Exclude<Reduction['action'], 'replayed' | 'ignored'>
  readonly notify: boolean
  readonly restrictionCode?: 'SOURCE_ELIGIBILITY_INTERRUPTED' | 'SOURCE_CONTINUITY_UNVERIFIED'
}
export interface ConsumeDecisionMonitorSampleInput {
  readonly scope: EnterpriseScope
  readonly monitorId: string
  readonly comparisonId: string
  readonly metric: string
}
export interface ConsumeDecisionMonitorSampleResult {
  readonly status: 'captured' | 'replayed' | 'ignored' | 'undetermined'
  readonly transition: Reduction['action'] | null
  readonly notify: boolean
  readonly occurrence: DecisionWorkSignalOccurrence | null
  readonly reasonCode: string | null
}
