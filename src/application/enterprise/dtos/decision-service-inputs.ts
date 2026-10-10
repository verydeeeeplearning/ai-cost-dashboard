import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFact, DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type { DecisionFactLineage } from '@/domain/enterprise/decision-fact-lineage'
import type { DecisionFeedAllocation } from '@/domain/enterprise/decision-feed-mapping'

export interface DecisionServiceFactRef {
  readonly sourceId: string
  readonly sourceRecordKey: string
  readonly sourceRevision: string
  readonly payloadHash: string
}
export interface DecisionServiceInputEntry {
  readonly sourceId: string
  readonly kinds: readonly DecisionFactKind[]
  readonly syntheticDependency: boolean
  readonly state: DecisionFactLineage['state']
  readonly lineage: {
    readonly revisions: readonly DecisionServiceFactRef[]
    readonly issues: DecisionFactLineage['issues']
    readonly missingParents: DecisionFactLineage['missingParents']
  }
  readonly capturedId: string | null
  readonly fact: DecisionFact | null
  readonly mapping: { readonly id: string; readonly payloadHash: string } | null
  readonly allocation: DecisionFeedAllocation | null
  readonly issues: readonly string[]
}
export interface DecisionServiceInputManifest extends EnterpriseScope {
  readonly periodBasis: 'service' | 'cash'
  readonly policyVersion: 'decision-service-inputs/2'
  readonly service: {
    readonly id: string
    readonly revisionId: string
    readonly payloadHash: string
  }
  readonly period: EnterprisePeriod
  readonly mappings: readonly { readonly id: string; readonly payloadHash: string }[]
  readonly lineages: readonly (Pick<
    DecisionServiceInputEntry['lineage'],
    'revisions' | 'missingParents'
  > &
    Pick<
      DecisionServiceInputEntry,
      'state' | 'kinds' | 'syntheticDependency' | 'capturedId' | 'mapping' | 'issues'
    >)[]
  readonly dependencies: readonly (DecisionServiceFactRef & { readonly id: string })[]
  readonly backlog: readonly { readonly sourceId: string; readonly hasMore: boolean }[]
}
export interface DecisionServiceCostSelection {
  readonly currency: string
  readonly recognitionBasis: 'nominal_cash' | 'period_cost'
}
