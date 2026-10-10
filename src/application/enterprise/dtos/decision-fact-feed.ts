import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFact, DecisionFactKind } from '@/domain/enterprise/decision-fact'

export interface DecisionFeedConnection {
  readonly id: string
  readonly adapterKind: 'synthetic' | 'customer'
  readonly availability: 'available' | 'unavailable' | 'held'
  readonly effort: {
    readonly setupHours: string
    readonly customerPreparationHours: string
    readonly monthlyMaintenanceHours: string
  } | null
}
export interface DecisionFeedSource {
  readonly id: string
  readonly connectionId: string
  readonly factKinds: readonly DecisionFactKind[]
}
export interface DecisionFeedCatalog {
  readonly scope: EnterpriseScope
  readonly connections: readonly DecisionFeedConnection[]
  readonly sources: readonly DecisionFeedSource[]
}
export interface DecisionFactBatch {
  readonly format: 'ai-cost-dashboard/decision-fact-batch'
  readonly version: 1
  readonly scope: EnterpriseScope
  readonly sourceId: string
  readonly cursor: string | null
  readonly nextCursor: string | null
  readonly watermark: string | null
  readonly dataThrough: string | null
  readonly records: readonly DecisionFact[]
  readonly hasMore: boolean
}
