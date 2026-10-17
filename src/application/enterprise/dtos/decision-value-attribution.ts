import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ValueClaimRevision } from '@/domain/enterprise/realized-value'
import type {
  DecisionValueAttributionDocument,
  DecisionValueEffectOrigin,
} from '@/domain/enterprise/decision-value-attribution'
import type { DecisionFollowupComparisonDocument } from './decision-followup-comparison'
import type { EnterpriseDataReference } from '../access'
export interface CreateDecisionValueAttribution extends EnterpriseScope {
  readonly caseId: string
  readonly comparisonId: string
  readonly comparisonPayloadHash: string
  readonly valueClaimRevisionId: string
  readonly valueClaimPayloadHash: string
  readonly resolution: 'representative' | 'excluded'
  readonly logicalCommandId: string
}
export interface DecisionValueAttributionSources {
  readonly comparison: DecisionFollowupComparisonDocument
  readonly claim: ValueClaimRevision
  readonly effectOrigin: DecisionValueEffectOrigin
  readonly dataReferences: readonly EnterpriseDataReference[]
  readonly currentClaim?: ValueClaimRevision | null
  readonly currentRestrictions?: readonly string[]
}
export interface StoredDecisionValueAttribution extends DecisionValueAttributionDocument {
  readonly logicalCommandId: string
  readonly commandHash: string
}
export interface DecisionValueAttributionView {
  readonly document: StoredDecisionValueAttribution
  readonly claim: ValueClaimRevision
  readonly currentClaim: {
    readonly revisionId: string
    readonly payloadHash: string
    readonly state: ValueClaimRevision['state']
    readonly duplicateResolution: ValueClaimRevision['duplicateResolution']
    readonly isPinnedRevision: boolean
  } | null
  readonly currentRestrictions: readonly string[]
}
