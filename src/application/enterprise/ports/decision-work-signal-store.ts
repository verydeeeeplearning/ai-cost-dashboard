import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionWorkSignalOccurrence,
  DecisionWorkSignalPolicy,
  DecisionWorkSignalSource,
} from '@/domain/enterprise/decision-work-signal'
export interface StoredDecisionWorkSignal extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/decision-work-signal'
  readonly version: 1 | 2 | 3
  readonly monitorId?: string
  readonly sampleBindings?: readonly {
    readonly comparisonId: string
    readonly comparisonHash: string
    readonly metric: string
    readonly economicSampleKey: string
    readonly observedAt: string
  }[]
  readonly management?: import('@/domain/enterprise/decision-work-item').WorkItemManagement
  readonly workItemId: string
  readonly workflowRevisionId: string
  readonly generation: number
  readonly syntheticDependency: boolean
  readonly serviceId: string
  readonly targetRevisionId: string
  readonly conditionRevisionId: string
  readonly causeRevisionId: string
  readonly policy: DecisionWorkSignalPolicy
  readonly occurrence: DecisionWorkSignalOccurrence
  readonly sources: readonly (DecisionWorkSignalSource & { readonly entityId: string })[]
  readonly transition:
    'create' | 'merge' | 'clear' | 'resume' | 'suppressed' | 'undetermined' | 'defer' | 'manage'
  readonly notify: boolean
  readonly commandId: string | null
  readonly commandHash: string | null
  readonly payloadHash: string
}
export interface DecisionWorkSignalReader {
  hasSource(scope: EnterpriseScope, workItemId: string, sourceRevisionId: string): Promise<boolean>
  getRevision(
    scope: EnterpriseScope,
    workflowRevisionId: string,
  ): Promise<StoredDecisionWorkSignal | null>
  get(scope: EnterpriseScope, workItemId: string): Promise<StoredDecisionWorkSignal | null>
  find(scope: EnterpriseScope, naturalKey: string): Promise<StoredDecisionWorkSignal | null>
  list(scope: EnterpriseScope, limit: number): Promise<readonly StoredDecisionWorkSignal[]>
}
export interface DecisionWorkSignalStore extends DecisionWorkSignalReader {
  append(value: StoredDecisionWorkSignal): Promise<void>
}
